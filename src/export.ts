// Render the story frame by frame and encode one MP4 on the device. H.264 through WebCodecs; AAC through WebCodecs
// or, where the browser can't encode AAC (Safari, Firefox), a lazily loaded WebAssembly encoder.
import {
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_MEDIUM,
} from 'mediabunny'
import { Compositor, visibleClips, type Source } from './compositor'
import { resource } from './media'
import { holdPreviewCopies, makeExportCopy, proxyFor, proxyProgress, proxyState, shortOf, whenSettled, type Proxy } from './proxies'
import { hasSound, renderMix } from './audio'
import { ASPECTS, storyDuration, type MediaItem, type Project } from './model'
import { drawStory } from './render'

export type ExportQuality = '1080p' | '720p'
export const FPS = 30

export function outputSize(p: Project, q: ExportQuality): [number, number] {
  const [w, h] = ASPECTS[p.aspect]
  const k = q === '720p' ? 2 / 3 : 1
  return [Math.round((w * k) / 2) * 2, Math.round((h * k) / 2) * 2]
}

export class ExportCancelled extends Error {}

let aacReady: Promise<void> | null = null
function ensureAac() {
  aacReady ??= (async () => {
    if (await canEncodeAudio('aac')) return
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder')
    registerAacEncoder()
  })()
  return aacReady
}

function slice(buf: AudioBuffer, from: number, to: number): AudioBuffer {
  const a = Math.max(0, Math.round(from * buf.sampleRate))
  const b = Math.min(buf.length, Math.round(to * buf.sampleRate))
  if (a === 0 && b === buf.length) return buf
  const out = new AudioBuffer({ length: Math.max(1, b - a), numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate })
  for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(a, Math.max(a + 1, b)), c)
  return out
}

async function writeAudio(mix: AudioBuffer, src: AudioBufferSource, signal: AbortSignal) {
  // Feed the encoder one second at a time.
  for (let t = 0; t < mix.duration; t += 1) {
    if (signal.aborted) throw new ExportCancelled()
    await src.add(slice(mix, t, Math.min(mix.duration, t + 1)))
  }
}


/** Where an export reads its video: Smart reuses sharp-enough copies, Originals always reads the full files. */
export type ExportSources = 'smart' | 'originals'

/** What the export is doing: making copies, or rendering frames. */
export type ExportStatus =
  | { stage: 'finishing' | 'preparing'; done: number; total: number; progress: number }
  | { stage: 'rendering'; progress: number }

/** At most this many full-size originals are decoded at once; more than that and phones run out of decoders. */
const MAX_ORIGINALS = 2
const COPY_SIZES = [360, 480, 540, 720, 1080, 1440, 2160]

/**
 * Pick each clip's source for an export at W×H. Smart: a preview copy where it's at least as sharp as the panel
 * needs; otherwise the original if only a couple of clips need one; otherwise a copy made at exactly the size needed.
 * Returns the sources and the copies to throw away afterwards.
 */
async function planSources(project: Project, W: number, H: number, mode: ExportSources, onStatus: (s: ExportStatus) => void, signal: AbortSignal) {
  const sources = new Map<string, Source>()
  const made: Proxy[] = []
  if (mode === 'originals') return { sources, made }
  const clips = visibleClips(project, W, H).filter(([m]) => m.kind === 'video' && resource(m.id)?.video)
  // Preview copies already being made are worth finishing: they're usually exactly what a grid needs. Ones still
  // waiting their turn aren't: a short export copy (just the story's length) is quicker than a minute-long preview copy.
  const making = clips.filter(([m]) => proxyState(m.id) === 'building').map(([m]) => m.id)
  if (making.length) {
    const report = () => {
      const left = making.filter((id) => proxyState(id) === 'building')
      const sum = left.reduce((a, id) => a + (proxyProgress(id) ?? 0), 0)
      onStatus({ stage: 'finishing', done: making.length - left.length, total: making.length, progress: (making.length - left.length + sum) / making.length })
    }
    report()
    const timer = setInterval(report, 250)
    try {
      await Promise.race([
        Promise.all(making.map((id) => whenSettled(id))),
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(new ExportCancelled()), { once: true })),
      ])
    } finally {
      clearInterval(timer)
    }
  }
  const seconds = storyDuration(project)
  const sharper: { m: MediaItem; short: number }[] = []
  for (const [m, rect] of clips) {
    // The exact source scale this panel shows the clip at (cover or fit, times zoom), as a short-side size.
    const tw = m.rotate === 90 || m.rotate === 270 ? m.height : m.width
    const th = m.rotate === 90 || m.rotate === 270 ? m.width : m.height
    const fit = m.fit === 'contain' ? Math.min(rect[2] / tw, rect[3] / th) : Math.max(rect[2] / tw, rect[3] / th)
    const needShort = Math.min(m.width, m.height) * fit * m.zoom
    const proxy = proxyFor(m)
    if (proxy && proxy.fps >= 25 && shortOf(proxy) >= needShort * 0.9) {
      sources.set(m.id, { track: proxy.video, shift: proxy.shift, width: proxy.width })
      continue
    }
    sharper.push({ m, short: needShort })
  }
  // A couple of originals are fine; beyond that each gets a copy at the size its panel needs.
  if (sharper.length > MAX_ORIGINALS) {
    const total = sharper.length
    let done = 0
    const progress = new Map<string, number>()
    const report = () => {
      const sum = [...progress.values()].reduce((a, b) => a + b, 0)
      onStatus({ stage: 'preparing', done, total, progress: (done + sum) / total })
    }
    report()
    await Promise.all(
      sharper.map(async ({ m, short }) => {
        const own = Math.min(m.width, m.height)
        const size = Math.min(own, COPY_SIZES.find((c) => c >= short * 0.9) ?? own)
        if (signal.aborted) throw new ExportCancelled()
        const copy = await makeExportCopy(m, size, seconds, (p) => {
          progress.set(m.id, p)
          report()
        })
        made.push(copy)
        sources.set(m.id, { track: copy.video, shift: copy.shift, width: copy.width })
        progress.delete(m.id)
        done++
        report()
      }),
    )
  }
  return { sources, made }
}

const friendly = (err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err)
  return /decod/i.test(msg) ? new Error('A video couldn\'t be decoded. Try Smart sources, 720p, or fewer videos.', { cause: err }) : err
}

export async function exportStory(
  project: Project,
  quality: ExportQuality,
  onStatus: (s: ExportStatus) => void,
  signal: AbortSignal,
  sourcesMode: ExportSources = 'smart',
): Promise<File> {
  const [W, H] = outputSize(project, quality)
  if (!(await canEncodeVideo('avc', { width: W, height: H }))) {
    throw new Error(`This browser can't encode ${W}×${H} video. Try 720p.`)
  }
  const duration = storyDuration(project)
  const mix = hasSound(project) ? await renderMix(project) : null
  const withAudio = !!mix
  if (withAudio) await ensureAac()

  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H })
  const ctx = canvas.getContext('2d', { alpha: false }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  const video = new CanvasSource(canvas, { codec: 'avc', quality: quality === '720p' ? QUALITY_MEDIUM : QUALITY_HIGH, keyFrameInterval: 1 })
  output.addVideoTrack(video, { frameRate: FPS })
  const audio = withAudio ? new AudioBufferSource({ codec: 'aac', quality: QUALITY_HIGH }) : null
  if (audio) output.addAudioTrack(audio)

  const comp = new Compositor()
  let made: Proxy[] = []
  const release = holdPreviewCopies()
  try {
    const plan = await planSources(project, W, H, sourcesMode, onStatus, signal)
    made = plan.made
    await output.start()
    if (audio && mix) await writeAudio(mix, audio, signal)
    comp.sync(project, W, H, 1, Infinity, plan.sources)
    const frames = Math.max(1, Math.round(duration * FPS))
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new ExportCancelled()
      const t = i / FPS
      drawStory(ctx, project, W, H, await comp.frames(project, t), t)
      await video.add(t, 1 / FPS)
      onStatus({ stage: 'rendering', progress: (i + 1) / frames })
    }
    await output.finalize()
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => undefined)
    throw friendly(err)
  } finally {
    release()
    comp.dispose()
    for (const c of made) c.input.dispose()
  }
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  return new File([target.buffer!], `storylab-${stamp}.mp4`, { type: 'video/mp4' })
}

/** Share sheet where the browser can share files, else a download. Must be called from a tap. */
export async function shareFile(file: File): Promise<'shared' | 'saved' | 'dismissed'> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'dismissed'
    }
  }
  saveFile(file)
  return 'saved'
}

export const canShareFiles = (file: File) => !!navigator.canShare?.({ files: [file] })

export function saveFile(file: File) {
  const url = URL.createObjectURL(file)
  const a = Object.assign(document.createElement('a'), { href: url, download: file.name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export type StillFormat = 'jpeg' | 'png'

/** One moment of the story as a photo, at full output size (1080p) or 720p. */
export async function exportStill(project: Project, quality: ExportQuality, time: number, format: StillFormat, sourcesMode: ExportSources = 'smart', onStatus: (s: ExportStatus) => void = () => undefined): Promise<File> {
  const [W, H] = outputSize(project, quality)
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const ctx = canvas.getContext('2d', { alpha: false })!
  const comp = new Compositor()
  let made: Proxy[] = []
  const release = holdPreviewCopies()
  try {
    const plan = await planSources(project, W, H, sourcesMode, onStatus, new AbortController().signal)
    made = plan.made
    comp.sync(project, W, H, 1, Infinity, plan.sources)
    drawStory(ctx, project, W, H, await comp.frames(project, time), time)
  } catch (err) {
    throw friendly(err)
  } finally {
    release()
    comp.dispose()
    for (const c of made) c.input.dispose()
  }
  const type = format === 'png' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.92))
  if (!blob) throw new Error("This browser couldn't make the image.")
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  return new File([blob], `storylab-${stamp}.${format === 'png' ? 'png' : 'jpg'}`, { type })
}
