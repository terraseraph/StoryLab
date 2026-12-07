// One drawing function for both the live preview and the export, so what you see is what you get.
import { layoutById, layoutTree, slotRect, type Rect } from './layouts'
import { bbox, inset, isLeaf, polyPath, treePolys, type Node, type Poly } from './split'
import { isGradient, turned, type Layer, type MediaItem, type MediaLayer, type Project, type TextLayer } from './model'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface Frame {
  source: CanvasImageSource
  width: number
  height: number
}

const leaves = (n: Node): number => (isLeaf(n) ? 1 : leaves(n.a) + leaves(n.b))

/** The panels' dividers: yours if you've moved any, else the layout's. Null for overlapping layouts. */
export function panelTree(p: Project): Node | null {
  const layout = layoutById(p.layoutId)
  if (!layout || layout.rects.length !== p.order.length) return null
  if (p.tree && leaves(p.tree) === p.order.length) return p.tree
  return layoutTree(layout)
}

const rectPoly = ([x, y, w, h]: number[]): Poly => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
]

/** Each panel's shape as canvas fractions. */
export function panelPolys(p: Project): Poly[] {
  const layout = layoutById(p.layoutId)
  if (!layout || layout.rects.length !== p.order.length) return []
  const tree = panelTree(p)
  return tree ? treePolys(tree) : layout.rects.map(rectPoly)
}

/** Each panel's bounding box as canvas fractions. */
export const panelFractions = (p: Project): Rect[] => panelPolys(p).map(bbox)

/** Each panel's shape in canvas pixels, inset for the gaps between panels and around the edge. */
export function slotPolys(p: Project, W: number, H: number): Poly[] {
  const g = p.gap * (W / 1080)
  if (!panelTree(p)) {
    // Overlapping layouts (picture-in-picture): rect insets as before.
    const layout = layoutById(p.layoutId)
    return layout && layout.rects.length === p.order.length ? layout.rects.map((r) => rectPoly(slotRect(r, W, H, g))) : []
  }
  return panelPolys(p).map((poly) => inset(poly.map(([x, y]) => [x * W, y * H]), W, H, g / 2, g))
}

/** Slot bounding boxes in canvas pixels, in draw order. */
export function slotRects(p: Project, W: number, H: number) {
  return slotPolys(p, W, H).map(bbox)
}

type Placeable = Pick<MediaItem, 'zoom' | 'panX' | 'panY' | 'fit' | 'rotate'>

/**
 * Where a media item lands inside its slot: fill (cover) or fit (contain), then zoom and pan. `fw`/`fh` are the
 * frame's size before the item's own rotation; the returned box is in turned (on-screen) orientation.
 */
export function placeMedia(m: Placeable, fw: number, fh: number, rect: number[]) {
  const [rx, ry, rw, rh] = rect
  const q = m.rotate === 90 || m.rotate === 270
  const tw = q ? fh : fw
  const th = q ? fw : fh
  const base = m.fit === 'contain' ? Math.min(rw / tw, rh / th) : Math.max(rw / tw, rh / th)
  const s = base * m.zoom
  const dw = tw * s
  const dh = th * s
  const ox = dw - rw
  const oy = dh - rh
  return { dx: rx - (ox * (m.panX + 1)) / 2, dy: ry - (oy * (m.panY + 1)) / 2, dw, dh, ox, oy }
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (r <= 0) ctx.rect(x, y, w, h)
  else ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
}

/** A fill style for '#rrggbb' or 'linear(#a,#b)' (diagonal across the given box). */
export function paint(ctx: Ctx, fill: string, x: number, y: number, w: number, h: number): string | CanvasGradient {
  if (!isGradient(fill)) return fill
  const [a, b] = fill.slice(7, -1).split(',')
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  g.addColorStop(0, a)
  g.addColorStop(1, b)
  return g
}

/** CSS for the same fill, for swatches. */
export const cssFill = (fill: string) => (isGradient(fill) ? `linear-gradient(135deg, ${fill.slice(7, -1)})` : fill)

export const FONTS: Record<TextLayer['font'], string> = {
  sans: '800 {s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  serif: 'italic 600 {s}px Georgia, "Times New Roman", serif',
  mono: '700 {s}px ui-monospace, Menlo, Consolas, monospace',
  round: '700 {s}px "Arial Rounded MT Bold", "Nunito", "Trebuchet MS", sans-serif',
}

/** Text box half-size in canvas pixels before rotation; used for hit-testing. */
export function textBox(ctx: Ctx, t: TextLayer, W: number) {
  const size = 72 * t.scale * (W / 1080)
  ctx.font = FONTS[t.font].replace('{s}', String(size))
  const lines = t.text.split('\n')
  const lh = size * 1.2
  const w = Math.max(...lines.map((l) => ctx.measureText(l).width), size * 0.5)
  const pad = t.style === 'pill' ? size * 0.4 : size * 0.15
  return { size, lines, lh, hw: w / 2 + pad, hh: (lines.length * lh) / 2 + pad * 0.6 }
}

/** Half-size of a floating media layer in canvas pixels, before rotation. */
export function mediaBox(l: MediaLayer, m: MediaItem | undefined, W: number) {
  const { w, h } = m ? turned(m) : { w: 1, h: 1 }
  const hw = (l.scale * W) / 2
  return { hw, hh: (hw * h) / w }
}

/** Half-size of any layer, before rotation. */
export function layerBox(ctx: Ctx, l: Layer, p: Project, W: number) {
  return l.type === 'text' ? textBox(ctx, l, W) : mediaBox(l, p.items.find((m) => m.id === l.itemId), W)
}

function drawText(ctx: Ctx, t: TextLayer, W: number, H: number) {
  const { size, lines, lh, hw, hh } = textBox(ctx, t, W)
  ctx.save()
  ctx.translate(t.x * W, t.y * H)
  ctx.rotate(t.rotation)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (t.style === 'pill') {
    ctx.fillStyle = t.color
    roundRect(ctx, -hw, -hh, hw * 2, hh * 2, size * 0.45)
    ctx.fill()
  }
  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * lh
    if (t.style === 'outline') {
      ctx.lineJoin = 'round'
      ctx.lineWidth = size * 0.16
      ctx.strokeStyle = isLight(t.color) ? '#000' : '#fff'
      ctx.strokeText(line, 0, y)
    }
    ctx.fillStyle = t.style === 'pill' ? (isLight(t.color) ? '#111' : '#fff') : t.color
    ctx.fillText(line, 0, y)
  })
  ctx.restore()
}

function isLight(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 160
}

/** Draw a frame into a box, honouring the item's own quarter turns and flip. */
function drawFrame(ctx: Ctx, m: MediaItem, f: Frame, dx: number, dy: number, dw: number, dh: number) {
  ctx.imageSmoothingQuality = 'high'
  if (!m.rotate && !m.flip) {
    ctx.drawImage(f.source, dx, dy, dw, dh)
    return
  }
  const q = m.rotate === 90 || m.rotate === 270
  ctx.save()
  ctx.translate(dx + dw / 2, dy + dh / 2)
  ctx.rotate((m.rotate * Math.PI) / 180)
  if (m.flip) ctx.scale(q ? 1 : -1, q ? -1 : 1)
  const w = q ? dh : dw
  const h = q ? dw : dh
  ctx.drawImage(f.source, -w / 2, -h / 2, w, h)
  ctx.restore()
}

function drawMediaLayer(ctx: Ctx, l: MediaLayer, p: Project, W: number, H: number, frames: Map<string, Frame>) {
  const m = p.items.find((it) => it.id === l.itemId)
  if (!m) return
  const { hw, hh } = mediaBox(l, m, W)
  ctx.save()
  ctx.globalAlpha = l.opacity
  ctx.translate(l.x * W, l.y * H)
  ctx.rotate(l.rotation)
  if (m.kind === 'color') {
    ctx.fillStyle = paint(ctx, m.color ?? '#fff', -hw, -hh, hw * 2, hh * 2)
    ctx.fillRect(-hw, -hh, hw * 2, hh * 2)
  } else {
    const f = frames.get(m.id)
    if (f) drawFrame(ctx, m, f, -hw, -hh, hw * 2, hh * 2)
  }
  ctx.restore()
}

export function drawStory(ctx: Ctx, p: Project, W: number, H: number, frames: Map<string, Frame>) {
  ctx.save()
  ctx.fillStyle = paint(ctx, p.background, 0, 0, W, H)
  ctx.fillRect(0, 0, W, H)
  const radius = p.radius * (W / 1080)
  slotPolys(p, W, H).forEach((poly, i) => {
    const rect = bbox(poly)
    const m = p.items.find((it) => it.id === p.order[i])
    ctx.save()
    ctx.beginPath()
    polyPath(ctx, poly, radius)
    ctx.clip()
    const f = m && frames.get(m.id)
    if (m?.kind === 'color') {
      ctx.fillStyle = paint(ctx, m.color ?? '#fff', rect[0], rect[1], rect[2], rect[3])
      ctx.fillRect(rect[0], rect[1], rect[2], rect[3])
    } else if (m && f) {
      const { dx, dy, dw, dh } = placeMedia(m, f.width, f.height, rect)
      drawFrame(ctx, m, f, dx, dy, dw, dh)
    } else {
      ctx.fillStyle = '#1c1c22'
      ctx.fillRect(rect[0], rect[1], rect[2], rect[3])
    }
    if (p.border > 0) {
      // A stroke twice as wide, clipped to the panel, leaves exactly `border` inside it.
      ctx.lineWidth = p.border * (W / 1080) * 2
      ctx.strokeStyle = p.borderColor
      ctx.lineJoin = 'round'
      ctx.stroke()
    }
    ctx.restore()
  })
  for (const l of p.layers) {
    if (l.hidden) continue
    if (l.type === 'text') drawText(ctx, l, W, H)
    else drawMediaLayer(ctx, l, p, W, H, frames)
  }
  ctx.restore()
}
