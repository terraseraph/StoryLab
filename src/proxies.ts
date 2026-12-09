// Preview proxies. Phone video is usually 1080p–4K; even shown small, decoding it means unpacking every full-size
// frame, and a few of those at once is more than a phone's decoders can take. So after import, each video gets a
// small, light copy (about 360 px on its short side, low bitrate, a keyframe every second) made in the background,
// a couple at a time (the "copies at once" setting). Previews play the copies. The export reuses them where they're
// sharp enough for their panel, and makes bigger copies (or reads the originals) where they aren't (see export.ts).
import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output, type InputVideoTrack } from 'mediabunny'
import { resource } from './media'
import type { MediaItem } from './model'
import { liveUse, onLive } from './live'
import { getSettings, HW, subscribeSettings } from './settings'

/** Preview copies' short side (setting, 360 by default). */
const shortSide = () => getSettings().copySize
/** A proxy covers this much of the clip from its trim start (at its speed): the longest a story can be, plus a little. */
const span = () => getSettings().storyMax + 2

export interface Proxy {
  input: Input
  video: InputVideoTrack
  /** The proxy's frame size (it decodes no bigger than this). */
  width: number
  height: number
  /** Its frame rate (the export only reuses 25 fps and up). */
  fps: number
  /** The part of the original it covers, in the original's time. */
  start: number
  end: number
  /** Original time minus proxy time (the conversion may restart the clock at its trim). */
  shift: number
}

type State = { status: 'queued' } | { status: 'building'; progress: number } | { status: 'ready'; proxy: Proxy } | { status: 'failed' }
const states = new Map<string, State>()
const listeners = new Set<() => void>()
const emit = () => {
  version++
  listeners.forEach((l) => l())
}
/** Waiting their turn, in order; `running` are being made now (up to the "copies at once" setting). */
const waiting: { run: () => Promise<void>; forExport?: boolean }[] = []
let running = 0
/** While an export runs, preview copies wait (they'd compete with it for decoders); export copies still run. */
let held = 0
export function holdPreviewCopies() {
  held++
  return () => {
    held--
    pump()
  }
}
function pump() {
  // With two or more originals playing live, copies are made one at a time so the two don't fight for decoders.
  const max = liveUse().units >= 2 ? 1 : getSettings().parallel
  while (running < max) {
    const i = held ? waiting.findIndex((w) => w.forExport) : 0
    if (i < 0 || !waiting.length) return
    const job = waiting.splice(i, 1)[0].run
    running++
    job().finally(() => {
      running--
      pump()
    })
  }
}
onLive(pump)
subscribeSettings(() => {
  pump()
  // A longer story length may need longer copies: let previews re-check.
  emit()
})

/** Proxy counts for the stats overlay. */
export function proxyCounts() {
  const c = { ready: 0, building: 0, queued: 0, failed: 0 }
  for (const s of states.values()) c[s.status]++
  return c
}

export const onProxies = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** The ready proxy for a clip, if it covers the part of the clip in use. */
export function proxyFor(m: MediaItem): Proxy | null {
  const s = states.get(m.id)
  if (s?.status !== 'ready') return null
  const { start, end } = s.proxy
  const used = Math.min(m.trimEnd, m.trimStart + span() * (m.speed || 1))
  return m.trimStart >= start - 0.05 && used <= end + 0.05 ? s.proxy : null
}

/** How many clips are still being prepared (for the "Preparing preview" note). */
export function pendingCount(): number {
  let n = 0
  for (const s of states.values()) if (s.status === 'queued' || s.status === 'building') n++
  return n
}

export const proxyState = (id: string) => states.get(id)?.status

/** 0..1 while a clip's copy is being made; null when it's waiting its turn or not being made. */
export function proxyProgress(id: string): number | null {
  const s = states.get(id)
  return s?.status === 'building' ? s.progress : null
}

/** A version number that changes whenever any clip's preparation changes (for redraws). */
let version = 0
export const proxyVersion = () => version

/** Ask for a proxy covering the clip's trim (debounced by the caller's renders: repeated asks are free). */
export function ensureProxy(m: MediaItem) {
  if (m.kind !== 'video' || !resource(m.id)?.video) return
  // Small clips don't need one.
  if (Math.min(m.width, m.height) <= shortSide() * 1.4) return
  const s = states.get(m.id)
  if (s && s.status !== 'failed' && (s.status !== 'ready' || proxyFor(m))) return
  if (s?.status === 'failed') return
  const start = m.trimStart
  const end = Math.min(m.duration, m.trimStart + span() * (m.speed || 1))
  states.set(m.id, { status: 'queued' })
  emit()
  waiting.push({ run: () => build(m, start, end).catch(() => undefined) })
  pump()
}

/** Make a copy of [start, end] of a clip with the given short side. Runs now (callers queue it). */
async function makeCopy(m: MediaItem, start: number, end: number, short: number, onProgress: (p: number) => void, fps = 30, hw: keyof typeof HW = 'auto'): Promise<Proxy> {
  const res = resource(m.id)
  if (!res) throw new Error('media gone')
  // Its own input on the original file, so the conversion never competes with other reads.
  const input = new Input({ source: new BlobSource(res.blob), formats: ALL_FORMATS })
  try {
    const target = new BufferTarget()
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target })
    const landscape = m.width >= m.height
    // About 5 bits per pixel-second of the copy's frame area: light for 360p, solid for 720p+.
    const bitrate = Math.round(Math.max(fps < 30 ? 400_000 : 700_000, Math.min(12_000_000, ((short * short * 16) / 9) * fps * 0.12)))
    const conv = await Conversion.init({
      input,
      output,
      trim: { start, end },
      video: { ...(landscape ? { height: short } : { width: short }), codec: 'avc', bitrate, keyFrameInterval: 1, frameRate: fps, hardwareAcceleration: HW[hw] },
      audio: { discard: true },
    })
    if (!conv.isValid) throw new Error('copy conversion not possible')
    let shown = 0
    conv.onProgress = (p) => {
      const pct = Math.floor(p * 100)
      if (pct === shown) return
      shown = pct
      onProgress(p)
    }
    await conv.execute()
    const pin = new Input({ source: new BlobSource(new Blob([target.buffer!], { type: 'video/mp4' })), formats: ALL_FORMATS })
    const video = await pin.getPrimaryVideoTrack()
    if (!video || !(await video.canDecode())) throw new Error('copy unreadable')
    // Line the copy's clock up with the original: its first frame is the original's first frame at or after `start`.
    const first = await video.getFirstTimestamp()
    const shift = first < start - 0.5 ? start - first : 0
    return { input: pin, video, width: video.displayWidth, height: video.displayHeight, fps, start, end, shift }
  } finally {
    input.dispose()
  }
}

async function build(m: MediaItem, start: number, end: number) {
  if (!resource(m.id)) {
    states.delete(m.id)
    return
  }
  states.set(m.id, { status: 'building', progress: 0 })
  emit()
  try {
    const s = getSettings()
    const proxy = await makeCopy(
      m,
      start,
      end,
      s.copySize,
      (progress) => {
        states.set(m.id, { status: 'building', progress })
        emit()
      },
      s.copyFps,
      s.decoder,
    )
    const old = states.get(m.id)
    if (old?.status === 'ready') old.proxy.input.dispose()
    states.set(m.id, { status: 'ready', proxy })
  } catch (err) {
    console.warn('preview proxy failed; the preview uses the original', err)
    states.set(m.id, { status: 'failed' })
  } finally {
    emit()
  }
}

/** Run a job through the same pool as the preview copies (so the phone isn't asked for too much at once), ahead of
 * preview copies still waiting their turn. */
function pooled<T>(job: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    waiting.unshift({ run: () => job().then(resolve, reject), forExport: true })
    pump()
  })
}

/** Resolves once a clip's preview copy is no longer waiting or being made. */
export function whenSettled(id: string): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      const st = states.get(id)?.status
      if (st !== 'queued' && st !== 'building') {
        off()
        resolve()
      }
    }
    const off = onProxies(check)
    check()
  })
}

/** A copy made just for an export, at the size a panel needs, covering only the `seconds` of story it plays in;
 * dispose its input when done. */
export function makeExportCopy(m: MediaItem, short: number, seconds: number, onProgress: (p: number) => void): Promise<Proxy> {
  const start = m.trimStart
  const end = Math.max(start + 0.5, Math.min(m.trimEnd, m.duration, start + (seconds + 0.5) * (m.speed || 1)))
  return pooled(() => makeCopy(m, start, end, short, onProgress))
}

/** A copy's short side. */
export const shortOf = (p: Proxy) => Math.min(p.width, p.height)

export function dropProxy(id: string) {
  const s = states.get(id)
  if (s?.status === 'ready') s.proxy.input.dispose()
  states.delete(id)
}
