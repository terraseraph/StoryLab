// The canvas and its gestures: tap to select, drag to reframe a panel or move a layer, pinch to zoom / scale and
// twist to rotate, long-press a panel and drag it onto another to swap, drag a gutter handle to resize panels.
import { AnimatePresence, motion, useAnimate } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent, type WheelEvent } from 'react'
import { AdjustSurface, type SurfaceSpec } from './AdjustSurface'
import { gutters, layoutById, moveGutter, type Gutter, type Rect } from './layouts'
import { ASPECTS, type Layer, type MediaItem, type Project } from './model'
import type { Player } from './player'
import { layerBox, panelFractions, placeMedia, slotRects } from './render'

export type Selection = { kind: 'slot'; index: number } | { kind: 'layer'; id: string } | null

interface Props {
  project: Project
  player: Player
  selection: Selection
  onSelect: (s: Selection) => void
  onEditText: (id: string) => void
  begin: () => void
  live: (fn: (p: Project) => Project) => void
  end: () => void
  /** Settings the story becomes a slider for (Filters, Style), or null. */
  surface: SurfaceSpec | null
  onSurfaceTap: () => void
  /** Show every gutter handle (Layout panel open); otherwise only the selected panel's. */
  allGutters: boolean
  onLayoutChip: (() => void) | null
}

type Pt = { x: number; y: number }
type Target = { kind: 'slot'; index: number; id: string } | { kind: 'layer'; id: string } | null

const measure = document.createElement('canvas').getContext('2d')!
const SNAP = 0.015
const spring = { type: 'spring', bounce: 0.22, visualDuration: 0.32 } as const

export function Stage(props: Props) {
  const { project, player, selection, onSelect, onEditText, begin, live, end, surface, onSurfaceTap, allGutters, onLayoutChip } = props
  const boxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [wrapRef, animateWrap] = useAnimate()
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
      const k = Math.min(box.clientWidth / W, box.clientHeight / H)
      setSize({ w: Math.floor(W * k), h: Math.floor(H * k) })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(box)
    return () => ro.disconnect()
  }, [W, H])

  useEffect(() => {
    player.attach(canvasRef.current!)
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

  // A little settle when the layout changes, so the switch reads as a change.
  const lastLayout = useRef(project.layoutId)
  useEffect(() => {
    if (lastLayout.current !== project.layoutId && wrapRef.current) {
      animateWrap(wrapRef.current, { scale: [0.96, 1] }, { type: 'spring', bounce: 0.4, visualDuration: 0.35 })
    }
    lastLayout.current = project.layoutId
  }, [project.layoutId, animateWrap, wrapRef])

  // ---- gestures ----
  const g = useRef({
    pointers: new Map<number, Pt>(),
    target: null as Target,
    down: { x: 0, y: 0 } as Pt,
    moved: false,
    item: null as MediaItem | null,
    layer: null as Layer | null,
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
    for (let i = p.layers.length - 1; i >= 0; i--) {
      const l = p.layers[i]
      if (l.hidden || l.locked) continue
      const { hw, hh } = layerBox(measure, l, p, W)
      const dx = pt.x - l.x * W
      const dy = pt.y - l.y * H
      const c = Math.cos(-l.rotation)
      const s = Math.sin(-l.rotation)
      const lx = dx * c - dy * s
      const ly = dx * s + dy * c
      const pad = 24
      if (Math.abs(lx) <= hw + pad && Math.abs(ly) <= hh + pad) return { kind: 'layer', id: l.id }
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
    s.layer = s.target?.kind === 'layer' ? (p.layers.find((l) => l.id === s.target!.id) ?? null) : null
    if (pts.length >= 2) {
      const [a, b] = pts
      s.dist = Math.hypot(b.x - a.x, b.y - a.y) || 1
      s.angle = Math.atan2(b.y - a.y, b.x - a.x)
      s.mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }
  }

  const setLayer = (id: string, patch: Partial<Layer>) =>
    live((p) => ({ ...p, layers: p.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as Layer) : l)) }))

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
      if (t?.kind === 'layer' && s.layer) {
        let x = s.layer.x + dx / W
        let y = s.layer.y + dy / H
        const v = Math.abs(x - 0.5) < SNAP
        const h = Math.abs(y - 0.5) < SNAP
        if (v) x = 0.5
        if (h) y = 0.5
        setGuides({ v, h })
        setLayer(t.id, { x, y })
      } else if (t?.kind === 'slot' && s.item && s.item.kind !== 'color') {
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
    if (t?.kind === 'layer' && s.layer) {
      const base = s.layer
      const rot = base.rotation + Math.atan2(b.y - a.y, b.x - a.x) - s.angle
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const max = base.type === 'text' ? 6 : 2
      const scale = Math.max(0.05, Math.min(max, base.scale * k))
      // Snap to level within ~4°.
      const snapped = Math.abs(((rot + Math.PI) % (Math.PI * 2)) - Math.PI) < 0.07 ? 0 : rot
      setLayer(t.id, { scale, rotation: snapped, x: base.x + (mid.x - s.mid.x) / W, y: base.y + (mid.y - s.mid.y) / H })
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
        navigator.vibrate?.(8)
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
      else if (t.kind === 'layer') {
        const l = projectRef.current.layers.find((x) => x.id === t.id)
        if (selection?.kind === 'layer' && selection.id === t.id && l?.type === 'text') onEditText(t.id)
        else onSelect({ kind: 'layer', id: t.id })
      } else onSelect(selection?.kind === 'slot' && selection.index === t.index ? null : { kind: 'slot', index: t.index })
    }
  }

  // Desktop: the wheel zooms the panel, or scales the layer, under the pointer.
  const onWheel = (e: WheelEvent) => {
    const p = projectRef.current
    const k = Math.exp(-e.deltaY * 0.0015)
    const t = hit(p, toStory(e))
    if (!t) return
    begin()
    if (t.kind === 'layer') {
      live((q) => ({ ...q, layers: q.layers.map((l) => (l.id === t.id ? { ...l, scale: Math.max(0.05, Math.min(6, l.scale * k)) } : l)) }))
    } else {
      live((q) => ({ ...q, items: q.items.map((m) => (m.id === t.id ? { ...m, zoom: Math.max(1, Math.min(6, m.zoom * k)) } : m)) }))
    }
    end()
  }

  // ---- gutter handles ----
  const fr = panelFractions(project)
  const gs = gutters(fr).filter((gt) => allGutters || (selection?.kind === 'slot' && [...gt.before, ...gt.after].includes(selection.index)))
  const gd = useRef<{ g: Gutter; start: Rect[] } | null>(null)
  const gutterDown = (e: RPointerEvent, gt: Gutter) => {
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    gd.current = { g: gt, start: panelFractions(projectRef.current) }
    navigator.vibrate?.(8)
    begin()
  }
  const gutterMove = (e: RPointerEvent) => {
    const d = gd.current
    if (!d) return
    const r = canvasRef.current!.getBoundingClientRect()
    const pos = d.g.axis === 'x' ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height
    live((p) => ({ ...p, rects: moveGutter(d.start, d.g, pos) }))
  }
  const gutterUp = () => {
    if (!gd.current) return
    gd.current = null
    end()
  }

  // ---- overlays (selection ring, swap target, snap guides) in CSS pixels ----
  const k = size.w / W
  const rects = slotRects(project, W, H)
  const rr = project.radius * (W / 1080) * k
  const slotBox = (i: number) => {
    const r = rects[i]
    return r ? { left: r[0] * k, top: r[1] * k, width: r[2] * k, height: r[3] * k } : null
  }
  let ring: { left: number; top: number; width: number; height: number; rotate: number; radius: number; kind: string } | null = null
  if (selection?.kind === 'slot' && !swap) {
    const b = slotBox(selection.index)
    if (b) ring = { ...b, rotate: 0, radius: rr, kind: 'slot' }
  } else if (selection?.kind === 'layer') {
    const l = project.layers.find((x) => x.id === selection.id)
    if (l && !l.hidden) {
      const { hw, hh } = layerBox(measure, l, project, W)
      ring = { left: (l.x * W - hw) * k, top: (l.y * H - hh) * k, width: hw * 2 * k, height: hh * 2 * k, rotate: (l.rotation * 180) / Math.PI, radius: 8, kind: 'layer' }
    }
  }
  const layoutName = layoutById(project.layoutId)?.name

  return (
    <div className="stage" ref={boxRef}>
      <motion.div className="canvas-wrap" ref={wrapRef} style={{ width: size.w, height: size.h }}>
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
        <AnimatePresence>
          {ring && !surface && (
            <motion.div
              key={ring.kind}
              className={`ring ${ring.kind === 'layer' ? 'layer-ring' : ''}`}
              initial={{ opacity: 0, scale: 1.06 }}
              animate={{ opacity: 1, scale: 1, left: ring.left, top: ring.top, width: ring.width, height: ring.height, rotate: ring.rotate, borderRadius: ring.radius }}
              exit={{ opacity: 0, scale: 1.04 }}
              transition={spring}
            />
          )}
        </AnimatePresence>
        {swap && slotBox(swap.from) && <motion.div className="ring lifting" style={{ ...slotBox(swap.from)!, borderRadius: rr }} initial={{ scale: 1 }} animate={{ scale: 0.96 }} transition={spring} />}
        {swap && swap.over !== null && swap.over !== swap.from && slotBox(swap.over) && (
          <motion.div className="ring drop" style={{ ...slotBox(swap.over)!, borderRadius: rr }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />
        )}
        {!surface &&
          gs.map((gt) => {
            // Beside the selected panel (or the first panel it touches), so crossing gutters don't stack up.
            const sel = selection?.kind === 'slot' && [...gt.before, ...gt.after].includes(selection.index) ? selection.index : gt.before[0]
            const r = fr[sel]
            const mid = r ? (gt.axis === 'x' ? r[1] + r[3] / 2 : r[0] + r[2] / 2) : (gt.from + gt.to) / 2
            const along = mid * (gt.axis === 'x' ? size.h : size.w)
            const at = gt.pos * (gt.axis === 'x' ? size.w : size.h)
            const style = gt.axis === 'x' ? { left: at, top: along } : { left: along, top: at }
            return (
              <motion.div
                key={`${gt.axis}${gt.before.join()}|${gt.after.join()}`}
                className={`gutter ${gt.axis}`}
                style={style}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                whileTap={{ scale: 1.25 }}
                transition={spring}
                onPointerDown={(e) => gutterDown(e, gt)}
                onPointerMove={gutterMove}
                onPointerUp={gutterUp}
                onPointerCancel={gutterUp}
                aria-label="Drag to resize panels"
                role="slider"
                aria-valuenow={Math.round(gt.pos * 100)}
              />
            )
          })}
        {guides.v && <div className="guide v" />}
        {guides.h && <div className="guide h" />}
        <AnimatePresence>
          {onLayoutChip && layoutName && !surface && !selection && (
            <motion.button
              key="chip"
              className="layout-chip"
              onClick={onLayoutChip}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              whileTap={{ scale: 0.94 }}
              transition={spring}
            >
              {layoutName}
              {project.rects ? ' · resized' : ''} <b>Change</b>
            </motion.button>
          )}
        </AnimatePresence>
        {surface && <AdjustSurface spec={surface} onTap={onSurfaceTap} />}
      </motion.div>
    </div>
  )
}
