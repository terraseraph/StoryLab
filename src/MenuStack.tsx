// The stacked menu. The level you're in is the front row (a row of tools, or a panel). The levels you came from
// lift up behind it as slim frosted strips that keep the tool you tapped lit; tap a strip to go back to it. The
// strips rise over the bottom of the story instead of pushing it up, so the story never shrinks. Past two strips,
// older levels fold into a breadcrumb pill.
import { AnimatePresence, motion } from 'motion/react'
import type { CSSProperties, ReactNode } from 'react'

/** What each part of the story is shown in: menus, rings and labels share these. */
export const HUE = {
  story: '#f2b134',
  panel: '#5ba7f7',
  layer: '#ff6b9a',
  filter: '#c9a0f0',
  style: '#3dd68c',
  sound: '#4fd1c5',
  danger: '#ff8a8a',
} as const

export interface ToolDef {
  key: string
  icon: ReactNode
  label: string
  onClick: () => void
  /** Tint; defaults to its row's colour. */
  color?: string
  /** Opens another level (shows a dot). */
  opens?: boolean
  /** Toggled on (e.g. Loops, Its sound). */
  on?: boolean
  disabled?: boolean
}

export interface Level {
  id: string
  label: string
  color: string
  /** A row of tools… */
  tools?: ToolDef[]
  /** …or a panel. */
  panel?: ReactNode
  /** The tool in this level that leads to the next one, kept lit while it's behind. */
  pick?: string
  /** Return to this level. */
  onBack: () => void
}

const MAX_BACK = 2
const SPRING = { type: 'spring', bounce: 0.22, visualDuration: 0.38 } as const
const POP = { type: 'spring', bounce: 0.45, visualDuration: 0.32 } as const
const hue = (c: string) => ({ ['--c' as string]: c }) as CSSProperties

function Row({ level }: { level: Level }) {
  return (
    <div className="mrow">
      <div className="mrow-head">
        <i />
        {level.label}
      </div>
      <div className="mrow-tools">
        {level.tools!.map((t, i) => (
          <motion.button
            key={t.key}
            className={`mtool ${t.on ? 'on' : ''}`}
            style={hue(t.color ?? level.color)}
            onClick={() => {
              navigator.vibrate?.(t.opens ? 6 : 4)
              t.onClick()
            }}
            disabled={t.disabled}
            initial={{ opacity: 0, y: 14, scale: 0.7 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...POP, delay: i * 0.025 }}
            whileTap={{ scale: 0.86 }}
          >
            <span className="mico">{t.icon}</span>
            <span className="mlabel">{t.label}</span>
            {t.opens && <span className="mdot" />}
          </motion.button>
        ))}
      </div>
    </div>
  )
}

export function MenuStack({ levels }: { levels: Level[] }) {
  const front = levels[levels.length - 1]
  const behind = levels.slice(0, -1).reverse() // nearest first
  const shown = behind.slice(0, MAX_BACK)
  const folded = behind.slice(MAX_BACK).reverse()
  return (
    <div className="mstack">
      <AnimatePresence initial={false}>
        {shown.map((l, k) => (
          <motion.button
            key={l.id}
            className="mstrip"
            style={{ ...hue(l.color), zIndex: 4 - k }}
            onClick={() => {
              navigator.vibrate?.(5)
              l.onBack()
            }}
            initial={{ y: 30, opacity: 0, scale: 0.98 }}
            animate={{ y: -k * 44, opacity: k ? 0.88 : 1, scale: 1 - (k + 1) * 0.035 }}
            exit={{ y: 40, opacity: 0, transition: { duration: 0.18 } }}
            transition={SPRING}
            aria-label={`Back to ${l.label}`}
          >
            <span className="mstrip-head">
              <i />
              {l.label}
            </span>
            {l.tools && (
              <span className="mstrip-tools">
                {l.tools.map((t) => (
                  <span key={t.key} className={`mmini ${t.label === l.pick ? 'picked' : ''}`} style={hue(t.color ?? l.color)}>
                    {t.icon}
                  </span>
                ))}
              </span>
            )}
          </motion.button>
        ))}
      </AnimatePresence>
      <AnimatePresence>
        {folded.length > 0 && (
          <motion.div className="mpocket" initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1, y: -MAX_BACK * 44 }} exit={{ opacity: 0, scale: 0.8 }} transition={SPRING}>
            {folded.map((l) => (
              <button key={l.id} className="mcrumb" style={hue(l.color)} onClick={l.onBack}>
                <i />
                {l.label} ›
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={front.id}
          className={`mfront ${front.panel ? 'is-panel' : ''}`}
          style={hue(front.color)}
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 50, opacity: 0, transition: { duration: 0.16 } }}
          transition={SPRING}
        >
          {front.panel ?? <Row level={front} />}
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
