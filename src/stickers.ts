// Stickers (emoji, icons, tags, speech bubbles) and the motion shared by text and stickers. All drawn by the same
// canvas renderer as everything else, so they export exactly as previewed.
import type { Anim, StickerLayer } from './model'

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export const EMOJI = [
  '😂', '🥹', '😍', '🥰', '😎', '🤩', '🥳', '😭', '🤯', '😴', '🤔', '🙃', '😇', '😜', '🫠', '💀',
  '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '💖', '💔', '💯', '✨', '🔥', '⚡', '💥', '🌈', '⭐',
  '🙌', '👏', '🤘', '✌️', '👀', '👑', '🎉', '🎊', '🎶', '🎤', '📸', '🎬', '🏆', '🎯', '🚀', '💡',
  '☀️', '🌙', '🌸', '🌴', '🌊', '🏖️', '🏔️', '✈️', '🍕', '🍔', '🍦', '🍩', '🎂', '🍻', '☕', '🍹',
  '🐶', '🐱', '🦄', '🐸', '👻', '🤖', '👽', '🎃',
]

/** Original icons on a 24-unit grid: [path, filled]. */
export const ICONS: Record<string, { d: string; fill: boolean; label: string }> = {
  heart: { label: 'Heart', fill: true, d: 'M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0112 7.6a4.3 4.3 0 017.5 2.7c0 5.6-7.5 10.2-7.5 10.2z' },
  star: { label: 'Star', fill: true, d: 'M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z' },
  sparkle: { label: 'Sparkle', fill: true, d: 'M12 2.5c.7 5 2.5 6.8 7.5 7.5-5 .7-6.8 2.5-7.5 7.5-.7-5-2.5-6.8-7.5-7.5 5-.7 6.8-2.5 7.5-7.5zM19 15.5c.3 2 1 2.7 3 3-2 .3-2.7 1-3 3-.3-2-1-2.7-3-3 2-.3 2.7-1 3-3z' },
  burst: { label: 'Burst', fill: true, d: 'M12 1.5l2 5 4.6-2.8-1.4 5.2 5.3.9-4.3 3.2 3.8 3.8-5.3-.3.6 5.4L12 18.6l-5.3 3.3.6-5.4-5.3.3 3.8-3.8-4.3-3.2 5.3-.9-1.4-5.2L10 6.5z' },
  bolt: { label: 'Bolt', fill: true, d: 'M13.5 2L5 13.5h5.5L9.5 22 19 9.8h-5.6z' },
  fire: { label: 'Flame', fill: true, d: 'M12 22c-4 0-7-2.8-7-6.6 0-3.4 2.3-5.4 3.6-8 .4 1.8 1.4 3 2.6 3.6C11 7 12.6 4.2 15.6 2c-.3 3.3 1 5.3 2.3 7.2 1 1.4 1.1 3.1 1.1 4.6C19 18.7 16 22 12 22z' },
  crown: { label: 'Crown', fill: true, d: 'M3 7.5l4.5 4 4.5-7 4.5 7 4.5-4-2 11H5z' },
  pin: { label: 'Pin', fill: true, d: 'M12 22s-7-6.6-7-12a7 7 0 0114 0c0 5.4-7 12-7 12zm0-9.2a2.8 2.8 0 100-5.6 2.8 2.8 0 000 5.6z' },
  note: { label: 'Music', fill: true, d: 'M9 17.5V5.2l11-2.2v12.2a3 3 0 11-2-2.8V6.2l-7 1.4v9.9a3 3 0 11-2-2.8z' },
  moon: { label: 'Moon', fill: true, d: 'M20 14.5A8.5 8.5 0 119.5 4a7 7 0 0010.5 10.5z' },
  sun: { label: 'Sun', fill: false, d: 'M12 7.5a4.5 4.5 0 110 9 4.5 4.5 0 010-9zM12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1' },
  arrow: { label: 'Arrow', fill: false, d: 'M4 18c2-7 7-11 14-11M13.5 3.5L18 7l-4 4' },
  smile: { label: 'Smile', fill: false, d: 'M12 2.5a9.5 9.5 0 110 19 9.5 9.5 0 010-19zM8 14.5c1 1.5 2.4 2.2 4 2.2s3-.7 4-2.2M9 9.5v.5M15 9.5v.5' },
  check: { label: 'Tick', fill: false, d: 'M4 12.5l5 5L20 6.5' },
  camera: { label: 'Camera', fill: false, d: 'M3.5 8.5h3l2-3h7l2 3h3v11h-17zM12 10a3.8 3.8 0 110 7.6 3.8 3.8 0 010-7.6z' },
  squiggle: { label: 'Squiggle', fill: false, d: 'M2 12c2-4 4-4 6 0s4 4 6 0 4-4 6 0 2 2 2 2' },
}

export const TAGS: { variant: string; label: string; text: string; icon: string }[] = [
  { variant: 'location', label: 'Location', text: 'Somewhere nice', icon: 'pin' },
  { variant: 'mention', label: 'Mention', text: '@friend', icon: '' },
  { variant: 'hashtag', label: 'Hashtag', text: '#weekend', icon: '' },
  { variant: 'music', label: 'Song', text: 'Song name', icon: 'note' },
  { variant: 'time', label: 'Time', text: '', icon: 'sun' },
]

export const BUBBLES: { variant: string; label: string; text: string }[] = [
  { variant: 'speech', label: 'Speech', text: 'Hey!' },
  { variant: 'thought', label: 'Thought', text: 'hmm…' },
  { variant: 'shout', label: 'Shout', text: 'BOOM!' },
]

const paths = new Map<string, Path2D>()
const iconPath = (key: string) => {
  let p = paths.get(key)
  if (!p) {
    p = new Path2D(ICONS[key]?.d ?? ICONS.star.d)
    paths.set(key, p)
  }
  return p
}

// ---------- motion ----------

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const easeOutBack = (k: number) => 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2)
const easeOutCubic = (k: number) => 1 - Math.pow(1 - k, 3)

export interface Motion {
  alpha: number
  scale: number
  /** Offsets as fractions of the canvas. */
  dx: number
  dy: number
  rot: number
  /** How much of the text is typed out, 0..1. */
  reveal: number
}

/** Where an animation is at story time t. Entrances replay each time the story loops, like a Story. */
export function motionAt(anim: Anim | undefined, t: number): Motion {
  const m: Motion = { alpha: 1, scale: 1, dx: 0, dy: 0, rot: 0, reveal: 1 }
  switch (anim) {
    case 'pop': {
      const k = clamp01(t / 0.45)
      m.scale = Math.max(0.01, easeOutBack(k))
      m.alpha = clamp01(k * 3)
      break
    }
    case 'fade':
      m.alpha = clamp01(t / 0.7)
      break
    case 'slide': {
      const k = easeOutCubic(clamp01(t / 0.6))
      m.dy = (1 - k) * 0.06
      m.alpha = k
      break
    }
    case 'type':
      m.reveal = clamp01(t / 1.4)
      break
    case 'wiggle':
      m.rot = Math.sin(t * 7) * 0.07
      break
    case 'pulse':
      m.scale = 1 + 0.07 * Math.sin(t * 5)
      break
    case 'bounce':
      m.dy = -Math.abs(Math.sin(t * 3.5)) * 0.025
      break
  }
  return m
}

export const ANIMS: { key: Anim; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'pop', label: 'Pop' },
  { key: 'fade', label: 'Fade' },
  { key: 'slide', label: 'Slide up' },
  { key: 'type', label: 'Typewriter' },
  { key: 'wiggle', label: 'Wiggle' },
  { key: 'pulse', label: 'Pulse' },
  { key: 'bounce', label: 'Bounce' },
]

// ---------- drawing ----------

const TAG_FONT = '800 {s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif'
const BUBBLE_FONT = '800 {s}px "Arial Rounded MT Bold", Nunito, "Trebuchet MS", "Comic Sans MS", sans-serif'
const EMOJI_FONT = '{s}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/** The text a tag shows (the time tag shows the time it was added, as given). */
const tagText = (l: StickerLayer) => (l.variant === 'hashtag' && !l.value.startsWith('#') ? `#${l.value}` : l.variant === 'mention' && !l.value.startsWith('@') ? `@${l.value}` : l.value)

/** Half-size in canvas pixels, before rotation. */
export function stickerBox(ctx: Ctx, l: StickerLayer, W: number): { hw: number; hh: number } {
  const k = l.scale * (W / 1080)
  if (l.kind === 'emoji' || l.kind === 'icon') return { hw: 90 * k, hh: 90 * k }
  if (l.kind === 'tag') {
    const s = 46 * k
    ctx.font = TAG_FONT.replace('{s}', String(s))
    const w = ctx.measureText(tagText(l)).width + (l.variant === 'location' || l.variant === 'music' || l.variant === 'time' ? s * 1.3 : 0)
    return { hw: w / 2 + s * 0.7, hh: s * 0.95 }
  }
  const s = 52 * k
  ctx.font = BUBBLE_FONT.replace('{s}', String(s))
  const lines = l.value.split('\n')
  const w = Math.max(...lines.map((x) => ctx.measureText(x).width), s * 2)
  const pad = l.variant === 'shout' ? s * 1.4 : s * 0.9
  return { hw: w / 2 + pad, hh: (lines.length * s * 1.15) / 2 + pad * 0.75 }
}

function bubblePath(ctx: Ctx, variant: string | undefined, hw: number, hh: number, s: number) {
  ctx.beginPath()
  if (variant === 'thought') {
    ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2)
    ctx.moveTo(-hw * 0.45 + s * 0.45, hh + s * 0.55)
    ctx.arc(-hw * 0.45, hh + s * 0.55, s * 0.45, 0, Math.PI * 2)
    ctx.moveTo(-hw * 0.7 + s * 0.25, hh + s * 1.25)
    ctx.arc(-hw * 0.7, hh + s * 1.25, s * 0.25, 0, Math.PI * 2)
  } else if (variant === 'shout') {
    const spikes = 14
    for (let i = 0; i <= spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2
      const r = i % 2 ? 0.78 : 1.12
      const x = Math.cos(a) * hw * r
      const y = Math.sin(a) * hh * r
      if (i) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
  } else {
    // Speech: a rounded box with a tail down and to the left.
    const r = Math.min(hh, s * 1.1)
    ctx.moveTo(-hw + r, -hh)
    ctx.arcTo(hw, -hh, hw, hh, r)
    ctx.arcTo(hw, hh, -hw, hh, r)
    ctx.lineTo(-hw * 0.2, hh)
    ctx.lineTo(-hw * 0.55, hh + s * 1.2)
    ctx.lineTo(-hw * 0.5, hh)
    ctx.arcTo(-hw, hh, -hw, -hh, r)
    ctx.arcTo(-hw, -hh, hw, -hh, r)
  }
  ctx.closePath()
}

export function drawSticker(ctx: Ctx, l: StickerLayer, W: number, H: number, time: number) {
  const mo = motionAt(l.anim, time)
  if (mo.alpha <= 0) return
  const k = l.scale * (W / 1080)
  ctx.save()
  ctx.globalAlpha *= mo.alpha
  ctx.translate((l.x + mo.dx) * W, (l.y + mo.dy) * H)
  ctx.rotate(l.rotation + mo.rot)
  ctx.scale(mo.scale, mo.scale)
  if (l.kind === 'emoji') {
    ctx.font = EMOJI_FONT.replace('{s}', String(150 * k))
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(l.value, 0, 8 * k)
  } else if (l.kind === 'icon') {
    const icon = ICONS[l.value] ?? ICONS.star
    const s = (180 * k) / 24
    ctx.translate(-12 * s, -12 * s)
    ctx.scale(s, s)
    ctx.shadowColor = 'rgba(0,0,0,0.35)'
    ctx.shadowBlur = 6
    if (icon.fill) {
      ctx.fillStyle = l.color
      ctx.fill(iconPath(l.value))
    } else {
      ctx.strokeStyle = l.color
      ctx.lineWidth = 2.2
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.stroke(iconPath(l.value))
    }
  } else if (l.kind === 'tag') {
    const { hw, hh } = stickerBox(ctx, l, W)
    const s = 46 * k
    ctx.shadowColor = 'rgba(0,0,0,0.3)'
    ctx.shadowBlur = 18 * k
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.roundRect(-hw, -hh, hw * 2, hh * 2, hh * 0.45)
    ctx.fill()
    ctx.shadowColor = 'transparent'
    const text = tagText(l)
    const iconKey = TAGS.find((t) => t.variant === l.variant)?.icon
    ctx.font = TAG_FONT.replace('{s}', String(s))
    const tw = ctx.measureText(text).width
    let x = -tw / 2
    if (iconKey) {
      x += s * 0.65
      ctx.save()
      const sc = (s * 1.05) / 24
      ctx.translate(x - s * 1.3, -12 * sc)
      ctx.scale(sc, sc)
      ctx.fillStyle = l.color
      ctx.strokeStyle = l.color
      ctx.lineWidth = 2.4
      ctx.lineCap = 'round'
      if (ICONS[iconKey].fill) ctx.fill(iconPath(iconKey))
      else ctx.stroke(iconPath(iconKey))
      ctx.restore()
    }
    // Colourful text like the stickers people know: a gradient from the colour to amber.
    const g = ctx.createLinearGradient(x, 0, x + tw, 0)
    g.addColorStop(0, l.color)
    g.addColorStop(1, l.color === '#f2b134' ? '#ff6b9a' : '#f2b134')
    ctx.fillStyle = g
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, x, s * 0.04)
  } else {
    const { hw, hh } = stickerBox(ctx, l, W)
    const s = 52 * k
    bubblePath(ctx, l.variant, hw, hh, s)
    ctx.fillStyle = l.variant === 'shout' ? l.color : '#fff'
    ctx.fill()
    ctx.lineWidth = Math.max(2, 7 * k)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#111'
    ctx.stroke()
    ctx.font = BUBBLE_FONT.replace('{s}', String(s))
    ctx.fillStyle = '#111'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const lines = l.value.split('\n')
    lines.forEach((line, i) => ctx.fillText(line, 0, (i - (lines.length - 1) / 2) * s * 1.15))
  }
  ctx.restore()
}
