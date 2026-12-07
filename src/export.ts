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
import { Compositor } from './compositor'
import { hasSound, renderMix } from './audio'
import { ASPECTS, storyDuration, type Project } from './model'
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

export async function exportStory(
  project: Project,
  quality: ExportQuality,
  onProgress: (f: number) => void,
  signal: AbortSignal,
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
  try {
    await output.start()
    if (audio && mix) await writeAudio(mix, audio, signal)
    comp.sync(project, W, H, 1)
    const frames = Math.max(1, Math.round(duration * FPS))
    for (let i = 0; i < frames; i++) {
      if (signal.aborted) throw new ExportCancelled()
      const t = i / FPS
      drawStory(ctx, project, W, H, await comp.frames(project, t), t)
      await video.add(t, 1 / FPS)
      onProgress((i + 1) / frames)
    }
    await output.finalize()
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') await output.cancel().catch(() => undefined)
    throw err
  } finally {
    comp.dispose()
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
export async function exportStill(project: Project, quality: ExportQuality, time: number, format: StillFormat): Promise<File> {
  const [W, H] = outputSize(project, quality)
  const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H })
  const ctx = canvas.getContext('2d', { alpha: false })!
  const comp = new Compositor()
  try {
    comp.sync(project, W, H, 1)
    drawStory(ctx, project, W, H, await comp.frames(project, time), time)
  } finally {
    comp.dispose()
  }
  const type = format === 'png' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.92))
  if (!blob) throw new Error("This browser couldn't make the image.")
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')
  return new File([blob], `storylab-${stamp}.${format === 'png' ? 'png' : 'jpg'}`, { type })
}
