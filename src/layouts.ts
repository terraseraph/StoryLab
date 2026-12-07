// Collage layouts. Each rect is [x, y, w, h] as fractions of the canvas; later rects draw on top (picture-in-picture).

export type Rect = [number, number, number, number]
export interface Layout {
  id: string
  name: string
  rects: Rect[]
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
]

export const layoutsFor = (n: number) => ALL.filter((l) => l.rects.length === n)
export const layoutById = (id: string) => ALL.find((l) => l.id === id)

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
    let score = i * 0.05 + (l.id.startsWith('pip') ? 0.6 : 0)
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

/** A shared edge between panels that can be dragged to resize both sides. */
export interface Gutter {
  axis: 'x' | 'y'
  /** Position along the axis, 0..1. */
  pos: number
  /** Panels whose right (or bottom) edge is this line. */
  before: number[]
  /** Panels whose left (or top) edge is this line. */
  after: number[]
  /** Extent along the other axis, for drawing the handle. */
  from: number
  to: number
}

const E = 0.002
const MIN = 0.08

/** Interior edges shared by panels on both sides. Overlapping layouts (picture-in-picture) have none. */
export function gutters(rects: Rect[]): Gutter[] {
  const out: Gutter[] = []
  for (const axis of ['x', 'y'] as const) {
    const a = axis === 'x' ? 0 : 1
    const positions = new Set<number>()
    rects.forEach((r) => {
      const end = r[a] + r[a + 2]
      if (end < 1 - E) positions.add(Math.round(end * 1e4) / 1e4)
    })
    for (const pos of positions) {
      const before: number[] = []
      const after: number[] = []
      rects.forEach((r, i) => {
        if (Math.abs(r[a] + r[a + 2] - pos) < E) before.push(i)
        if (Math.abs(r[a] - pos) < E) after.push(i)
      })
      if (!before.length || !after.length) continue
      const b = 1 - a
      const all = [...before, ...after].map((i) => rects[i])
      out.push({ axis, pos, before, after, from: Math.min(...all.map((r) => r[b])), to: Math.max(...all.map((r) => r[b] + r[b + 2])) })
    }
  }
  return out
}

/** Move a gutter to `pos`, resizing the panels on both sides (each keeps at least MIN of the canvas). */
export function moveGutter(rects: Rect[], g: Gutter, pos: number): Rect[] {
  const a = g.axis === 'x' ? 0 : 1
  const lo = Math.max(...g.before.map((i) => rects[i][a] + MIN))
  const hi = Math.min(...g.after.map((i) => rects[i][a] + rects[i][a + 2] - MIN))
  const p = Math.max(lo, Math.min(hi, pos))
  return rects.map((r, i) => {
    const n = [...r] as Rect
    if (g.before.includes(i)) n[a + 2] = p - r[a]
    if (g.after.includes(i)) {
      n[a + 2] = r[a] + r[a + 2] - p
      n[a] = p
    }
    return n
  })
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
