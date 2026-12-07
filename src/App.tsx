import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { addItems, addText, bringTextForward, removeItem, removeText, replaceItem, updateItem, updateText } from './actions'
import { clearDraft, hasDraft, loadDraft, saveDraft } from './draft'
import { Icon } from './icons'
import { layoutById } from './layouts'
import { canDecodeVideo, importFile, INSECURE_MSG, release } from './media'
import { emptyProject, MAX_ITEMS, type Project } from './model'
import { Player } from './player'
import { CropSheet, FiltersSheet, SoundSheet, StyleSheet } from './Panels'
import { ExportSheet, LayoutSheet, TextEditor, TrimSheet } from './Sheets'
import { Stage, type Selection } from './Stage'
import { useHistory } from './useHistory'

type Panel = 'layout' | 'style' | 'sound' | 'trim' | 'filters' | 'crop' | null

const ACCEPT = 'image/*,video/*,.heic,.heif'

function pickFiles(multiple: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: ACCEPT, multiple })
    input.onchange = () => resolve([...(input.files ?? [])])
    input.click()
  })
}

export function App() {
  const h = useHistory<Project>(emptyProject())
  const { project, commit, live, begin, end } = h
  const player = useMemo(() => new Player(), [])
  const [selection, setSelection] = useState<Selection>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [editingText, setEditingText] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const [draft, setDraft] = useState(false)
  const [ready, setReady] = useState(false)

  const say = useCallback((msg: string) => {
    setToast(msg)
    window.setTimeout(() => setToast((t) => (t === msg ? '' : t)), 4000)
  }, [])

  useEffect(() => {
    hasDraft()
      .then(setDraft)
      .catch(() => undefined)
      .finally(() => setReady(true))
  }, [])

  // Autosave, debounced.
  useEffect(() => {
    if (!project.items.length) return
    const id = window.setTimeout(() => saveDraft(project).catch(() => undefined), 600)
    return () => clearTimeout(id)
  }, [project])

  const importMany = async (files: File[]) => {
    if (!files.length) return []
    const room = MAX_ITEMS - project.items.length
    if (room <= 0) {
      say(`A story holds up to ${MAX_ITEMS} photos and videos.`)
      return []
    }
    if (files.length > room) say(`Added the first ${room}: a story holds up to ${MAX_ITEMS}.`)
    const out = []
    const failed: string[] = []
    for (const [i, f] of files.slice(0, room).entries()) {
      setBusy(`Opening ${i + 1} of ${Math.min(files.length, room)}…`)
      try {
        out.push(await importFile(f))
      } catch (err) {
        failed.push(`${f.name}: ${err instanceof Error ? err.message : 'could not open'}`)
      }
    }
    setBusy('')
    // One clear line instead of the same complaint per file.
    if (failed.length) say(failed.some((f) => f.endsWith(INSECURE_MSG)) ? INSECURE_MSG : failed.join('\n'))
    return out
  }

  const add = async () => {
    const items = await importMany(await pickFiles(true))
    if (items.length) {
      // The first import starts the history, so undo never lands back on an empty story.
      if (!project.items.length) h.reset(addItems(project, items))
      else commit((p) => addItems(p, items))
      setSelection(null)
    }
  }

  const replace = async (index: number) => {
    const [item] = await importMany(await pickFiles(false))
    const old = project.order[index]
    if (item && old) commit((p) => replaceItem(p, old, item))
  }

  const continueDraft = async () => {
    setBusy('Opening your draft…')
    try {
      const d = await loadDraft()
      if (d) {
        let p = d.project
        if (layoutById(p.layoutId)?.rects.length !== p.order.length) p = addItems({ ...p, items: [], order: [] }, p.items)
        h.reset(p)
        if (d.missing) say(`${d.missing} item${d.missing > 1 ? 's' : ''} couldn't be reopened.`)
      }
    } finally {
      setBusy('')
    }
  }

  const startOver = async () => {
    if (project.items.length && !confirm('Start a new story? This one will be cleared.')) return
    player.pause()
    project.items.forEach((m) => release(m.id))
    await clearDraft()
    setDraft(false)
    h.reset(emptyProject())
    setSelection(null)
    setPanel(null)
  }

  // Keyboard: undo/redo, delete, arrow-nudge the selected text.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editingText || (e.target as HTMLElement).closest('input, textarea')) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) h.redo()
        else h.undo()
      } else if (mod && e.key.toLowerCase() === 'y') h.redo()
      else if (e.key === ' ') {
        e.preventDefault()
        if (player.playing) player.pause()
        else player.play()
      } else if (selection?.kind === 'text') {
        const d = e.shiftKey ? 0.02 : 0.004
        const nudge: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }
        if (nudge[e.key]) {
          e.preventDefault()
          const t = project.texts.find((x) => x.id === selection.id)
          if (t) commit((p) => updateText(p, t.id, { x: t.x + nudge[e.key][0], y: t.y + nudge[e.key][1] }))
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          commit((p) => removeText(p, selection.id))
          setSelection(null)
        } else if (e.key === 'Enter') setEditingText(selection.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editingText, h, player, project, selection, commit])

  const time = useSyncExternalStore(player.subscribe, () => player.time)
  const playing = useSyncExternalStore(player.subscribe, () => player.playing)
  const duration = useSyncExternalStore(player.subscribe, () => player.duration)

  if (!project.items.length) {
    return (
      <div className="home">
        <div className="home-mark" aria-hidden>
          <span />
          <span />
          <span />
        </div>
        <h1>StoryLab</h1>
        <p>Photos and videos in, one story video out.</p>
        {!canDecodeVideo() && <p className="warn">{INSECURE_MSG}</p>}
        <button className="big-btn primary" onClick={add} disabled={!!busy}>
          {Icon.plus} Add photos & videos
        </button>
        {ready && draft && (
          <button className="big-btn" onClick={continueDraft} disabled={!!busy}>
            Continue your story
          </button>
        )}
        {busy && <p className="hint">{busy}</p>}
        {toast && <div className="toast">{toast}</div>}
      </div>
    )
  }

  const slotItem = selection?.kind === 'slot' ? project.items.find((m) => m.id === project.order[selection.index]) : undefined
  const textLayer = editingText ? project.texts.find((t) => t.id === editingText) : undefined

  const doneText = () => {
    if (textLayer && !textLayer.text.trim()) {
      live((p) => removeText(p, textLayer.id))
      setSelection(null)
    }
    end()
    setEditingText(null)
  }

  const openPanel = (p: Panel) => setPanel((cur) => (cur === p ? null : p))

  const deselect = () => {
    setSelection(null)
    setPanel((cur) => (cur === 'trim' || cur === 'crop' ? null : cur))
  }

  /** New text: a caption inside panel `slot` when given, else a title that steps down the canvas. */
  const newText = (slot?: number) => {
    begin()
    const rect = slot !== undefined ? layoutById(project.layoutId)?.rects[slot] : undefined
    const [p, id] = addText(project, rect)
    live(() => p)
    setPanel(null)
    setSelection({ kind: 'text', id })
    setEditingText(id)
  }

  return (
    <div className="editor">
      <header className="topbar">
        <button className="icon-btn" onClick={startOver} aria-label="New story">
          {Icon.close}
        </button>
        <div className="spacer" />
        <button className="icon-btn" onClick={h.undo} disabled={!h.canUndo} aria-label="Undo">
          {Icon.undo}
        </button>
        <button className="icon-btn" onClick={h.redo} disabled={!h.canRedo} aria-label="Redo">
          {Icon.redo}
        </button>
        <button
          className="pill-btn"
          onClick={() => {
            player.pause()
            setSelection(null)
            setPanel(null)
            setExporting(true)
          }}
        >
          Export
        </button>
      </header>

      <Stage
        project={project}
        player={player}
        selection={selection}
        onSelect={(s) => {
          setSelection(s)
          if ((panel === 'trim' || panel === 'crop') && s?.kind !== 'slot') setPanel(null)
        }}
        onEditText={(id) => {
          begin()
          setEditingText(id)
        }}
        begin={begin}
        live={live}
        end={end}
      />

      <footer className="bottom">
        <div className="transport">
          <button className="icon-btn" onClick={() => (playing ? player.pause() : player.play())} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? Icon.pause : Icon.play}
          </button>
          <input
            className="scrub"
            type="range"
            min={0}
            max={duration || 1}
            step={0.01}
            value={time}
            aria-label="Position"
            onChange={(e) => player.seek(Number(e.target.value))}
          />
          <span className="time">{duration.toFixed(1)}s</span>
        </div>

        {panel === 'layout' && <LayoutSheet project={project} onChange={(p) => commit(() => p)} onClose={() => setPanel(null)} />}
        {panel === 'style' && (
          <StyleSheet
            project={project}
            onLive={(p) => live(() => p)}
            onBegin={begin}
            onEnd={end}
            onChange={(p) => commit(() => p)}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'sound' && (
          <SoundSheet
            project={project}
            player={player}
            onLive={(p) => live(() => p)}
            onChange={(p) => commit(() => p)}
            onBegin={begin}
            onEnd={end}
            onClose={() => setPanel(null)}
            say={say}
          />
        )}
        {panel === 'filters' && (
          <FiltersSheet
            key={slotItem?.id ?? 'story'}
            project={project}
            item={slotItem}
            onLive={(p) => live(() => p)}
            onChange={(p) => commit(() => p)}
            onBegin={begin}
            onEnd={end}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'crop' && slotItem && (
          <CropSheet
            item={slotItem}
            onLive={(patch) => live((p) => updateItem(p, slotItem.id, patch))}
            onChange={(patch) => commit((p) => updateItem(p, slotItem.id, patch))}
            onBegin={begin}
            onEnd={end}
            onClose={() => setPanel(null)}
          />
        )}
        {panel === 'trim' && slotItem?.kind === 'video' && (
          <TrimSheet
            item={slotItem}
            player={player}
            onLive={(patch) => live((p) => updateItem(p, slotItem.id, patch))}
            onBegin={begin}
            onEnd={end}
            onClose={() => setPanel(null)}
          />
        )}

        {selection?.kind === 'slot' && slotItem ? (
          <nav className="dock">
            <Tool icon={Icon.back} label="Back" onClick={deselect} />
            <Tool icon={Icon.crop} label="Crop" on={panel === 'crop'} onClick={() => openPanel('crop')} />
            <Tool icon={Icon.filter} label="Filter" on={panel === 'filters'} onClick={() => openPanel('filters')} />
            {slotItem.kind === 'video' && (
              <Tool icon={Icon.trim} label="Trim" on={panel === 'trim'} onClick={() => openPanel('trim')} />
            )}
            {slotItem.kind === 'video' && (
              <Tool
                icon={Icon.loop}
                label={slotItem.end === 'loop' ? 'Loops' : 'Holds end'}
                on={slotItem.end === 'loop'}
                onClick={() => commit((p) => updateItem(p, slotItem.id, { end: slotItem.end === 'loop' ? 'freeze' : 'loop' }))}
              />
            )}
            {slotItem.hasAudio && (
              <Tool
                icon={project.audioFrom === slotItem.id ? Icon.sound : Icon.mute}
                label={project.audioFrom === slotItem.id ? 'Its sound' : 'Use sound'}
                on={project.audioFrom === slotItem.id}
                onClick={() => commit((p) => ({ ...p, audioFrom: p.audioFrom === slotItem.id ? null : slotItem.id }))}
              />
            )}
            <Tool icon={Icon.caption} label="Caption" onClick={() => newText(selection.index)} />
            <Tool icon={Icon.replace} label="Replace" onClick={() => replace(selection.index)} />
            <Tool
              icon={Icon.trash}
              label="Remove"
              onClick={() => {
                commit((p) => removeItem(p, slotItem.id))
                setSelection(null)
                setPanel(null)
              }}
            />
          </nav>
        ) : selection?.kind === 'text' ? (
          <nav className="dock">
            <Tool icon={Icon.back} label="Back" onClick={deselect} />
            <Tool
              icon={Icon.text}
              label="Edit"
              onClick={() => {
                begin()
                setEditingText(selection.id)
              }}
            />
            <Tool icon={Icon.front} label="To front" onClick={() => commit((p) => bringTextForward(p, selection.id))} />
            <Tool
              icon={Icon.trash}
              label="Delete"
              onClick={() => {
                commit((p) => removeText(p, selection.id))
                setSelection(null)
              }}
            />
          </nav>
        ) : (
          <nav className="dock">
            <Tool icon={Icon.plus} label="Add" onClick={add} disabled={project.items.length >= MAX_ITEMS || !!busy} />
            <Tool icon={Icon.layout} label="Layout" on={panel === 'layout'} onClick={() => openPanel('layout')} />
            <Tool icon={Icon.filter} label="Filters" on={panel === 'filters'} onClick={() => openPanel('filters')} />
            <Tool icon={Icon.text} label="Text" onClick={() => newText()} />
            <Tool icon={Icon.style} label="Style" on={panel === 'style'} onClick={() => openPanel('style')} />
            <Tool icon={Icon.sound} label="Sound" on={panel === 'sound'} onClick={() => openPanel('sound')} />
          </nav>
        )}
      </footer>

      {textLayer && <TextEditor layer={textLayer} onChange={(patch) => live((p) => updateText(p, textLayer.id, patch))} onDone={doneText} />}
      {exporting && <ExportSheet project={project} onClose={() => setExporting(false)} />}
      {busy && <div className="toast">{busy}</div>}
      {toast && !busy && <div className="toast">{toast}</div>}
    </div>
  )
}

function Tool({ icon, label, onClick, on, disabled }: { icon: ReactNode; label: string; onClick: () => void; on?: boolean; disabled?: boolean }) {
  return (
    <button className={`tool ${on ? 'on' : ''}`} onClick={onClick} disabled={disabled}>
      {icon}
      <span>{label}</span>
    </button>
  )
}
