import { AnimatePresence, motion, MotionConfig } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import {
  addFloating,
  addSticker,
  floatItems,
  addItems,
  addText,
  bringToFront,
  colorItem,
  dockLayer,
  duplicateLayer,
  popOut,
  removeItem,
  removeLayer,
  replaceItem,
  roomLeft,
  setLayout,
  updateItem,
  updateLayer,
} from './actions'
import { AddSheet, type AddKind } from './AddSheet'
import { AnimateSheet, StickerColorSheet, StickerSheet, StickerTextEditor } from './StickerSheets'
import { ParamPicker, type Param, type SurfaceSpec } from './AdjustSurface'
import { clearDraft, hasDraft, loadDraft, saveDraft } from './draft'
import { Icon } from './icons'
import { LayersSheet } from './LayersSheet'
import { layoutById } from './layouts'
import { LayoutPicker } from './LayoutPicker'
import { HUE, MenuStack, type Level, type ToolDef } from './MenuStack'
import { canDecodeVideo, importFile, INSECURE_MSG, release } from './media'
import { emptyProject, hasMotion, MAX_ITEMS, outputMode, type Layer, type MediaItem, type Project } from './model'
import { ColorSheet, CropSheet, FiltersSheet, SoundSheet, SpeedSheet, StyleSheet } from './Panels'
import { ModeToggle, PlayControl, Timeline } from './Playback'
import { Player } from './player'
import { panelFractions } from './render'
import { ExportSheet, type ExportJob, LayoutSheet, LengthSheet, Sheet, SPRING, TextEditor, TrimSheet } from './Sheets'
import { filterParams, styleParams } from './specs'
import { Stage, type Selection } from './Stage'
import { InstallCard } from './InstallCard'
import { MoreSheet, StatsOverlay } from './Nerds'
import { BUDGETS, getSettings, subscribeSettings } from './settings'
import { useHistory } from './useHistory'

type Panel = 'more' | 'add' | 'layout' | 'style' | 'sound' | 'trim' | 'speed' | 'filters' | 'crop' | 'color' | 'length' | 'layers' | 'adjust' | 'stickers' | 'animate' | 'scolor' | null
type Screen = 'home' | 'pick' | 'edit'

const ACCEPT = 'image/*,video/*,.heic,.heif,.gif,.webp'

export type Source = 'gallery' | 'files'
const SOURCE_KEY = 'storylab.source'
const savedSource = (): Source => {
  try {
    return localStorage.getItem(SOURCE_KEY) === 'files' ? 'files' : 'gallery'
  } catch {
    return 'gallery'
  }
}

/**
 * Pick media. 'gallery' asks for images and videos, which phones answer with their photo picker; 'files' asks for
 * any file, which opens the system file picker (Drive, Downloads, other cloud apps). Non-media files are reported
 * when they fail to open.
 */
function pickFiles(multiple: boolean, source: Source = 'gallery'): Promise<File[]> {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple })
    if (source === 'gallery') input.accept = ACCEPT
    input.onchange = () => resolve([...(input.files ?? [])])
    input.click()
  })
}

/** The surface panels (the story becomes a slider while they're open). */
const SURFACE_PANELS: Panel[] = ['filters', 'style', 'adjust']

export function App() {
  const h = useHistory<Project>(emptyProject())
  const { project, commit, live, begin, end } = h
  const player = useMemo(() => new Player(), [])
  const [screen, setScreen] = useState<Screen>('home')
  const [selection, setSelection] = useState<Selection>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const [editingText, setEditingText] = useState<string | null>(null)
  const [editingSticker, setEditingSticker] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  // An export keeps going when its screen is closed; the Export button shows how far along it is.
  const [job, setJob] = useState<ExportJob>(null)
  const [clean, setClean] = useState(false)
  const [timeline, setTimeline] = useState(false)
  const settings = useSyncExternalStore(subscribeSettings, getSettings)
  useEffect(() => player.setBudget(BUDGETS[settings.quality]), [player, settings.quality])
  const [busy, setBusy] = useState('')
  const [toast, setToast] = useState('')
  const [draft, setDraft] = useState(false)
  const [ready, setReady] = useState(false)
  const [source, setSourceState] = useState<Source>(savedSource)
  const setSource = (s: Source) => {
    setSourceState(s)
    try {
      localStorage.setItem(SOURCE_KEY, s)
    } catch {
      /* not remembered */
    }
  }
  const [filterScope, setFilterScope] = useState<'story' | 'panel'>('story')
  const [paramSel, setParamSel] = useState<Record<string, string>>({})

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

  // Autosave, debounced, once a story has been started.
  useEffect(() => {
    if (screen === 'home') return
    const id = window.setTimeout(() => saveDraft(project).catch(() => undefined), 600)
    return () => clearTimeout(id)
  }, [project, screen])

  const importMany = async (files: File[]) => {
    if (!files.length) return []
    const room = roomLeft(project)
    if (room <= 0) {
      say(`A story holds up to ${MAX_ITEMS} photos, videos and colours.`)
      return []
    }
    if (files.length > room) say(`Added the first ${room}: a story holds up to ${MAX_ITEMS}.`)
    const out: MediaItem[] = []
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

  /** Into the layout. The first import starts the history, so undo never lands on an empty story. */
  const addToLayout = async (from: Source = source) => {
    const items = await importMany(await pickFiles(true, from))
    if (!items.length) return
    setPanel(null)
    setSelection(null)
    if (screen === 'home') h.reset(addItems(emptyProject(), items))
    else commit((p) => addItems(p, items))
    // Show the layout it picked, so the auto layout is visible and easy to change.
    const pick = project.order.length + items.length > 1
    setScreen(pick ? 'pick' : 'edit')
    if (!pick && screen === 'home' && items.some((m) => m.kind === 'video' || m.kind === 'anim')) player.play()
  }

  const addOnTop = async () => {
    const items = await importMany(await pickFiles(true, source))
    if (!items.length) return
    const [next, id] = addFloating(project, items)
    commit(() => next)
    setPanel(null)
    if (id) setSelection({ kind: 'layer', id })
  }

  const onAdd = (k: AddKind) => {
    if (k === 'layout') return void addToLayout(source)
    if (k === 'floating') return void addOnTop()
    const item = colorItem(k === 'colorPanel' ? '#f2b134' : 'linear(#ff6b9a,#f2b134)')
    if (k === 'colorPanel') {
      commit((p) => addItems(p, [item]))
      setSelection({ kind: 'slot', index: project.order.length })
    } else {
      const [next, id] = addFloating(project, [item])
      commit(() => next)
      if (id) setSelection({ kind: 'layer', id })
    }
    setPanel('color')
  }

  const startBlank = () => {
    h.reset(emptyProject())
    setScreen('edit')
  }

  const continueDraft = async () => {
    setBusy('Opening your story…')
    try {
      const d = await loadDraft()
      if (d) {
        let p = d.project
        if (p.order.length && layoutById(p.layoutId)?.rects.length !== p.order.length) p = setLayout(p, '')
        if (p.order.length && !layoutById(p.layoutId)) p = addItems({ ...p, items: p.items.filter((m) => !p.order.includes(m.id)), order: [] }, p.items.filter((m) => p.order.includes(m.id)))
        h.reset(p)
        setScreen('edit')
        player.seek(0)
        if (outputMode(p) === 'video') player.play()
        if (d.missing) say(`${d.missing} item${d.missing > 1 ? 's' : ''} couldn't be reopened.`)
      }
    } finally {
      setBusy('')
    }
  }

  const startOver = async () => {
    if ((project.items.length || project.layers.length) && !confirm('Start a new story? This one will be cleared.')) return
    player.pause()
    project.items.forEach((m) => release(m.id))
    await clearDraft()
    setDraft(false)
    h.reset(emptyProject())
    setSelection(null)
    setPanel(null)
    setScreen('home')
  }

  // The export decodes every clip at full size: the preview lets go of its decoders meanwhile.
  const holdDecoders = exporting || job?.kind === 'running'
  useEffect(() => {
    if (!holdDecoders) return
    player.suspend()
    return () => player.resume()
  }, [holdDecoders, player])

  // ---- photo / video ----
  const mode = outputMode(project)
  const moving = hasMotion(project)
  const toggleMode = () => {
    if (mode === 'video') {
      // Photo: freeze on the frame you're looking at; it's the one the photo is taken from.
      player.pause()
      const at = Math.round(player.time * 100) / 100
      commit((p) => ({ ...p, output: 'photo', photoAt: at }))
      say(moving ? 'Photo · tap the time to pick the frame' : 'Photo')
    } else {
      commit((p) => ({ ...p, output: 'video' }))
      say('Video')
    }
  }
  // Something starts moving (a video, GIF, animation or music is added): back to Auto, which makes a video.
  const wasMoving = useRef(moving)
  useEffect(() => {
    if (moving && !wasMoving.current && project.output === 'photo') live((p) => ({ ...p, output: 'auto' }))
    wasMoving.current = moving
  }, [moving, project.output, live])
  // Photo mode holds still on its frame.
  useEffect(() => {
    if (screen === 'edit' && mode === 'photo') {
      player.pause()
      player.seek(project.photoAt)
    }
  }, [screen, mode, project.photoAt, player])

  // ---- selection helpers ----
  const selLayer: Layer | undefined = selection?.kind === 'layer' ? project.layers.find((l) => l.id === selection.id) : undefined
  const selItem: MediaItem | undefined =
    selection?.kind === 'slot'
      ? project.items.find((m) => m.id === project.order[selection.index])
      : selLayer?.type === 'media'
        ? project.items.find((m) => m.id === selLayer.itemId)
        : undefined

  // A selection that no longer exists (undo, delete) clears itself.
  useEffect(() => {
    if (selection?.kind === 'slot' && selection.index >= project.order.length) setSelection(null)
    if (selection?.kind === 'layer' && !project.layers.some((l) => l.id === selection.id)) setSelection(null)
  }, [project, selection])

  const deselect = () => {
    setSelection(null)
    setPanel((cur) => (cur && ['trim', 'crop', 'color', 'adjust'].includes(cur) ? null : cur))
  }

  const openPanel = (p: Panel) => {
    if (p === 'filters') setFilterScope(selItem && selItem.kind !== 'color' ? 'panel' : 'story')
    setClean(false)
    setPanel((cur) => (cur === p ? null : p))
  }

  /** New text: a caption inside panel `slot` when given, else a title that steps down the canvas. */
  const newText = (slot?: number) => {
    begin()
    const rect = slot !== undefined ? panelFractions(project)[slot] : undefined
    const [p, id] = addText(project, rect)
    live(() => p)
    setPanel(null)
    setSelection({ kind: 'layer', id })
    setEditingText(id)
  }

  const replace = async () => {
    const [item] = await importMany(await pickFiles(false, source))
    if (item && selItem) commit((p) => replaceItem(p, selItem.id, item))
  }

  // ---- the adjust surface ----
  const setLive = (p: Project) => live(() => p)
  const spec = (key: string, params: Param[]): SurfaceSpec => {
    const sel = params.some((x) => x.key === paramSel[key]) ? paramSel[key] : (params[0]?.key ?? '')
    return { params, sel, setSel: (k) => setParamSel((s) => ({ ...s, [key]: k })), onBegin: begin, onEnd: end }
  }
  const filterTarget = filterScope === 'panel' && selItem?.kind !== 'color' ? selItem : undefined
  const layerParams = (): Param[] => {
    if (!selLayer) return []
    const set = (patch: Partial<Layer>) => live((p) => updateLayer(p, selLayer.id, patch))
    const out: Param[] = [
      {
        key: 'size',
        label: 'Size',
        value: Math.round(selLayer.scale * 100),
        min: selLayer.type === 'media' ? 5 : 20,
        max: selLayer.type === 'media' ? 200 : 600,
        reset: 100,
        fmt: (v) => `${v}%`,
        onChange: (v) => set({ scale: v / 100 }),
      },
    ]
    if (selLayer.type === 'media') {
      out.push({ key: 'opacity', label: 'Opacity', value: Math.round(selLayer.opacity * 100), min: 0, max: 100, reset: 100, fmt: (v) => `${v}%`, track: ['#00000000', '#ffffff'], onChange: (v) => set({ opacity: v / 100 }) })
    }
    out.push({ key: 'rotate', label: 'Rotate', value: Math.round((selLayer.rotation * 180) / Math.PI), min: -180, max: 180, fmt: (v) => `${v}°`, onChange: (v) => set({ rotation: (v * Math.PI) / 180 }) })
    return out
  }
  const surface: SurfaceSpec | null =
    panel === 'filters'
      ? spec('filters', filterParams(project, filterTarget, setLive))
      : panel === 'style'
        ? spec('style', styleParams(project, setLive))
        : panel === 'adjust' && selLayer
          ? spec('adjust', layerParams())
          : null

  // Keyboard: undo/redo, play, delete, arrow-nudge the selected layer.
  useEffect(() => {
    if (screen !== 'edit') return
    const onKey = (e: KeyboardEvent) => {
      if (editingText || editingSticker || (e.target as HTMLElement).closest('input, textarea')) return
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
      } else if (e.key === 'Escape') deselect()
      else if (selLayer) {
        const d = e.shiftKey ? 0.02 : 0.004
        const nudge: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }
        if (nudge[e.key]) {
          e.preventDefault()
          commit((p) => updateLayer(p, selLayer.id, { x: selLayer.x + nudge[e.key][0], y: selLayer.y + nudge[e.key][1] }))
        } else if (e.key === 'Delete' || e.key === 'Backspace') {
          commit((p) => removeLayer(p, selLayer.id))
          setSelection(null)
        } else if (e.key === 'Enter' && selLayer.type === 'text') setEditingText(selLayer.id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })


  // ---------------- screens ----------------
  if (screen === 'home') {
    return (
      <MotionConfig reducedMotion="user">
        <div className="home">
          <motion.div className="home-mark" aria-hidden initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.09 } } }}>
            {[0, 1, 2].map((i) => (
              <motion.span key={i} variants={{ hidden: { scale: 0, opacity: 0 }, show: { scale: 1, opacity: 1, transition: { type: 'spring', bounce: 0.55, visualDuration: 0.45 } } }} />
            ))}
          </motion.div>
          <motion.h1 initial={{ y: 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING, delay: 0.25 }}>
            StoryLab
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }}>
            Photos and videos in, one story video out.
          </motion.p>
          {!canDecodeVideo() && <p className="warn">{INSECURE_MSG}</p>}
          {[
            <div key="add" className="add-pair">
              <motion.button className="big-btn primary" onClick={() => addToLayout('gallery')} disabled={!!busy} whileTap={{ scale: 0.95 }}>
                {Icon.plus} Add photos & videos
              </motion.button>
              <motion.button className="big-btn files-btn" onClick={() => addToLayout('files')} disabled={!!busy} whileTap={{ scale: 0.95 }} aria-label="Choose from Files, Drive and other apps">
                {Icon.folder}
                <span>Files</span>
              </motion.button>
            </div>,
            <motion.button key="blank" className="big-btn" onClick={startBlank} disabled={!!busy} whileTap={{ scale: 0.95 }}>
              {Icon.blank} Start with a blank canvas
            </motion.button>,
            ready && draft ? (
              <motion.button key="draft" className="big-btn ghost-btn" onClick={continueDraft} disabled={!!busy} whileTap={{ scale: 0.95 }}>
                Continue your story
              </motion.button>
            ) : null,
          ].map((el, i) =>
            el ? (
              <motion.div key={i} className="home-btn" initial={{ y: 18, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...SPRING, delay: 0.4 + i * 0.07 }}>
                {el}
              </motion.div>
            ) : null,
          )}
          <InstallCard />
          <Toast text={busy || toast} />
        </div>
      </MotionConfig>
    )
  }

  if (screen === 'pick') {
    return (
      <MotionConfig reducedMotion="user">
        <LayoutPicker
          project={project}
          onClose={() => setScreen('edit')}
          onPick={(layoutId, aspect, floating, tree, style) => {
            commit((p) => ({ ...setLayout(floatItems(p, floating), layoutId, tree), aspect, ...(style ?? {}) }))
            setScreen('edit')
            player.seek(0)
            // Inside the tap, so sound is allowed to start. A photo stays still.
            if (outputMode(project) === 'video') player.play()
          }}
        />
      </MotionConfig>
    )
  }

  const textLayer = editingText ? project.layers.find((l): l is Extract<Layer, { type: 'text' }> => l.id === editingText && l.type === 'text') : undefined
  const stickerLayer = editingSticker ? project.layers.find((l): l is Extract<Layer, { type: 'sticker' }> => l.id === editingSticker && l.type === 'sticker') : undefined
  const doneText = () => {
    if (textLayer && !textLayer.text.trim()) {
      live((p) => removeLayer(p, textLayer.id))
      setSelection(null)
    }
    end()
    setEditingText(null)
  }

  // ---- the stacked menu: story → selected thing → panel ----
  const D = (key: string, icon: ReactNode, label: string, onClick: () => void, o: Partial<ToolDef> = {}): ToolDef => ({ key, icon, label, onClick, ...o })
  const storyTools: ToolDef[] = [
    D('add', Icon.plus, 'Add', () => openPanel('add'), { opens: true, disabled: !!busy }),
    D('layout', Icon.layout, 'Layout', () => openPanel('layout'), { opens: true, disabled: project.order.length === 0 }),
    D('filters', Icon.filter, 'Filters', () => openPanel('filters'), { opens: true, color: HUE.filter }),
    D('text', Icon.text, 'Text', () => newText(), { color: HUE.layer }),
    D('stickers', Icon.emoji, 'Stickers', () => openPanel('stickers'), { opens: true, color: HUE.layer }),
    D('style', Icon.style, 'Style', () => openPanel('style'), { opens: true, color: HUE.style }),
    D('sound', Icon.sound, 'Sound', () => openPanel('sound'), { opens: true, color: HUE.sound }),
    D('more', Icon.more, 'More', () => openPanel('more'), { opens: true, color: '#a3a3a3' }),
  ]

  let ctx: { id: string; label: string; color: string; tools: ToolDef[] } | null = null
  if (selItem && (selection?.kind === 'slot' || selLayer?.type === 'media')) {
    const floating = selection?.kind === 'layer'
    const isMedia = selItem.kind !== 'color'
    const kindName = selItem.kind === 'color' ? 'Colour' : selItem.kind === 'video' ? 'Video' : selItem.kind === 'anim' ? 'GIF' : 'Photo'
    ctx = {
      id: floating ? `layer-${selLayer!.id}` : `slot-${(selection as { index: number }).index}`,
      label: floating ? `${kindName} on top` : `Panel ${(selection as { index: number }).index + 1}${selItem.kind === 'color' ? ' · colour' : ''}`,
      color: floating ? HUE.layer : HUE.panel,
      tools: [
        floating && D('adjust', Icon.adjust, 'Adjust', () => openPanel('adjust'), { opens: true }),
        !floating && isMedia && D('crop', Icon.crop, 'Crop', () => openPanel('crop'), { opens: true }),
        isMedia && D('filter', Icon.filter, 'Filter', () => openPanel('filters'), { opens: true, color: HUE.filter }),
        !isMedia && D('color', Icon.palette, 'Colour', () => openPanel('color'), { opens: true }),
        selItem.kind === 'video' && D('trim', Icon.trim, 'Trim', () => openPanel('trim'), { opens: true }),
        selItem.kind === 'video' && D('speed', Icon.speed, selItem.speed !== 1 ? `${selItem.speed}×` : 'Speed', () => openPanel('speed'), { opens: true, on: selItem.speed !== 1 }),
        selItem.kind === 'video' &&
          D('loop', Icon.loop, selItem.end === 'loop' ? 'Loops' : 'Holds end', () => commit((p) => updateItem(p, selItem.id, { end: selItem.end === 'loop' ? 'freeze' : 'loop' })), { on: selItem.end === 'loop' }),
        selItem.hasAudio &&
          D('sound', selItem.soundOn ? Icon.sound : Icon.mute, selItem.soundOn ? 'Sound on' : 'Muted', () => commit((p) => updateItem(p, selItem.id, { soundOn: !selItem.soundOn })), {
            on: selItem.soundOn,
            color: HUE.sound,
          }),
        !floating && D('caption', Icon.caption, 'Caption', () => newText((selection as { index: number }).index), { color: HUE.layer }),
        !floating &&
          D('popout', Icon.popout, 'Pop out', () => {
            const [p, id] = popOut(project, (selection as { index: number }).index)
            commit(() => p)
            setPanel(null)
            setSelection({ kind: 'layer', id })
          }),
        floating &&
          D('dock', Icon.dock, 'Into layout', () => {
            commit((p) => dockLayer(p, selLayer!.id))
            setSelection(null)
            setPanel(null)
          }),
        floating &&
          D('dup', Icon.duplicate, 'Duplicate', () => {
            const [p, id] = duplicateLayer(project, selLayer!.id)
            commit(() => p)
            setSelection({ kind: 'layer', id })
          }),
        floating && D('front', Icon.front, 'To front', () => commit((p) => bringToFront(p, selLayer!.id))),
        isMedia && D('replace', Icon.replace, 'Replace', replace),
        D('remove', Icon.trash, 'Remove', () => {
          commit((p) => (floating ? removeLayer(p, selLayer!.id) : removeItem(p, selItem.id)))
          setSelection(null)
          setPanel(null)
        }, { color: HUE.danger }),
      ].filter(Boolean) as ToolDef[],
    }
  } else if (selLayer?.type === 'sticker') {
    const st = selLayer
    const wordy = st.kind === 'tag' || st.kind === 'bubble'
    ctx = {
      id: `sticker-${st.id}`,
      label: st.kind === 'emoji' ? `Sticker ${st.value}` : st.kind === 'icon' ? 'Icon sticker' : st.kind === 'tag' ? 'Tag' : 'Speech bubble',
      color: HUE.layer,
      tools: [
        wordy &&
          D('edit', Icon.text, 'Edit', () => {
            begin()
            setEditingSticker(st.id)
          }),
        D('adjust', Icon.adjust, 'Adjust', () => openPanel('adjust'), { opens: true }),
        D('animate', Icon.motion, 'Animate', () => openPanel('animate'), { opens: true, on: !!st.anim && st.anim !== 'none' }),
        st.kind !== 'emoji' && D('scolor', Icon.palette, 'Colour', () => openPanel('scolor'), { opens: true }),
        D('dup', Icon.duplicate, 'Duplicate', () => {
          const [p, id] = duplicateLayer(project, st.id)
          commit(() => p)
          setSelection({ kind: 'layer', id })
        }),
        D('front', Icon.front, 'To front', () => commit((p) => bringToFront(p, st.id))),
        D('delete', Icon.trash, 'Delete', () => {
          commit((p) => removeLayer(p, st.id))
          setSelection(null)
        }, { color: HUE.danger }),
      ].filter(Boolean) as ToolDef[],
    }
  } else if (selLayer?.type === 'text') {
    ctx = {
      id: `text-${selLayer.id}`,
      label: selLayer.text.trim() ? `Text · ${selLayer.text.trim().split('\n')[0].slice(0, 14)}` : 'Text',
      color: HUE.layer,
      tools: [
        D('edit', Icon.text, 'Edit', () => {
          begin()
          setEditingText(selLayer.id)
        }),
        D('adjust', Icon.adjust, 'Adjust', () => openPanel('adjust'), { opens: true }),
        D('animate', Icon.motion, 'Animate', () => openPanel('animate'), { opens: true, on: !!selLayer.anim && selLayer.anim !== 'none' }),
        D('dup', Icon.duplicate, 'Duplicate', () => {
          const [p, id] = duplicateLayer(project, selLayer.id)
          commit(() => p)
          setSelection({ kind: 'layer', id })
        }),
        D('front', Icon.front, 'To front', () => commit((p) => bringToFront(p, selLayer.id))),
        D('delete', Icon.trash, 'Delete', () => {
          commit((p) => removeLayer(p, selLayer.id))
          setSelection(null)
        }, { color: HUE.danger }),
      ],
    }
  }

  const close = () => setPanel(null)
  const sheet = (() => {
    switch (panel) {
      case 'more':
        return <MoreSheet key="more" settings={settings} onClose={close} />
      case 'add':
        return <AddSheet key="add" room={roomLeft(project)} onPick={onAdd} onClose={close} source={source} onSource={setSource} />
      case 'layout':
        return (
          <LayoutSheet
            key="layout"
            project={project}
            onChange={(p) => commit(() => p)}
            onClose={close}
            onBigView={() => {
              player.pause()
              setPanel(null)
              setScreen('pick')
            }}
          />
        )
      case 'style':
        return <StyleSheet key="style" project={project} spec={surface!} onLive={setLive} onBegin={begin} onEnd={end} onChange={(p) => commit(() => p)} onClose={close} />
      case 'sound':
        return <SoundSheet key="sound" project={project} player={player} onLive={setLive} onChange={(p) => commit(() => p)} onBegin={begin} onEnd={end} onClose={close} say={say} />
      case 'filters':
        return (
          <FiltersSheet
            key="filters"
            project={project}
            item={selItem?.kind !== 'color' ? selItem : undefined}
            scope={filterScope}
            setScope={setFilterScope}
            spec={surface!}
            onChange={(p) => commit(() => p)}
            onClose={close}
          />
        )
      case 'crop':
        return selItem ? (
          <CropSheet
            key="crop"
            item={selItem}
            onLive={(patch) => live((p) => updateItem(p, selItem.id, patch))}
            onChange={(patch) => commit((p) => updateItem(p, selItem.id, patch))}
            onBegin={begin}
            onEnd={end}
            onClose={close}
          />
        ) : null
      case 'color':
        return selItem?.kind === 'color' ? (
          <ColorSheet
            key="color"
            item={selItem}
            onLive={(color) => live((p) => updateItem(p, selItem.id, { color }))}
            onChange={(color) => commit((p) => updateItem(p, selItem.id, { color }))}
            onBegin={begin}
            onEnd={end}
            onClose={close}
          />
        ) : null
      case 'trim':
        return selItem?.kind === 'video' ? (
          <TrimSheet key="trim" item={selItem} player={player} onLive={(patch) => live((p) => updateItem(p, selItem.id, patch))} onBegin={begin} onEnd={end} onClose={close} />
        ) : null
      case 'stickers':
        return (
          <StickerSheet
            key="stickers"
            onAdd={(s) => {
              const [p, id] = addSticker(project, s)
              commit(() => p)
              setPanel(null)
              setSelection({ kind: 'layer', id })
              if (s.kind === 'bubble' || s.kind === 'tag') {
                begin()
                setEditingSticker(id)
              }
            }}
            onClose={close}
          />
        )
      case 'animate':
        return selLayer && selLayer.type !== 'media' ? (
          <AnimateSheet
            key="animate"
            anim={selLayer.anim}
            onChange={(anim) => {
              commit((p) => updateLayer(p, selLayer.id, { anim }))
              // Replay from the start so the entrance shows.
              player.seek(0)
              player.play()
            }}
            onClose={close}
          />
        ) : null
      case 'scolor':
        return selLayer?.type === 'sticker' ? <StickerColorSheet key="scolor" color={selLayer.color} onChange={(color) => commit((p) => updateLayer(p, selLayer.id, { color }))} onClose={close} /> : null
      case 'speed':
        return selItem?.kind === 'video' ? <SpeedSheet key="speed" item={selItem} onChange={(speed) => commit((p) => updateItem(p, selItem.id, { speed }))} onClose={close} /> : null
      case 'length':
        return <LengthSheet key="length" project={project} onLive={setLive} onChange={(p) => commit(() => p)} onBegin={begin} onEnd={end} onClose={close} />
      case 'layers':
        return (
          <LayersSheet
            key="layers"
            project={project}
            selection={selection}
            onSelect={setSelection}
            onLive={setLive}
            onChange={(p) => commit(() => p)}
            onBegin={begin}
            onEnd={end}
            onBackground={() => {
              setSelection(null)
              setPanel('style')
            }}
            onClose={close}
          />
        )
      case 'adjust':
        return selLayer && surface ? <AdjustSheet key="adjust" spec={surface} onClose={close} /> : null
      default:
        return null
    }
  })()

  // Which tool each panel opens from (kept lit in the row behind), its name and colour.
  const META: Record<string, { label: string; color: string; pick?: string }> = {
    add: { label: 'Add', color: HUE.story, pick: 'Add' },
    layout: { label: 'Layout', color: HUE.story, pick: 'Layout' },
    filters: { label: ctx && filterScope === 'panel' ? 'Filter' : 'Story filter', color: HUE.filter, pick: ctx ? 'Filter' : 'Filters' },
    style: { label: 'Style', color: HUE.style, pick: 'Style' },
    sound: { label: 'Sound mix', color: HUE.sound, pick: 'Sound' },
    crop: { label: 'Crop', color: HUE.panel, pick: 'Crop' },
    trim: { label: 'Trim', color: HUE.panel, pick: 'Trim' },
    speed: { label: 'Speed', color: HUE.panel, pick: selItem && selItem.speed !== 1 ? `${selItem.speed}×` : 'Speed' },
    color: { label: 'Colour', color: ctx?.color ?? HUE.panel, pick: 'Colour' },
    adjust: { label: 'Adjust', color: HUE.layer, pick: 'Adjust' },
    stickers: { label: 'Stickers', color: HUE.layer, pick: 'Stickers' },
    more: { label: 'More', color: '#a3a3a3', pick: 'More' },
    animate: { label: 'Animate', color: HUE.layer, pick: 'Animate' },
    scolor: { label: 'Colour', color: HUE.layer, pick: 'Colour' },
    length: { label: 'Story length', color: HUE.story },
    layers: { label: 'Layers', color: HUE.story },
  }
  const meta = panel && sheet ? META[panel] : undefined
  const levels: Level[] = [
    {
      id: 'story',
      label: 'Whole story',
      color: HUE.story,
      tools: storyTools,
      pick: !ctx ? meta?.pick : undefined,
      onBack: () => {
        setSelection(null)
        setPanel(null)
      },
    },
  ]
  if (ctx) levels.push({ ...ctx, pick: meta?.pick, onBack: () => setPanel(null) })
  if (meta) levels.push({ id: `panel-${panel}`, label: meta.label, color: meta.color, panel: sheet, onBack: () => undefined })

  return (
    <MotionConfig reducedMotion="user">
      <div className="editor">
        <AnimatePresence initial={false}>
          {!clean && (
            <motion.header key="top" className="topbar" initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -60, opacity: 0 }} transition={SPRING}>
              <IconBtn label="New story" onClick={startOver}>
                {Icon.close}
              </IconBtn>
              {(mode === 'video' || moving) && (
                <PlayControl player={player} open={timeline} onToggle={() => setTimeline((t) => !t)} photoAt={mode === 'photo' ? project.photoAt : null} />
              )}
              <div className="spacer" />
              <ModeToggle mode={mode} auto={project.output === 'auto'} onToggle={toggleMode} />
              <IconBtn label="Layers" onClick={() => openPanel('layers')} on={panel === 'layers'} badge={project.layers.length || undefined}>
                {Icon.layers}
              </IconBtn>
              <IconBtn label="Undo" onClick={h.undo} disabled={!h.canUndo}>
                {Icon.undo}
              </IconBtn>
              <IconBtn label="Redo" onClick={h.redo} disabled={!h.canRedo}>
                {Icon.redo}
              </IconBtn>
              <motion.button
                className={`pill-btn ${job ? 'job' : ''} ${job?.kind === 'error' ? 'err' : ''}`}
                whileTap={{ scale: 0.92 }}
                whileHover={{ scale: 1.04 }}
                onClick={() => {
                  player.pause()
                  setSelection(null)
                  setPanel(null)
                  setExporting(true)
                }}
              >
                {job?.kind === 'running' ? `${job.percent}%` : job?.kind === 'done' ? <>{Icon.check} Ready</> : job?.kind === 'error' ? 'Failed' : 'Export'}
              </motion.button>
            </motion.header>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {timeline && !clean && (mode === 'video' || moving) && (
            <Timeline
              key="timeline"
              player={player}
              onLength={() => openPanel('length')}
              lengthOpen={panel === 'length'}
              photoAt={mode === 'photo' ? project.photoAt : null}
              onPhotoAt={(photoAt) => live((p) => ({ ...p, photoAt }))}
            />
          )}
        </AnimatePresence>

        <Stage
          project={project}
          player={player}
          selection={selection}
          onSelect={(s) => {
            setSelection(s)
            setClean(false)
            // A new selection keeps panels that still apply to it; the rest close.
            setPanel((cur) => (s ? (cur && ['filters', 'crop', 'trim', 'speed', 'color', 'adjust', 'animate', 'scolor', 'layers'].includes(cur) ? cur : null) : cur && ['trim', 'speed', 'crop', 'color', 'adjust', 'animate', 'scolor', 'add', 'stickers'].includes(cur) ? null : cur))
          }}
          onEditText={(id) => {
            begin()
            if (project.layers.find((l) => l.id === id)?.type === 'sticker') setEditingSticker(id)
            else setEditingText(id)
          }}
          begin={begin}
          live={live}
          end={end}
          surface={surface && SURFACE_PANELS.includes(panel) ? surface : null}
          onSurfaceTap={() => setClean((c) => !c)}
          allGutters={panel === 'layout'}
          showSound={panel === 'sound'}
          showProgress={mode === 'video'}
          onToggleSound={(id) => commit((p) => updateItem(p, id, { soundOn: !p.items.find((m) => m.id === id)?.soundOn }))}
        />

        <AnimatePresence initial={false}>
          {!clean && (
            <motion.footer key="bottom" className="bottom" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={SPRING}>

              <MenuStack levels={levels} />
            </motion.footer>
          )}
        </AnimatePresence>

        {textLayer && <TextEditor layer={textLayer} onChange={(patch) => live((p) => updateLayer(p, textLayer.id, patch))} onDone={doneText} />}
        {stickerLayer && (
          <StickerTextEditor
            layer={stickerLayer}
            onChange={(value) => live((p) => updateLayer(p, stickerLayer.id, { value }))}
            onDone={() => {
              if (!stickerLayer.value.trim()) {
                live((p) => removeLayer(p, stickerLayer.id))
                setSelection(null)
              }
              end()
              setEditingSticker(null)
            }}
          />
        )}
        <AnimatePresence>
          {(exporting || job) && (
            <ExportSheet key="export" project={project} startMode={mode} startTime={mode === 'photo' ? project.photoAt : player.time} hidden={!exporting} onJob={setJob} onClose={() => setExporting(false)} onLive={setLive} onChange={(p) => commit(() => p)} onBegin={begin} onEnd={end} />
          )}
        </AnimatePresence>
        {settings.stats && !clean && <StatsOverlay player={player} />}
        <Toast text={busy || toast} />
      </div>
    </MotionConfig>
  )
}

function AdjustSheet({ spec, onClose }: { spec: SurfaceSpec; onClose: () => void }) {
  return (
    <Sheet title="Adjust" onClose={onClose}>
      <ParamPicker spec={spec} />
    </Sheet>
  )
}

function Toast({ text }: { text: string }) {
  return (
    <AnimatePresence>
      {text && (
        <motion.div
          key={text}
          className="toast"
          initial={{ y: 24, scale: 0.9, opacity: 0, x: '-50%' }}
          animate={{ y: 0, scale: 1, opacity: 1, x: '-50%' }}
          exit={{ y: 12, scale: 0.95, opacity: 0, x: '-50%', transition: { duration: 0.15 } }}
          transition={{ type: 'spring', bounce: 0.4, visualDuration: 0.35 }}
        >
          {text}
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function IconBtn({ label, onClick, children, disabled, on, badge }: { label: string; onClick: () => void; children: ReactNode; disabled?: boolean; on?: boolean; badge?: number }) {
  return (
    <motion.button className={`icon-btn ${on ? 'lit' : ''}`} onClick={onClick} disabled={disabled} aria-label={label} whileTap={{ scale: 0.82 }} transition={{ type: 'spring', bounce: 0.5, visualDuration: 0.2 }}>
      {children}
      <AnimatePresence>
        {badge !== undefined && (
          <motion.span key={badge} className="badge-dot" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }} transition={{ type: 'spring', bounce: 0.6, visualDuration: 0.25 }}>
            {badge}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}
