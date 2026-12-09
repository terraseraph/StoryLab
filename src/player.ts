// Live preview: draws the story into the on-screen canvas with the same renderer the export uses.
import { loadMix, mixKey, scheduleMix, type MixBuffers } from './audio'
import { Compositor } from './compositor'
import { backedOff, liveLimit, onLive, reportPlayback } from './live'
import { onProxies } from './proxies'
import { ASPECTS, storyDuration, type Project } from './model'
import { drawStory } from './render'

type Listener = () => void

export class Player {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private comp = new Compositor()

  private suspended = false

  /** Frame times (ms) of the last draws, and frames skipped because the previous one wasn't done. */
  private frameMs: number[] = []
  private dropped = 0
  private drawn = 0
  private since = performance.now()

  /** `budget`: decoded pixels per frame across all clips (see Compositor.sync). */
  constructor(public budget = 1_200_000) {
    // A preview proxy finished: switch to it.
    const resync = () => {
      if (this.project && !this.suspended) this.setProject(this.project)
    }
    onProxies(resync)
    // The live limit changed (back-off, or a slot freed in another preview).
    onLive(resync)
    // A catch-up frame landed: draw it even while paused.
    this.comp.onUpdate = () => {
      this.dirty = true
    }
  }

  /** Per-second smoothness for the live limit's back-off. */
  private check = { at: performance.now(), drawn: 0, dropped: 0, ms: 0 }
  private reportSmoothness() {
    const c = this.check
    const now = performance.now()
    if (now - c.at < 1000) return
    const frames = c.drawn + c.dropped
    if (this.playing && frames > 5) reportPlayback(c.drawn ? c.ms / c.drawn : 0, c.dropped / frames)
    this.check = { at: now, drawn: 0, dropped: 0, ms: 0 }
  }

  /** Numbers for the stats overlay; resets the per-second counters. */
  stats() {
    const now = performance.now()
    const secs = Math.max(0.001, (now - this.since) / 1000)
    const ms = this.frameMs
    const out = {
      fps: this.drawn / secs,
      dropped: this.dropped,
      avgMs: ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : 0,
      maxMs: ms.length ? Math.max(...ms) : 0,
      canvas: this.canvas ? `${this.canvas.width}×${this.canvas.height}` : '-',
      audio: this.actx ? `${this.actx.state} · ${(this.actx.sampleRate / 1000).toFixed(1)} kHz` : 'not started',
      sources: this.sources.length,
      budget: this.budget,
      suspended: this.suspended,
      liveLimit: liveLimit(),
      backedOff: backedOff(),
      ...this.comp.stats(),
    }
    this.drawn = 0
    this.since = now
    return out
  }

  /** Change the preview's decode budget (Preview quality) and re-pick decoder sizes. */
  setBudget(b: number) {
    this.budget = b
    if (this.project) this.setProject(this.project)
  }

  /** Release every decoder (while the export needs them all); resume() picks up where it was. */
  suspend() {
    this.suspended = true
    this.pause()
    this.comp.dispose()
  }

  resume() {
    this.suspended = false
    if (this.project) this.setProject(this.project)
  }
  private project: Project | null = null
  private raf = 0
  private busy = false
  private dirty = true
  private startedAt = 0
  private listeners = new Set<Listener>()
  private actx: AudioContext | null = null
  private sources: AudioScheduledSourceNode[] = []
  private mix: MixBuffers | null = null
  private mixFor = ''
  private silent = false
  private onEnd: (() => void) | null = null
  time = 0
  playing = false

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })
    this.dirty = true
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
  }

  /** Stop drawing. Playback state is left alone (the editor pauses when you leave it), so a remount keeps playing. */
  detach() {
    cancelAnimationFrame(this.raf)
    this.comp.dispose()
    this.canvas = this.ctx = null
  }

  get duration() {
    return this.project ? storyDuration(this.project) : 0
  }

  /** Call after the project or the canvas size changes. */
  setProject(p: Project) {
    this.project = p
    const c = this.canvas
    if (c && !this.suspended) {
      const [W, H] = ASPECTS[p.aspect]
      this.comp.sync(p, W, H, c.width / W, this.budget)
    }
    this.updateAudio()
    if (this.time > this.duration) this.time = 0
    this.dirty = true
    this.emit()
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l)
    return () => void this.listeners.delete(l)
  }
  private emit() {
    for (const l of this.listeners) l()
  }

  /**
   * Start playback. Call from a tap: browsers only let sound start inside a user gesture. `once` plays to the end
   * and stops instead of looping (used while recording a voiceover, with `silent` so the mic doesn't hear it).
   */
  play(opts: { silent?: boolean; once?: () => void } = {}) {
    if (this.playing) return
    if (this.time >= this.duration - 0.05) this.time = 0
    this.silent = !!opts.silent
    this.onEnd = opts.once ?? null
    this.playing = true
    this.startedAt = performance.now() - this.time * 1000
    // Silent previews (layout cards, voiceover recording) don't need an audio context of their own.
    if (!this.silent) {
      this.ensureAudio()
      this.actx?.resume().catch(() => undefined)
    }
    this.scheduleAudio()
    this.emit()
  }

  pause() {
    this.playing = false
    this.onEnd = null
    this.stopAudio()
    this.emit()
  }

  seek(t: number) {
    this.time = Math.max(0, Math.min(t, this.duration))
    this.startedAt = performance.now() - this.time * 1000
    this.dirty = true
    if (this.playing) this.scheduleAudio()
    this.emit()
  }

  private ensureAudio() {
    if (this.actx) return
    try {
      // iOS: play through the silent switch, like a video app.
      const nav = navigator as Navigator & { audioSession?: { type: string } }
      if (nav.audioSession) nav.audioSession.type = 'playback'
      this.actx = new AudioContext({ latencyHint: 'playback' })
    } catch {
      this.actx = null
    }
  }

  private updateAudio() {
    const p = this.project
    if (!p) return
    const key = mixKey(p)
    if (key === this.mixFor) return
    this.mixFor = key
    this.mix = null
    if (this.playing) this.stopAudio()
    loadMix(p).then((mix) => {
      if (this.mixFor !== key) return
      this.mix = mix
      if (this.playing) this.scheduleAudio()
    })
  }

  private stopAudio() {
    for (const s of this.sources) {
      try {
        s.stop()
      } catch {
        /* already stopped */
      }
    }
    this.sources = []
  }

  private scheduleAudio() {
    this.stopAudio()
    const ctx = this.actx
    if (!ctx || !this.mix || !this.project || this.silent) return
    // Start the sound a moment ahead and hold the picture clock to the same moment, so they stay together.
    const lead = 0.06
    this.startedAt = performance.now() - this.time * 1000 + lead * 1000
    this.sources = scheduleMix(ctx, this.project, this.mix, ctx.currentTime + lead, this.time)
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick)
    const p = this.project
    if (!p || !this.ctx || !this.canvas || this.suspended) return
    if (this.playing) {
      this.time = Math.max(0, (performance.now() - this.startedAt) / 1000)
      if (this.time >= this.duration) {
        if (this.onEnd) {
          const done = this.onEnd
          this.time = this.duration
          this.pause()
          done()
        } else this.seek(0) // Preview loops, like a story.
      }
      this.emit()
      this.dirty = true
    }
    if (!this.dirty) return
    this.reportSmoothness()
    if (this.busy) {
      if (this.playing) {
        this.dropped++
        this.check.dropped++
      }
      return
    }
    this.dirty = false
    this.busy = true
    const began = performance.now()
    const ctx = this.ctx
    const [W, H] = ASPECTS[p.aspect]
    const k = this.canvas.width / W
    const t = this.time
    this.comp
      .frames(p, t)
      .then((frames) => {
        if (this.project !== p || !this.ctx) {
          this.dirty = true
          return
        }
        ctx.setTransform(k, 0, 0, k, 0, 0)
        // Paused at the start, show text and stickers fully in rather than at the first frame of their entrance.
        drawStory(ctx, p, W, H, frames, this.playing || t > 0.01 ? t : 30)
        const ms = performance.now() - began
        this.check.drawn++
        this.check.ms += ms
        this.frameMs.push(ms)
        if (this.frameMs.length > 90) this.frameMs.shift()
        this.drawn++
      })
      .catch((err) => console.warn('preview frame failed', err))
      .finally(() => {
        this.busy = false
      })
  }
}
