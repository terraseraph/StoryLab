// Everything in the story, top to bottom: grab what's buried, reorder by dragging, hide, lock or delete.
import { motion, Reorder, useDragControls } from 'motion/react'
import { useEffect, useRef } from 'react'
import { Icon } from './icons'
import { resource } from './media'
import type { Layer, MediaItem, Project } from './model'
import { cssFill, FONTS } from './render'
import { Sheet, SPRING } from './Sheets'
import { ICONS } from './stickers'
import type { Selection } from './Stage'

export function ItemThumb({ item }: { item: MediaItem | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const t = item && resource(item.id)?.thumb
    if (!c || !t) return
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, c.width, c.height)
    const s = Math.max(c.width / t.width, c.height / t.height)
    ctx.drawImage(t, (c.width - t.width * s) / 2, (c.height - t.height * s) / 2, t.width * s, t.height * s)
  }, [item])
  if (item?.kind === 'color') return <span className="layer-thumb" style={{ background: cssFill(item.color ?? '#fff') }} />
  return <canvas ref={ref} className="layer-thumb" width={88} height={88} />
}

function layerName(l: Layer, p: Project) {
  if (l.type === 'text') return l.text.trim().split('\n')[0] || 'Empty text'
  if (l.type === 'sticker') return l.kind === 'emoji' ? `Sticker ${l.value}` : l.kind === 'icon' ? `${ICONS[l.value]?.label ?? 'Icon'} sticker` : `${l.kind === 'tag' ? 'Tag' : 'Bubble'} · ${l.value.split('\n')[0]}`
  const m = p.items.find((it) => it.id === l.itemId)
  if (!m) return 'Media'
  return m.kind === 'color' ? 'Colour block' : m.kind === 'anim' ? 'GIF' : m.kind === 'video' ? 'Video' : 'Photo'
}

function Row({ l, project, selected, onSelect, onToggle, onRemove, onBegin, onEnd }: {
  l: Layer
  project: Project
  selected: boolean
  onSelect: () => void
  onToggle: (key: 'hidden' | 'locked') => void
  onRemove: () => void
  onBegin: () => void
  onEnd: () => void
}) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={l.id}
      dragListener={false}
      dragControls={controls}
      onDragStart={() => {
        navigator.vibrate?.(10)
        onBegin()
      }}
      onDragEnd={onEnd}
      className={`layer-row ${selected ? 'on' : ''} ${l.hidden ? 'dim' : ''}`}
      whileDrag={{ scale: 1.03, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}
      transition={SPRING}
    >
      <button className="layer-main" onClick={onSelect}>
        {l.type === 'text' ? (
          <span className="layer-thumb text" style={{ color: l.style === 'pill' ? '#111' : l.color, background: l.style === 'pill' ? l.color : undefined, font: FONTS[l.font].replace('{s}', '20') }}>
            Aa
          </span>
        ) : l.type === 'sticker' ? (
          <span className="layer-thumb sticker" style={{ color: l.color }}>
            {l.kind === 'emoji' ? l.value : l.kind === 'icon' ? <svg viewBox="0 0 24 24" width="22" height="22"><path d={ICONS[l.value]?.d} fill={ICONS[l.value]?.fill ? 'currentColor' : 'none'} stroke={ICONS[l.value]?.fill ? 'none' : 'currentColor'} strokeWidth="2.2" strokeLinecap="round" /></svg> : l.kind === 'tag' ? '#' : '💬'}
          </span>
        ) : (
          <ItemThumb item={project.items.find((m) => m.id === l.itemId)} />
        )}
        <span className="layer-name">{layerName(l, project)}</span>
      </button>
      <motion.button whileTap={{ scale: 0.8 }} className="icon-btn sm" onClick={() => onToggle('hidden')} aria-label={l.hidden ? 'Show' : 'Hide'}>
        {l.hidden ? Icon.eyeOff : Icon.eye}
      </motion.button>
      <motion.button whileTap={{ scale: 0.8 }} className={`icon-btn sm ${l.locked ? 'lit' : ''}`} onClick={() => onToggle('locked')} aria-label={l.locked ? 'Unlock' : 'Lock'}>
        {l.locked ? Icon.lock : Icon.unlock}
      </motion.button>
      <motion.button whileTap={{ scale: 0.8 }} className="icon-btn sm" onClick={onRemove} aria-label="Delete">
        {Icon.trash}
      </motion.button>
      <span className="grip" onPointerDown={(e) => controls.start(e)} aria-label="Drag to reorder">
        {Icon.grip}
      </span>
    </Reorder.Item>
  )
}

export function LayersSheet({ project, selection, onSelect, onLive, onChange, onBegin, onEnd, onBackground, onClose }: {
  project: Project
  selection: Selection
  onSelect: (s: Selection) => void
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onBegin: () => void
  onEnd: () => void
  onBackground: () => void
  onClose: () => void
}) {
  const top = [...project.layers].reverse().map((l) => l.id)
  return (
    <Sheet title="Layers" onClose={onClose}>
      {project.layers.length > 0 && <p className="sub">On top · drag to reorder</p>}
      <Reorder.Group
        axis="y"
        values={top}
        onReorder={(ids: string[]) => onLive({ ...project, layers: [...ids].reverse().map((id) => project.layers.find((l) => l.id === id)!) })}
        className="layer-list"
      >
        {top.map((id) => {
          const l = project.layers.find((x) => x.id === id)!
          return (
            <Row
              key={id}
              l={l}
              project={project}
              selected={selection?.kind === 'layer' && selection.id === id}
              onSelect={() => onSelect({ kind: 'layer', id })}
              onToggle={(key) => onChange({ ...project, layers: project.layers.map((x) => (x.id === id ? { ...x, [key]: !x[key] } : x)) })}
              onRemove={() => {
                const rest = project.layers.filter((x) => x.id !== id)
                const gone = l.type === 'media' && !rest.some((x) => x.type === 'media' && x.itemId === l.itemId)
                onChange({ ...project, layers: rest, items: gone && l.type === 'media' ? project.items.filter((m) => m.id !== l.itemId) : project.items })
                if (selection?.kind === 'layer' && selection.id === id) onSelect(null)
              }}
              onBegin={onBegin}
              onEnd={onEnd}
            />
          )
        })}
      </Reorder.Group>
      {project.order.length > 0 && <p className="sub">Layout panels</p>}
      <div className="layer-list">
        {project.order.map((id, i) => {
          const m = project.items.find((x) => x.id === id)
          return (
            <motion.button
              key={id}
              className={`layer-row ${selection?.kind === 'slot' && selection.index === i ? 'on' : ''}`}
              onClick={() => onSelect({ kind: 'slot', index: i })}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ ...SPRING, delay: i * 0.03 }}
            >
              <span className="layer-main">
                <ItemThumb item={m} />
                <span className="layer-name">
                  Panel {i + 1} · {m?.kind === 'color' ? 'Colour' : m?.kind === 'video' ? 'Video' : m?.kind === 'anim' ? 'GIF' : 'Photo'}
                </span>
              </span>
            </motion.button>
          )
        })}
        <button className="layer-row" onClick={onBackground}>
          <span className="layer-main">
            <span className="layer-thumb" style={{ background: cssFill(project.background) }} />
            <span className="layer-name">Background</span>
          </span>
        </button>
      </div>
    </Sheet>
  )
}
