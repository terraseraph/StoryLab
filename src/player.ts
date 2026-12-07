// Live preview: draws the story into the on-screen canvas with the same renderer the export uses.
import { Compositor } from './compositor'
import { resource } from './media'
import { ASPECTS, itemById, storyDuration, type Project } from './model'
import { drawStory } from './render'

type Listener = () => void

export class Player {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private comp = new Compositor()
  private project: Project | null = null
  private raf = 0
  private busy = false
  private dirty = true
  private startedAt = 0
  private listeners = new Set<Listener>()
  private audioEl: HTMLVideoElement | null = null
  private audioKey = ''
  time = 0
  playing = false

  attach(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })
    this.dirty = true
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
  }

  detach() {
    cancelAnimationFrame(this.raf)
    this.pause()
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
    if (c) {
      const [W, H] = ASPECTS[p.aspect]
      this.comp.sync(p, W, H, c.width / W)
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

  play() {
    if (this.playing) return
    if (this.time >= this.duration - 0.05) this.time = 0
    this.playing = true
    this.startedAt = performance.now() - this.time * 1000
    this.syncAudio(true)
    this.emit()
  }

  pause() {
    this.playing = false
    this.audioEl?.pause()
    this.emit()
  }

  seek(t: number) {
    this.time = Math.max(0, Math.min(t, this.duration))
    this.startedAt = performance.now() - this.time * 1000
    this.dirty = true
    this.syncAudio(true)
    this.emit()
  }

  private updateAudio() {
    const p = this.project
    const m = p?.audioFrom ? itemById(p, p.audioFrom) : undefined
    const res = m && resource(m.id)
    const key = m && res?.audio ? m.id : ''
    if (key === this.audioKey) return
    if (this.audioEl) {
      this.audioEl.pause()
      URL.revokeObjectURL(this.audioEl.src)
      this.audioEl = null
    }
    this.audioKey = key
    if (!key || !res) return
    // A detached <video> element plays a clip's sound track on every mobile browser, including iOS.
    const el = document.createElement('video')
    el.playsInline = true
    el.preload = 'auto'
    el.src = URL.createObjectURL(res.blob)
    this.audioEl = el
    if (this.playing) this.syncAudio(true)
  }

  private syncAudio(force = false) {
    const el = this.audioEl
    const p = this.project
    const m = p?.audioFrom ? itemById(p, p.audioFrom) : undefined
    if (!el || !m) return
    const len = m.trimEnd - m.trimStart
    const inClip = m.end === 'loop' || this.time < len
    if (!this.playing || !inClip) {
      if (!el.paused) el.pause()
      return
    }
    const want = m.trimStart + (m.end === 'loop' ? this.time % len : this.time)
    if (force || Math.abs(el.currentTime - want) > 0.25) el.currentTime = want
    if (el.paused) el.play().catch(() => undefined)
  }

  private tick = () => {
    this.raf = requestAnimationFrame(this.tick)
    const p = this.project
    if (!p || !this.ctx || !this.canvas) return
    if (this.playing) {
      this.time = (performance.now() - this.startedAt) / 1000
      if (this.time >= this.duration) this.seek(0) // Preview loops, like a story.
      this.syncAudio()
      this.emit()
      this.dirty = true
    }
    if (!this.dirty || this.busy) return
    this.dirty = false
    this.busy = true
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
        drawStory(ctx, p, W, H, frames)
      })
      .catch((err) => console.warn('preview frame failed', err))
      .finally(() => {
        this.busy = false
      })
  }
}
