// Device settings (not part of a story): remembered in localStorage.

export type PreviewQuality = 'saver' | 'balanced' | 'sharp'

export interface Settings {
  /** Show the stats-for-nerds overlay. */
  stats: boolean
  /** How many preview copies are made at once. */
  parallel: 1 | 2 | 3
  /** Preview decode budget. */
  quality: PreviewQuality
  /** Longest story, in seconds: clips are only ever decoded (and copied) this far past their trim start. */
  storyMax: MaxLength
  /** Full-size originals played live (in 1080p units) while their copies are made; 'auto' adapts. */
  liveMax: 'auto' | 0 | 1 | 2 | 3 | 4 | 6
  /** Play fewer live when frames drop, more again once smooth. */
  backoff: boolean
  /** Frames per second grabbed for clips waiting for their copy (0: their first frame). */
  catchUp: 0 | 1 | 2 | 4
  /** Preview copies' short side and frame rate. */
  copySize: 240 | 360 | 480
  copyFps: 15 | 30
  /** Decoder for preview copies and catch-up frames. */
  decoder: 'auto' | 'hardware' | 'software'
  /** Clips (1080p units) this phone played at once in "Test this phone"; null before it's run. */
  probe: number | null
}

export const HW: Record<Settings['decoder'], 'no-preference' | 'prefer-hardware' | 'prefer-software'> = {
  auto: 'no-preference',
  hardware: 'prefer-hardware',
  software: 'prefer-software',
}

export type MaxLength = 15 | 30 | 60 | 90
export const MAX_LENGTHS: MaxLength[] = [15, 30, 60, 90]

/** Decoded pixels per preview frame for each quality. */
export const BUDGETS: Record<PreviewQuality, number> = { saver: 600_000, balanced: 1_200_000, sharp: 2_400_000 }

const KEY = 'storylab.settings'
const DEFAULTS: Settings = {
  stats: false,
  parallel: 2,
  quality: 'balanced',
  storyMax: 15,
  liveMax: 'auto',
  backoff: true,
  catchUp: 2,
  copySize: 360,
  copyFps: 30,
  decoder: 'auto',
  probe: null,
}

let current: Settings = (() => {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return DEFAULTS
  }
})()
const listeners = new Set<() => void>()

export const getSettings = () => current
export const subscribeSettings = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}
export function setSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch }
  try {
    // Only what the user changed is remembered, so a better default later still reaches everyone else.
    const changed = Object.fromEntries(Object.entries(current).filter(([k, v]) => DEFAULTS[k as keyof Settings] !== v))
    localStorage.setItem(KEY, JSON.stringify(changed))
  } catch {
    /* not remembered */
  }
  listeners.forEach((l) => l())
}
