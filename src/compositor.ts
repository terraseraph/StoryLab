import { decodeWidth, resource, VideoStream } from './media'
import type { Project } from './model'
import { slotRects, type Frame } from './render'

/** Keeps one downscaled decoder per visible clip and hands out the frames for a moment in the story. */
export class Compositor {
  private streams = new Map<string, VideoStream>()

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
  }

  async frames(p: Project, t: number): Promise<Map<string, Frame>> {
    const out = new Map<string, Frame>()
    await Promise.all(
      p.order.map(async (id) => {
        const s = this.streams.get(id)
        if (s) {
          const f = await s.frameAt(t)
          if (f) out.set(id, f)
          return
        }
        const bmp = resource(id)?.bitmap
        if (bmp) out.set(id, { source: bmp, width: bmp.width, height: bmp.height })
      }),
    )
    return out
  }

  dispose() {
    for (const s of this.streams.values()) s.dispose()
    this.streams.clear()
  }
}
