// ShotLab-style adjusting: with Filters or Style open, the story itself is the slider. Slide sideways to change the
// value, up or down to switch setting, tap to hide the controls. Only the setting you're on is shown.
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type PointerEvent } from 'react'

export interface Param {
  key: string
  label: string
  value: number
  min: number
  max: number
  /** The value a firm tick lands on (default 0). */
  reset?: number
  fmt?: (v: number) => string
  /** Colour track, low → high. */
  track?: string[]
  onChange: (v: number) => void
}

export interface SurfaceSpec {
  params: Param[]
  sel: string
  setSel: (key: string) => void
  onBegin: () => void
  onEnd: () => void
}

/** A light tick each twentieth of the range, a firm one landing on the reset value (as in ShotLab). */
export function tick(p: Pick<Param, 'min' | 'max' | 'reset'>, from: number, to: number) {
  const r = p.reset ?? 0
  const step = (p.max - p.min) / 20
  const band = (v: number) => Math.floor((v - p.min) / step)
  if (to === r && from !== r) navigator.vibrate?.(16)
  else if (band(to) !== band(from)) navigator.vibrate?.(4)
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
export const fmtSigned = (v: number) => (v > 0 ? `+${v}` : `${v}`)
const spring = { type: 'spring', bounce: 0.25, visualDuration: 0.3 } as const

function trackCss(p: Param) {
  const t = p.track ?? ['#3a3a3a', '#f2b134']
  return `linear-gradient(90deg, ${t.join(', ')})`
}

/** Readout pill: name, value, and a track with the knob. */
export function Readout({ p }: { p: Param }) {
  const f = (p.value - p.min) / (p.max - p.min || 1)
  return (
    <div className="readout">
      <div className="readout-top">
        <span>{p.label}</span>
        <b>{p.fmt ? p.fmt(p.value) : p.value}</b>
      </div>
      <div className="readout-track" style={{ background: trackCss(p) }}>
        <motion.div className="readout-knob" animate={{ left: `${f * 100}%` }} transition={{ type: 'spring', bounce: 0, visualDuration: 0.12 }} />
      </div>
    </div>
  )
}

/** Overlay on the story while a panel with settings is open. */
export function AdjustSurface({ spec, onTap }: { spec: SurfaceSpec; onTap: () => void }) {
  const g = useRef({ id: -1, x: 0, y: 0, axis: '' as '' | 'x' | 'y', start: 0, startIdx: 0, width: 1 })
  const [mode, setMode] = useState<'' | 'val' | 'sel'>('')
  const idx = Math.max(0, spec.params.findIndex((p) => p.key === spec.sel))
  const cur = spec.params[idx]

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (g.current.id !== -1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: '', start: cur?.value ?? 0, startIdx: idx, width: e.currentTarget.clientWidth }
  }
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const s = g.current
    if (e.pointerId !== s.id || !cur) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.axis) {
      if (Math.hypot(dx, dy) < 10) return
      s.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (s.axis === 'x') spec.onBegin()
      setMode(s.axis === 'x' ? 'val' : 'sel')
    }
    if (s.axis === 'x') {
      // The full width of the story sweeps about the whole range.
      const span = cur.max - cur.min
      const raw = s.start + (dx / s.width) * span * 1.1
      let v = Math.round(clamp(raw, cur.min, cur.max))
      const r = cur.reset ?? 0
      if (Math.abs(v - r) <= span * 0.015) v = r // a little detent at zero
      if (v !== cur.value) {
        tick(cur, cur.value, v)
        cur.onChange(v)
      }
    } else {
      const n = clamp(s.startIdx + Math.round(dy / 44), 0, spec.params.length - 1)
      const next = spec.params[n]
      if (next && next.key !== spec.sel) {
        navigator.vibrate?.(6)
        spec.setSel(next.key)
      }
    }
  }
  const up = (e: PointerEvent<HTMLDivElement>) => {
    const s = g.current
    if (e.pointerId !== s.id) return
    if (!s.axis && e.type === 'pointerup') onTap()
    if (s.axis === 'x') spec.onEnd()
    s.id = -1
    setMode('')
  }

  return (
    <div className="surface" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <AnimatePresence>
        {/* Only while sliding: at rest the panel below shows the value, and the story stays clear. */}
        {cur && mode === 'val' && (
          <motion.div key="readout" className="surface-readout" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0, scale: mode === 'val' ? 1.04 : 1 }} exit={{ opacity: 0, y: -8 }} transition={spring}>
            <Readout p={cur} />
          </motion.div>
        )}
        {mode === 'sel' && (
          <motion.ul key="list" className="surface-list" initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 12 }} transition={spring}>
            {spec.params.map((p) => (
              <li key={p.key} className={p.key === spec.sel ? 'on' : ''}>
                {p.key === spec.sel && <motion.span layoutId="surface-pill" className="surface-pill" transition={spring} />}
                <span className="surface-label">{p.label}</span>
                <span className="surface-val">{p.fmt ? p.fmt(p.value) : p.value}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The same settings in the panel: one chip per setting, and a thumb slider for the chosen one. */
export function ParamPicker({ spec }: { spec: SurfaceSpec }) {
  const cur = spec.params.find((p) => p.key === spec.sel) ?? spec.params[0]
  if (!cur) return null
  return (
    <div className="param-picker">
      <div className="chips scroll-x">
        {spec.params.map((p) => (
          <motion.button key={p.key} whileTap={{ scale: 0.92 }} className={`chip ${p.key === cur.key ? 'on' : ''}`} onClick={() => spec.setSel(p.key)}>
            {p.key === cur.key && <motion.span layoutId="param-chip" className="chip-pill" transition={spring} />}
            <span className="chip-text">{p.label}</span>
            {p.value !== (p.reset ?? 0) && <span className="chip-dot" />}
          </motion.button>
        ))}
      </div>
      <label className="thumb-slider">
        <input
          type="range"
          min={cur.min}
          max={cur.max}
          value={cur.value}
          aria-label={cur.label}
          style={{ ['--track' as string]: trackCss(cur) }}
          onPointerDown={spec.onBegin}
          onPointerUp={spec.onEnd}
          onKeyDown={spec.onBegin}
          onKeyUp={spec.onEnd}
          onChange={(e) => {
            const v = Number(e.target.value)
            tick(cur, cur.value, v)
            cur.onChange(v)
          }}
          onDoubleClick={() => cur.onChange(cur.reset ?? 0)}
        />
        <output>{cur.fmt ? cur.fmt(cur.value) : cur.value}</output>
      </label>
      <p className="hint">Slide sideways on the story to adjust, up or down to switch. Tap the story to hide the controls.</p>
    </div>
  )
}
