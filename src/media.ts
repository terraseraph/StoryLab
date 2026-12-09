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
  /** Animated GIF/WebP frames, with each frame's start time (s) and the loop length. */
  anim?: { frames: ImageBitmap[]; starts: number[]; total: number }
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
  r?.anim?.frames.forEach((f) => f.close())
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

const MAX_ANIM = 720
const MAX_ANIM_FRAMES = 300
const mightAnimate = (b: Blob & { name?: string }) => /image\/(gif|webp|apng)/i.test(b.type) || /\.(gif|webp)$/i.test(b.name ?? '')

/**
 * Animated GIF / WebP through the browser's ImageDecoder (WebCodecs). Frames are downscaled to 720 px and kept as
 * bitmaps (stickers are small and short). Returns null for a still image or where ImageDecoder is missing.
 */
async function loadAnim(id: string, blob: Blob): Promise<{ res: Resource; w: number; h: number; total: number } | null> {
  if (typeof ImageDecoder === 'undefined' || !mightAnimate(blob)) return null
  const type = blob.type || (/\.webp$/i.test((blob as File).name ?? '') ? 'image/webp' : 'image/gif')
  if (!(await ImageDecoder.isTypeSupported(type))) return null
  const dec = new ImageDecoder({ data: await blob.arrayBuffer(), type })
  try {
    await dec.tracks.ready
    const track = dec.tracks.selectedTrack
    await dec.completed
    const count = Math.min(track?.frameCount ?? 1, MAX_ANIM_FRAMES)
    if (count < 2) return null
    const frames: ImageBitmap[] = []
    const starts: number[] = []
    let t = 0
    let w = 0
    let h = 0
    for (let i = 0; i < count; i++) {
      const { image } = await dec.decode({ frameIndex: i })
      w = image.displayWidth
      h = image.displayHeight
      const k = Math.min(1, MAX_ANIM / Math.max(w, h))
      frames.push(await createImageBitmap(image, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k) }))
      starts.push(t)
      // GIFs often say 0 ms per frame; browsers show those at 100 ms.
      t += Math.max(0.02, (image.duration ?? 100_000) / 1e6 || 0.1)
      image.close()
    }
    const thumb = await createImageBitmap(frames[0], { resizeWidth: 200, resizeHeight: Math.max(1, Math.round((200 * h) / w)) })
    const res: Resource = { blob, anim: { frames, starts, total: t }, thumb, bitmap: frames[0] }
    registry.set(id, res)
    return { res, w, h, total: t }
  } finally {
    dec.close()
  }
}

/** The animation frame showing at story time t (looping). */
export function animFrame(a: NonNullable<Resource['anim']>, t: number): ImageBitmap {
  const local = t % a.total
  let lo = 0
  let hi = a.starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (a.starts[mid] <= local) lo = mid
    else hi = mid - 1
  }
  return a.frames[lo]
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
  const base = { ...ITEM_DEFAULTS, id, name: file.name, end: 'loop' as const }
  if (file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(file.name)) {
    const v = await loadVideo(id, file)
    return { ...base, kind: 'video', width: v.w, height: v.h, duration: v.duration, hasAudio: !!v.res.audio, trimStart: v.first, trimEnd: v.duration }
  }
  const anim = await loadAnim(id, file).catch(() => null)
  if (anim) return { ...base, kind: 'anim', width: anim.w, height: anim.h, duration: anim.total, hasAudio: false, trimStart: 0, trimEnd: anim.total }
  const im = await loadImage(id, file)
  return { ...base, kind: 'image', width: im.w, height: im.h, duration: 0, hasAudio: false, trimStart: 0, trimEnd: 0 }
}

/** Re-open a saved draft's media. */
export async function restoreMedia(m: MediaItem, blob: Blob) {
  if (m.kind === 'video') await loadVideo(m.id, blob)
  else if (m.kind === 'anim') (await loadAnim(m.id, blob)) ?? (await loadImage(m.id, blob))
  else if (m.kind === 'image') await loadImage(m.id, blob)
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

/** A clip's own time at story time `t` (trim, speed, loop or hold). */
export function clipTime(m: MediaItem, t: number) {
  const len = Math.max(0.05, m.trimEnd - m.trimStart)
  const mt = t * (m.speed || 1)
  const local = m.end === 'loop' ? mt % len : Math.min(mt, len - 0.001)
  return m.trimStart + local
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
    readonly track: InputVideoTrack,
    private item: MediaItem,
    readonly width: number,
    /** Subtract from the clip's time to get the track's (proxies may start their clock at their trim). */
    private shift = 0,
  ) {
    this.sink = new CanvasSink(track, { width, poolSize: 4 })
  }

  setItem(m: MediaItem) {
    this.item = m
  }

  /** Decoded frame height (for stats): the frame keeps the source's shape. */
  get height() {
    const r = this.item.rotate === 90 || this.item.rotate === 270
    const w = r ? this.item.height : this.item.width
    const h = r ? this.item.width : this.item.height
    return Math.round((this.width * h) / w)
  }

  localTime(t: number) {
    return clipTime(this.item, t)
  }

  /** Serialised so preview and scrubbing never interleave on one decoder. */
  frameAt(t: number): Promise<Frame | null> {
    const p = this.chain.then(() => this.step(t))
    this.chain = p.catch(() => undefined)
    return p
  }

  private async step(t: number): Promise<Frame | null> {
    if (this.disposed) return null
    const lt = this.localTime(t) - this.shift
    if (!this.it || lt < this.last - 1e-4 || lt > this.last + 1.5) await this.restart(lt)
    this.last = lt
    // dispose() can land between awaits: stop stepping a stream that's been closed.
    while (this.it && this.next && this.next.timestamp <= lt + 1e-4) {
      const it = this.it
      this.cur = this.next
      const r = await it.next()
      if (this.it !== it) break
      this.next = r.value ?? null
    }
    const f = this.cur ?? this.next
    return f && !this.disposed ? { source: f.canvas, width: f.canvas.width, height: f.canvas.height } : null
  }

  private async restart(lt: number) {
    await this.it?.return()
    if (this.disposed) return
    const it = this.sink.canvases(lt)
    this.it = it
    this.cur = (await it.next()).value ?? null
    this.next = this.it === it ? ((await it.next()).value ?? null) : null
  }

  private disposed = false

  dispose() {
    this.disposed = true
    const it = this.it
    this.it = null
    this.chain = this.chain.then(() => it?.return())
  }
}
