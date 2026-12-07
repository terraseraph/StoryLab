// One drawing function for both the live preview and the export, so what you see is what you get.
import { layoutById, slotRect } from './layouts'
import type { MediaItem, Project, TextLayer } from './model'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export interface Frame {
  source: CanvasImageSource
  width: number
  height: number
}

/** Slot rects in canvas pixels for the current layout, in draw order. */
export function slotRects(p: Project, W: number, H: number) {
  const layout = layoutById(p.layoutId)
  if (!layout) return []
  const k = W / 1080
  return layout.rects.slice(0, p.order.length).map((r) => slotRect(r, W, H, p.gap * k))
}

/** Where a media item lands inside its slot (cover fit, then zoom and pan). */
export function placeMedia(m: Pick<MediaItem, 'zoom' | 'panX' | 'panY'>, fw: number, fh: number, rect: number[]) {
  const [rx, ry, rw, rh] = rect
  const s = Math.max(rw / fw, rh / fh) * m.zoom
  const dw = fw * s
  const dh = fh * s
  const ox = dw - rw
  const oy = dh - rh
  return { dx: rx - (ox * (m.panX + 1)) / 2, dy: ry - (oy * (m.panY + 1)) / 2, dw, dh, ox, oy }
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  if (r <= 0) ctx.rect(x, y, w, h)
  else ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
}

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

export function drawStory(ctx: Ctx, p: Project, W: number, H: number, frames: Map<string, Frame>) {
  ctx.save()
  ctx.fillStyle = p.background
  ctx.fillRect(0, 0, W, H)
  const radius = p.radius * (W / 1080)
  slotRects(p, W, H).forEach((rect, i) => {
    const m = p.items.find((it) => it.id === p.order[i])
    const f = m && frames.get(m.id)
    ctx.save()
    roundRect(ctx, rect[0], rect[1], rect[2], rect[3], radius)
    ctx.clip()
    if (m && f) {
      const { dx, dy, dw, dh } = placeMedia(m, f.width, f.height, rect)
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(f.source, dx, dy, dw, dh)
    } else {
      ctx.fillStyle = '#1c1c22'
      ctx.fillRect(rect[0], rect[1], rect[2], rect[3])
    }
    ctx.restore()
  })
  for (const t of p.texts) drawText(ctx, t, W, H)
  ctx.restore()
}
