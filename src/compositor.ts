import { isIdentity, LookRenderer } from './looks'
import { animFrame, decodeWidth, resource, VideoStream } from './media'
import { ensureProxy, proxyFor, proxyState } from './proxies'
import type { InputVideoTrack } from 'mediabunny'
import { floatingIds, NO_LOOK, type Look, type MediaItem, type Project } from './model'
import { mediaBox, slotRects, type Frame } from './render'

/** Panels follow the story look unless they have their own; floating stickers only use their own. */
/** A track to decode a clip from instead of its original (an export copy or a preview copy). */
export interface Source {
  track: InputVideoTrack
  /** Subtract from clip time to get the track's time. */
  shift: number
  /** The track's frame width: decoding never goes above it. */
  width: number
}

/** Every clip on screen and the box it fills (panels, then visible floating media). */
export function visibleClips(p: Project, W: number, H: number): [MediaItem, number[]][] {
  const clips: [MediaItem, number[]][] = []
  const rects = slotRects(p, W, H)
  p.order.forEach((id, i) => {
    const m = p.items.find((it) => it.id === id)
    if (m && rects[i]) clips.push([m, rects[i]])
  })
  for (const l of p.layers) {
    if (l.type !== 'media' || l.hidden) continue
    const m = p.items.find((it) => it.id === l.itemId)
    if (!m) continue
    const { hw, hh } = mediaBox(l, m, W)
    clips.push([{ ...m, zoom: 1, fit: 'cover' }, [0, 0, hw * 2, hh * 2]])
  }
  return clips
}

export const lookFor = (p: Project, m: MediaItem): Look => m.look ?? (floatingIds(p).includes(m.id) ? NO_LOOK : p.look)

/**
 * Keeps one downscaled decoder per visible clip and hands out the frames for a moment in the story, with each
 * panel's look applied.
 */
export class Compositor {
  private streams = new Map<string, VideoStream>()
  private looks: LookRenderer | null = null
  private graded = new Map<string, { canvas: HTMLCanvasElement; key: string }>()
  /** Clips shown as their first frame while their preview proxy is made. */
  private stills = new Set<string>()

  /**
   * `scale` is output pixels → decode pixels (preview passes its on-screen scale, export passes 1).
   * `budget` caps the decoded pixels per frame across every visible clip: the more clips, the smaller each one
   * decodes. Previews set it; the export doesn't (every clip at full size).
   */
  sync(p: Project, W: number, H: number, scale: number, budget = Infinity, sources?: Map<string, Source>) {
    const keep = new Set<string>()
    const clips = visibleClips(p, W, H)
    // Shrink everyone evenly until the total fits the budget.
    const videos = clips.filter(([m]) => m.kind === 'video' && resource(m.id)?.video)
    const pixels = videos.reduce((sum, [m, r]) => {
      const w = decodeWidth(m, r, scale)
      return sum + w * ((w * m.height) / m.width)
    }, 0)
    const fit = pixels > budget ? Math.sqrt(budget / pixels) : 1
    const preview = budget !== Infinity
    // With several videos, a big original isn't decoded for the preview at all until its proxy is ready: the panel
    // shows its first frame meanwhile. One or two decode fine and swap to the proxy when it lands.
    const crowded = videos.length >= 3
    this.stills.clear()
    const want = (m: MediaItem, rect: number[]) => {
      const res = resource(m.id)
      if (m.kind !== 'video' || !res?.video) return
      let track = res.video
      let w = decodeWidth(m, rect, scale * fit)
      let shift = 0
      const given = sources?.get(m.id)
      if (given) {
        track = given.track
        w = Math.min(w, given.width)
        shift = given.shift
      } else if (preview) {
        ensureProxy(m)
        const proxy = proxyFor(m)
        if (proxy) {
          track = proxy.video
          w = Math.min(w, proxy.width)
          shift = proxy.shift
        } else if (crowded && proxyState(m.id) && proxyState(m.id) !== 'failed') {
          this.stills.add(m.id)
          return
        }
      }
      keep.add(m.id)
      const have = this.streams.get(m.id)
      // Keep a decoder that reads the same track and is big enough but not wastefully big, so pinching doesn't
      // churn decoders.
      if (have && have.track === track && have.width >= w && have.width <= w * 2) {
        have.setItem(m)
        return
      }
      have?.dispose()
      this.streams.set(m.id, new VideoStream(track, m, w, shift))
    }
    for (const [m, r] of clips) want(m, r)
    for (const [id, s] of this.streams) {
      if (!keep.has(id)) {
        s.dispose()
        this.streams.delete(id)
      }
    }
    const shown = new Set([...p.order, ...floatingIds(p)])
    for (const id of this.graded.keys()) if (!shown.has(id)) this.graded.delete(id)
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
    g.key = still ? key : ''
    return { source: g.canvas, width: f.width, height: f.height }
  }

  /** Decoders running and their total decoded pixels per frame (stats overlay). */
  stats() {
    let pixels = 0
    for (const s of this.streams.values()) pixels += s.width * s.height
    return { decoders: this.streams.size, pixels, stills: this.stills.size }
  }

  async frames(p: Project, t: number): Promise<Map<string, Frame>> {
    const raw = new Map<string, Frame>()
    const ids = [...p.order, ...floatingIds(p)]
    await Promise.all(
      ids.map(async (id) => {
        const s = this.streams.get(id)
        if (s) {
          const f = await s.frameAt(t)
          if (f) raw.set(id, f)
          return
        }
        const res = resource(id)
        const bmp = res?.anim ? animFrame(res.anim, t) : this.stills.has(id) ? res?.thumb : res?.bitmap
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
