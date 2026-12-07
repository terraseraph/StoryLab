// The settings the adjust surface and panels work on, built from the project.
import { fmtSigned, type Param } from './AdjustSurface'
import type { Look, MediaItem, Project } from './model'

/** The look being edited: the panel's own when `item` is given, else the story's. */
export function editedLook(p: Project, item: MediaItem | undefined): Look {
  return item ? (item.look ?? p.look) : p.look
}

export function withLook(p: Project, item: MediaItem | undefined, look: Look): Project {
  return item ? { ...p, items: p.items.map((m) => (m.id === item.id ? { ...m, look } : m)) } : { ...p, look }
}

const TRACKS: Record<string, string[]> = {
  brightness: ['#141414', '#f4f4f4'],
  contrast: ['#7a7a7a', '#f0f0f0'],
  saturation: ['#8a8a8a', '#f07a7a'],
  warmth: ['#4a7fd4', '#d8d8d8', '#e3b23c'],
  amount: ['#3a3a3a', '#f2b134'],
}

export function filterParams(p: Project, item: MediaItem | undefined, set: (p: Project) => void): Param[] {
  const look = editedLook(p, item)
  const put = (patch: Partial<Look>) => set(withLook(p, item, { ...look, ...patch }))
  const adj = (key: 'brightness' | 'contrast' | 'saturation' | 'warmth', label: string): Param => ({
    key,
    label,
    value: Math.round(look[key] * 100),
    min: -100,
    max: 100,
    fmt: fmtSigned,
    track: TRACKS[key],
    onChange: (v) => put({ [key]: v / 100 }),
  })
  const out: Param[] = []
  if (look.preset !== 'none') {
    out.push({ key: 'amount', label: 'Strength', value: Math.round(look.amount * 100), min: 0, max: 100, reset: 100, track: TRACKS.amount, onChange: (v) => put({ amount: v / 100 }) })
  }
  out.push(adj('brightness', 'Brightness'), adj('contrast', 'Contrast'), adj('saturation', 'Saturation'), adj('warmth', 'Warmth'))
  return out
}

export function styleParams(p: Project, set: (p: Project) => void): Param[] {
  return [
    { key: 'gap', label: 'Spacing', value: p.gap, min: 0, max: 60, track: ['#2a2a2a', '#f2b134'], onChange: (v) => set({ ...p, gap: v }) },
    { key: 'radius', label: 'Corners', value: p.radius, min: 0, max: 80, track: ['#2a2a2a', '#f2b134'], onChange: (v) => set({ ...p, radius: v }) },
    { key: 'border', label: 'Border', value: p.border, min: 0, max: 24, track: ['#2a2a2a', '#f2b134'], onChange: (v) => set({ ...p, border: v }) },
  ]
}
