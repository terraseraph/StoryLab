// The project document: everything needed to redraw or re-export a story. Media bytes live separately (media.ts).

export type Aspect = '9:16' | '4:5' | '1:1' | '16:9'

/** Output size at full quality. 720p exports scale these by 2/3. */
export const ASPECTS: Record<Aspect, [number, number]> = {
  '9:16': [1080, 1920],
  '4:5': [1080, 1350],
  '1:1': [1080, 1080],
  '16:9': [1920, 1080],
}

export interface MediaItem {
  id: string
  kind: 'video' | 'image'
  name: string
  /** Display size, rotation applied. */
  width: number
  height: number
  /** Source duration in seconds (0 for photos). */
  duration: number
  hasAudio: boolean
  trimStart: number
  trimEnd: number
  /** What a video does once its trimmed clip ends before the story does. */
  end: 'freeze' | 'loop'
  /** Framing inside its slot: zoom ≥ 1 on top of cover-fit, pan -1..1 on each axis (0 = centred). */
  zoom: number
  panX: number
  panY: number
}

export type TextStyle = 'plain' | 'pill' | 'outline'
export type TextFont = 'sans' | 'serif' | 'mono' | 'round'

export interface TextLayer {
  id: string
  text: string
  /** Centre, as a fraction of the canvas. */
  x: number
  y: number
  scale: number
  /** Radians. */
  rotation: number
  color: string
  style: TextStyle
  font: TextFont
}

export interface Project {
  v: 1
  aspect: Aspect
  layoutId: string
  /** Gap between and around slots, in px at 1080 wide. */
  gap: number
  /** Corner radius of slots, in px at 1080 wide. */
  radius: number
  background: string
  items: MediaItem[]
  /** Item ids in slot order. */
  order: string[]
  texts: TextLayer[]
  /** Which video's sound plays. null = silent. */
  audioFrom: string | null
  /** Length of a photo-only story, seconds. Stories with video follow the longest clip. */
  stillDuration: number
}

export const MAX_ITEMS = 9

export const newId = () => Math.random().toString(36).slice(2, 10)

export function emptyProject(): Project {
  return {
    v: 1,
    aspect: '9:16',
    layoutId: '',
    gap: 0,
    radius: 0,
    background: '#0b0b0f',
    items: [],
    order: [],
    texts: [],
    audioFrom: null,
    stillDuration: 5,
  }
}

export const clipLength = (m: MediaItem) => Math.max(0.1, m.trimEnd - m.trimStart)

/** Story length: the longest trimmed clip, or the still duration when there is no video. */
export function storyDuration(p: Project): number {
  const vids = p.items.filter((m) => m.kind === 'video')
  if (!vids.length) return p.stillDuration
  return Math.max(...vids.map(clipLength))
}

export const itemById = (p: Project, id: string) => p.items.find((m) => m.id === id)
