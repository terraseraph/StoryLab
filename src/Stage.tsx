// The canvas and its gestures: tap to select, drag to reframe or move, pinch to zoom / scale and twist to rotate,
// long-press a slot and drag it onto another to swap.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent } from 'react'
import { ASPECTS, type MediaItem, type Project, type TextLayer } from './model'
import type { Player } from './player'
import { placeMedia, slotRects, textBox } from './render'

export type Selection = { kind: 'slot'; index: number } | { kind: 'text'; id: string } | null

interface Props {
  project: Project
  player: Player
  selection: Selection
  onSelect: (s: Selection) => void
  onEditText: (id: string) => void
  begin: () => void
  live: (fn: (p: Project) => Project) => void
  end: () => void
}

type Pt = { x: number; y: number }
type Target = { kind: 'slot'; index: number; id: string } | { kind: 'text'; id: string } | null

const measure = document.createElement('canvas').getContext('2d')!
const SNAP = 0.015

export function Stage({ project, player, selection, onSelect, onEditText, begin, live, end }: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [W, H] = ASPECTS[project.aspect]
  const projectRef = useRef(project)
  projectRef.current = project
  const [guides, setGuides] = useState({ v: false, h: false })
  const [swap, setSwap] = useState<{ from: number; over: number | null } | null>(null)

  // Fit the story into the available space, keeping its aspect ratio.
  useLayoutEffect(() => {
    const box = boxRef.current!
    const fit = () => {
      const bw = box.clientWidth
      const bh = box.clientHeight
      const k = Math.min(bw / W, bh / H)
      setSize({ w: Math.floor(W * k), h: Math.floor(H * k) })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  }, [W, H])

  useEffect(() => {
    const c = canvasRef.current!
    player.attach(c)
    return () => player.detach()
  }, [player])

  useEffect(() => {
    const c = canvasRef.current!
    if (!size.w) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const bw = Math.min(W, Math.round(size.w * dpr))
    if (c.width !== bw) {
      c.width = bw
      c.height = Math.round((bw * H) / W)
    }
    player.setProject(project)
  }, [player, project, size.w, W, H])

  // ---- gestures ----
  const g = useRef({
    pointers: new Map<number, Pt>(),
    target: null as Target,
    down: { x: 0, y: 0 } as Pt,
    moved: false,
    item: null as MediaItem | null,
    text: null as TextLayer | null,
    dist: 0,
    angle: 0,
    mid: { x: 0, y: 0 } as Pt,
    timer: 0,
    swapping: false,
    over: null as number | null,
  })

  const toStory = (e: { clientX: number; clientY: number }): Pt => {
    const r = canvasRef.current!.getBoundingClientRect()
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }
  }

  const slotAt = (p: Project, pt: Pt) => {
    const rects = slotRects(p, W, H)
    for (let i = rects.length - 1; i >= 0; i--) {
      const [x, y, w, h] = rects[i]
      if (pt.x >= x && pt.x <= x + w && pt.y >= y && pt.y <= y + h) return i
    }
    return null
  }

  const hit = (p: Project, pt: Pt): Target => {
    for (let i = p.texts.length - 1; i >= 0; i--) {
      const t = p.texts[i]
      const { hw, hh } = textBox(measure, t, W)
      const dx = pt.x - t.x * W
      const dy = pt.y - t.y * H
      const c = Math.cos(-t.rotation)
      const s = Math.sin(-t.rotation)
      const lx = dx * c - dy * s
      const ly = dx * s + dy * c
      const pad = 24
      if (Math.abs(lx) <= hw + pad && Math.abs(ly) <= hh + pad) return { kind: 'text', id: t.id }
    }
    const i = slotAt(p, pt)
    return i === null ? null : { kind: 'slot', index: i, id: p.order[i] }
  }

  /** Re-base the gesture on the current state (start, or when a finger is added or lifted). */
  const rebase = () => {
    const s = g.current
    const p = projectRef.current
    const pts = [...s.pointers.values()]
    if (!pts.length) return
    s.down = pts[0]
    s.item = s.target?.kind === 'slot' ? (p.items.find((m) => m.id === s.target!.id) ?? null) : null
    s.text = s.target?.kind === 'text' ? (p.texts.find((t) => t.id === s.target!.id) ?? null) : null
    if (pts.length >= 2) {
      const [a, b] = pts
      s.dist = Math.hypot(b.x - a.x, b.y - a.y) || 1
      s.angle = Math.atan2(b.y - a.y, b.x - a.x)
      s.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
  }

  const onDown = (e: RPointerEvent) => {
    const s = g.current
    ;(e.target as Element).setPointerCapture(e.pointerId)
    const pt = toStory(e)
    s.pointers.set(e.pointerId, pt)
    if (s.pointers.size === 1) {
      s.target = hit(projectRef.current, pt)
      s.moved = false
      s.swapping = false
      begin()
      if (s.target?.kind === 'slot' && projectRef.current.order.length > 1) {
        const from = s.target.index
        s.timer = window.setTimeout(() => {
          s.swapping = true
          s.over = from
          navigator.vibrate?.(12)
          setSwap({ from, over: from })
        }, 380)
      }
    } else clearTimeout(s.timer)
    rebase()
  }

  const onMove = (e: RPointerEvent) => {
    const s = g.current
    if (!s.pointers.has(e.pointerId)) return
    const pt = toStory(e)
    s.pointers.set(e.pointerId, pt)
    const pts = [...s.pointers.values()]
    const t = s.target
    if (pts.length === 1) {
      const dx = pt.x - s.down.x
      const dy = pt.y - s.down.y
      const cssPerStory = canvasRef.current!.getBoundingClientRect().width / W
      if (!s.moved && Math.hypot(dx, dy) * cssPerStory > 8) {
        s.moved = true
        clearTimeout(s.timer)
      }
      if (!s.moved) return
      if (s.swapping) {
        const over = slotAt(projectRef.current, pt)
        s.over = over
        setSwap((sw) => (sw ? { ...sw, over } : sw))
        return
      }
      if (t?.kind === 'text' && s.text) {
        let x = s.text.x + dx / W
        let y = s.text.y + dy / H
        const v = Math.abs(x - 0.5) < SNAP
        const h = Math.abs(y - 0.5) < SNAP
        if (v) x = 0.5
        if (h) y = 0.5
        setGuides({ v, h })
        live((p) => ({ ...p, texts: p.texts.map((tx) => (tx.id === t.id ? { ...tx, x, y } : tx)) }))
      } else if (t?.kind === 'slot' && s.item) {
        const item = s.item
        const rect = slotRects(projectRef.current, W, H)[t.index]
        if (!rect) return
        const { ox, oy } = placeMedia(item, item.width, item.height, rect)
        const clamp = (v: number) => Math.max(-1, Math.min(1, v))
        // Works for fill (image overflows the tile) and fit (image smaller than the tile) alike.
        const panX = Math.abs(ox) > 0.5 ? clamp(item.panX - (2 * dx) / ox) : item.panX
        const panY = Math.abs(oy) > 0.5 ? clamp(item.panY - (2 * dy) / oy) : item.panY
        live((p) => ({ ...p, items: p.items.map((m) => (m.id === item.id ? { ...m, panX, panY } : m)) }))
      }
      return
    }
    // Two fingers: pinch and twist.
    s.moved = true
    const [a, b] = pts
    const k = Math.hypot(b.x - a.x, b.y - a.y) / s.dist
    if (t?.kind === 'text' && s.text) {
      const base = s.text
      const rot = base.rotation + Math.atan2(b.y - a.y, b.x - a.x) - s.angle
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const scale = Math.max(0.3, Math.min(6, base.scale * k))
      // Snap to level within ~4°.
      const snapped = Math.abs(((rot + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.07 ? 0 : rot
      live((p) => ({
        ...p,
        texts: p.texts.map((tx) =>
          tx.id === t.id ? { ...tx, scale, rotation: snapped, x: base.x + (mid.x - s.mid.x) / W, y: base.y + (mid.y - s.mid.y) / H } : tx,
        ),
      }))
    } else if (t?.kind === 'slot' && s.item) {
      const item = s.item
      const zoom = Math.max(1, Math.min(6, item.zoom * k))
      live((p) => ({ ...p, items: p.items.map((m) => (m.id === item.id ? { ...m, zoom } : m)) }))
    }
  }

  const onUp = (e: RPointerEvent) => {
    const s = g.current
    if (!s.pointers.delete(e.pointerId)) return
    if (s.pointers.size > 0) {
      rebase()
      return
    }
    clearTimeout(s.timer)
    setGuides({ v: false, h: false })
    const t = s.target
    if (s.swapping) {
      const over = s.over
      if (t?.kind === 'slot' && over !== null && over !== t.index) {
        live((p) => {
          const order = [...p.order]
          ;[order[t.index], order[over]] = [order[over], order[t.index]]
          return { ...p, order }
        })
        onSelect({ kind: 'slot', index: over })
      }
      setSwap(null)
      s.swapping = false
      end()
      return
    }
    end()
    if (!s.moved && e.type === 'pointerup') {
      if (!t) onSelect(null)
      else if (t.kind === 'text') {
        if (selection?.kind === 'text' && selection.id === t.id) onEditText(t.id)
        else onSelect({ kind: 'text', id: t.id })
      } else onSelect(selection?.kind === 'slot' && selection.index === t.index ? null : { kind: 'slot', index: t.index })
    }
  }

  // Desktop: the wheel zooms the tile under the pointer.
  const onWheel = (e: WheelEvent) => {
    const p = projectRef.current
    const i = slotAt(p, toStory(e))
    if (i === null) return
    const id = p.order[i]
    const k = Math.exp(-e.deltaY * 0.0015)
    begin()
    live((q) => ({ ...q, items: q.items.map((m) => (m.id === id ? { ...m, zoom: Math.max(1, Math.min(6, m.zoom * k)) } : m)) }))
    end()
  }

  // ---- overlays (selection ring, swap target, snap guides) in CSS pixels ----
  const k = size.w / W
  const rects = slotRects(project, W, H)
  const ring = (i: number, cls: string) => {
    const r = rects[i]
    if (!r) return null
    return <div key={cls + i} className={cls} style={{ left: r[0] * k, top: r[1] * k, width: r[2] * k, height: r[3] * k, borderRadius: project.radius * (W / 1080) * k }} />
  }
  let textRing = null
  if (selection?.kind === 'text') {
    const t = project.texts.find((x) => x.id === selection.id)
    if (t) {
      const { hw, hh } = textBox(measure, t, W)
      textRing = (
        <div
          className="ring text-ring"
          style={{ left: (t.x * W - hw) * k, top: (t.y * H - hh) * k, width: hw * 2 * k, height: hh * 2 * k, transform: `rotate(${t.rotation}rad)` }}
        />
      )
    }
  }

  return (
    <div className="stage" ref={boxRef}>
      <div className="canvas-wrap" style={{ width: size.w, height: size.h }}>
        <canvas
          ref={canvasRef}
          className="story-canvas"
          style={{ width: size.w, height: size.h }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onContextMenu={(e) => e.preventDefault()}
          onWheel={onWheel}
        />
        {selection?.kind === 'slot' && !swap && ring(selection.index, 'ring')}
        {swap && ring(swap.from, 'ring lifting')}
        {swap && swap.over !== null && swap.over !== swap.from && ring(swap.over, 'ring drop')}
        {textRing}
        {guides.v && <div className="guide v" />}
        {guides.h && <div className="guide h" />}
      </div>
    </div>
  )
}
