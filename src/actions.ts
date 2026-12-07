// Pure edits on the project document. Each returns a new project, so undo is a list of snapshots.
import { bestLayout, layoutById } from './layouts'
import { ASPECTS, MAX_ITEMS, newId, type Aspect, type MediaItem, type Project, type TextLayer } from './model'

const canvasAspect = (p: Project) => ASPECTS[p.aspect][0] / ASPECTS[p.aspect][1]

function relayout(p: Project): Project {
  const layout = layoutById(p.layoutId)
  if (layout && layout.rects.length === p.order.length) return p
  if (!p.order.length) return { ...p, layoutId: '' }
  const aspects = p.order.map((id) => {
    const m = p.items.find((it) => it.id === id)!
    return m.width / m.height
  })
  return { ...p, layoutId: bestLayout(aspects, canvasAspect(p)).id }
}

export function addItems(p: Project, items: MediaItem[]): Project {
  const room = MAX_ITEMS - p.items.length
  const add = items.slice(0, room)
  const next: Project = {
    ...p,
    items: [...p.items, ...add],
    order: [...p.order, ...add.map((m) => m.id)],
    layoutId: '', // A new count picks the best-fitting layout for it.
  }
  // The first clip with sound becomes the story's sound, as in the camera roll.
  if (!next.audioFrom) next.audioFrom = next.items.find((m) => m.hasAudio)?.id ?? null
  return relayout(next)
}

export function removeItem(p: Project, id: string): Project {
  const items = p.items.filter((m) => m.id !== id)
  return relayout({
    ...p,
    items,
    order: p.order.filter((o) => o !== id),
    layoutId: '',
    audioFrom: p.audioFrom === id ? (items.find((m) => m.hasAudio)?.id ?? null) : p.audioFrom,
  })
}

export function replaceItem(p: Project, oldId: string, m: MediaItem): Project {
  return {
    ...p,
    items: p.items.map((it) => (it.id === oldId ? m : it)),
    order: p.order.map((o) => (o === oldId ? m.id : o)),
    audioFrom: p.audioFrom === oldId ? (m.hasAudio ? m.id : null) : p.audioFrom,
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

/**
 * A new text layer. With `at` (a panel's rect as fractions) it lands as a caption near that panel's bottom;
 * otherwise it steps down the canvas so several new texts don't pile up.
 */
export function addText(p: Project, at?: [number, number, number, number]): [Project, string] {
  const n = p.texts.length
  const pos = at ? { x: at[0] + at[2] / 2, y: at[1] + at[3] * 0.82 } : { x: 0.5, y: 0.3 + ((n * 0.12) % 0.48) }
  const t: TextLayer = {
    id: newId(),
    text: '',
    ...pos,
    scale: at ? 0.7 : 1,
    rotation: 0,
    color: '#ffffff',
    style: at ? 'pill' : 'plain',
    font: 'sans',
  }
  return [{ ...p, texts: [...p.texts, t] }, t.id]
}

export const updateText = (p: Project, id: string, patch: Partial<TextLayer>): Project => ({
  ...p,
  texts: p.texts.map((t) => (t.id === id ? { ...t, ...patch } : t)),
})

export const removeText = (p: Project, id: string): Project => ({ ...p, texts: p.texts.filter((t) => t.id !== id) })

export function bringTextForward(p: Project, id: string): Project {
  const t = p.texts.find((x) => x.id === id)
  return t ? { ...p, texts: [...p.texts.filter((x) => x.id !== id), t] } : p
}
