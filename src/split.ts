// Panels as a tree of cuts, like a comic page: each cut is a line across its region at a position, with an
// optional tilt, so panels can be even (grids, stacks) or slanted (comic and manga pages). Every cut is a divider
// you can drag; its ends can be dragged to tilt it. Regions are convex polygons, so insetting them for the gutters
// and rounding their corners stays simple.

export type Pt = [number, number]
export type Poly = Pt[]
export interface Leaf {
  slot: number
}
export interface Cut {
  /** 'x' cuts left/right (a mostly vertical line), 'y' cuts top/bottom. */
  axis: 'x' | 'y'
  /** Where the line crosses the middle of the canvas, 0..1 along the axis. */
  at: number
  /** Half the line's lean across the canvas (0 = straight). */
  tilt: number
  a: Node
  b: Node
}
export type Node = Leaf | Cut

export const isLeaf = (n: Node): n is Leaf => 'slot' in n

const E = 1e-6

/** The cut's line as two points on the canvas edges. */
export function lineOf(c: Pick<Cut, 'axis' | 'at' | 'tilt'>): [Pt, Pt] {
  return c.axis === 'x'
    ? [
        [c.at - c.tilt, 0],
        [c.at + c.tilt, 1],
      ]
    : [
        [0, c.at - c.tilt],
        [1, c.at + c.tilt],
      ]
}

const cross = (a: Pt, b: Pt, p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])

/** Keep the part of a convex polygon on one side of the line a→b (sign +1 or -1). */
function clip(poly: Poly, a: Pt, b: Pt, sign: number): Poly {
  const out: Poly = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const sp = cross(a, b, p) * sign
    const sq = cross(a, b, q) * sign
    if (sp >= -E) out.push(p)
    if ((sp > E && sq < -E) || (sp < -E && sq > E)) {
      const t = sp / (sp - sq)
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t])
    }
  }
  return out
}

/** The two halves of a region. 'a' is left (x) or top (y). */
export function halves(c: Cut, region: Poly): [Poly, Poly] {
  const [p, q] = lineOf(c)
  return c.axis === 'x' ? [clip(region, p, q, 1), clip(region, p, q, -1)] : [clip(region, p, q, -1), clip(region, p, q, 1)]
}

export const CANVAS: Poly = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
]

/** Each slot's polygon (canvas fractions), indexed by slot. */
export function treePolys(n: Node, region: Poly = CANVAS, out: Poly[] = []): Poly[] {
  if (isLeaf(n)) {
    out[n.slot] = region
    return out
  }
  const [a, b] = halves(n, region)
  treePolys(n.a, a, out)
  treePolys(n.b, b, out)
  return out
}

export function bbox(poly: Poly): [number, number, number, number] {
  const xs = poly.map((p) => p[0])
  const ys = poly.map((p) => p[1])
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y]
}

export function area(poly: Poly) {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    s += p[0] * q[1] - q[0] * p[1]
  }
  return Math.abs(s) / 2
}

export function pointIn(poly: Poly, pt: Pt) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Shrink a convex polygon (in pixels) for the gutters: `edge` px along the canvas border, `inner` px elsewhere. */
export function inset(poly: Poly, W: number, H: number, inner: number, edge: number): Poly {
  const pts = poly.filter((p, i) => {
    const q = poly[(i + 1) % poly.length]
    return Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.5
  })
  if (pts.length < 3 || (inner <= 0 && edge <= 0)) return pts
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const onBorder = (p: Pt, q: Pt) =>
    (Math.abs(p[0]) < 1 && Math.abs(q[0]) < 1) ||
    (Math.abs(p[0] - W) < 1 && Math.abs(q[0] - W) < 1) ||
    (Math.abs(p[1]) < 1 && Math.abs(q[1]) < 1) ||
    (Math.abs(p[1] - H) < 1 && Math.abs(q[1] - H) < 1)
  // Each edge moved inward along its normal.
  const lines = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length]
    const dx = q[0] - p[0]
    const dy = q[1] - p[1]
    const len = Math.hypot(dx, dy)
    let nx = -dy / len
    let ny = dx / len
    if (nx * (cx - p[0]) + ny * (cy - p[1]) < 0) {
      nx = -nx
      ny = -ny
    }
    const d = onBorder(p, q) ? edge : inner
    return { p: [p[0] + nx * d, p[1] + ny * d] as Pt, d: [dx, dy] as Pt }
  })
  return lines.map((l, i) => {
    const m = lines[(i - 1 + lines.length) % lines.length]
    const den = m.d[0] * l.d[1] - m.d[1] * l.d[0]
    if (Math.abs(den) < 1e-9) return l.p
    const t = ((l.p[0] - m.p[0]) * l.d[1] - (l.p[1] - m.p[1]) * l.d[0]) / den
    return [m.p[0] + m.d[0] * t, m.p[1] + m.d[1] * t] as Pt
  })
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | Path2D

/** A polygon path with rounded corners. */
export function polyPath(ctx: Ctx, pts: Poly, r: number) {
  const n = pts.length
  if (n < 3) return
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const start = mid(pts[n - 1], pts[0])
  ctx.moveTo(start[0], start[1])
  for (let i = 0; i < n; i++) {
    const p = pts[i]
    const prev = pts[(i - 1 + n) % n]
    const next = pts[(i + 1) % n]
    const lim = Math.min(Math.hypot(p[0] - prev[0], p[1] - prev[1]), Math.hypot(next[0] - p[0], next[1] - p[1])) / 2
    const m = mid(p, next)
    ctx.arcTo(p[0], p[1], m[0], m[1], Math.max(0, Math.min(r, lim)))
  }
  ctx.closePath()
}

// ---- building trees ----

/** Turn a list of non-overlapping rects into cuts, if they tile the canvas guillotine-style. */
export function rectsToTree(rects: [number, number, number, number][]): Node | null {
  const build = (idx: number[]): Node | null => {
    if (idx.length === 1) return { slot: idx[0] }
    for (const axis of ['x', 'y'] as const) {
      const k = axis === 'x' ? 0 : 1
      const ends = [...new Set(idx.map((i) => Math.round((rects[i][k] + rects[i][k + 2]) * 1e4) / 1e4))]
      for (const pos of ends) {
        const a = idx.filter((i) => rects[i][k] + rects[i][k + 2] <= pos + 1e-3)
        const b = idx.filter((i) => rects[i][k] >= pos - 1e-3)
        if (a.length && b.length && a.length + b.length === idx.length) {
          const na = build(a)
          const nb = build(b)
          if (na && nb) return { axis, at: pos, tilt: 0, a: na, b: nb }
        }
      }
    }
    return null
  }
  return build(rects.map((_, i) => i))
}

// ---- editing ----

export type Path = string // 'a' / 'b' steps from the root

export function nodeAt(n: Node, path: Path): Node {
  return path ? nodeAt((n as Cut)[path[0] as 'a' | 'b'], path.slice(1)) : n
}

export function setAt(n: Node, path: Path, patch: Partial<Cut>): Node {
  if (!path) return { ...(n as Cut), ...patch }
  const c = n as Cut
  const k = path[0] as 'a' | 'b'
  return { ...c, [k]: setAt(c[k], path.slice(1), patch) }
}

export interface Divider {
  path: Path
  cut: Cut
  /** The visible segment of the cut inside its region (canvas fractions). */
  ends: [Pt, Pt]
  /** Slots on either side, for showing a selected panel's own dividers. */
  slots: number[]
}

const slotsOf = (n: Node): number[] => (isLeaf(n) ? [n.slot] : [...slotsOf(n.a), ...slotsOf(n.b)])

/** Every divider with its segment. */
export function dividers(root: Node): Divider[] {
  const out: Divider[] = []
  const walk = (n: Node, region: Poly, path: Path) => {
    if (isLeaf(n)) return
    const [p, q] = lineOf(n)
    // The segment: where the line crosses the region's edges.
    const hits: Pt[] = []
    for (let i = 0; i < region.length; i++) {
      const s = region[i]
      const t = region[(i + 1) % region.length]
      const cs = cross(p, q, s)
      const ct = cross(p, q, t)
      if (Math.abs(cs) < E) hits.push(s)
      else if (cs * ct < 0) {
        const u = cs / (cs - ct)
        hits.push([s[0] + (t[0] - s[0]) * u, s[1] + (t[1] - s[1]) * u])
      }
    }
    if (hits.length >= 2) {
      const k = n.axis === 'x' ? 1 : 0
      hits.sort((m, o) => m[k] - o[k])
      out.push({ path, cut: n, ends: [hits[0], hits[hits.length - 1]], slots: slotsOf(n) })
    }
    const [a, b] = halves(n, region)
    walk(n.a, a, path + 'a')
    walk(n.b, b, path + 'b')
  }
  walk(root, CANVAS, '')
  return out
}

/** Every panel keeps at least this much of the canvas (as a fraction of its area). */
const MIN_AREA = 0.006

const valid = (root: Node) => {
  const polys = treePolys(root)
  return polys.every((p) => p && p.length >= 3 && area(p) >= MIN_AREA)
}

/** Slide a divider so it passes through `pt`, keeping its tilt. Returns the old tree if a panel would vanish. */
export function moveDivider(root: Node, path: Path, pt: Pt): Node {
  const c = nodeAt(root, path) as Cut
  const at = c.axis === 'x' ? pt[0] - c.tilt * (2 * pt[1] - 1) : pt[1] - c.tilt * (2 * pt[0] - 1)
  const next = setAt(root, path, { at: Math.max(0.02, Math.min(0.98, at)) })
  return valid(next) ? next : root
}

/** Swing a divider about its other end so this end follows `pt`. */
export function tiltDivider(root: Node, path: Path, fixed: Pt, pt: Pt): Node {
  const c = nodeAt(root, path) as Cut
  const [i, j] = c.axis === 'x' ? [1, 0] : [0, 1] // param along i, value along j
  const span = pt[i] - fixed[i]
  if (Math.abs(span) < 0.02) return root
  const slope = (pt[j] - fixed[j]) / span
  const v0 = fixed[j] - slope * fixed[i]
  const v1 = v0 + slope
  const tilt = Math.max(-0.35, Math.min(0.35, (v1 - v0) / 2))
  const next = setAt(root, path, { at: (v0 + v1) / 2, tilt })
  return valid(next) ? next : root
}

/** Straighten a divider (double tap). */
export const straighten = (root: Node, path: Path) => setAt(root, path, { tilt: 0 })
