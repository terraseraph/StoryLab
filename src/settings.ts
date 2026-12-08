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
  maxLength: MaxLength
}

export type MaxLength = 15 | 30 | 60 | 90
export const MAX_LENGTHS: MaxLength[] = [15, 30, 60, 90]

/** Decoded pixels per preview frame for each quality. */
export const BUDGETS: Record<PreviewQuality, number> = { saver: 600_000, balanced: 1_200_000, sharp: 2_400_000 }

const KEY = 'storylab.settings'
const DEFAULTS: Settings = { stats: false, parallel: 2, quality: 'balanced', maxLength: 60 }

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
    localStorage.setItem(KEY, JSON.stringify(current))
  } catch {
    /* not remembered */
  }
  listeners.forEach((l) => l())
}
