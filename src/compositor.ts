import { CanvasSink, type InputVideoTrack } from 'mediabunny'
import { liveCost, liveLimit, liveUse, setLiveUse } from './live'
import { isIdentity, LookRenderer } from './looks'
import { animFrame, clipTime, decodeWidth, resource, VideoStream } from './media'
import { floatingIds, NO_LOOK, type Look, type MediaItem, type Project } from './model'
import { ensureProxy, proxyFor, proxyState } from './proxies'
import { mediaBox, slotRects, type Frame } from './render'
import { getSettings, HW } from './settings'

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

/** Panels follow the story look unless they have their own; floating media only use their own. */
export const lookFor = (p: Project, m: MediaItem): Look => m.look ?? (floatingIds(p).includes(m.id) ? NO_LOOK : p.look)

/** A clip waiting for its copy: shown as frames grabbed one at a time near the play time. */
interface Grab {
  item: MediaItem
  width: number
  sink: CanvasSink | null
  frame: HTMLCanvasElement | OffscreenCanvas | null
  /** Clip time of `frame` (-1: none yet), and when it was last grabbed (wall ms). */
  at: number
  when: number
}

/**
 * Keeps one downscaled decoder per visible clip and hands out the frames for a moment in the story, with each
 * panel's look applied. In previews, a clip whose copy isn't ready yet plays its original live if there's room under
 * the live limit (live.ts); otherwise it shows catch-up frames grabbed near the play time, one clip at a time.
 */
export class Compositor {
  private streams = new Map<string, VideoStream>()
  private looks: LookRenderer | null = null
  private graded = new Map<string, { canvas: HTMLCanvasElement; key: string }>()
  private grabs = new Map<string, Grab>()
  private grabbing = false
  /** How long grabs take, so each one aims that far ahead of the play time. */
  private grabMs = 150
  private gen = 0
  private liveCount = 0
  /** Called when a catch-up frame lands (so a paused preview redraws). */
  onUpdate: (() => void) | null = null

  /**
   * `scale` is output pixels → decode pixels (preview passes its on-screen scale, export passes 1).
   * `budget` caps the decoded pixels per frame across every visible clip: the more clips, the smaller each one
   * decodes. Previews set it; the export doesn't (every clip at full size).
   */
  sync(p: Project, W: number, H: number, scale: number, budget = Infinity, sources?: Map<string, Source>) {
    const keep = new Set<string>()
    const keepGrabs = new Set<string>()
    const clips = visibleClips(p, W, H)
    // Shrink everyone evenly until the total fits the budget.
    const videos = clips.filter(([m]) => m.kind === 'video' && resource(m.id)?.video)
    const pixels = videos.reduce((sum, [m, r]) => {
      const w = decodeWidth(m, r, scale)
      return sum + w * ((w * m.height) / m.width)
    }, 0)
    const fit = pixels > budget ? Math.sqrt(budget / pixels) : 1
    const preview = budget !== Infinity
    const stream = (m: MediaItem, track: InputVideoTrack, w: number, shift: number) => {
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
    const waiting: { m: MediaItem; area: number; w: number }[] = []
    for (const [m, rect] of clips) {
      const res = resource(m.id)
      if (m.kind !== 'video' || !res?.video) continue
      const w = decodeWidth(m, rect, scale * fit)
      const given = sources?.get(m.id)
      if (given) {
        stream(m, given.track, Math.min(w, given.width), given.shift)
        continue
      }
      if (preview) {
        ensureProxy(m)
        const proxy = proxyFor(m)
        if (proxy) {
          stream(m, proxy.video, Math.min(w, proxy.width), proxy.shift)
          continue
        }
        const st = proxyState(m.id)
        if (st === 'queued' || st === 'building') {
          waiting.push({ m, area: rect[2] * rect[3], w })
          continue
        }
      }
      // Small clips (no copy needed), clips whose copy failed, and exports read the original.
      stream(m, res.video, w, 0)
    }
    // Originals still waiting for a copy: the biggest panels play live while there's room, the rest catch up.
    // Clips already live stay live first, so the choice doesn't flip back and forth.
    let units = 0
    let live = 0
    const limit = liveLimit() - liveUse(this).units
    const wasLive = (id: string) => this.streams.get(id)?.track === resource(id)?.video
    waiting.sort((a, b) => Number(wasLive(b.m.id)) - Number(wasLive(a.m.id)) || b.area - a.area)
    for (const { m, w } of waiting) {
      const cost = liveCost(m)
      if (units + cost <= limit || (units === 0 && limit >= 1)) {
        units += cost
        live++
        stream(m, resource(m.id)!.video!, w, 0)
        continue
      }
      keepGrabs.add(m.id)
      const g = this.grabs.get(m.id)
      if (g && g.width >= w && g.width <= w * 2) g.item = m
      else this.grabs.set(m.id, { item: m, width: w, sink: null, frame: g?.frame ?? null, at: g?.at ?? -1, when: 0 })
    }
    this.liveCount = live
    setLiveUse(this, units, live)
    for (const [id, s] of this.streams) {
      if (!keep.has(id)) {
        s.dispose()
        this.streams.delete(id)
      }
    }
    for (const id of this.grabs.keys()) if (!keepGrabs.has(id)) this.grabs.delete(id)
    const shown = new Set([...p.order, ...floatingIds(p)])
    for (const id of this.graded.keys()) if (!shown.has(id)) this.graded.delete(id)
  }

  /** Grab one catch-up frame: the waiting clip furthest behind, aimed where the play time will be when it lands. */
  private grab(t: number) {
    const s = getSettings()
    if (this.grabbing || !s.catchUp || !this.grabs.size) return
    const now = performance.now()
    let pick: { id: string; g: Grab; want: number } | null = null
    let behind = 1 / 30
    for (const [id, g] of this.grabs) {
      if (g.when && now - g.when < 1000 / s.catchUp) continue
      const want = clipTime(g.item, t + this.grabMs / 1000)
      const off = g.at < 0 ? Infinity : Math.abs(want - g.at)
      if (off > behind) {
        behind = off
        pick = { id, g, want }
      }
    }
    const res = pick && resource(pick.id)
    if (!pick || !res?.video) return
    const { id, g, want } = pick
    const gen = this.gen
    this.grabbing = true
    g.sink ??= new CanvasSink(res.video, { width: g.width, decoderOptions: { hardwareAcceleration: HW[s.decoder] } })
    g.sink
      .getCanvas(want)
      .then((c) => {
        if (gen !== this.gen || this.grabs.get(id) !== g || !c) return
        g.frame = c.canvas
        g.at = want
      })
      .catch(() => undefined)
      .finally(() => {
        g.when = performance.now()
        if (gen !== this.gen) return
        this.grabMs = this.grabMs * 0.7 + (g.when - now) * 0.3
        this.grabbing = false
        this.onUpdate?.()
      })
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

  /** Decoders running, their decoded pixels per frame, originals live and clips catching up (stats overlay). */
  stats() {
    let pixels = 0
    for (const s of this.streams.values()) pixels += s.width * s.height
    return { decoders: this.streams.size, pixels, live: this.liveCount, catchUp: this.grabs.size, grabMs: this.grabMs }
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
        const g = this.grabs.get(id)
        const bmp = res?.anim ? animFrame(res.anim, t) : g ? (g.frame ?? res?.thumb) : res?.bitmap
        if (bmp) raw.set(id, { source: bmp, width: bmp.width, height: bmp.height })
      }),
    )
    this.grab(t)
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
    this.grabs.clear()
    this.grabbing = false
    this.gen++
    this.liveCount = 0
    setLiveUse(this, 0, 0)
  }
}
