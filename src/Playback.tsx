// Playback on the story itself: a Stories-style progress line along the top edge you can drag to scrub, a small
// play/time pill in the corner, and sound badges on every clip that has sound (bars dance while it's heard; tap to
// mute or unmute).
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useSyncExternalStore, type PointerEvent } from 'react'
import { soundingAt } from './audio'
import { liveUse, liveVersion, onLive } from './live'
import { onProxies, proxyProgress, proxyState, proxyVersion } from './proxies'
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

/** The thin Stories-style line along the top of the story: shows progress, drag it to scrub. */
export function ProgressLine({ player }: { player: Player }) {
  const { time, duration } = usePlayer(player)
  const bar = useRef<HTMLDivElement>(null)
  const scrubbing = useRef(false)
  const seekTo = (e: PointerEvent) => {
    const r = bar.current!.getBoundingClientRect()
    player.seek(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * duration)
  }
  const f = duration ? Math.min(1, time / duration) : 0
  return (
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
  )
}

/** Play/pause and the time, in the top bar. Tap the time to drop the timeline down. In photo mode it shows the
 *  frame the photo is taken from instead (tap it to pick another). */
export function PlayControl({ player, open, onToggle, photoAt }: { player: Player; open: boolean; onToggle: () => void; photoAt: number | null }) {
  const { time, playing, duration } = usePlayer(player)
  const photo = photoAt !== null
  return (
    <motion.div className={`play-pill ${open ? 'open' : ''} ${photo ? 'photo' : ''}`} layout transition={SPRING}>
      {photo ? (
        <span className="pp-play pp-cam" aria-hidden>
          {Icon.camera}
        </span>
      ) : (
        <motion.button className="pp-play" onClick={() => (playing ? player.pause() : player.play())} whileTap={{ scale: 0.85 }} aria-label={playing ? 'Pause' : 'Play'}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span key={playing ? 'p' : 'r'} initial={{ scale: 0.3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.3, opacity: 0 }} transition={SPRING}>
              {playing ? Icon.pause : Icon.play}
            </motion.span>
          </AnimatePresence>
        </motion.button>
      )}
      <motion.button className="pp-time" onClick={onToggle} whileTap={{ scale: 0.9 }} aria-label={photo ? 'Choose the frame for the photo' : open ? 'Hide timeline' : 'Show timeline'} aria-expanded={open}>
        {clock(photo ? photoAt : time)}
        {!photo && <span className="pp-of"> / {clock(duration)}</span>}
      </motion.button>
    </motion.div>
  )
}

/** The timeline that drops down from the top bar: a big scrubber, the time, and the story length. In photo mode it
 *  picks the photo's frame. */
export function Timeline({ player, onLength, lengthOpen, photoAt, onPhotoAt }: {
  player: Player
  onLength: () => void
  lengthOpen: boolean
  photoAt: number | null
  onPhotoAt: (t: number) => void
}) {
  const { time, duration } = usePlayer(player)
  const photo = photoAt !== null
  const value = photo ? Math.min(photoAt, duration) : time
  return (
    <motion.div className={`timeline ${photo ? 'photo' : ''}`} initial={{ y: -16, opacity: 0, scaleY: 0.8 }} animate={{ y: 0, opacity: 1, scaleY: 1 }} exit={{ y: -12, opacity: 0, scaleY: 0.85, transition: { duration: 0.14 } }} transition={SPRING}>
      <span className="tl-time">{photo ? Icon.camera : null}{clock(value)}</span>
      <input
        className="scrub"
        type="range"
        min={0}
        max={duration || 1}
        step={0.01}
        value={value}
        aria-label={photo ? 'Frame for the photo' : 'Position'}
        onChange={(e) => {
          const t = Number(e.target.value)
          if (photo) onPhotoAt(t)
          player.seek(t)
        }}
      />
      {photo ? (
        <span className="tl-note">Frame</span>
      ) : (
        <motion.button className={`tl-len ${lengthOpen ? 'on' : ''}`} onClick={onLength} whileTap={{ scale: 0.9 }} aria-label="Story length">
          {Icon.clock} {duration.toFixed(1)}s
        </motion.button>
      )}
    </motion.div>
  )
}

/** Photo / video, in the top bar. The icon flips with a little spin. */
export function ModeToggle({ mode, auto, onToggle }: { mode: 'video' | 'photo'; auto: boolean; onToggle: () => void }) {
  return (
    <motion.button
      className={`icon-btn mode-toggle ${mode}`}
      onClick={() => {
        navigator.vibrate?.(8)
        onToggle()
      }}
      whileTap={{ scale: 0.82 }}
      aria-label={`Making a ${mode}${auto ? ' (auto)' : ''}. Switch to ${mode === 'video' ? 'photo' : 'video'}`}
      title={mode === 'video' ? 'Video' : 'Photo'}
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={mode} className="swap-icon" initial={{ rotate: -90, scale: 0.4, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} exit={{ rotate: 90, scale: 0.4, opacity: 0 }} transition={{ type: 'spring', bounce: 0.45, visualDuration: 0.3 }}>
          {mode === 'video' ? Icon.film : Icon.camera}
        </motion.span>
      </AnimatePresence>
      {auto && <span className="mode-auto" aria-hidden>A</span>}
    </motion.button>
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

/** A spinner on each video whose preview copy is being made: a ring that fills with its progress, or a plain
 *  spinning ring while it waits its turn. */
export function ProxySpinners({ project, k }: { project: Project; k: number }) {
  useSyncExternalStore(onProxies, proxyVersion)
  useSyncExternalStore(onLive, liveVersion)
  const [W, H] = ASPECTS[project.aspect]
  const rects = slotRects(project, W, H)
  // Each waiting clip's top-right corner (panels, then floating media), in screen pixels.
  const spots: { id: string; right: number; top: number; size: number }[] = []
  project.order.forEach((id, i) => {
    const r = rects[i]
    if (r) spots.push({ id, right: (r[0] + r[2]) * k, top: r[1] * k, size: Math.min(r[2], r[3]) * k })
  })
  for (const l of project.layers) {
    if (l.type !== 'media' || l.hidden) continue
    const m = project.items.find((it) => it.id === l.itemId)
    if (!m) continue
    const { hw, hh } = mediaBox(l, m, W)
    spots.push({ id: m.id, right: (l.x * W + hw) * k, top: (l.y * H - hh) * k, size: Math.min(hw, hh) * 2 * k })
  }
  const pending = spots.filter(({ id }) => {
    const st = proxyState(id)
    return st === 'queued' || st === 'building'
  })
  const live = liveUse().clips
  return (
    <>
      <AnimatePresence>
        {pending.map(({ id, right, top, size }) => {
          const p = proxyProgress(id)
          const d = Math.round(Math.max(24, Math.min(36, size * 0.2)))
          const r = d / 2 - 3
          const c = 2 * Math.PI * r
          const inset = Math.max(4, Math.min(10, size * 0.05))
          return (
            <motion.div
              key={id}
              className="proxy-spin"
              style={{ left: right - inset - d / 2, top: top + inset + d / 2, width: d, height: d }}
              initial={{ opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.25, transition: { duration: 0.25 } }}
              transition={SPRING}
              role="status"
              aria-label={p === null ? 'Waiting to prepare this video' : `Preparing this video, ${Math.round(p * 100)}%`}
            >
              <svg width={d} height={d} className={p === null ? 'waiting' : ''}>
                <circle cx={d / 2} cy={d / 2} r={r} className="ps-track" />
                <circle cx={d / 2} cy={d / 2} r={r} className="ps-fill" strokeDasharray={c} strokeDashoffset={p === null ? c * 0.72 : c * (1 - Math.max(0.04, p))} />
              </svg>
              {p !== null && d >= 30 && <span>{Math.round(p * 100)}</span>}
            </motion.div>
          )
        })}
      </AnimatePresence>
      <AnimatePresence>
        {pending.length > 0 && (
          <motion.div className="prep-note" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={SPRING} role="status">
            Preparing {pending.length} video{pending.length === 1 ? '' : 's'}
            {live > 0 && <span> · {live} playing live</span>}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
