import { getSettings } from './settings'
// The project document: everything needed to redraw or re-export a story. Media bytes live separately (media.ts).
import type { Node } from './split'

export type Aspect = '9:16' | '4:5' | '3:4' | '1:1' | '4:3' | '16:9' | '21:9'

/** Output size at full quality. 720p exports scale these by 2/3. */
export const ASPECTS: Record<Aspect, [number, number]> = {
  '9:16': [1080, 1920],
  '4:5': [1080, 1350],
  '3:4': [1080, 1440],
  '1:1': [1080, 1080],
  '4:3': [1440, 1080],
  '16:9': [1920, 1080],
  '21:9': [2240, 960],
}

export interface MediaItem {
  id: string
  /** `anim` = animated GIF/WebP, `color` = a solid colour or gradient block (no file). */
  kind: 'video' | 'image' | 'anim' | 'color'
  name: string
  /** Display size, rotation applied. */
  width: number
  height: number
  /** Source duration in seconds (0 for photos and colours; one loop for animations). */
  duration: number
  hasAudio: boolean
  trimStart: number
  trimEnd: number
  /** What a video does once its trimmed clip ends before the story does (loop by default, sound included). */
  end: 'freeze' | 'loop'
  /** Playback speed (0.25–4). */
  speed: number
  /** Whether this clip's sound is in the mix, and how loud. */
  soundOn: boolean
  volume: number
  /** Framing inside its slot: zoom ≥ 1 on top of cover-fit, pan -1..1 on each axis (0 = centred). */
  zoom: number
  panX: number
  panY: number
  /** cover fills the slot (may crop), contain shows the whole frame. */
  fit: 'cover' | 'contain'
  /** Clockwise quarter turns on top of the file's own orientation. */
  rotate: 0 | 90 | 180 | 270
  flip: boolean
  /** This panel's own look; null follows the story look. */
  look: Look | null
  /** Fill for `color` items: '#rrggbb' or 'linear(#a,#b)'. */
  color?: string
}

export type LookPreset = 'none' | 'warm' | 'cool' | 'mono' | 'noir' | 'faded' | 'punch' | 'vintage' | 'comic' | 'pop'

export interface Look {
  preset: LookPreset
  /** Strength of the preset, 0..1. */
  amount: number
  /** Manual adjustments on top, each -1..1. */
  brightness: number
  contrast: number
  saturation: number
  warmth: number
}

export const NO_LOOK: Look = { preset: 'none', amount: 1, brightness: 0, contrast: 0, saturation: 0, warmth: 0 }

/** A music file or recorded voiceover. Plays from the start of the story. */
export interface AudioClip {
  id: string
  name: string
  duration: number
  /** Where in the file to start, seconds. */
  offset: number
  volume: number
}

export type TextStyle = 'plain' | 'pill' | 'box' | 'outline' | 'neon' | 'shadow' | 'gradient'
export type TextFont = 'sans' | 'serif' | 'mono' | 'round' | 'display' | 'hand' | 'type'
/** How a text or sticker comes in (each time the story starts) or keeps moving. */
export type Anim = 'none' | 'pop' | 'fade' | 'slide' | 'type' | 'wiggle' | 'pulse' | 'bounce'

interface LayerBase {
  id: string
  /** Centre, as a fraction of the canvas. */
  x: number
  y: number
  /** Radians. */
  rotation: number
  hidden?: boolean
  /** Locked layers can't be picked on the canvas (only from the layer list). */
  locked?: boolean
}

export interface TextLayer extends LayerBase {
  type: 'text'
  text: string
  scale: number
  color: string
  style: TextStyle
  font: TextFont
  align?: 'left' | 'center' | 'right'
  anim?: Anim
}

/** Emoji, icons, tags (location, mention…) and comic speech bubbles. */
export interface StickerLayer extends LayerBase {
  type: 'sticker'
  kind: 'emoji' | 'icon' | 'tag' | 'bubble'
  /** The emoji, the icon's key, or a tag's / bubble's text. */
  value: string
  /** For tags: which icon leads it. For bubbles: speech, thought or shout. */
  variant?: string
  scale: number
  color: string
  anim?: Anim
}

/** A free-floating photo, GIF, video or colour block on top of the layout. */
export interface MediaLayer extends LayerBase {
  type: 'media'
  itemId: string
  /** Width as a fraction of the canvas width. */
  scale: number
  opacity: number
}

export type Layer = TextLayer | MediaLayer | StickerLayer

export interface Project {
  v: 3
  aspect: Aspect
  layoutId: string
  /** The panels' dividers after you've moved or tilted them; null = the layout's own. */
  tree: Node | null
  /** Gap between and around slots, in px at 1080 wide. */
  gap: number
  /** Corner radius of slots, in px at 1080 wide. */
  radius: number
  /** '#rrggbb' or 'linear(#a,#b)'. */
  background: string
  items: MediaItem[]
  /** Item ids in slot order. */
  order: string[]
  /** Text and floating media, bottom to top, drawn over the layout. */
  layers: Layer[]
  /** Story length in seconds; null = auto (the longest clip, or 5 s with no video). */
  duration: number | null
  /** Story-wide look, applied to every panel without its own. */
  look: Look
  /** Panel outline, px at 1080 wide. */
  border: number
  borderColor: string
  music: AudioClip | null
  voice: AudioClip | null
  /** Fade music in and out at the story's ends. */
  musicFade: boolean
  /** Lower music and clip sound while the voiceover plays. */
  duck: boolean
  /** What this story makes: a video, a photo, or Auto (video once anything moves or sounds). */
  output: 'auto' | 'video' | 'photo'
  /** The moment a photo is taken from, seconds. */
  photoAt: number
}

/** Up to 16: previews play small copies, and the export reuses them where they're sharp enough. */
export const MAX_ITEMS = 16

export const newId = () => Math.random().toString(36).slice(2, 10)

export function emptyProject(): Project {
  return {
    v: 3,
    aspect: '9:16',
    layoutId: '',
    tree: null,
    gap: 0,
    radius: 0,
    background: '#0b0b0f',
    items: [],
    order: [],
    layers: [],
    duration: null,
    look: NO_LOOK,
    border: 0,
    borderColor: '#111111',
    music: null,
    voice: null,
    musicFade: true,
    duck: true,
    output: 'auto',
    photoAt: 0,
  }
}

export const ITEM_DEFAULTS = { zoom: 1, panX: 0, panY: 0, fit: 'cover', rotate: 0, flip: false, look: null, speed: 1, soundOn: false, volume: 1 } as const

type OldProject = Partial<Project> & { texts?: Omit<TextLayer, 'type'>[]; stillDuration?: number; rects?: unknown; audioFrom?: string | null; clipVolume?: number }

/** Bring an older saved project up to the current shape. */
export function normalize(old: Project): Project {
  const p = old as OldProject
  const base = emptyProject()
  const layers: Layer[] = p.layers ?? (p.texts ?? []).map((t) => ({ ...t, type: 'text' as const }))
  // Before mixing, one clip's sound played (audioFrom) at one volume.
  const items = (p.items ?? []).map((m) => ({ ...ITEM_DEFAULTS, ...m, ...(p.audioFrom !== undefined ? { soundOn: m.id === p.audioFrom, volume: p.clipVolume ?? 1 } : {}) }))
  const hasVideo = items.some((m) => m.kind === 'video')
  const duration = p.duration !== undefined ? p.duration : !hasVideo && p.stillDuration && p.stillDuration !== 5 ? p.stillDuration : null
  const { texts: _t, stillDuration: _s, rects: _r, audioFrom: _a, clipVolume: _c, ...rest } = p
  return { ...base, ...rest, v: 3, items, layers, duration, tree: p.tree ?? null }
}

/** Display size after the item's own rotation. */
export const turned = (m: Pick<MediaItem, 'width' | 'height' | 'rotate'>) =>
  m.rotate === 90 || m.rotate === 270 ? { w: m.height, h: m.width } : { w: m.width, h: m.height }

/** How long a clip lasts in the story: its trim at its speed. */
export const clipLength = (m: MediaItem) => Math.max(0.1, (m.trimEnd - m.trimStart) / (m.speed || 1))

/** Auto stops at a minute (the longest a story usually runs); set a length to go longer. */
/** The longest a story can be (a device setting, 60 s unless changed). */
export const maxLength = () => getSettings().maxLength

/** What the length would be on Auto: the longest trimmed clip (up to a minute), or 5 s with no video. */
export function autoDuration(p: Project): number {
  const vids = p.items.filter((m) => m.kind === 'video')
  if (!vids.length) return 5
  return Math.min(maxLength(), Math.max(...vids.map(clipLength)))
}

export const storyDuration = (p: Project) => Math.min(maxLength(), p.duration ?? autoDuration(p))

export const itemById = (p: Project, id: string) => p.items.find((m) => m.id === id)

/** Items floating as layers (not in a panel). */
export const floatingIds = (p: Project) => p.layers.flatMap((l) => (l.type === 'media' ? [l.itemId] : []))

export const isGradient = (fill: string) => fill.startsWith('linear(')

/** Anything that moves or makes sound: videos, GIFs, animated text or stickers, music or a voiceover. */
export function hasMotion(p: Project): boolean {
  const shown = new Set([...p.order, ...p.layers.flatMap((l) => (l.type === 'media' && !l.hidden ? [l.itemId] : []))])
  if (p.items.some((m) => shown.has(m.id) && (m.kind === 'video' || m.kind === 'anim'))) return true
  if (p.layers.some((l) => !l.hidden && l.type !== 'media' && l.anim && l.anim !== 'none')) return true
  return !!(p.music || p.voice)
}

/** Photo or video: your choice, or Auto (photo until something moves). */
export const outputMode = (p: Project): 'video' | 'photo' => (p.output === 'auto' ? (hasMotion(p) ? 'video' : 'photo') : p.output)
