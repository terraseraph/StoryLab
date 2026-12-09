// How many full-size originals may play live while their preview copies are made. Counted in "1080p units" (a 4K
// clip costs 4), shared by every preview on screen. Auto starts from what the phone tested at (or its memory) and
// backs off when frames start dropping, then creeps back once it's smooth again.
import type { MediaItem } from './model'
import { getSettings, subscribeSettings } from './settings'

const UNIT = 1920 * 1080
/** A clip's decode cost in 1080p units (decoders always decode the full frame, whatever size it's shown at). */
export const liveCost = (m: MediaItem) => Math.max(1, (m.width * m.height) / UNIT)

/** Auto's starting point: the phone test's result, else a guess from memory (Chrome caps that at 8 GB). */
export function autoBase(): number {
  const s = getSettings()
  if (s.probe) return s.probe
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4
  return mem >= 8 ? 3 : mem >= 4 ? 2 : 1
}

let penalty = 0
let changed = 0
let version = 0
const listeners = new Set<() => void>()
let queued = false
/** Batched: previews resyncing in response must not call back into each other synchronously. */
const emit = () => {
  version++
  if (queued) return
  queued = true
  queueMicrotask(() => {
    queued = false
    listeners.forEach((l) => l())
  })
}
export const onLive = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export const liveVersion = () => version
subscribeSettings(() => {
  penalty = 0
  emit()
})

/** The limit right now, in units. */
export function liveLimit(): number {
  const s = getSettings()
  const base = s.liveMax === 'auto' ? autoBase() : s.liveMax
  return Math.max(0, base - (s.backoff ? penalty : 0))
}
export const backedOff = () => (getSettings().backoff ? penalty : 0)

/** Each preview's live clips (units and count), so they share one limit. */
const using = new Map<object, { units: number; clips: number }>()
export function setLiveUse(owner: object, units: number, clips: number) {
  const had = using.get(owner) ?? { units: 0, clips: 0 }
  if (had.units === units && had.clips === clips) return
  if (units || clips) using.set(owner, { units, clips })
  else using.delete(owner)
  emit()
}
export function liveUse(except?: object) {
  let units = 0
  let clips = 0
  for (const [o, u] of using) {
    if (o === except) continue
    units += u.units
    clips += u.clips
  }
  return { units, clips }
}

/**
 * Called about once a second while a preview plays. Frames dropping (or slow) with originals playing live: one unit
 * fewer, at most every 3 s. Smooth for 10 s: one back.
 */
export function reportPlayback(avgMs: number, dropRate: number) {
  if (!getSettings().backoff) return
  const now = performance.now()
  const live = liveUse().units
  if (live > 0 && (dropRate > 0.2 || avgMs > 45) && now - changed > 3000 && penalty < autoBase() + 6) {
    penalty++
    changed = now
    emit()
  } else if (penalty > 0 && dropRate < 0.05 && avgMs < 25 && now - changed > 10_000) {
    penalty--
    changed = now
    emit()
  }
}
