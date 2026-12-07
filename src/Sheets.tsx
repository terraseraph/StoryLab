import { CanvasSink } from 'mediabunny'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { canShareFiles, ExportCancelled, exportStory, outputSize, saveFile, shareFile, type ExportQuality } from './export'
import { Icon } from './icons'
import { layoutsFor } from './layouts'
import { resource } from './media'
import { ASPECTS, storyDuration, type Aspect, type MediaItem, type Project, type TextLayer } from './model'
import type { Player } from './player'
import { drawStory, type Frame } from './render'

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet" role="dialog" aria-label={title}>
      <div className="sheet-head">
        <span>{title}</span>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          {Icon.check}
        </button>
      </div>
      {children}
    </div>
  )
}

function thumbFrames(p: Project) {
  const frames = new Map<string, Frame>()
  for (const m of p.items) {
    const t = resource(m.id)?.thumb
    if (t) frames.set(m.id, { source: t, width: t.width, height: t.height })
  }
  return frames
}

/** A layout drawn with the user's own media, using the real renderer. */
function LayoutThumb({ project, active, onPick, label }: { project: Project; active: boolean; onPick: () => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [W, H] = ASPECTS[project.aspect]
  const w = 132
  const h = Math.round((w * H) / W)
  useEffect(() => {
    const c = ref.current!
    const ctx = c.getContext('2d')!
    const k = w / W
    ctx.setTransform(k, 0, 0, k, 0, 0)
    drawStory(ctx, { ...project, texts: [] }, W, H, thumbFrames(project))
  }, [project, W, H, h])
  return (
    <button className={`layout-thumb ${active ? 'on' : ''}`} onClick={onPick} aria-label={label} aria-pressed={active}>
      <canvas ref={ref} width={w} height={h} style={{ width: w / 2, height: h / 2 }} />
      <span>{label}</span>
    </button>
  )
}

export function LayoutSheet({ project, onChange, onClose }: { project: Project; onChange: (p: Project) => void; onClose: () => void }) {
  const layouts = layoutsFor(project.order.length)
  return (
    <Sheet title="Layout" onClose={onClose}>
      <div className="chips">
        {(Object.keys(ASPECTS) as Aspect[]).map((a) => (
          <button key={a} className={`chip ${project.aspect === a ? 'on' : ''}`} onClick={() => onChange({ ...project, aspect: a })}>
            {a}
          </button>
        ))}
      </div>
      <div className="scroller">
        {layouts.map((l) => (
          <LayoutThumb
            key={l.id + project.aspect}
            label={l.name}
            project={{ ...project, layoutId: l.id }}
            active={project.layoutId === l.id}
            onPick={() => onChange({ ...project, layoutId: l.id })}
          />
        ))}
      </div>
      {project.order.length > 1 && <p className="hint">Hold a tile and drag it onto another to swap them.</p>}
    </Sheet>
  )
}

const BACKGROUNDS = ['#0b0b0f', '#ffffff', '#f4efe6', '#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#2b2140', '#7a1f2b']

export function StyleSheet({ project, onLive, onBegin, onEnd, onChange, onClose }: {
  project: Project
  onLive: (p: Project) => void
  onBegin: () => void
  onEnd: () => void
  onChange: (p: Project) => void
  onClose: () => void
}) {
  const hasVideo = project.items.some((m) => m.kind === 'video')
  const slider = (label: string, key: 'gap' | 'radius', max: number) => (
    <label className="slider">
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={max}
        value={project[key]}
        onPointerDown={onBegin}
        onPointerUp={onEnd}
        onKeyUp={onEnd}
        onChange={(e) => onLive({ ...project, [key]: Number(e.target.value) })}
      />
      <output>{project[key]}</output>
    </label>
  )
  return (
    <Sheet title="Style" onClose={onClose}>
      <div className="swatches">
        {BACKGROUNDS.map((c) => (
          <button
            key={c}
            className={`swatch ${project.background === c ? 'on' : ''}`}
            style={{ background: c }}
            aria-label={`Background ${c}`}
            onClick={() => onChange({ ...project, background: c })}
          />
        ))}
        <label className="swatch custom" aria-label="Custom background">
          <input type="color" value={project.background} onChange={(e) => onLive({ ...project, background: e.target.value })} onBlur={onEnd} onFocus={onBegin} />
        </label>
      </div>
      {slider('Spacing', 'gap', 60)}
      {slider('Corners', 'radius', 80)}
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

function Thumb({ item }: { item: MediaItem }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const t = resource(item.id)?.thumb
    const c = ref.current
    if (!t || !c) return
    const ctx = c.getContext('2d')!
    const s = Math.max(c.width / t.width, c.height / t.height)
    ctx.drawImage(t, (c.width - t.width * s) / 2, (c.height - t.height * s) / 2, t.width * s, t.height * s)
  }, [item.id])
  return <canvas ref={ref} className="mini-thumb" width={88} height={88} />
}

export function SoundSheet({ project, onChange, onClose }: { project: Project; onChange: (p: Project) => void; onClose: () => void }) {
  const withSound = project.items.filter((m) => m.hasAudio)
  return (
    <Sheet title="Sound" onClose={onClose}>
      <div className="list">
        <button className={`row ${project.audioFrom === null ? 'on' : ''}`} onClick={() => onChange({ ...project, audioFrom: null })}>
          <span className="row-icon">{Icon.mute}</span>
          <span>No sound</span>
        </button>
        {withSound.map((m) => (
          <button key={m.id} className={`row ${project.audioFrom === m.id ? 'on' : ''}`} onClick={() => onChange({ ...project, audioFrom: m.id })}>
            <Thumb item={m} />
            <span>Sound from clip {project.order.indexOf(m.id) + 1}</span>
          </button>
        ))}
        {!withSound.length && <p className="hint">None of these clips has sound.</p>}
      </div>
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
      player.seek(Math.max(0, trimEnd - item.trimStart - 0.05))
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

const TEXT_COLORS = ['#ffffff', '#111111', '#f2b134', '#ff6b9a', '#5ba7f7', '#3dd68c', '#e5484d', '#c9a0f0']
const FONT_LABELS: Record<TextLayer['font'], string> = { sans: 'Bold', serif: 'Serif', mono: 'Mono', round: 'Round' }
const STYLE_LABELS: Record<TextLayer['style'], string> = { plain: 'Plain', pill: 'Label', outline: 'Outline' }

export function TextEditor({ layer, onChange, onDone }: { layer: TextLayer; onChange: (patch: Partial<TextLayer>) => void; onDone: () => void }) {
  return (
    <div className="text-editor" onClick={(e) => e.target === e.currentTarget && onDone()}>
      <div className="text-top">
        <div className="chips">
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
        className={`text-input font-${layer.font}`}
        style={{ color: layer.style === 'pill' ? undefined : layer.color }}
        value={layer.text}
        placeholder="Type something"
        rows={3}
        onChange={(e) => onChange({ text: e.target.value })}
      />
      <div className="text-bottom">
        <div className="chips">
          {(Object.keys(STYLE_LABELS) as TextLayer['style'][]).map((s) => (
            <button key={s} className={`chip ${layer.style === s ? 'on' : ''}`} onClick={() => onChange({ style: s })}>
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

type ExportState = { kind: 'idle' } | { kind: 'running'; progress: number } | { kind: 'done'; file: File; url: string } | { kind: 'error'; message: string }

export function ExportSheet({ project, onClose }: { project: Project; onClose: () => void }) {
  const [quality, setQuality] = useState<ExportQuality>('1080p')
  const [state, setState] = useState<ExportState>({ kind: 'idle' })
  const [note, setNote] = useState('')
  const abort = useRef<AbortController | null>(null)
  const started = useRef(0)

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => () => void (state.kind === 'done' && URL.revokeObjectURL(state.url)), [state])

  const run = async () => {
    abort.current = new AbortController()
    started.current = performance.now()
    setState({ kind: 'running', progress: 0 })
    try {
      const file = await exportStory(project, quality, (progress) => setState({ kind: 'running', progress }), abort.current.signal)
      setState({ kind: 'done', file, url: URL.createObjectURL(file) })
      const secs = ((performance.now() - started.current) / 1000).toFixed(1)
      setNote(`${(file.size / 1e6).toFixed(1)} MB · made in ${secs}s`)
    } catch (err) {
      if (err instanceof ExportCancelled) setState({ kind: 'idle' })
      else setState({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  const [w, h] = outputSize(project, quality)
  return (
    <div className="export-screen">
      <div className="export-head">
        <button className="icon-btn" onClick={onClose} aria-label="Back">
          {Icon.back}
        </button>
        <span>Export</span>
        <span style={{ width: 40 }} />
      </div>
      {state.kind === 'done' ? (
        <>
          <video className="export-video" src={state.url} controls playsInline autoPlay loop muted />
          <p className="hint center">{note}</p>
          <div className="export-actions">
            <button
              className="big-btn primary"
              onClick={async () => {
                const r = await shareFile(state.file)
                if (r === 'saved') setNote('Saved to your downloads.')
              }}
            >
              {canShareFiles(state.file) ? Icon.share : Icon.download}
              {canShareFiles(state.file) ? 'Share' : 'Save video'}
            </button>
            {canShareFiles(state.file) && (
              <button className="big-btn" onClick={() => saveFile(state.file)}>
                {Icon.download} Save video
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="export-body">
          <div className="chips center">
            {(['1080p', '720p'] as ExportQuality[]).map((q) => (
              <button key={q} className={`chip ${quality === q ? 'on' : ''}`} disabled={state.kind === 'running'} onClick={() => setQuality(q)}>
                {q}
              </button>
            ))}
          </div>
          <p className="hint center">
            {w}×{h} · 30 fps · {storyDuration(project).toFixed(1)}s · MP4
            {project.audioFrom ? ' with sound' : ', silent'}
          </p>
          {state.kind === 'running' ? (
            <>
              <div className="progress">
                <div style={{ width: `${state.progress * 100}%` }} />
              </div>
              <p className="hint center">Rendering on your device… {Math.round(state.progress * 100)}%</p>
              <button className="big-btn" onClick={() => abort.current?.abort()}>
                Cancel
              </button>
            </>
          ) : (
            <>
              {state.kind === 'error' && <p className="error">{state.message}</p>}
              <button className="big-btn primary" onClick={run}>
                {Icon.film} Make video
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
