// "Choose a layout": the step right after import, so the auto layout is visible and easy to change. Big swipeable
// previews made from your own media; the suggested one comes first, and the one in the middle plays live.
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './icons'
import { bestLayout, layoutsFor } from './layouts'
import { ASPECTS, turned, type Aspect, type Project } from './model'
import { Player } from './player'
import { SPRING, StoryThumb } from './Sheets'

function LiveCard({ project, width }: { project: Project; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [W, H] = ASPECTS[project.aspect]
  const height = Math.round((width * H) / W)
  const latest = useRef(project)
  latest.current = project
  // One small silent player per live card; rebuilt only when the layout, shape or size changes.
  useEffect(() => {
    const c = ref.current!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = Math.round(width * dpr)
    c.height = Math.round(height * dpr)
    const pl = new Player()
    pl.attach(c)
    pl.setProject({ ...latest.current, layers: [] })
    pl.play({ silent: true })
    return () => pl.detach()
  }, [project.layoutId, project.aspect, width, height])
  return <canvas ref={ref} style={{ width, height }} />
}

export function LayoutPicker({ project, onPick, onClose }: { project: Project; onPick: (layoutId: string, aspect: Aspect) => void; onClose: () => void }) {
  const [aspect, setAspect] = useState<Aspect>(project.aspect)
  const n = project.order.length
  const [W, H] = ASPECTS[aspect]
  const suggested = useMemo(() => {
    const aspects = project.order.map((id) => {
      const m = project.items.find((it) => it.id === id)!
      return m.kind === 'color' ? W / H : turned(m).w / turned(m).h
    })
    return bestLayout(aspects, W / H).id
  }, [project, W, H])
  const layouts = useMemo(() => {
    const all = layoutsFor(n)
    return [...all.filter((l) => l.id === suggested), ...all.filter((l) => l.id !== suggested)]
  }, [n, suggested])
  const startIndex = Math.max(0, layouts.findIndex((l) => l.id === (aspect === project.aspect && project.layoutId ? project.layoutId : suggested)))
  const [active, setActive] = useState(startIndex)
  const scroller = useRef<HTMLDivElement>(null)

  // Card size: as big as fits, phone first.
  const [box, setBox] = useState({ w: 360, h: 600 })
  useEffect(() => {
    const fit = () => setBox({ w: Math.min(window.innerWidth, 520), h: window.innerHeight })
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  const cardW = Math.round(Math.min(box.w * 0.62, ((box.h - 300) * W) / H))
  const step = cardW + 16

  useEffect(() => {
    scroller.current?.scrollTo({ left: startIndex * step, behavior: 'instant' as ScrollBehavior })
    setActive(startIndex)
  }, [aspect, step, startIndex])

  const onScroll = () => {
    const el = scroller.current
    if (!el) return
    const i = Math.max(0, Math.min(layouts.length - 1, Math.round(el.scrollLeft / step)))
    if (i !== active) {
      setActive(i)
      navigator.vibrate?.(4)
    }
  }
  const go = (i: number) => scroller.current?.scrollTo({ left: i * step, behavior: 'smooth' })
  const pick = layouts[active]

  return (
    <motion.div className="picker" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <div className="picker-head">
        <motion.button whileTap={{ scale: 0.85 }} className="icon-btn" onClick={onClose} aria-label="Back">
          {Icon.back}
        </motion.button>
        <motion.h2 initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={SPRING}>
          Choose a layout
        </motion.h2>
        <span style={{ width: 44 }} />
      </div>
      <div className="chips center">
        {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
          <motion.button whileTap={{ scale: 0.9 }} key={a} className={`chip seg ${aspect === a ? 'on' : ''}`} onClick={() => setAspect(a)}>
            {aspect === a && <motion.span layoutId="picker-aspect" className="chip-pill" transition={SPRING} />}
            <span className="chip-text">{a}</span>
          </motion.button>
        ))}
      </div>
      <div className="picker-track" ref={scroller} onScroll={onScroll} style={{ ['--pad' as string]: `calc(50% - ${cardW / 2}px)` }}>
        {layouts.map((l, i) => {
          const p = { ...project, aspect, layoutId: l.id, rects: null }
          const on = i === active
          return (
            <motion.button
              key={l.id + aspect}
              className={`picker-card ${on ? 'on' : ''}`}
              style={{ width: cardW }}
              onClick={() => (on ? onPick(l.id, aspect) : go(i))}
              initial={{ opacity: 0, y: 30, scale: 0.9 }}
              animate={{ opacity: on ? 1 : 0.55, y: 0, scale: on ? 1 : 0.9 }}
              transition={{ ...SPRING, delay: Math.min(i, 4) * 0.04 }}
              whileTap={{ scale: on ? 0.97 : 0.88 }}
            >
              {on ? <LiveCard project={p} width={cardW} /> : <StoryThumb project={p} width={cardW} />}
              {l.id === suggested && <span className="badge">Suggested</span>}
            </motion.button>
          )
        })}
      </div>
      <div className="picker-foot">
        <motion.p key={pick?.id} className="picker-name" initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={SPRING}>
          {pick?.name} <span>· {active + 1} of {layouts.length}</span>
        </motion.p>
        <div className="dots">
          {layouts.map((l, i) => (
            <motion.span key={l.id} className="dot" animate={{ width: i === active ? 18 : 6, opacity: i === active ? 1 : 0.4 }} transition={SPRING} />
          ))}
        </div>
        <motion.button className="big-btn primary" whileTap={{ scale: 0.95 }} onClick={() => pick && onPick(pick.id, aspect)}>
          {Icon.check} Use this layout
        </motion.button>
      </div>
    </motion.div>
  )
}
