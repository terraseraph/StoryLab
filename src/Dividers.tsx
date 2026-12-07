// Divider handles over a story: drag the middle handle to move a divider; tap it to select, then drag either end
// to tilt it (comic-style panels); double-tap to straighten. Used in the editor and in Choose a layout.
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type PointerEvent } from 'react'
import { dividers, moveDivider, straighten, tiltDivider, type Node, type Path, type Pt } from './split'

const SPRING = { type: 'spring', bounce: 0.3, visualDuration: 0.3 } as const

export function Dividers({ tree, width, height, show, onBegin, onLive, onEnd }: {
  tree: Node
  width: number
  height: number
  /** 'all', or a panel index to show only the dividers around it. */
  show: 'all' | number
  onBegin: () => void
  onLive: (tree: Node) => void
  onEnd: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef(tree)
  latest.current = tree
  const [selected, setSelected] = useState<Path | null>(null)
  const drag = useRef<{ id: number; path: Path; mode: 'move' | 'tilt'; fixed: Pt; moved: boolean; x: number; y: number } | null>(null)
  const lastTap = useRef({ path: '', t: 0 })

  const all = dividers(tree)
  const list = show === 'all' ? all : all.filter((d) => d.slots.includes(show))
  const sel = all.find((d) => d.path === selected)

  const toFrac = (e: { clientX: number; clientY: number }): Pt => {
    const r = box.current!.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
  }
  const down = (e: PointerEvent, path: Path, mode: 'move' | 'tilt', fixed: Pt = [0, 0]) => {
    e.stopPropagation()
    e.preventDefault()
    ;(e.target as Element).setPointerCapture(e.pointerId)
    drag.current = { id: e.pointerId, path, mode, fixed, moved: false, x: e.clientX, y: e.clientY }
    navigator.vibrate?.(6)
    onBegin()
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
    d.moved = true
    const pt = toFrac(e)
    onLive(d.mode === 'move' ? moveDivider(latest.current, d.path, pt) : tiltDivider(latest.current, d.path, d.fixed, pt))
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.moved && d.mode === 'move') {
      const now = performance.now()
      if (lastTap.current.path === d.path && now - lastTap.current.t < 320) {
        onLive(straighten(latest.current, d.path))
        navigator.vibrate?.(12)
      } else setSelected((s) => (s === d.path ? null : d.path))
      lastTap.current = { path: d.path, t: now }
    } else if (d.moved) setSelected(d.path)
    onEnd()
  }

  const px = (p: Pt): Pt => [p[0] * width, p[1] * height]
  return (
    <div
      ref={box}
      className="dividers"
      style={{ width, height }}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onClick={(e) => e.stopPropagation()}
    >
      {sel && (
        <svg className="divider-line" width={width} height={height}>
          <line x1={px(sel.ends[0])[0]} y1={px(sel.ends[0])[1]} x2={px(sel.ends[1])[0]} y2={px(sel.ends[1])[1]} />
        </svg>
      )}
      {list.map((d) => {
        const [a, b] = [px(d.ends[0]), px(d.ends[1])]
        const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        // The handle lies along its divider.
        const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
        const on = d.path === selected
        return (
          <motion.div
            key={d.path}
            className={`divider ${on ? 'on' : ''}`}
            style={{ left: mid[0], top: mid[1] }}
            initial={{ opacity: 0, scale: 0.4, rotate: angle }}
            animate={{ opacity: 1, scale: on ? 1.1 : 1, rotate: angle }}
            transition={SPRING}
            onPointerDown={(e) => down(e, d.path, 'move')}
            role="slider"
            aria-label="Divider: drag to move, tap then drag its ends to tilt"
          />
        )
      })}
      <AnimatePresence>
        {sel &&
          [0, 1].map((i) => {
            // Ends sit a little in from the panel edges so they're easy to grab.
            const e = sel.ends[i]
            const o = sel.ends[1 - i]
            const p = px([e[0] + (o[0] - e[0]) * 0.1, e[1] + (o[1] - e[1]) * 0.1])
            return (
              <motion.div
                key={`${sel.path}-${i}`}
                className="divider-end"
                style={{ left: p[0], top: p[1] }}
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ ...SPRING, delay: i * 0.05 }}
                onPointerDown={(ev) => down(ev, sel.path, 'tilt', sel.ends[1 - i])}
                aria-label="Drag to tilt the divider"
              />
            )
          })}
      </AnimatePresence>
    </div>
  )
}
