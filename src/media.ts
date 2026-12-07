// Media import, decoding and the downscale rule.
//
// Nothing is decoded bigger than the slot it is shown in: a clip in a third of a 1080-wide story decodes at ~360 px
// wide, so nine 4K clips cost about as much as one. Decode size is re-chosen when the layout, zoom or output changes.
import { ALL_FORMATS, BlobSource, CanvasSink, Input, type InputAudioTrack, type InputVideoTrack, type WrappedCanvas } from 'mediabunny'
import type { HeicRequest, HeicResponse } from './heic-worker'
import { ITEM_DEFAULTS, newId, turned, type MediaItem } from './model'
import type { Frame } from './render'

export interface Resource {
  blob: Blob
  input?: Input
  video?: InputVideoTrack
  audio?: InputAudioTrack
  bitmap?: ImageBitmap
  thumb?: ImageBitmap
}

const registry = new Map<string, Resource>()
export const resource = (id: string) => registry.get(id)

/** Music and voice files: only the bytes are kept here; audio.ts decodes them. */
export function registerBlob(id: string, blob: Blob) {
  registry.set(id, { blob })
}

export function release(id: string) {
  const r = registry.get(id)
  r?.bitmap?.close()
  r?.thumb?.close()
  r?.input?.dispose()
  registry.delete(id)
}

const MAX_PHOTO = 2160

async function fitBitmap(src: ImageBitmap, max: number): Promise<ImageBitmap> {
  const k = max / Math.max(src.width, src.height)
  if (k >= 1) return src
  try {
    const out = await createImageBitmap(src, { resizeWidth: Math.round(src.width * k), resizeHeight: Math.round(src.height * k), resizeQuality: 'high' })
    src.close()
    return out
  } catch {
    return src
  }
}

const looksHeic = (f: Blob & { name?: string }) => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name ?? '')

let heicWorker: Worker | null = null
let heicId = 1
function heicToJpeg(file: Blob): Promise<Blob> {
  heicWorker ??= new Worker(new URL('./heic-worker.ts', import.meta.url), { type: 'module', name: 'storylab-heic' })
  const w = heicWorker
  const id = heicId++
  return new Promise((resolve, reject) => {
    const onMsg = (e: MessageEvent<HeicResponse>) => {
      if (e.data.id !== id) return
      w.removeEventListener('message', onMsg)
      if (e.data.ok) resolve(e.data.jpeg)
      else reject(new Error(e.data.error))
    }
    w.addEventListener('message', onMsg)
    w.postMessage({ id, file } satisfies HeicRequest)
  })
}

async function loadImage(id: string, blob: Blob): Promise<{ res: Resource; w: number; h: number }> {
  let bmp: ImageBitmap
  try {
    bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch (err) {
    if (!looksHeic(blob)) throw new Error("This photo format isn't supported.", { cause: err })
    blob = await heicToJpeg(blob)
    bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  }
  const w = bmp.width
  const h = bmp.height
  const bitmap = await fitBitmap(bmp, MAX_PHOTO)
  const thumb = await createImageBitmap(bitmap, { resizeWidth: 200, resizeHeight: Math.max(1, Math.round((200 * h) / w)) })
  const res = { blob, bitmap, thumb }
  registry.set(id, res)
  return { res, w, h }
}

/** Video decoding (WebCodecs) only exists on secure pages: https, or localhost. */
export const canDecodeVideo = () => typeof VideoDecoder !== 'undefined'
export const INSECURE_MSG = 'Videos need a secure (https) page. Open StoryLab from its https link to use video.'

async function loadVideo(id: string, blob: Blob) {
  if (!canDecodeVideo()) throw new Error(INSECURE_MSG)
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS })
  const video = await input.getPrimaryVideoTrack()
  if (!video) throw new Error('No video track in this file.')
  if (!(await video.canDecode())) {
    input.dispose()
    const codec = video.codec ? video.codec.toUpperCase() : 'This'
    throw new Error(`${codec} video can't be played by this browser.`)
  }
  const audioTrack = await input.getPrimaryAudioTrack()
  const audio = audioTrack && (await audioTrack.canDecode()) ? audioTrack : undefined
  const duration = await input.computeDuration()
  const first = await video.getFirstTimestamp()
  const poster = await new CanvasSink(video, { width: 200 }).getCanvas(first)
  const thumb = poster ? await createImageBitmap(poster.canvas) : undefined
  const res: Resource = { blob, input, video, audio, thumb }
  registry.set(id, res)
  return { res, duration, first, w: video.displayWidth, h: video.displayHeight }
}

export async function importFile(file: File): Promise<MediaItem> {
  const id = newId()
  const base = { ...ITEM_DEFAULTS, id, name: file.name, end: 'freeze' as const }
  if (file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) {
    const v = await loadVideo(id, file)
    return { ...base, kind: 'video', width: v.w, height: v.h, duration: v.duration, hasAudio: !!v.res.audio, trimStart: v.first, trimEnd: v.duration }
  }
  const im = await loadImage(id, file)
  return { ...base, kind: 'image', width: im.w, height: im.h, duration: 0, hasAudio: false, trimStart: 0, trimEnd: 0 }
}

/** Re-open a saved draft's media. */
export async function restoreMedia(m: MediaItem, blob: Blob) {
  if (m.kind === 'video') await loadVideo(m.id, blob)
  else await loadImage(m.id, blob)
}

const STEPS = [160, 240, 320, 480, 640, 720, 960, 1080, 1280, 1440, 1920, 2160, 2560, 3840]

/** Width to decode a clip at so it just covers its slot (times zoom), never larger than the source. */
export function decodeWidth(m: MediaItem, rect: number[], scale: number) {
  const { w, h } = turned(m)
  const fit = m.fit === 'contain' ? Math.min(rect[2] / w, rect[3] / h) : Math.max(rect[2] / w, rect[3] / h)
  const need = m.width * fit * m.zoom * scale
  const step = STEPS.find((s) => s >= need) ?? need
  return Math.max(2, Math.round(Math.min(step, m.width) / 2) * 2)
}

/**
 * Sequential decoded frames of one trimmed clip, downscaled. `frameAt(t)` takes story time; seeking backwards or
 * far ahead restarts the decoder, playing forward just steps it.
 */
export class VideoStream {
  private sink: CanvasSink
  private it: AsyncGenerator<WrappedCanvas, void, unknown> | null = null
  private cur: WrappedCanvas | null = null
  private next: WrappedCanvas | null = null
  private last = -1
  private chain: Promise<unknown> = Promise.resolve()

  constructor(
    track: InputVideoTrack,
    private item: MediaItem,
    readonly width: number,
  ) {
    this.sink = new CanvasSink(track, { width, poolSize: 4 })
  }

  setItem(m: MediaItem) {
    this.item = m
  }

  localTime(t: number) {
    const m = this.item
    const len = Math.max(0.05, m.trimEnd - m.trimStart)
    const local = m.end === 'loop' ? t % len : Math.min(t, len - 0.001)
    return m.trimStart + local
  }

  /** Serialised so preview and scrubbing never interleave on one decoder. */
  frameAt(t: number): Promise<Frame | null> {
    const p = this.chain.then(() => this.step(t))
    this.chain = p.catch(() => undefined)
    return p
  }

  private async step(t: number): Promise<Frame | null> {
    const lt = this.localTime(t)
    if (!this.it || lt < this.last - 1e-4 || lt > this.last + 1.5) await this.restart(lt)
    this.last = lt
    while (this.next && this.next.timestamp <= lt + 1e-4) {
      this.cur = this.next
      this.next = (await this.it!.next()).value ?? null
    }
    const f = this.cur ?? this.next
    return f ? { source: f.canvas, width: f.canvas.width, height: f.canvas.height } : null
  }

  private async restart(lt: number) {
    await this.it?.return()
    this.it = this.sink.canvases(lt)
    this.cur = (await this.it.next()).value ?? null
    this.next = (await this.it.next()).value ?? null
  }

  dispose() {
    const it = this.it
    this.it = null
    this.chain = this.chain.then(() => it?.return())
  }
}
