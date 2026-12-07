// Pure edits on the project document. Each returns a new project, so undo is a list of snapshots.
import { bestLayout, layoutById, type Rect } from './layouts'
import {
  ASPECTS,
  floatingIds,
  ITEM_DEFAULTS,
  MAX_ITEMS,
  newId,
  turned,
  type Aspect,
  type Layer,
  type MediaItem,
  type MediaLayer,
  type StickerLayer,
  type Project,
  type TextLayer,
} from './model'
import { panelFractions } from './render'
import type { Node } from './split'

/** If nothing is audible yet, the first clip with sound is switched on, as in the camera roll. */
function withDefaultSound(p: Project): Project {
  if (p.items.some((m) => m.soundOn)) return p
  const first = p.items.find((m) => m.hasAudio)
  return first ? { ...p, items: p.items.map((m) => (m.id === first.id ? { ...m, soundOn: true } : m)) } : p
}

const canvasAspect = (p: Project) => ASPECTS[p.aspect][0] / ASPECTS[p.aspect][1]

/** Pick the best layout for the panels when their count no longer matches the layout. */
function relayout(p: Project): Project {
  const layout = layoutById(p.layoutId)
  if (layout && layout.rects.length === p.order.length) return p
  if (!p.order.length) return { ...p, layoutId: '', tree: null }
  const aspects = p.order.map((id) => {
    const m = p.items.find((it) => it.id === id)!
    return m.kind === 'color' ? canvasAspect(p) : turned(m).w / turned(m).h
  })
  return { ...p, layoutId: bestLayout(aspects, canvasAspect(p)).id, tree: null }
}

export const roomLeft = (p: Project) => MAX_ITEMS - p.items.length

/** Add media as panels in the layout. */
export function addItems(p: Project, items: MediaItem[]): Project {
  const add = items.slice(0, roomLeft(p))
  const next: Project = {
    ...p,
    items: [...p.items, ...add],
    order: [...p.order, ...add.map((m) => m.id)],
    layoutId: '', // A new count picks the best-fitting layout for it.
  }
  return relayout(withDefaultSound(next))
}

export function colorItem(color: string): MediaItem {
  return { ...ITEM_DEFAULTS, id: newId(), kind: 'color', name: 'Colour', color, width: 1080, height: 1080, duration: 0, hasAudio: false, trimStart: 0, trimEnd: 0, end: 'loop' }
}

/** Add media floating over the layout, centred and staggered so several don't land on top of each other. */
export function addFloating(p: Project, items: MediaItem[]): [Project, string | null] {
  const add = items.slice(0, roomLeft(p))
  const n = p.layers.length
  const layers: MediaLayer[] = add.map((m, i) => ({
    id: newId(),
    type: 'media',
    itemId: m.id,
    x: 0.5 + (((n + i) % 3) - 1) * 0.08,
    y: 0.42 + (((n + i) % 4) * 0.06),
    scale: m.kind === 'color' ? 0.4 : 0.5,
    rotation: 0,
    opacity: 1,
  }))
  const next: Project = { ...p, items: [...p.items, ...add], layers: [...p.layers, ...layers] }
  return [withDefaultSound(next), layers.at(-1)?.id ?? null]
}

/** Move panels out of the layout to float on top (staggered so they don't stack exactly). The layout is cleared. */
export function floatItems(p: Project, ids: string[]): Project {
  if (!ids.length) return p
  const n = p.layers.length
  const layers: MediaLayer[] = ids.map((itemId, i) => ({
    id: `f-${itemId}`,
    type: 'media',
    itemId,
    x: 0.5 + (((n + i) % 3) - 1) * 0.12,
    y: 0.4 + ((n + i) % 4) * 0.08,
    scale: 0.45,
    rotation: 0,
    opacity: 1,
  }))
  return { ...p, order: p.order.filter((o) => !ids.includes(o)), layoutId: '', tree: null, layers: [...p.layers, ...layers] }
}

/** Take a panel out of the layout and float it where it was. */
export function popOut(p: Project, index: number): [Project, string] {
  const id = p.order[index]
  const r = panelFractions(p)[index] ?? [0.25, 0.25, 0.5, 0.5]
  const layer: MediaLayer = { id: newId(), type: 'media', itemId: id, x: r[0] + r[2] / 2, y: r[1] + r[3] / 2, scale: Math.min(0.8, r[2] * 0.9), rotation: 0, opacity: 1 }
  return [relayout({ ...p, order: p.order.filter((o) => o !== id), layoutId: '', layers: [...p.layers, layer] }), layer.id]
}

/** Put a floating item back into the layout as a panel. */
export function dockLayer(p: Project, layerId: string): Project {
  const l = p.layers.find((x) => x.id === layerId)
  if (!l || l.type !== 'media') return p
  return relayout({ ...p, layers: p.layers.filter((x) => x.id !== layerId), order: [...p.order, l.itemId], layoutId: '' })
}

function dropItem(p: Project, id: string): Project {
  const items = p.items.filter((m) => m.id !== id)
  return { ...p, items }
}

export function removeItem(p: Project, id: string): Project {
  return relayout({ ...dropItem(p, id), order: p.order.filter((o) => o !== id), layoutId: '' })
}

export function replaceItem(p: Project, oldId: string, m: MediaItem): Project {
  const old = p.items.find((it) => it.id === oldId)
  if (old?.soundOn && m.hasAudio) m = { ...m, soundOn: true, volume: old.volume }
  return {
    ...p,
    items: p.items.map((it) => (it.id === oldId ? m : it)),
    order: p.order.map((o) => (o === oldId ? m.id : o)),
    layers: p.layers.map((l) => (l.type === 'media' && l.itemId === oldId ? { ...l, itemId: m.id } : l)),
  }
}

export function swapSlots(p: Project, a: number, b: number): Project {
  const order = [...p.order]
  ;[order[a], order[b]] = [order[b], order[a]]
  return { ...p, order }
}

export const updateItem = (p: Project, id: string, patch: Partial<MediaItem>): Project => ({
  ...p,
  items: p.items.map((m) => (m.id === id ? { ...m, ...patch } : m)),
})

export const setAspect = (p: Project, aspect: Aspect): Project => ({ ...p, aspect })
export const setLayout = (p: Project, layoutId: string, tree: Node | null = null): Project => ({ ...p, layoutId, tree })

/**
 * A new text layer. With `at` (a panel's rect as fractions) it lands as a caption near that panel's bottom;
 * otherwise it steps down the canvas so several new texts don't pile up.
 */
export function addText(p: Project, at?: Rect): [Project, string] {
  const n = p.layers.length
  const pos = at ? { x: at[0] + at[2] / 2, y: at[1] + at[3] * 0.82 } : { x: 0.5, y: 0.3 + ((n * 0.12) % 0.48) }
  const t: TextLayer = {
    id: newId(),
    type: 'text',
    text: '',
    ...pos,
    scale: at ? 0.7 : 1,
    rotation: 0,
    color: '#ffffff',
    style: at ? 'pill' : 'plain',
    font: 'sans',
  }
  return [{ ...p, layers: [...p.layers, t] }, t.id]
}

export const updateLayer = (p: Project, id: string, patch: Partial<TextLayer> | Partial<MediaLayer> | Partial<StickerLayer>): Project => ({
  ...p,
  layers: p.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)),
})

/** Remove a layer; a floating item's media goes with it. */
export function removeLayer(p: Project, id: string): Project {
  const l = p.layers.find((x) => x.id === id)
  const next = { ...p, layers: p.layers.filter((x) => x.id !== id) }
  return l?.type === 'media' && !floatingIds(next).includes(l.itemId) ? dropItem(next, l.itemId) : next
}

export function duplicateLayer(p: Project, id: string): [Project, string] {
  const l = p.layers.find((x) => x.id === id)
  if (!l) return [p, id]
  const copy = { ...l, id: newId(), x: Math.min(0.95, l.x + 0.04), y: Math.min(0.95, l.y + 0.04) }
  return [{ ...p, layers: [...p.layers, copy] }, copy.id]
}

export function bringToFront(p: Project, id: string): Project {
  const l = p.layers.find((x) => x.id === id)
  return l ? { ...p, layers: [...p.layers.filter((x) => x.id !== id), l] } : p
}

export const reorderLayers = (p: Project, ids: string[]): Project => ({
  ...p,
  layers: ids.map((id) => p.layers.find((l) => l.id === id)!).filter(Boolean),
})

/** Add a sticker near the middle (staggered), selected. */
export function addSticker(p: Project, s: Pick<StickerLayer, 'kind' | 'value' | 'variant' | 'color'>): [Project, string] {
  const n = p.layers.length
  const l: StickerLayer = {
    id: newId(),
    type: 'sticker',
    ...s,
    x: 0.5 + ((n % 3) - 1) * 0.1,
    y: 0.38 + (n % 4) * 0.07,
    rotation: s.kind === 'tag' ? -0.05 : 0,
    scale: 1,
    anim: s.kind === 'emoji' || s.kind === 'icon' ? 'pop' : 'none',
  }
  return [{ ...p, layers: [...p.layers, l] }, l.id]
}
