// The story's sound: the chosen clip's sound, a music track and a voiceover, mixed with one Web Audio graph.
// The preview plays it on an AudioContext; the export renders the same graph on an OfflineAudioContext.
import { AudioBufferSink } from 'mediabunny'
import { resource } from './media'
import { clipLength, newId, storyDuration, type AudioClip, type MediaItem, type Project } from './model'

const SR = 48000
const buffers = new Map<string, Promise<AudioBuffer | null>>()

/** The part of a clip's sound the story uses, from `start` to `end` (media time). Long clips stay cheap. */
function clipBuffer(id: string, start: number, end: number): Promise<AudioBuffer | null> {
  const track = resource(id)?.audio
  if (!track) return Promise.resolve(null)
  return (async () => {
    let out: AudioBuffer | null = null
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(start, end)) {
      out ??= new AudioBuffer({ length: Math.max(1, Math.ceil((end - start) * buffer.sampleRate)), numberOfChannels: buffer.numberOfChannels, sampleRate: buffer.sampleRate })
      const at = Math.round((timestamp - start) * out.sampleRate)
      const skip = Math.max(0, -at)
      for (let c = 0; c < out.numberOfChannels; c++) {
        const data = buffer.getChannelData(Math.min(c, buffer.numberOfChannels - 1)).subarray(skip)
        const room = out.length - Math.max(0, at)
        if (room > 0) out.copyToChannel(data.subarray(0, Math.min(data.length, room)), c, Math.max(0, at))
      }
    }
    return out
  })()
}

/** The window of a clip's sound a story of length D needs: its trim, cut at what D can reach at its speed. */
function clipWindow(m: MediaItem, D: number): [number, number] {
  const sp = m.speed || 1
  return [m.trimStart, Math.min(m.trimEnd, m.trimStart + D * sp + 0.2)]
}

/** Decode a music or voice file (MP3, M4A/AAC, WAV, OGG, WebM/Opus, or a video's sound). */
async function fileBuffer(blob: Blob): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, 1, SR)
  return ctx.decodeAudioData(await blob.arrayBuffer())
}

export function audioBuffer(id: string, kind: 'clip' | 'file', range?: [number, number]): Promise<AudioBuffer | null> {
  const key = range ? `${id}@${range[0].toFixed(2)}-${range[1].toFixed(2)}` : id
  let b = buffers.get(key)
  if (!b) {
    // One decoded window per clip: a new trim replaces the old one.
    if (range) for (const k of buffers.keys()) if (k.startsWith(`${id}@`)) buffers.delete(k)
    const blob = resource(id)?.blob
    b = kind === 'clip' ? clipBuffer(id, ...(range ?? [0, 60])) : blob ? fileBuffer(blob) : Promise.resolve(null)
    b = b.catch((err) => {
      console.warn('audio decode failed', err)
      return null
    })
    buffers.set(key, b)
  }
  return b
}

export function forgetAudio(id: string) {
  for (const k of buffers.keys()) if (k === id || k.startsWith(`${id}@`)) buffers.delete(k)
}

/** Import a music file or a voice recording: registers the blob and checks it decodes. */
export async function importAudio(blob: Blob, name: string, register: (id: string, blob: Blob) => void): Promise<AudioClip> {
  const id = newId()
  register(id, blob)
  const buf = await audioBuffer(id, 'file')
  if (!buf) throw new Error("This audio file can't be played by this browser.")
  return { id, name, duration: buf.duration, offset: 0, volume: 1 }
}

export interface MixBuffers {
  /** Each clip's decoded window and where it starts in the clip. */
  clips: Map<string, { buf: AudioBuffer; start: number }>
  music: AudioBuffer | null
  voice: AudioBuffer | null
}

/** Clips whose sound is in the mix: switched on, with a sound track, and in the story (a panel or a visible layer). */
export function soundClips(p: Project): MediaItem[] {
  const shown = new Set([...p.order, ...p.layers.flatMap((l) => (l.type === 'media' && !l.hidden ? [l.itemId] : []))])
  return p.items.filter((m) => m.kind === 'video' && m.hasAudio && m.soundOn && shown.has(m.id) && resource(m.id)?.audio)
}

export async function loadMix(p: Project): Promise<MixBuffers> {
  const list = soundClips(p)
  const D = storyDuration(p)
  const windows = list.map((m) => clipWindow(m, D))
  const [clipBufs, music, voice] = await Promise.all([
    Promise.all(list.map((m, i) => audioBuffer(m.id, 'clip', windows[i]))),
    p.music ? audioBuffer(p.music.id, 'file') : null,
    p.voice ? audioBuffer(p.voice.id, 'file') : null,
  ])
  const clips = new Map<string, { buf: AudioBuffer; start: number }>()
  list.forEach((m, i) => clipBufs[i] && clips.set(m.id, { buf: clipBufs[i]!, start: windows[i][0] }))
  return { clips, music, voice }
}

/** Everything that changes what you hear; when it changes, the preview reloads and reschedules. */
export const mixKey = (p: Project) =>
  JSON.stringify([soundClips(p).map((m) => [m.id, m.trimStart, m.trimEnd, m.end, m.speed, m.volume]), p.music, p.voice, p.musicFade, p.duck, storyDuration(p)])

export const hasSound = (p: Project) => soundClips(p).length > 0 || !!p.music || !!p.voice

/** Whether a clip is making sound at story time t (a clip set to hold its end goes quiet when it ends). */
export const soundingAt = (m: MediaItem, t: number) => m.end === 'loop' || t < clipLength(m)

const DUCK = 0.3

/** Schedule a gain curve given as story-time breakpoints, starting from story time `from` at context time `when`. */
function envelope(param: AudioParam, f: (t: number) => number, points: number[], when: number, from: number) {
  param.setValueAtTime(f(from), when)
  for (const t of [...new Set(points)].sort((a, b) => a - b)) if (t > from) param.linearRampToValueAtTime(f(t), when + (t - from))
}

/**
 * Wire the mix into `ctx` so story time `from` plays at context time `when`. Returns the sources so the preview
 * can stop them.
 */
export function scheduleMix(ctx: BaseAudioContext, p: Project, b: MixBuffers, when: number, from: number): AudioScheduledSourceNode[] {
  const D = storyDuration(p)
  if (from >= D) return []
  const stopAt = when + (D - from)
  const voiceLen = b.voice && p.voice ? Math.min(D, b.voice.duration - p.voice.offset) : 0
  const ducking = p.duck && voiceLen > 0
  const duck = (t: number) => (!ducking ? 1 : t < voiceLen - 0.05 ? DUCK : t < voiceLen + 0.35 ? DUCK + ((t - voiceLen + 0.05) / 0.4) * (1 - DUCK) : 1)
  const duckPts = ducking ? [0, voiceLen - 0.05, voiceLen + 0.35] : []
  const out: AudioScheduledSourceNode[] = []

  const play = (buf: AudioBuffer, gain: (t: number) => number, pts: number[], setup: (s: AudioBufferSourceNode) => [number, number?]) => {
    const src = ctx.createBufferSource()
    src.buffer = buf
    const g = ctx.createGain()
    envelope(g.gain, gain, [...pts, D], when, from)
    src.connect(g).connect(ctx.destination)
    const [offset, dur] = setup(src)
    src.start(when, offset, dur)
    src.stop(stopAt)
    out.push(src)
  }

  // Every clip that's on, each at its own volume and speed (speed changes pitch, like a tape).
  for (const m of soundClips(p)) {
    const got = b.clips.get(m.id)
    if (!got) continue
    const { buf, start } = got
    // The buffer holds [start, start + buf.duration] of the clip; offsets are relative to that.
    const len = Math.max(0.05, Math.min(m.trimEnd - m.trimStart, buf.duration - (m.trimStart - start)))
    const sp = m.speed || 1
    const at = from * sp
    if (m.end !== 'loop' && at >= len) continue
    const base = m.trimStart - start
    play(buf, (t) => m.volume * duck(t), duckPts, (s) => {
      s.playbackRate.value = sp
      if (m.end === 'loop') {
        s.loop = true
        s.loopStart = base
        s.loopEnd = base + len
        return [base + (at % len)]
      }
      return [base + at, len - at]
    })
  }

  if (b.music && p.music) {
    const v = p.music.volume
    const fadeIn = p.musicFade ? Math.min(1, D / 4) : 0
    const fadeOut = p.musicFade ? Math.min(1.5, D / 4) : 0
    const fade = (t: number) => (fadeIn && t < fadeIn ? t / fadeIn : 1) * (fadeOut && t > D - fadeOut ? Math.max(0, (D - t) / fadeOut) : 1)
    const music = b.music
    play(music, (t) => v * fade(t) * duck(t), [0, fadeIn, D - fadeOut, ...duckPts], (s) => {
      s.loop = true // A short track repeats under a long story.
      return [(p.music!.offset + from) % music.duration]
    })
  }

  if (b.voice && p.voice && from < voiceLen) {
    play(b.voice, () => p.voice!.volume, [], () => [p.voice!.offset + from, voiceLen - from])
  }
  return out
}

/** The whole story's sound, rendered offline for the export. */
export async function renderMix(p: Project): Promise<AudioBuffer | null> {
  if (!hasSound(p)) return null
  const b = await loadMix(p)
  if (!b.clips.size && !b.music && !b.voice) return null
  const D = storyDuration(p)
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil(D * SR)), SR)
  scheduleMix(ctx, p, b, 0, 0)
  return ctx.startRendering()
}
