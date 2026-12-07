import { isIdentity, LookRenderer } from './looks'
import { decodeWidth, resource, VideoStream } from './media'
import type { Look, MediaItem, Project } from './model'
import { slotRects, type Frame } from './render'

export const lookFor = (p: Project, m: MediaItem): Look => m.look ?? p.look

/**
 * Keeps one downscaled decoder per visible clip and hands out the frames for a moment in the story, with each
 * panel's look applied.
 */
export class Compositor {
  private streams = new Map<string, VideoStream>()
  private looks: LookRenderer | null = null
  private graded = new Map<string, { canvas: HTMLCanvasElement; key: string }>()

  /** `scale` is output pixels → decode pixels (preview passes its on-screen scale, export passes 1). */
  sync(p: Project, W: number, H: number, scale: number) {
    const rects = slotRects(p, W, H)
    const keep = new Set<string>()
    p.order.forEach((id, i) => {
      const m = p.items.find((it) => it.id === id)
      const res = resource(id)
      if (!m || m.kind !== 'video' || !res?.video || !rects[i]) return
      keep.add(id)
      const want = decodeWidth(m, rects[i], scale)
      const have = this.streams.get(id)
      // Keep a decoder that is big enough and not wastefully big, so pinching doesn't churn decoders.
      if (have && have.width >= want && have.width <= want * 2) {
        have.setItem(m)
        return
      }
      have?.dispose()
      this.streams.set(id, new VideoStream(res.video, m, want))
    })
    for (const [id, s] of this.streams) {
      if (!keep.has(id)) {
        s.dispose()
        this.streams.delete(id)
      }
    }
    for (const id of this.graded.keys()) if (!p.order.includes(id)) this.graded.delete(id)
  }

  private grade(id: string, f: Frame, look: Look, still: boolean): Frame {
    if (isIdentity(look)) return f
    const key = `${JSON.stringify(look)}:${f.width}x${f.height}`
    let g = this.graded.get(id)
    // Photos don't change between frames: grade once per look.
    if (still && g?.key === key) return { source: g.canvas, width: f.width, height: f.height }
    if (!g) {
      g = { canvas: document.createElement('canvas'), key: '' }
      this.graded.set(id, g)
    }
    this.looks ??= new LookRenderer()
    if (!this.looks.apply(f.source as TexImageSource, f.width, f.height, look, g.canvas)) return f
    g.key = key
    return { source: g.canvas, width: f.width, height: f.height }
  }

  async frames(p: Project, t: number): Promise<Map<string, Frame>> {
    const raw = new Map<string, Frame>()
    await Promise.all(
      p.order.map(async (id) => {
        const s = this.streams.get(id)
        if (s) {
          const f = await s.frameAt(t)
          if (f) raw.set(id, f)
          return
        }
        const bmp = resource(id)?.bitmap
        if (bmp) raw.set(id, { source: bmp, width: bmp.width, height: bmp.height })
      }),
    )
    // Grade sequentially: one WebGL canvas is shared by every panel.
    const out = new Map<string, Frame>()
    for (const [id, f] of raw) {
      const m = p.items.find((it) => it.id === id)
      out.set(id, m ? this.grade(id, f, lookFor(p, m), m.kind === 'image') : f)
    }
    return out
  }

  dispose() {
    for (const s of this.streams.values()) s.dispose()
    this.streams.clear()
    this.graded.clear()
  }
}
