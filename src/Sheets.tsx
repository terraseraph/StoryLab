import { CanvasSink } from 'mediabunny'
import { hasSound } from './audio'
import { motion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Compositor } from './compositor'
import { canShareFiles, ExportCancelled, exportStill, exportStory, outputSize, saveFile, shareFile, type ExportQuality, type ExportSources, type ExportStatus, type StillFormat } from './export'
import { Icon } from './icons'
import { layoutsFor } from './layouts'
import { resource } from './media'
import { ASPECTS, autoDuration, storyDuration, type Aspect, type MediaItem, type Project, type TextLayer } from './model'
import type { Player } from './player'
import { drawStory, type Frame } from './render'
import { ANIMS } from './stickers'

export const SPRING = { type: 'spring', bounce: 0.22, visualDuration: 0.34 } as const

/** A bottom panel. Slides up with a spring, and its content staggers in. */
export function Sheet({ title, onClose, children, extra }: { title: string; onClose: () => void; children: ReactNode; extra?: ReactNode }) {
  return (
    <motion.div
      className="sheet"
      role="dialog"
      aria-label={title}
      initial={{ y: 28, opacity: 0, scale: 0.98 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: 20, opacity: 0, scale: 0.98, transition: { duration: 0.14 } }}
      transition={SPRING}
    >
      <div className="sheet-head">
        <span>{title}</span>
        <span className="sheet-extra">{extra}</span>
        <motion.button whileTap={{ scale: 0.85 }} className="icon-btn" onClick={onClose} aria-label="Close">
          {Icon.check}
        </motion.button>
      </div>
      {children}
    </motion.div>
  )
}

export function thumbFrames(p: Project) {
  const frames = new Map<string, Frame>()
  for (const m of p.items) {
    const t = resource(m.id)?.thumb
    if (t) frames.set(m.id, { source: t, width: t.width, height: t.height })
  }
  return frames
}

/** A small render of the story with thumbnails, using the real renderer. */
export function StoryThumb({ project, width, layers = false }: { project: Project; width: number; layers?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [W, H] = ASPECTS[project.aspect]
  const w = width * 2
  const h = Math.round((w * H) / W)
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    const k = w / W
    ctx.setTransform(k, 0, 0, k, 0, 0)
    drawStory(ctx, layers ? project : { ...project, layers: [] }, W, H, thumbFrames(project))
  }, [project, W, H, w, layers])
  return <canvas ref={ref} width={w} height={h} style={{ width, height: h / 2 }} />
}

export function LayoutSheet({ project, onChange, onClose, onBigView }: { project: Project; onChange: (p: Project) => void; onClose: () => void; onBigView?: () => void }) {
  const layouts = layoutsFor(project.order.length)
  return (
    <Sheet
      title="Layout"
      onClose={onClose}
      extra={
        <>
          {project.tree && (
            <button className="chip ghost small" onClick={() => onChange({ ...project, tree: null })}>
              Reset dividers
            </button>
          )}
          {onBigView && project.order.length > 1 && (
            <button className="chip ghost small" onClick={onBigView}>
              {Icon.expand} Big view
            </button>
          )}
        </>
      }
    >
      <div className="chips">
        {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
          <motion.button whileTap={{ scale: 0.92 }} key={a} className={`chip ${project.aspect === a ? 'on' : ''}`} onClick={() => onChange({ ...project, aspect: a })}>
            {a}
          </motion.button>
        ))}
      </div>
      <div className="scroller">
        {layouts.map((l, i) => (
          <motion.button
            key={l.id + project.aspect}
            className={`layout-thumb ${project.layoutId === l.id ? 'on' : ''}`}
            onClick={() => onChange({ ...project, layoutId: l.id, tree: null })}
            aria-label={l.name}
            aria-pressed={project.layoutId === l.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...SPRING, delay: i * 0.03 }}
            whileTap={{ scale: 0.94 }}
          >
            <StoryThumb project={{ ...project, layoutId: l.id, tree: null }} width={66} />
            <span>{l.name}</span>
          </motion.button>
        ))}
      </div>
      <p className="hint">
        {project.order.length > 1 ? 'Drag a divider to resize panels; tap it, then drag its ends to tilt it comic-style. Hold a panel and drag it onto another to swap.' : 'Add more photos or videos for more layouts.'}
      </p>
    </Sheet>
  )
}

const LENGTHS = [3, 5, 8, 10, 15, 30]

/** Story length: Auto (follows the longest clip) or any length; clips shorter than it hold or loop. */
export function LengthControl({ project, onLive, onChange, onBegin, onEnd }: {
  project: Project
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onBegin: () => void
  onEnd: () => void
}) {
  const auto = autoDuration(project)
  const d = storyDuration(project)
  return (
    <div className="length">
      <div className="chips">
        <motion.button whileTap={{ scale: 0.92 }} className={`chip ${project.duration === null ? 'on' : ''}`} onClick={() => onChange({ ...project, duration: null })}>
          Auto · {auto.toFixed(1)}s
        </motion.button>
        {LENGTHS.map((s) => (
          <motion.button whileTap={{ scale: 0.92 }} key={s} className={`chip ${project.duration === s ? 'on' : ''}`} onClick={() => onChange({ ...project, duration: s })}>
            {s}s
          </motion.button>
        ))}
      </div>
      <label className="slider">
        <span>Length</span>
        <input
          type="range"
          min={1}
          max={60}
          step={0.5}
          value={d}
          aria-label="Story length"
          onPointerDown={onBegin}
          onPointerUp={onEnd}
          onChange={(e) => onLive({ ...project, duration: Number(e.target.value) })}
        />
        <output>{d.toFixed(1)}s</output>
      </label>
      {project.items.some((m) => m.kind === 'video' && m.trimEnd - m.trimStart < d - 0.05) && (
        <p className="hint">Clips shorter than this hold their last frame, or loop if set to loop (tap a clip, then Loops).</p>
      )}
    </div>
  )
}

export function LengthSheet(props: Parameters<typeof LengthControl>[0] & { onClose: () => void }) {
  return (
    <Sheet title="Story length" onClose={props.onClose}>
      <LengthControl {...props} />
    </Sheet>
  )
}

const fmt = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

export function TrimSheet({ item, player, onLive, onBegin, onEnd, onClose }: {
  item: MediaItem
  player: Player
  onLive: (patch: Partial<MediaItem>) => void
  onBegin: () => void
  onEnd: () => void
  onClose: () => void
}) {
  const strip = useRef<HTMLCanvasElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const drag = useRef<'start' | 'end' | null>(null)
  const first = useRef(item.trimStart)
  const total = item.duration

  // Filmstrip of eight decoded frames, tiny.
  useEffect(() => {
    const track = resource(item.id)?.video
    const c = strip.current
    if (!track || !c) return
    let alive = true
    const n = 8
    const ctx = c.getContext('2d')!
    const sink = new CanvasSink(track, { width: 96 })
    const times = Array.from({ length: n }, (_, i) => (total * (i + 0.5)) / n)
    ;(async () => {
      let i = 0
      for await (const f of sink.canvasesAtTimestamps(times)) {
        if (!alive) break
        if (f) {
          const cw = c.width / n
          const s = Math.max(cw / f.canvas.width, c.height / f.canvas.height)
          const w = f.canvas.width * s
          const h = f.canvas.height * s
          ctx.save()
          ctx.beginPath()
          ctx.rect(i * cw, 0, cw, c.height)
          ctx.clip()
          ctx.drawImage(f.canvas, i * cw + (cw - w) / 2, (c.height - h) / 2, w, h)
          ctx.restore()
        }
        i++
      }
    })().catch(() => undefined)
    return () => {
      alive = false
    }
  }, [item.id, total])

  const at = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect()
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * total
  }
  const MIN = 0.3
  const move = (clientX: number) => {
    const t = at(clientX)
    if (drag.current === 'start') {
      const trimStart = Math.max(first.current, Math.min(t, item.trimEnd - MIN))
      onLive({ trimStart })
      player.seek(0)
    } else if (drag.current === 'end') {
      const trimEnd = Math.min(total, Math.max(t, item.trimStart + MIN))
      onLive({ trimEnd })
      player.seek(Math.max(0, (trimEnd - item.trimStart) / (item.speed || 1) - 0.05))
    }
  }

  const pct = (s: number) => `${(s / total) * 100}%`
  return (
    <Sheet title={`Trim · ${fmt(item.trimEnd - item.trimStart)}`} onClose={onClose}>
      <div
        className="trim"
        ref={bar}
        onPointerDown={(e) => {
          const t = at(e.clientX)
          drag.current = Math.abs(t - item.trimStart) < Math.abs(t - item.trimEnd) ? 'start' : 'end'
          ;(e.target as Element).setPointerCapture(e.pointerId)
          player.pause()
          onBegin()
          move(e.clientX)
        }}
        onPointerMove={(e) => drag.current && move(e.clientX)}
        onPointerUp={() => {
          drag.current = null
          onEnd()
        }}
      >
        <canvas ref={strip} width={768} height={96} />
        <div className="trim-shade" style={{ left: 0, width: pct(item.trimStart) }} />
        <div className="trim-shade" style={{ left: pct(item.trimEnd), right: 0 }} />
        <div className="trim-window" style={{ left: pct(item.trimStart), width: pct(item.trimEnd - item.trimStart) }} />
      </div>
      <div className="trim-times">
        <span>{fmt(item.trimStart)}</span>
        <span>{fmt(item.trimEnd)}</span>
      </div>
    </Sheet>
  )
}

const TEXT_COLORS = ['#ffffff', '#111111', '#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#e5484d', '#c9a0f0', '#4fd1c5', '#ff8a3d']
const FONT_LABELS: Record<TextLayer['font'], string> = { sans: 'Bold', display: 'Poster', serif: 'Serif', hand: 'Hand', round: 'Round', type: 'Typewriter', mono: 'Mono' }
const STYLE_LABELS: Record<TextLayer['style'], string> = { plain: 'Plain', pill: 'Label', box: 'Blocks', outline: 'Outline', neon: 'Neon', shadow: 'Shadow', gradient: 'Gradient' }

export function TextEditor({ layer, onChange, onDone }: { layer: TextLayer; onChange: (patch: Partial<TextLayer>) => void; onDone: () => void }) {
  return (
    <div className="text-editor" onClick={(e) => e.target === e.currentTarget && onDone()}>
      <div className="text-top">
        <div className="chips scroll-x">
          {(Object.keys(FONT_LABELS) as TextLayer['font'][]).map((f) => (
            <button key={f} className={`chip font-${f} ${layer.font === f ? 'on' : ''}`} onClick={() => onChange({ font: f })}>
              {FONT_LABELS[f]}
            </button>
          ))}
        </div>
        <button className="pill-btn" onClick={onDone}>
          Done
        </button>
      </div>
      <textarea
        autoFocus
        className={`text-input font-${layer.font} ts-${layer.style}`}
        style={{ color: layer.color, textAlign: layer.align ?? 'center', ['--c' as string]: layer.color }}
        value={layer.text}
        placeholder="Type something"
        rows={3}
        onChange={(e) => onChange({ text: e.target.value })}
      />
      <div className="text-bottom">
        <div className="chips scroll-x">
          <button className="chip" onClick={() => onChange({ align: layer.align === 'left' ? 'right' : layer.align === 'right' ? 'center' : 'left' })} aria-label="Alignment">
            {Icon[`align${(layer.align ?? 'center')[0].toUpperCase()}${(layer.align ?? 'center').slice(1)}` as 'alignCenter']}
          </button>
          {ANIMS.map((a) => (
            <button key={a.key} className={`chip anim-chip ${(layer.anim ?? 'none') === a.key ? 'on' : ''}`} onClick={() => onChange({ anim: a.key })}>
              {a.key !== 'none' && Icon.motion} {a.label}
            </button>
          ))}
        </div>
        <div className="chips scroll-x">
          {(Object.keys(STYLE_LABELS) as TextLayer['style'][]).map((s) => (
            <button key={s} className={`chip style-chip ts-${s} ${layer.style === s ? 'on' : ''}`} style={{ ['--c' as string]: layer.color }} onClick={() => onChange({ style: s })}>
              {STYLE_LABELS[s]}
            </button>
          ))}
        </div>
        <div className="swatches">
          {TEXT_COLORS.map((c) => (
            <button key={c} className={`swatch ${layer.color === c ? 'on' : ''}`} style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => onChange({ color: c })} />
          ))}
        </div>
      </div>
    </div>
  )
}

type ExportState = { kind: 'idle' } | { kind: 'running'; progress: number; label: string } | { kind: 'done'; file: File; url: string } | { kind: 'error'; message: string }

/** The story at one moment, drawn small with the real renderer (for picking a photo's frame). */
function StillPreview({ project, time, width }: { project: Project; time: number; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const comp = useRef<Compositor | null>(null)
  const [W, H] = ASPECTS[project.aspect]
  const w = width * 2
  const h = Math.round((w * H) / W)
  useEffect(() => () => comp.current?.dispose(), [])
  useEffect(() => {
    let alive = true
    const c = ref.current!
    comp.current ??= new Compositor()
    const k = w / W
    comp.current.sync(project, W, H, k, 350_000)
    comp.current.frames(project, time).then((frames) => {
      if (!alive) return
      const ctx = c.getContext('2d')!
      ctx.setTransform(k, 0, 0, k, 0, 0)
      drawStory(ctx, project, W, H, frames, time)
    })
    return () => {
      alive = false
    }
  }, [project, time, W, H, w])
  return <canvas ref={ref} width={w} height={h} style={{ width, height: h / 2 }} />
}

const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

export function ExportSheet({ project, startMode, startTime, onClose, onLive, onChange, onBegin, onEnd }: {
  project: Project
  startMode: 'video' | 'photo'
  /** Where the preview was, so a photo starts on the frame you were looking at. */
  startTime: number
  onClose: () => void
  onLive: (p: Project) => void
  onChange: (p: Project) => void
  onBegin: () => void
  onEnd: () => void
}) {
  const [mode, setMode] = useState<'video' | 'photo'>(startMode)
  const [format, setFormat] = useState<StillFormat>('jpeg')
  const [stillAt, setStillAt] = useState(startTime)
  const [quality, setQuality] = useState<ExportQuality>('1080p')
  const [sources, setSources] = useState<ExportSources>('smart')
  const [state, setState] = useState<ExportState>({ kind: 'idle' })
  const [note, setNote] = useState('')
  const abort = useRef<AbortController | null>(null)
  const started = useRef(0)

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => () => void (state.kind === 'done' && URL.revokeObjectURL(state.url)), [state])

  const onStatus = (s: ExportStatus) =>
    setState(
      s.stage === 'preparing'
        ? { kind: 'running', progress: s.progress, label: `Preparing clips ${Math.min(s.total, s.done + 1)} of ${s.total}…` }
        : { kind: 'running', progress: s.progress, label: 'Rendering on your device…' },
    )

  const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`)
  const run = async () => {
    abort.current = new AbortController()
    started.current = performance.now()
    setState({ kind: 'running', progress: 0, label: 'Getting ready…' })
    try {
      const file =
        mode === 'photo'
          ? await exportStill(project, quality, stillAt, format, sources, onStatus)
          : await exportStory(project, quality, onStatus, abort.current.signal, sources)
      setState({ kind: 'done', file, url: URL.createObjectURL(file) })
      navigator.vibrate?.([10, 40, 18])
      const secs = ((performance.now() - started.current) / 1000).toFixed(1)
      setNote(`${size(file.size)} · made in ${secs}s`)
    } catch (err) {
      if (err instanceof ExportCancelled) setState({ kind: 'idle' })
      else setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const [w, h] = outputSize(project, quality)
  const running = state.kind === 'running'
  const D = storyDuration(project)
  const isPhoto = state.kind === 'done' ? state.file.type.startsWith('image/') : mode === 'photo'
  return (
    <motion.div className="export-screen" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', bounce: 0.12, visualDuration: 0.4 }}>
      <div className="export-head">
        <motion.button whileTap={{ scale: 0.85 }} className="icon-btn" onClick={() => (state.kind === 'done' ? setState({ kind: 'idle' }) : onClose())} aria-label="Back">
          {Icon.back}
        </motion.button>
        <span>Export</span>
        <span style={{ width: 40 }} />
      </div>
      {state.kind === 'done' ? (
        <>
          {isPhoto ? (
            <motion.img className="export-video" src={state.url} alt="Your story as a photo" initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', bounce: 0.35, visualDuration: 0.45 }} />
          ) : (
            <motion.video
              className="export-video"
              src={state.url}
              controls
              playsInline
              autoPlay
              loop
              muted
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', bounce: 0.35, visualDuration: 0.45 }}
            />
          )}
          <p className="hint center">{note}</p>
          <div className="export-actions">
            <motion.button
              className="big-btn primary"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ ...SPRING, delay: 0.15 }}
              whileTap={{ scale: 0.95 }}
              onClick={async () => {
                const r = await shareFile(state.file)
                if (r === 'saved') setNote('Saved to your downloads.')
              }}
            >
              {canShareFiles(state.file) ? Icon.share : Icon.download}
              {canShareFiles(state.file) ? 'Share' : isPhoto ? 'Save photo' : 'Save video'}
            </motion.button>
            {canShareFiles(state.file) && (
              <motion.button
                className="big-btn"
                initial={{ y: 20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ ...SPRING, delay: 0.22 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => saveFile(state.file)}
              >
                {Icon.download} {isPhoto ? 'Save photo' : 'Save video'}
              </motion.button>
            )}
          </div>
        </>
      ) : (
        <div className="export-body">
          <div className="chips center">
            <motion.button whileTap={{ scale: 0.92 }} className={`chip seg ${mode === 'video' ? 'on' : ''}`} disabled={running} onClick={() => setMode('video')}>
              {mode === 'video' && <motion.span layoutId="export-mode" className="chip-pill" transition={SPRING} />}
              <span className="chip-text">{Icon.film} Video</span>
            </motion.button>
            <motion.button whileTap={{ scale: 0.92 }} className={`chip seg ${mode === 'photo' ? 'on' : ''}`} disabled={running} onClick={() => setMode('photo')}>
              {mode === 'photo' && <motion.span layoutId="export-mode" className="chip-pill" transition={SPRING} />}
              <span className="chip-text">{Icon.camera} Photo</span>
            </motion.button>
          </div>
          <div className="export-preview">{mode === 'photo' ? <StillPreview project={project} time={stillAt} width={150} /> : <StoryThumb project={project} width={150} layers />}</div>
          <p className="sub">Quality</p>
          <div className="chips">
            {(['1080p', '720p'] as ExportQuality[]).map((q) => (
              <motion.button whileTap={{ scale: 0.92 }} key={q} className={`chip ${quality === q ? 'on' : ''}`} disabled={running} onClick={() => setQuality(q)}>
                {q}
              </motion.button>
            ))}
          </div>
          {mode === 'video' ? (
            <>
              <p className="sub">Length</p>
              <fieldset disabled={running} className="plain">
                <LengthControl project={project} onLive={onLive} onChange={onChange} onBegin={onBegin} onEnd={onEnd} />
              </fieldset>
            </>
          ) : (
            <>
              <p className="sub">Format</p>
              <div className="chips">
                {(['jpeg', 'png'] as StillFormat[]).map((f) => (
                  <motion.button whileTap={{ scale: 0.92 }} key={f} className={`chip ${format === f ? 'on' : ''}`} onClick={() => setFormat(f)}>
                    {f === 'jpeg' ? 'JPEG' : 'PNG'}
                  </motion.button>
                ))}
              </div>
              <p className="sub">Moment</p>
              <label className="slider">
                <span>Frame</span>
                <input type="range" min={0} max={Math.max(0.01, D - 0.01)} step={0.01} value={Math.min(stillAt, D)} aria-label="Moment to save" onChange={(e) => setStillAt(Number(e.target.value))} />
                <output>{clock(Math.min(stillAt, D))}</output>
              </label>
            </>
          )}
          <p className="sub">Sources</p>
          <div className="chips">
            {(['smart', 'originals'] as ExportSources[]).map((s) => (
              <motion.button whileTap={{ scale: 0.92 }} key={s} className={`chip ${sources === s ? 'on' : ''}`} disabled={running} onClick={() => setSources(s)}>
                {s === 'smart' ? 'Smart' : 'Originals'}
              </motion.button>
            ))}
          </div>
          <p className="hint">
            {sources === 'smart'
              ? 'Reuses the preview copies where they\'re sharp enough for their panel, and makes sharper copies where they aren\'t. Reliable with many videos.'
              : 'Reads every video at full size. Sharpest, but phones can run out of decoders with more than a few videos.'}
          </p>
          <p className="hint center">
            {w}×{h} · {mode === 'photo' ? (format === 'png' ? 'PNG' : 'JPEG') : `30 fps · ${D.toFixed(1)}s · MP4${hasSound(project) ? ' with sound' : ', silent'}`}
          </p>
          {running ? (
            <>
              <div className="progress">
                <motion.div animate={{ width: `${state.progress * 100}%` }} transition={{ type: 'spring', bounce: 0, visualDuration: 0.2 }} />
              </div>
              <p className="hint center">
                {state.label} {Math.round(state.progress * 100)}%
              </p>
              <motion.button whileTap={{ scale: 0.95 }} className="big-btn" onClick={() => abort.current?.abort()}>
                Cancel
              </motion.button>
            </>
          ) : (
            <>
              {state.kind === 'error' && <p className="error">{state.message}</p>}
              <motion.button whileTap={{ scale: 0.95 }} className="big-btn primary" onClick={run}>
                {mode === 'photo' ? Icon.camera : Icon.film} {mode === 'photo' ? 'Make photo' : 'Make video'}
              </motion.button>
            </>
          )}
        </div>
      )}
    </motion.div>
  )
}
