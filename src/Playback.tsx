// Playback on the story itself: a Stories-style progress line along the top edge you can drag to scrub, a small
// play/time pill in the corner, and sound badges on every clip that has sound (bars dance while it's heard; tap to
// mute or unmute).
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useSyncExternalStore, type PointerEvent } from 'react'
import { soundingAt } from './audio'
import { Icon } from './icons'
import { mediaBox, slotRects } from './render'
import { ASPECTS, type Project } from './model'
import type { Player } from './player'

const SPRING = { type: 'spring', bounce: 0.35, visualDuration: 0.3 } as const
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function usePlayer(player: Player) {
  const time = useSyncExternalStore(player.subscribe, () => player.time)
  const playing = useSyncExternalStore(player.subscribe, () => player.playing)
  const duration = useSyncExternalStore(player.subscribe, () => player.duration)
  return { time, playing, duration }
}

/** Animated level bars: dance while `on`. */
export function Eq({ on }: { on: boolean }) {
  return (
    <span className={`eq ${on ? 'on' : ''}`} aria-hidden>
      <i />
      <i />
      <i />
    </span>
  )
}

export function Transport({ player, onLength, lengthOpen }: { player: Player; onLength: () => void; lengthOpen: boolean }) {
  const { time, playing, duration } = usePlayer(player)
  const bar = useRef<HTMLDivElement>(null)
  const scrubbing = useRef(false)
  const seekTo = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect()
    player.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration)
  }
  const f = duration ? Math.min(1, time / duration) : 0
  return (
    <>
      <div
        ref={bar}
        className="progress-line"
        role="slider"
        aria-label="Position"
        aria-valuenow={Math.round(time * 10) / 10}
        onPointerDown={(e) => {
          e.stopPropagation()
          ;(e.target as Element).setPointerCapture(e.pointerId)
          scrubbing.current = true
          player.pause()
          seekTo(e)
        }}
        onPointerMove={(e) => scrubbing.current && seekTo(e)}
        onPointerUp={() => (scrubbing.current = false)}
        onPointerCancel={() => (scrubbing.current = false)}
      >
        <span className="progress-track">
          <span className="progress-fill" style={{ width: `${f * 100}%` }} />
        </span>
      </div>
      <div className="play-pill">
        <motion.button className="pp-play" onClick={() => (playing ? player.pause() : player.play())} whileTap={{ scale: 0.85 }} aria-label={playing ? 'Pause' : 'Play'}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={playing ? 'p' : 'r'} initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={SPRING}>
              {playing ? Icon.pause : Icon.play}
            </motion.span>
          </AnimatePresence>
        </motion.button>
        <motion.button className={`pp-time ${lengthOpen ? 'on' : ''}`} onClick={onLength} whileTap={{ scale: 0.9 }} aria-label="Story length">
          {clock(time)} <span>/ {clock(duration)}</span>
        </motion.button>
      </div>
    </>
  )
}

export function SoundBadges({ project, player, k, onToggle }: { project: Project; player: Player; k: number; onToggle: (id: string) => void }) {
  const { time, playing } = usePlayer(player)
  const [W, H] = ASPECTS[project.aspect]
  const rects = slotRects(project, W, H)
  const spots: { id: string; x: number; y: number }[] = []
  project.order.forEach((id, i) => {
    const r = rects[i]
    // Clear of the play pill in the top-right corner.
    if (r) spots.push({ id, x: (r[0] + r[2]) * k - 8, y: Math.max(r[1] * k + 8, 60) })
  })
  for (const l of project.layers) {
    if (l.type !== 'media' || l.hidden) continue
    const m = project.items.find((it) => it.id === l.itemId)
    if (!m) continue
    const { hw, hh } = mediaBox(l, m, W)
    spots.push({ id: m.id, x: (l.x * W + hw) * k - 8, y: (l.y * H - hh) * k + 8 })
  }
  return (
    <>
      {spots.map(({ id, x, y }) => {
        const m = project.items.find((it) => it.id === id)
        if (!m || m.kind !== 'video' || !m.hasAudio) return null
        const heard = playing && m.soundOn && soundingAt(m, time)
        return (
          <motion.button
            key={id}
            className={`sound-badge ${m.soundOn ? 'on' : 'off'}`}
            style={{ left: x, top: y }}
            onClick={(e) => {
              e.stopPropagation()
              navigator.vibrate?.(6)
              onToggle(id)
            }}
            onPointerDown={(e) => e.stopPropagation()}
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            whileTap={{ scale: 0.85 }}
            transition={SPRING}
            aria-label={m.soundOn ? 'Mute this clip' : 'Unmute this clip'}
          >
            {m.soundOn ? <Eq on={heard} /> : Icon.mute}
          </motion.button>
        )
      })}
    </>
  )
}
