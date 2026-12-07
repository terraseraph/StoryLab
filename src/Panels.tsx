// Filters, crop, sound (music + voiceover) and style panels.
import { useEffect, useRef, useState } from 'react'
import { forgetAudio, importAudio } from './audio'
import { Icon } from './icons'
import { isIdentity, PRESETS, thumbLooks } from './looks'
import { registerBlob, resource } from './media'
import { NO_LOOK, type Look, type LookPreset, type MediaItem, type Project } from './model'
import type { Player } from './player'
import { Sheet } from './Sheets'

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

export function FiltersSheet({ project, item, onLive, onChange, onBegin, onEnd, onClose }: Edit & {
  project: Project
  /** The selected panel, if any: the sheet can then edit just that panel. */
  item: MediaItem | undefined
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onClose: () => void
}) {
  const [scope, setScope] = useState<'story' | 'panel'>(item ? 'panel' : 'story')
  const panel = scope === 'panel' && item
  const look = panel ? (item.look ?? project.look) : project.look
  const withLook = (l: Look): Project =>
    panel ? { ...project, items: project.items.map((m) => (m.id === item.id ? { ...m, look: l } : m)) } : { ...project, look: l }
  const set = (patch: Partial<Look>, commit = false) => (commit ? onChange : onLive)(withLook({ ...look, ...patch }))
  const sample = item ?? project.items.find((m) => m.id === project.order[0])

  return (
    <Sheet title="Filters" onClose={onClose}>
      {item && (
        <div className="chips">
          <button className={`chip ${scope === 'panel' ? 'on' : ''}`} onClick={() => setScope('panel')}>
            This panel
          </button>
          <button className={`chip ${scope === 'story' ? 'on' : ''}`} onClick={() => setScope('story')}>
            Whole story
          </button>
          {panel && item.look && (
            <button className="chip ghost" onClick={() => onChange({ ...project, items: project.items.map((m) => (m.id === item.id ? { ...m, look: null } : m)) })}>
              Match story
            </button>
          )}
        </div>
      )}
      <div className="scroller">
        {(Object.keys(PRESETS) as LookPreset[]).map((k) => (
          <LookThumb key={k} item={sample} preset={k} active={look.preset === k} onPick={() => set({ preset: k, amount: 1 }, true)} />
        ))}
      </div>
      {look.preset !== 'none' && (
        <Slider label="Strength" min={0} max={100} value={Math.round(look.amount * 100)} onChange={(v) => set({ amount: v / 100 })} onBegin={onBegin} onEnd={onEnd} />
      )}
      {(['brightness', 'contrast', 'saturation', 'warmth'] as const).map((k) => (
        <Slider
          key={k}
          label={k[0].toUpperCase() + k.slice(1)}
          min={-100}
          max={100}
          value={Math.round(look[k] * 100)}
          format={signed}
          onChange={(v) => set({ [k]: v / 100 })}
          onBegin={onBegin}
          onEnd={onEnd}
        />
      ))}
      {!isIdentity(look) && (
        <button className="chip ghost reset-chip" onClick={() => onChange(withLook(NO_LOOK))}>
          {Icon.reset} Reset
        </button>
      )}
    </Sheet>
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

const FRAME_PRESETS: { label: string; p: Partial<Project> }[] = [
  { label: 'Clean', p: { gap: 0, radius: 0, border: 0, background: '#0b0b0f' } },
  { label: 'Comic', p: { gap: 26, radius: 0, border: 8, borderColor: '#111111', background: '#ffffff' } },
  { label: 'Gallery', p: { gap: 40, radius: 0, border: 0, background: '#f4efe6' } },
  { label: 'Soft', p: { gap: 18, radius: 36, border: 0, background: '#0b0b0f' } },
  { label: 'Sticker', p: { gap: 30, radius: 28, border: 10, borderColor: '#ffffff', background: '#f2b134' } },
]

const BACKGROUNDS = ['#0b0b0f', '#ffffff', '#f4efe6', '#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#2b2140', '#7a1f2b']
const BORDERS = ['#111111', '#ffffff', '#f2b134', '#ff6b9a', '#5ba7f7']

export function StyleSheet({ project, onLive, onBegin, onEnd, onChange, onClose }: Edit & {
  project: Project
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onClose: () => void
}) {
  const hasVideo = project.items.some((m) => m.kind === 'video')
  const swatches = (colors: string[], key: 'background' | 'borderColor', label: string) => (
    <div className="swatches">
      {colors.map((c) => (
        <button key={c} className={`swatch ${project[key] === c ? 'on' : ''}`} style={{ background: c }} aria-label={`${label} ${c}`} onClick={() => onChange({ ...project, [key]: c })} />
      ))}
      <label className="swatch custom" aria-label={`Custom ${label.toLowerCase()}`}>
        <input type="color" value={project[key]} onFocus={onBegin} onBlur={onEnd} onChange={(e) => onLive({ ...project, [key]: e.target.value })} />
      </label>
    </div>
  )
  return (
    <Sheet title="Style" onClose={onClose}>
      <div className="chips">
        {FRAME_PRESETS.map((f) => (
          <button key={f.label} className="chip" onClick={() => onChange({ ...project, ...f.p })}>
            {f.label}
          </button>
        ))}
      </div>
      <p className="sub">Background</p>
      {swatches(BACKGROUNDS, 'background', 'Background')}
      <Slider label="Spacing" min={0} max={60} value={project.gap} onChange={(v) => onLive({ ...project, gap: v })} onBegin={onBegin} onEnd={onEnd} />
      <Slider label="Corners" min={0} max={80} value={project.radius} onChange={(v) => onLive({ ...project, radius: v })} onBegin={onBegin} onEnd={onEnd} />
      <Slider label="Border" min={0} max={24} value={project.border} onChange={(v) => onLive({ ...project, border: v })} onBegin={onBegin} onEnd={onEnd} />
      {project.border > 0 && swatches(BORDERS, 'borderColor', 'Border')}
      {!hasVideo && (
        <div className="chips">
          <span className="chip-label">Length</span>
          {[3, 5, 8, 10, 15].map((s) => (
            <button key={s} className={`chip ${project.stillDuration === s ? 'on' : ''}`} onClick={() => onChange({ ...project, stillDuration: s })}>
              {s}s
            </button>
          ))}
        </div>
      )}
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
  const withSound = project.items.filter((m) => m.hasAudio)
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
    <Sheet title="Sound" onClose={onClose}>
      <p className="sub">Clip sound</p>
      <div className="chips">
        <button className={`chip ${project.audioFrom === null ? 'on' : ''}`} onClick={() => onChange({ ...project, audioFrom: null })}>
          Off
        </button>
        {withSound.map((m) => (
          <button key={m.id} className={`chip ${project.audioFrom === m.id ? 'on' : ''}`} onClick={() => onChange({ ...project, audioFrom: m.id })}>
            Clip {project.order.indexOf(m.id) + 1}
          </button>
        ))}
      </div>
      {project.audioFrom && vol('Volume', project.clipVolume, (v) => ({ ...project, clipVolume: v }))}

      <p className="sub">Music</p>
      {project.music ? (
        <>
          <div className="audio-row">
            <span className="row-icon">{Icon.music}</span>
            <span className="audio-name">{project.music.name}</span>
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
