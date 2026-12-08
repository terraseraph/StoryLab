// "Choose a layout": the step right after import, so the auto layout is visible and easy to change. Big swipeable
// previews made from your own media; the suggested one comes first, and the one in the middle plays live. Below,
// your media: tap any of it to float it on top instead of putting it in the layout.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { floatItems } from './actions'
import { Icon } from './icons'
import { Dividers } from './Dividers'
import { bestLayout, layoutById, layoutsFor, layoutTree } from './layouts'
import { resource } from './media'
import { ASPECTS, turned, type Aspect, type MediaItem, type Project } from './model'
import { Player } from './player'
import { FRAME_PRESETS } from './Panels'
import { cssFill } from './render'
import type { Node } from './split'
import { SPRING, StoryThumb } from './Sheets'

function LiveCard({ project, width }: { project: Project; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [W, H] = ASPECTS[project.aspect]
  const height = Math.round((width * H) / W)
  const latest = useRef(project)
  latest.current = project
  const player = useRef<Player | null>(null)
  const key = `${project.layoutId}|${project.order.join()}|${project.layers.length}`
  // One small silent player per live card; rebuilt only when the layout, media split, shape or size changes.
  useEffect(() => {
    const c = ref.current!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = Math.round(width * dpr)
    c.height = Math.round(height * dpr)
    // A small decode budget: this card is a preview of a preview.
    const pl = new Player(350_000)
    player.current = pl
    pl.attach(c)
    pl.setProject(latest.current)
    pl.play({ silent: true })
    return () => {
      pl.pause()
      pl.detach()
      player.current = null
    }
  }, [key, project.aspect, width, height])
  // Divider drags redraw without restarting playback.
  useEffect(() => {
    player.current?.setProject(project)
  }, [project])
  return <canvas ref={ref} style={{ width, height }} />
}

function MediaChip({ item, floating, onToggle }: { item: MediaItem; floating: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const t = resource(item.id)?.thumb
    if (!c || !t) return
    const ctx = c.getContext('2d')!
    const s = Math.max(c.width / t.width, c.height / t.height)
    ctx.drawImage(t, (c.width - t.width * s) / 2, (c.height - t.height * s) / 2, t.width * s, t.height * s)
  }, [item.id])
  return (
    <motion.button
      className={`media-chip ${floating ? 'floating' : ''}`}
      onClick={onToggle}
      whileTap={{ scale: 0.9 }}
      aria-pressed={floating}
      aria-label={`${item.name}: ${floating ? 'on top' : 'in the layout'}`}
      layout
      transition={SPRING}
    >
      {item.kind === 'color' ? <span className="mc-thumb" style={{ background: cssFill(item.color ?? '#fff') }} /> : <canvas ref={ref} className="mc-thumb" width={104} height={104} />}
      <motion.span className="mc-tag" key={floating ? 'f' : 'l'} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', bounce: 0.5, visualDuration: 0.25 }}>
        {floating ? Icon.sticker : Icon.layout}
      </motion.span>
    </motion.button>
  )
}

export function LayoutPicker({ project, onPick, onClose }: {
  project: Project
  onPick: (layoutId: string, aspect: Aspect, floating: string[], tree: Node | null, style: Partial<Project> | null) => void
  onClose: () => void
}) {
  const [aspect, setAspect] = useState<Aspect>(project.aspect)
  const [floating, setFloating] = useState<string[]>([])
  const [W, H] = ASPECTS[aspect]
  // The story as it would be with the chosen items floated (still without a layout).
  // A frame style tried on here (null = keep the story's own).
  const [style, setStyle] = useState<string | null>(null)
  const preset = FRAME_PRESETS.find((f) => f.label === style)
  const base = useMemo(() => floatItems({ ...project, aspect, ...(preset?.p ?? {}) }, floating), [project, aspect, floating, preset])
  const n = base.order.length
  const suggested = useMemo(() => {
    if (!n) return ''
    const aspects = base.order.map((id) => {
      const m = base.items.find((it) => it.id === id)!
      return m.kind === 'color' ? W / H : turned(m).w / turned(m).h
    })
    return bestLayout(aspects, W / H).id
  }, [base, n, W, H])
  const layouts = useMemo(() => {
    if (!n) return [{ id: '', name: 'All on top' }]
    const all = layoutsFor(n)
    return [...all.filter((l) => l.id === suggested), ...all.filter((l) => l.id !== suggested)]
  }, [n, suggested])
  const startIndex = Math.max(0, layouts.findIndex((l) => l.id === (aspect === project.aspect && project.layoutId && !floating.length ? project.layoutId : suggested)))
  const [active, setActive] = useState(startIndex)
  const scroller = useRef<HTMLDivElement>(null)
  // Dividers moved or tilted on the layout in the middle; a different layout starts fresh.
  const [tree, setTree] = useState<Node | null>(null)
  // A divider drag ends with a release over the card; that isn't a tap on the card.
  const dividerAt = useRef(0)
  useEffect(() => setTree(null), [active, aspect, n])

  // Card size: as big as fits, phone first (leaving room for the media row).
  const [box, setBox] = useState({ w: 360, h: 600 })
  useEffect(() => {
    const fit = () => setBox({ w: Math.min(window.innerWidth, 520), h: window.innerHeight })
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [])
  const cardW = Math.round(Math.min(box.w * 0.62, ((box.h - 440) * W) / H))
  const step = cardW + 16

  useEffect(() => {
    scroller.current?.scrollTo({ left: startIndex * step, behavior: 'instant' as ScrollBehavior })
    setActive(startIndex)
  }, [aspect, step, startIndex, n])

  // Only play the middle card once the swipe has settled, so swiping past cards doesn't spin decoders up and down.
  const [settled, setSettled] = useState(true)
  const settleTimer = useRef(0)
  const onScroll = () => {
    setSettled(false)
    clearTimeout(settleTimer.current)
    settleTimer.current = window.setTimeout(() => setSettled(true), 280)
    const el = scroller.current
    if (!el) return
    const i = Math.max(0, Math.min(layouts.length - 1, Math.round(el.scrollLeft / step)))
    if (i !== active) {
      setActive(i)
      navigator.vibrate?.(4)
    }
  }
  const go = (i: number) => scroller.current?.scrollTo({ left: i * step, behavior: 'smooth' })
  const pick = layouts[Math.min(active, layouts.length - 1)]
  const media = project.order.map((id) => project.items.find((m) => m.id === id)!).filter(Boolean)
  const toggle = (id: string) => {
    navigator.vibrate?.(6)
    setFloating((f) => (f.includes(id) ? f.filter((x) => x !== id) : [...f, id]))
  }
  const use = () => pick && onPick(pick.id, aspect, floating, tree, preset?.p ?? null)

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
      <div className="chips center scroll-x aspect-row">
        {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
          <motion.button whileTap={{ scale: 0.9 }} key={a} className={`chip seg ${aspect === a ? 'on' : ''}`} onClick={() => setAspect(a)}>
            {aspect === a && <motion.span layoutId="picker-aspect" className="chip-pill" transition={SPRING} />}
            <span className="chip-text">{a}</span>
          </motion.button>
        ))}
      </div>
      <div className="picker-track" ref={scroller} onScroll={onScroll} style={{ ['--pad' as string]: `calc(50% - ${cardW / 2}px)` }}>
        {layouts.map((l, i) => {
          const on = i === active
          const p = { ...base, layoutId: l.id, tree: on ? tree : null }
          const layout = layoutById(l.id)
          const cuts = on && layout ? (tree ?? layoutTree(layout)) : null
          const cardH = Math.round((cardW * H) / W)
          return (
            <motion.button
              key={`${l.id}|${aspect}|${n}`}
              className={`picker-card ${on ? 'on' : ''}`}
              style={{ width: cardW }}
              onClick={(e) => {
                if ((e.target as Element).closest('.dividers') || performance.now() - dividerAt.current < 450) return
                if (on) use()
                else go(i)
              }}
              initial={{ opacity: 0, y: 30, scale: 0.9 }}
              animate={{ opacity: on ? 1 : 0.55, y: 0, scale: on ? 1 : 0.9 }}
              transition={{ ...SPRING, delay: Math.min(i, 4) * 0.04 }}
              whileTap={{ scale: on ? 0.97 : 0.88 }}
            >
              {on && settled ? <LiveCard project={p} width={cardW} /> : <StoryThumb project={p} width={cardW} layers />}
              {cuts && <Dividers tree={cuts} width={cardW} height={cardH} show="all" onBegin={() => (dividerAt.current = performance.now())} onLive={setTree} onEnd={() => (dividerAt.current = performance.now())} />}
              {l.id === suggested && n > 0 && <span className="badge">Suggested</span>}
            </motion.button>
          )
        })}
      </div>
      <div className="picker-foot">
        <motion.p key={`${pick?.id}${n}`} className="picker-name" initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={SPRING}>
          {pick?.name} {n > 0 && <span>· {Math.min(active, layouts.length - 1) + 1} of {layouts.length}</span>}
        </motion.p>
        {layouts.length > 1 && (
          <div className="dots">
            {layouts.map((l, i) => (
              <motion.span key={l.id} className="dot" animate={{ width: i === active ? 18 : 6, opacity: i === active ? 1 : 0.4 }} transition={SPRING} />
            ))}
          </div>
        )}
        {n > 0 && (
          <div className="picker-styles" role="group" aria-label="Frame style">
            <span className="ps-label">Style</span>
            {FRAME_PRESETS.map((f, i) => {
              const on = style === f.label
              return (
                <motion.button
                  key={f.label}
                  className={`ps-chip ${on ? 'on' : ''}`}
                  onClick={() => {
                    navigator.vibrate?.(5)
                    setStyle(on ? null : f.label)
                  }}
                  aria-pressed={on}
                  whileTap={{ scale: 0.9 }}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ ...SPRING, delay: 0.1 + i * 0.03 }}
                >
                  <StoryThumb project={{ ...project, aspect, ...f.p, layoutId: pick?.id ?? project.layoutId, tree: null, layers: [] }} width={16} />
                  {f.label}
                </motion.button>
              )
            })}
          </div>
        )}
        {pick?.id && <p className="picker-media-hint">Drag a divider to resize · tap it, then drag its ends to tilt</p>}
        {media.length > 0 && (
          <div className="picker-media">
            <p className="picker-media-hint">
              Tap to switch between <b>{Icon.layout} in the layout</b> and <b className="f">{Icon.sticker} on top</b>
            </p>
            <div className="media-row">
              {media.map((m) => (
                <MediaChip key={m.id} item={m} floating={floating.includes(m.id)} onToggle={() => toggle(m.id)} />
              ))}
            </div>
          </div>
        )}
        <motion.button className="big-btn primary" whileTap={{ scale: 0.95 }} onClick={use}>
          {Icon.check}
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={n === 0 ? 'top' : 'layout'} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -10, opacity: 0 }} transition={SPRING}>
              {n === 0 ? 'Use, all on top' : floating.length ? `Use this layout + ${floating.length} on top` : 'Use this layout'}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      </div>
    </motion.div>
  )
}
