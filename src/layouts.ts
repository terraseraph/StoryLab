// Collage layouts. Each rect is [x, y, w, h] as fractions of the canvas; later rects draw on top (picture-in-picture).
// Layouts that tile the canvas also have a tree of cuts (split.ts), which is what the dividers edit; comic and
// manga layouts are defined directly as cuts with a tilt.
import { bbox, rectsToTree, treePolys, type Node } from './split'

export type Rect = [number, number, number, number]
export interface Layout {
  id: string
  name: string
  /** Each panel's bounding box (the panel itself is the tree's polygon when there is a tree). */
  rects: Rect[]
  tree?: Node
  /** Slanted comic-style panels: shown, but not auto-suggested. */
  funky?: boolean
}

const grid = (cols: number, rows: number): Rect[] => {
  const out: Rect[] = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push([c / cols, r / rows, 1 / cols, 1 / rows])
  return out
}
const row = (y: number, h: number, n: number, x = 0, w = 1): Rect[] =>
  Array.from({ length: n }, (_, i) => [x + (i * w) / n, y, w / n, h] as Rect)
const col = (x: number, w: number, n: number, y = 0, h = 1): Rect[] =>
  Array.from({ length: n }, (_, i) => [x, y + (i * h) / n, w, h / n] as Rect)

const ALL: Layout[] = [
  { id: 'full', name: 'Full', rects: [[0, 0, 1, 1]] },

  { id: 'stack2', name: 'Stacked', rects: grid(1, 2) },
  { id: 'side2', name: 'Side by side', rects: grid(2, 1) },
  { id: 'pip2', name: 'Picture in picture', rects: [[0, 0, 1, 1], [0.56, 0.62, 0.38, 0.3]] },
  { id: 'big2', name: 'Big top', rects: [[0, 0, 1, 0.66], [0, 0.66, 1, 0.34]] },

  { id: 'stack3', name: 'Stacked', rects: grid(1, 3) },
  { id: 'cols3', name: 'Columns', rects: grid(3, 1) },
  { id: 'top1-2', name: 'Big top', rects: [[0, 0, 1, 0.6], ...row(0.6, 0.4, 2)] },
  { id: 'left1-2', name: 'Big left', rects: [[0, 0, 0.6, 1], ...col(0.6, 0.4, 2)] },
  { id: 'bottom1-2', name: 'Big bottom', rects: [...row(0, 0.4, 2), [0, 0.4, 1, 0.6]] },

  { id: 'grid2x2', name: 'Grid', rects: grid(2, 2) },
  { id: 'stack4', name: 'Stacked', rects: grid(1, 4) },
  { id: 'top1-3', name: 'Big top', rects: [[0, 0, 1, 0.6], ...row(0.6, 0.4, 3)] },
  { id: 'left1-3', name: 'Big left', rects: [[0, 0, 0.62, 1], ...col(0.62, 0.38, 3)] },
  { id: 'pip4', name: 'Reaction', rects: [[0, 0, 1, 1], ...row(0.74, 0.2, 3, 0.04, 0.92)] },

  { id: 'top1-4', name: 'Big top', rects: [[0, 0, 1, 0.5], ...grid(2, 2).map(([x, y, w, h]) => [x, 0.5 + y * 0.5, w, h * 0.5] as Rect)] },
  { id: '2-3', name: 'Two over three', rects: [...row(0, 0.5, 2), ...row(0.5, 0.5, 3)] },
  { id: 'stack5', name: 'Stacked', rects: grid(1, 5) },

  { id: 'grid2x3', name: 'Grid', rects: grid(2, 3) },
  { id: 'grid3x2', name: 'Wide grid', rects: grid(3, 2) },
  { id: 'top1-5', name: 'Big top', rects: [[0, 0, 1, 0.5], ...row(0.5, 0.25, 2), ...row(0.75, 0.25, 3)] },

  { id: 'top1-6', name: 'Big top', rects: [[0, 0, 1, 0.4], ...grid(3, 2).map(([x, y, w, h]) => [x, 0.4 + y * 0.6, w, h * 0.6] as Rect)] },
  { id: '2-3-2', name: 'Brick', rects: [...row(0, 1 / 3, 2), ...row(1 / 3, 1 / 3, 3), ...row(2 / 3, 1 / 3, 2)] },

  { id: 'grid2x4', name: 'Grid', rects: grid(2, 4) },
  { id: 'top2-6', name: 'Two over six', rects: [...row(0, 0.4, 2), ...grid(3, 2).map(([x, y, w, h]) => [x, 0.4 + y * 0.6, w, h * 0.6] as Rect)] },

  { id: 'grid3x3', name: 'Grid', rects: grid(3, 3) },
  { id: 'centre3x3', name: 'Featured centre', rects: [[1 / 3, 1 / 3, 1 / 3, 1 / 3], ...grid(3, 3).filter((_, i) => i !== 4)] },
  ...comics(),
  ...bigGrids(),
]

/** 10–16 items: even rows (3 across, 4 across) and a 'big top' over a grid. */
function bigGrids(): Layout[] {
  const rowsOf = (n: number, across: number): Rect[] => {
    const rows = Math.ceil(n / across)
    const base = Math.floor(n / rows)
    const extra = n % rows
    const out: Rect[] = []
    for (let r = 0; r < rows; r++) out.push(...row(r / rows, 1 / rows, base + (r < extra ? 1 : 0)))
    return out
  }
  const out: Layout[] = []
  for (let n = 10; n <= 16; n++) {
    out.push({ id: `grid3-${n}`, name: 'Grid', rects: rowsOf(n, 3) })
    out.push({ id: `grid4-${n}`, name: 'Wide grid', rects: rowsOf(n, 4) })
    const rest = rowsOf(n - 1, 4).map(([x, y, w, h]) => [x, 0.34 + y * 0.66, w, h * 0.66] as Rect)
    out.push({ id: `top1-${n - 1}`, name: 'Big top', rects: [[0, 0, 1, 0.34], ...rest] })
  }
  return out
}

/** Comic and manga pages: slanted cuts. Slots are numbered in reading order. */
function comics(): Layout[] {
  let n = 0
  const L = (): Node => ({ slot: n++ })
  const X = (at: number, tilt: number, a: () => Node, b: () => Node): Node => {
    const na = a()
    return { axis: 'x', at, tilt, a: na, b: b() }
  }
  const Y = (at: number, tilt: number, a: () => Node, b: () => Node): Node => {
    const na = a()
    return { axis: 'y', at, tilt, a: na, b: b() }
  }
  const def = (id: string, name: string, make: () => Node): Layout => {
    n = 0
    const tree = make()
    return { id, name, tree, funky: true, rects: treePolys(tree).map(bbox) }
  }
  return [
    def('slash2', 'Slash', () => Y(0.5, 0.09, L, L)),
    def('lean2', 'Lean', () => X(0.5, 0.13, L, L)),
    def('comic3', 'Comic', () => Y(0.4, 0.05, L, () => X(0.5, 0.11, L, L))),
    def('manga3', 'Manga', () => X(0.6, -0.09, L, () => Y(0.5, 0.07, L, L))),
    def('action3', 'Action', () => Y(0.33, -0.06, L, () => Y(0.68, 0.08, L, L))),
    def('comic4', 'Comic', () => Y(0.3, 0.04, L, () => Y(0.66, -0.05, L, () => X(0.45, 0.12, L, L)))),
    def('manga4', 'Manga', () => Y(0.5, -0.06, () => X(0.4, 0.1, L, L), () => X(0.62, -0.1, L, L))),
    def('action4', 'Action', () => X(0.55, 0.08, () => Y(0.45, 0.1, L, L), () => Y(0.55, -0.1, L, L))),
    def('comic5', 'Comic', () => Y(0.34, 0.05, () => X(0.55, 0.1, L, L), () => Y(0.68, -0.04, L, () => X(0.4, -0.1, L, L)))),
    def('manga5', 'Manga', () => X(0.62, -0.08, () => Y(0.5, 0.08, L, L), () => Y(0.33, 0.06, L, () => Y(0.66, -0.06, L, L)))),
    def('comic6', 'Comic', () => Y(0.33, 0.04, () => X(0.5, 0.1, L, L), () => Y(0.66, -0.04, () => X(0.4, -0.1, L, L), () => X(0.6, 0.1, L, L)))),
    def('manga6', 'Manga', () => Y(0.5, 0.05, () => X(0.38, 0.08, L, () => Y(0.25, -0.05, L, L)), () => X(0.6, -0.08, () => Y(0.75, 0.06, L, L), L))),
  ]
}

export const layoutsFor = (n: number) => ALL.filter((l) => l.rects.length === n)
export const layoutById = (id: string) => ALL.find((l) => l.id === id)

const trees = new Map<string, Node | null>()
/** The layout as cuts (its dividers), or null for overlapping layouts such as picture-in-picture. */
export function layoutTree(l: Layout): Node | null {
  if (l.tree) return l.tree
  if (!trees.has(l.id)) trees.set(l.id, rectsToTree(l.rects))
  return trees.get(l.id)!
}

/**
 * The layout whose slot shapes best fit the media in order (portrait clips to tall slots, landscape to wide ones),
 * on a canvas of the given aspect ratio.
 */
export function bestLayout(mediaAspects: number[], canvasAspect: number): Layout {
  const options = layoutsFor(mediaAspects.length)
  let best = options[0]
  let bestScore = Infinity
  options.forEach((l, i) => {
    // Prefer earlier (simpler) layouts on a near tie, and plain panels over overlapping ones unless clearly better.
    let score = i * 0.05 + (l.id.startsWith('pip') ? 0.6 : 0) + (l.funky ? 0.9 : 0)
    l.rects.forEach(([, , w, h], k) => {
      score += Math.abs(Math.log(((w / h) * canvasAspect) / mediaAspects[k]))
    })
    if (score < bestScore) {
      bestScore = score
      best = l
    }
  })
  return best
}

/** Slot rect in canvas pixels. `gap` separates slots and the canvas edge. */
export function slotRect(r: Rect, W: number, H: number, gap: number): [number, number, number, number] {
  const [x, y, w, h] = r
  const e = 1e-6
  const l = x <= e ? gap : gap / 2
  const t = y <= e ? gap : gap / 2
  const rr = x + w >= 1 - e ? gap : gap / 2
  const b = y + h >= 1 - e ? gap : gap / 2
  return [x * W + l, y * H + t, Math.max(1, w * W - l - rr), Math.max(1, h * H - t - b)]
}
