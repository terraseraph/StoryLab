// Filters, crop, sound (music + voiceover) and style panels.
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { ParamPicker, type SurfaceSpec } from './AdjustSurface'
import { forgetAudio, importAudio, soundingAt } from './audio'
import { Icon } from './icons'
import { isIdentity, PRESETS, thumbLooks } from './looks'
import { registerBlob, resource } from './media'
import { NO_LOOK, type LookPreset, type MediaItem, type Project } from './model'
import type { Player } from './player'
import { cssFill } from './render'
import { ItemThumb } from './LayersSheet'
import { Eq, usePlayer } from './Playback'
import { Sheet, SPRING, StoryThumb } from './Sheets'
import { editedLook, withLook } from './specs'

interface Edit {
  onBegin: () => void
  onEnd: () => void
}

/** A range input that makes one undo step per drag. */
function Slider({ label, value, min, max, onChange, onBegin, onEnd, format }: Edit & {
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        value={value}
        onPointerDown={onBegin}
        onPointerUp={onEnd}
        onKeyDown={onBegin}
        onKeyUp={onEnd}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
      />
      <output>{format ? format(value) : value}</output>
    </label>
  )
}

const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`)

/** A preset swatch: the user's own media through that look. */
function LookThumb({ item, preset, active, onPick }: { item: MediaItem | undefined; preset: LookPreset; active: boolean; onPick: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    const t = item && resource(item.id)?.thumb
    if (!c || !t) return
    const tmp = document.createElement('canvas')
    const ok = thumbLooks().apply(t, t.width, t.height, { ...NO_LOOK, preset }, tmp)
    const src = ok ? tmp : t
    const ctx = c.getContext('2d')!
    const s = Math.max(c.width / t.width, c.height / t.height)
    ctx.drawImage(src, (c.width - t.width * s) / 2, (c.height - t.height * s) / 2, t.width * s, t.height * s)
  }, [item, preset])
  return (
    <button className={`look-thumb ${active ? 'on' : ''}`} onClick={onPick} aria-pressed={active} aria-label={`Look ${PRESETS[preset].label}`}>
      <canvas ref={ref} width={128} height={160} />
      <span>{PRESETS[preset].label}</span>
    </button>
  )
}

export function FiltersSheet({ project, item, scope, setScope, spec, onChange, onClose }: {
  project: Project
  /** The selected panel or floating item, if any: the sheet can then edit just that one. */
  item: MediaItem | undefined
  scope: 'story' | 'panel'
  setScope: (s: 'story' | 'panel') => void
  spec: SurfaceSpec
  onChange: (p: Project) => void
  onClose: () => void
}) {
  const target = scope === 'panel' ? item : undefined
  const look = editedLook(project, target)
  const sample = item ?? project.items.find((m) => m.id === project.order[0] && m.kind !== 'color')
  return (
    <Sheet
      title="Filters"
      onClose={onClose}
      extra={!isIdentity(look) && (
        <button className="chip ghost small" onClick={() => onChange(withLook(project, target, NO_LOOK))}>
          Reset
        </button>
      )}
    >
      {item && (
        <div className="chips">
          <Seg on={scope === 'panel'} onClick={() => setScope('panel')} group="scope">
            This one
          </Seg>
          <Seg on={scope === 'story'} onClick={() => setScope('story')} group="scope">
            Whole story
          </Seg>
          {target?.look && (
            <button className="chip ghost" onClick={() => onChange({ ...project, items: project.items.map((m) => (m.id === target.id ? { ...m, look: null } : m)) })}>
              Match story
            </button>
          )}
        </div>
      )}
      <div className="scroller">
        {(Object.keys(PRESETS) as LookPreset[]).map((k, i) => (
          <motion.div key={k} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...SPRING, delay: i * 0.025 }}>
            <LookThumb item={sample} preset={k} active={look.preset === k} onPick={() => onChange(withLook(project, target, { ...look, preset: k, amount: 1 }))} />
          </motion.div>
        ))}
      </div>
      <ParamPicker spec={spec} />
    </Sheet>
  )
}

/** A segmented choice whose highlight slides between options. */
export function Seg({ on, onClick, group, children }: { on: boolean; onClick: () => void; group: string; children: React.ReactNode }) {
  return (
    <motion.button whileTap={{ scale: 0.92 }} className={`chip seg ${on ? 'on' : ''}`} onClick={onClick}>
      {on && <motion.span layoutId={`seg-${group}`} className="chip-pill" transition={SPRING} />}
      <span className="chip-text">{children}</span>
    </motion.button>
  )
}

export function CropSheet({ item, onLive, onChange, onBegin, onEnd, onClose }: Edit & {
  item: MediaItem
  onLive: (patch: Partial<MediaItem>) => void
  onChange: (patch: Partial<MediaItem>) => void
  onClose: () => void
}) {
  return (
    <Sheet title="Crop & position" onClose={onClose}>
      <div className="chips">
        <button className={`chip ${item.fit === 'cover' ? 'on' : ''}`} onClick={() => onChange({ fit: 'cover', panX: 0, panY: 0 })}>
          Fill
        </button>
        <button className={`chip ${item.fit === 'contain' ? 'on' : ''}`} onClick={() => onChange({ fit: 'contain', panX: 0, panY: 0 })}>
          Fit
        </button>
        <button className="chip" onClick={() => onChange({ rotate: ((item.rotate + 90) % 360) as MediaItem['rotate'], panX: 0, panY: 0 })} aria-label="Rotate 90 degrees">
          {Icon.rotate} Rotate
        </button>
        <button className={`chip ${item.flip ? 'on' : ''}`} onClick={() => onChange({ flip: !item.flip })} aria-label="Flip">
          {Icon.flip} Flip
        </button>
      </div>
      <Slider label="Zoom" min={100} max={600} value={Math.round(item.zoom * 100)} format={(v) => `${v}%`} onChange={(v) => onLive({ zoom: v / 100 })} onBegin={onBegin} onEnd={onEnd} />
      <Slider label="Left/right" min={-100} max={100} value={Math.round(item.panX * 100)} format={signed} onChange={(v) => onLive({ panX: v / 100 })} onBegin={onBegin} onEnd={onEnd} />
      <Slider label="Up/down" min={-100} max={100} value={Math.round(item.panY * 100)} format={signed} onChange={(v) => onLive({ panY: v / 100 })} onBegin={onBegin} onEnd={onEnd} />
      <p className="hint">You can also drag in the panel to move it, and pinch (or scroll on a computer) to zoom.</p>
      <button className="chip ghost reset-chip" onClick={() => onChange({ zoom: 1, panX: 0, panY: 0, fit: 'cover', rotate: 0, flip: false })}>
        {Icon.reset} Reset
      </button>
    </Sheet>
  )
}

export const FRAME_PRESETS: { label: string; p: Partial<Project> }[] = [
  { label: 'Clean', p: { gap: 0, radius: 0, border: 0, background: '#0b0b0f' } },
  { label: 'Comic', p: { gap: 26, radius: 0, border: 8, borderColor: '#111111', background: '#ffffff' } },
  { label: 'Gallery', p: { gap: 40, radius: 0, border: 0, background: '#f4efe6' } },
  { label: 'Soft', p: { gap: 18, radius: 36, border: 0, background: '#0b0b0f' } },
  { label: 'Sticker', p: { gap: 30, radius: 28, border: 10, borderColor: '#ffffff', background: 'linear(#ff6b9a,#f2b134)' } },
]

export const FILLS = [
  '#0b0b0f', '#ffffff', '#f4efe6', '#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#2b2140', '#7a1f2b',
  'linear(#ff6b9a,#f2b134)', 'linear(#5ba7f7,#2b2140)', 'linear(#3dd68c,#5ba7f7)', 'linear(#c9a0f0,#ff6b9a)', 'linear(#f4efe6,#ff9a9d)', 'linear(#2b2140,#0b0b0f)',
]
const BORDERS = ['#111111', '#ffffff', '#f2b134', '#ff6b9a', '#5ba7f7']

/** Colour and gradient swatches, plus a custom colour. */
export function Fills({ value, fills, onPick, onLive, onBegin, onEnd, label }: Edit & {
  value: string
  fills: string[]
  onPick: (f: string) => void
  onLive: (f: string) => void
  label: string
}) {
  return (
    <div className="swatches">
      {fills.map((c, i) => (
        <motion.button
          key={c}
          className={`swatch ${value === c ? 'on' : ''}`}
          style={{ background: cssFill(c) }}
          aria-label={`${label} ${c}`}
          onClick={() => onPick(c)}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          whileTap={{ scale: 0.85 }}
          transition={{ ...SPRING, delay: i * 0.015 }}
        />
      ))}
      <label className="swatch custom" aria-label={`Custom ${label.toLowerCase()}`}>
        <input type="color" value={value.startsWith('#') ? value : '#ffffff'} onFocus={onBegin} onBlur={onEnd} onChange={(e) => onLive(e.target.value)} />
      </label>
    </div>
  )
}

export function StyleSheet({ project, spec, onLive, onBegin, onEnd, onChange, onClose }: Edit & {
  project: Project
  spec: SurfaceSpec
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onClose: () => void
}) {
  return (
    <Sheet title="Style" onClose={onClose}>
      <div className="scroller">
        {FRAME_PRESETS.map((f, i) => (
          <motion.button
            key={f.label}
            className="layout-thumb"
            onClick={() => onChange({ ...project, ...f.p })}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: i * 0.03 }}
            whileTap={{ scale: 0.94 }}
          >
            <StoryThumb project={{ ...project, ...f.p }} width={54} />
            <span>{f.label}</span>
          </motion.button>
        ))}
      </div>
      <p className="sub">Background</p>
      <Fills label="Background" value={project.background} fills={FILLS} onPick={(c) => onChange({ ...project, background: c })} onLive={(c) => onLive({ ...project, background: c })} onBegin={onBegin} onEnd={onEnd} />
      <ParamPicker spec={spec} />
      {project.border > 0 && (
        <>
          <p className="sub">Border colour</p>
          <Fills label="Border" value={project.borderColor} fills={BORDERS} onPick={(c) => onChange({ ...project, borderColor: c })} onLive={(c) => onLive({ ...project, borderColor: c })} onBegin={onBegin} onEnd={onEnd} />
        </>
      )}
    </Sheet>
  )
}

/** Fill for a colour panel or colour block. */
export function ColorSheet({ item, onLive, onChange, onBegin, onEnd, onClose }: Edit & {
  item: MediaItem
  onLive: (color: string) => void
  onChange: (color: string) => void
  onClose: () => void
}) {
  return (
    <Sheet title="Colour" onClose={onClose}>
      <Fills label="Colour" value={item.color ?? '#ffffff'} fills={FILLS} onPick={onChange} onLive={onLive} onBegin={onBegin} onEnd={onEnd} />
    </Sheet>
  )
}

function pickAudio(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'audio/*,video/*,.mp3,.m4a,.wav,.aac,.ogg' })
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.click()
  })
}

const pct = (v: number) => `${Math.round(v)}%`
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export function SoundSheet({ project, player, onLive, onChange, onBegin, onEnd, onClose, say }: Edit & {
  project: Project
  player: Player
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onClose: () => void
  say: (msg: string) => void
}) {
  const clips = project.items.filter((m) => m.kind === 'video' && m.hasAudio)
  const { time, playing } = usePlayer(player)
  const where = (m: MediaItem) => {
    const i = project.order.indexOf(m.id)
    return i >= 0 ? `Panel ${i + 1}` : 'On top'
  }
  const setClip = (id: string, patch: Partial<MediaItem>, live = false) =>
    (live ? onLive : onChange)({ ...project, items: project.items.map((m) => (m.id === id ? { ...m, ...patch } : m)) })
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null)
  const [loading, setLoading] = useState(false)

  const replaceAudio = (key: 'music' | 'voice', next: Project['music']) => {
    const old = project[key]
    if (old && old.id !== next?.id) forgetAudio(old.id)
    onChange({ ...project, [key]: next })
  }

  const addMusic = async () => {
    const f = await pickAudio()
    if (!f) return
    setLoading(true)
    try {
      replaceAudio('music', await importAudio(f, f.name.replace(/\.[^.]+$/, ''), registerBlob))
    } catch (err) {
      say(err instanceof Error ? err.message : 'Could not open that audio file.')
    } finally {
      setLoading(false)
    }
  }

  const record = async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      say('Microphone access was blocked. Allow it in your browser settings to record a voiceover.')
      return
    }
    const mr = new MediaRecorder(stream)
    const chunks: Blob[] = []
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop())
      player.pause()
      setRecorder(null)
      const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' })
      try {
        replaceAudio('voice', await importAudio(blob, 'Voiceover', registerBlob))
      } catch {
        say("The recording couldn't be read back. Try again.")
      }
    }
    // Record over the story from the start; the story plays silently so the mic only hears you.
    player.pause()
    player.seek(0)
    mr.start()
    setRecorder(mr)
    player.play({ silent: true, once: () => mr.state !== 'inactive' && mr.stop() })
  }

  useEffect(() => () => recorder?.stop(), [recorder])

  const vol = (label: string, value: number, apply: (v: number) => Project) => (
    <Slider label={label} min={0} max={150} value={Math.round(value * 100)} format={pct} onChange={(v) => onLive(apply(v / 100))} onBegin={onBegin} onEnd={onEnd} />
  )

  return (
    <Sheet title="Sound mix" onClose={onClose}>
      <p className="sub">Clips · mix any you like</p>
      {clips.length ? (
        clips.map((m) => (
          <div key={m.id} className="mix">
            <div className="mix-row">
              <ItemThumb item={m} />
              <span className="mix-name">
                {where(m)}
                <small>{m.end === 'loop' ? 'loops' : 'plays once'}{m.speed !== 1 ? ` · ${m.speed}×` : ''}</small>
              </span>
              <Eq on={playing && m.soundOn && soundingAt(m, time)} />
              <Switch on={m.soundOn} onChange={(on) => setClip(m.id, { soundOn: on })} label={`Sound from ${where(m)}`} />
            </div>
            {m.soundOn && (
              <Slider label="Volume" min={0} max={150} value={Math.round(m.volume * 100)} format={pct} onChange={(v) => setClip(m.id, { volume: v / 100 }, true)} onBegin={onBegin} onEnd={onEnd} />
            )}
          </div>
        ))
      ) : (
        <p className="hint">None of your clips has sound.</p>
      )}

      <p className="sub">Music</p>
      {project.music ? (
        <>
          <div className="audio-row">
            <span className="row-icon">{Icon.music}</span>
            <span className="audio-name">{project.music.name}</span>
            <Eq on={playing} />
            <button className="icon-btn" onClick={addMusic} aria-label="Change music">
              {Icon.replace}
            </button>
            <button className="icon-btn" onClick={() => replaceAudio('music', null)} aria-label="Remove music">
              {Icon.trash}
            </button>
          </div>
          {project.music.duration > 2 && (
            <Slider
              label="Start at"
              min={0}
              max={Math.floor(project.music.duration - 1)}
              value={Math.round(project.music.offset)}
              format={mmss}
              onChange={(v) => onLive({ ...project, music: { ...project.music!, offset: v } })}
              onBegin={onBegin}
              onEnd={onEnd}
            />
          )}
          {vol('Volume', project.music.volume, (v) => ({ ...project, music: { ...project.music!, volume: v } }))}
          <label className="toggle">
            <input type="checkbox" checked={project.musicFade} onChange={(e) => onChange({ ...project, musicFade: e.target.checked })} />
            Fade in and out
          </label>
        </>
      ) : (
        <button className="big-btn slim" onClick={addMusic} disabled={loading}>
          {Icon.music} {loading ? 'Opening…' : 'Add music'}
        </button>
      )}

      <p className="sub">Voiceover</p>
      {recorder ? (
        <button className="big-btn slim rec" onClick={() => recorder.stop()}>
          <span className="rec-dot" /> Recording… tap to stop
        </button>
      ) : project.voice ? (
        <>
          <div className="audio-row">
            <span className="row-icon">{Icon.mic}</span>
            <span className="audio-name">Voiceover · {project.voice.duration.toFixed(1)}s</span>
            <Eq on={playing && time < project.voice.duration} />
            <button className="icon-btn" onClick={record} aria-label="Record again">
              {Icon.replace}
            </button>
            <button className="icon-btn" onClick={() => replaceAudio('voice', null)} aria-label="Remove voiceover">
              {Icon.trash}
            </button>
          </div>
          {vol('Volume', project.voice.volume, (v) => ({ ...project, voice: { ...project.voice!, volume: v } }))}
          <label className="toggle">
            <input type="checkbox" checked={project.duck} onChange={(e) => onChange({ ...project, duck: e.target.checked })} />
            Lower other sound while I talk
          </label>
        </>
      ) : (
        <button className="big-btn slim" onClick={record}>
          {Icon.mic} Record voiceover
        </button>
      )}
    </Sheet>
  )
}

/** An on/off switch with a sliding knob. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <motion.span className="switch-knob" layout transition={{ type: 'spring', bounce: 0.35, visualDuration: 0.25 }} />
    </button>
  )
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3]

/** A clip's playback speed: slow motion to fast forward. Its sound follows (pitch shifts, like tape). */
export function SpeedSheet({ item, onChange, onClose }: { item: MediaItem; onChange: (speed: number) => void; onClose: () => void }) {
  return (
    <Sheet title="Speed" onClose={onClose}>
      <div className="chips">
        {SPEEDS.map((s) => (
          <Seg key={s} on={(item.speed || 1) === s} onClick={() => onChange(s)} group="speed">
            {s}×
          </Seg>
        ))}
      </div>
      <p className="hint">
        {(item.trimEnd - item.trimStart).toFixed(1)}s of video plays for {((item.trimEnd - item.trimStart) / (item.speed || 1)).toFixed(1)}s in the story.
      </p>
    </Sheet>
  )
}
