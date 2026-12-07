// The sticker tray (emoji, icons, tags, bubbles), the animation picker for text and stickers, sticker colours,
// and a small editor for a tag's or bubble's words.
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import type { Anim, StickerLayer } from './model'
import { Seg } from './Panels'
import { Sheet, SPRING } from './Sheets'
import { ANIMS, BUBBLES, EMOJI, ICONS, TAGS } from './stickers'

type Tab = 'emoji' | 'icon' | 'tag' | 'bubble'
export type NewSticker = Pick<StickerLayer, 'kind' | 'value' | 'variant' | 'color'>

const now = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export function StickerSheet({ onAdd, onClose }: { onAdd: (s: NewSticker) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('emoji')
  const tabs: [Tab, string][] = [
    ['emoji', 'Emoji'],
    ['icon', 'Icons'],
    ['tag', 'Tags'],
    ['bubble', 'Bubbles'],
  ]
  return (
    <Sheet title="Stickers" onClose={onClose}>
      <div className="chips">
        {tabs.map(([k, label]) => (
          <Seg key={k} on={tab === k} onClick={() => setTab(k)} group="sticker-tab">
            {label}
          </Seg>
        ))}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} className={`sticker-grid ${tab}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.18 }}>
          {tab === 'emoji' &&
            EMOJI.map((e, i) => (
              <motion.button key={e} className="st-emoji" onClick={() => onAdd({ kind: 'emoji', value: e, color: '#ffffff' })} whileTap={{ scale: 0.8 }} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...SPRING, delay: Math.min(i, 30) * 0.008 }} aria-label={`Emoji ${e}`}>
                {e}
              </motion.button>
            ))}
          {tab === 'icon' &&
            Object.entries(ICONS).map(([key, ic], i) => (
              <motion.button key={key} className="st-icon" onClick={() => onAdd({ kind: 'icon', value: key, color: ['#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#ffffff'][i % 5] })} whileTap={{ scale: 0.8 }} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...SPRING, delay: i * 0.015 }} aria-label={ic.label}>
                <svg viewBox="0 0 24 24" width="30" height="30" style={{ color: ['#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#ffffff'][i % 5] }}>
                  <path d={ic.d} fill={ic.fill ? 'currentColor' : 'none'} stroke={ic.fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </motion.button>
            ))}
          {tab === 'tag' &&
            TAGS.map((t, i) => (
              <motion.button key={t.variant} className={`st-tag tag-${t.variant}`} onClick={() => onAdd({ kind: 'tag', variant: t.variant, value: t.variant === 'time' ? now() : t.text, color: ['#ff6b9a', '#5ba7f7', '#c9a0f0', '#3dd68c', '#f2b134'][i % 5] })} whileTap={{ scale: 0.92 }} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING, delay: i * 0.04 }}>
                {t.icon && (
                  <svg viewBox="0 0 24 24" width="16" height="16">
                    <path d={ICONS[t.icon].d} fill={ICONS[t.icon].fill ? 'currentColor' : 'none'} stroke={ICONS[t.icon].fill ? 'none' : 'currentColor'} strokeWidth="2.2" />
                  </svg>
                )}
                {t.variant === 'time' ? now() : t.text}
              </motion.button>
            ))}
          {tab === 'bubble' &&
            BUBBLES.map((b, i) => (
              <motion.button key={b.variant} className={`st-bubble bubble-${b.variant}`} onClick={() => onAdd({ kind: 'bubble', variant: b.variant, value: b.text, color: '#f2b134' })} whileTap={{ scale: 0.92 }} initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING, delay: i * 0.05 }}>
                <span>{b.text}</span>
                <small>{b.label}</small>
              </motion.button>
            ))}
        </motion.div>
      </AnimatePresence>
    </Sheet>
  )
}

/** Pick how a text or sticker moves; choosing one replays the story from the start so you see it. */
export function AnimateSheet({ anim, onChange, onClose }: { anim: Anim | undefined; onChange: (a: Anim) => void; onClose: () => void }) {
  return (
    <Sheet title="Animate" onClose={onClose}>
      <div className="anim-grid">
        {ANIMS.map((a, i) => (
          <motion.button
            key={a.key}
            className={`anim-card ${(anim ?? 'none') === a.key ? 'on' : ''}`}
            onClick={() => onChange(a.key)}
            whileTap={{ scale: 0.92 }}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: i * 0.025 }}
          >
            <span className={`anim-demo demo-${a.key}`}>Aa</span>
            <span>{a.label}</span>
          </motion.button>
        ))}
      </div>
      <p className="hint">Entrances replay each time the story starts. Wiggle, pulse and bounce keep going.</p>
    </Sheet>
  )
}

const STICKER_COLORS = ['#ffffff', '#111111', '#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#e5484d', '#c9a0f0', '#4fd1c5', '#ff8a3d']

export function StickerColorSheet({ color, onChange, onClose }: { color: string; onChange: (c: string) => void; onClose: () => void }) {
  return (
    <Sheet title="Colour" onClose={onClose}>
      <div className="swatches">
        {STICKER_COLORS.map((c) => (
          <motion.button key={c} className={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} whileTap={{ scale: 0.85 }} aria-label={`Colour ${c}`} />
        ))}
      </div>
    </Sheet>
  )
}

/** Edit a tag's or bubble's words. */
export function StickerTextEditor({ layer, onChange, onDone }: { layer: StickerLayer; onChange: (value: string) => void; onDone: () => void }) {
  return (
    <div className="text-editor" onClick={(e) => e.target === e.currentTarget && onDone()}>
      <div className="text-top">
        <span className="hint inline">{layer.kind === 'tag' ? 'Tag text' : 'What are they saying?'}</span>
        <button className="pill-btn" onClick={onDone}>
          Done
        </button>
      </div>
      <textarea autoFocus className={`text-input ${layer.kind === 'bubble' ? 'font-round' : 'font-sans'}`} value={layer.value} rows={3} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}
