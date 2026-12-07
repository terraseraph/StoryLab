// Looks (filters) as one WebGL shader, so they render the same in Chrome and Safari (Canvas 2D `filter` isn't
// reliable on iOS). Applied per panel to the decoded, already-downscaled frame, before it is drawn, so text and
// gutters stay untouched. Preview and export share this code.
import type { Look, LookPreset } from './model'

/** Shader parameters. Each preset is a point in this space; `amount` blends from identity to it. */
interface Params {
  brightness: number
  contrast: number
  saturation: number
  warmth: number
  fade: number
  vignette: number
  sepia: number
  posterize: number
  edges: number
}

const ZERO: Params = { brightness: 0, contrast: 0, saturation: 0, warmth: 0, fade: 0, vignette: 0, sepia: 0, posterize: 0, edges: 0 }

export const PRESETS: Record<LookPreset, { label: string; p: Partial<Params> }> = {
  none: { label: 'Original', p: {} },
  warm: { label: 'Warm', p: { warmth: 0.35, saturation: 0.1, contrast: 0.05 } },
  cool: { label: 'Cool', p: { warmth: -0.35, contrast: 0.06, brightness: 0.02 } },
  punch: { label: 'Punch', p: { contrast: 0.3, saturation: 0.45 } },
  faded: { label: 'Faded', p: { fade: 0.35, contrast: -0.18, saturation: -0.25 } },
  vintage: { label: 'Vintage', p: { sepia: 0.55, fade: 0.2, vignette: 0.4, contrast: -0.05 } },
  mono: { label: 'Mono', p: { saturation: -1, contrast: 0.15 } },
  noir: { label: 'Noir', p: { saturation: -1, contrast: 0.5, vignette: 0.6, brightness: -0.04 } },
  comic: { label: 'Comic', p: { posterize: 1, edges: 1, saturation: 0.35, contrast: 0.2 } },
  pop: { label: 'Pop', p: { posterize: 0.75, saturation: 0.8, contrast: 0.25, edges: 0.4 } },
}

export const isIdentity = (l: Look) =>
  (l.preset === 'none' || l.amount <= 0) && !l.brightness && !l.contrast && !l.saturation && !l.warmth

function params(l: Look): Params {
  const p = PRESETS[l.preset].p
  const out = { ...ZERO }
  for (const k of Object.keys(ZERO) as (keyof Params)[]) out[k] = (p[k] ?? 0) * l.amount
  out.brightness += l.brightness * 0.5
  out.contrast += l.contrast
  out.saturation += l.saturation
  out.warmth += l.warmth * 0.6
  return out
}

// Texture row 0 is the image's top. Map it to the top of the output here rather than with UNPACK_FLIP_Y, which
// browsers apply to canvases but ignore for ImageBitmaps (photos would come out upside down).
const VS = `attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x * 0.5 + 0.5, 0.5 - a.y * 0.5); gl_Position = vec4(a, 0.0, 1.0); }`
const FS = `precision mediump float;
varying vec2 v;
uniform sampler2D tex;
uniform vec2 texel;
uniform float brightness, contrast, saturation, warmth, fade, vignette, sepia, posterize, edges;
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  vec3 c = texture2D(tex, v).rgb;
  c += brightness;
  c = (c - 0.5) * (1.0 + contrast) + 0.5;
  float l = luma(c);
  c = mix(vec3(l), c, 1.0 + saturation);
  c.r += warmth * 0.12; c.b -= warmth * 0.12;
  vec3 sep = vec3(dot(c, vec3(0.393, 0.769, 0.189)), dot(c, vec3(0.349, 0.686, 0.168)), dot(c, vec3(0.272, 0.534, 0.131)));
  c = mix(c, sep, sepia);
  c = mix(c, c * 0.82 + 0.12, fade);
  if (posterize > 0.0) {
    float levels = mix(48.0, 4.0, posterize);
    c = mix(c, floor(clamp(c, 0.0, 1.0) * levels + 0.5) / levels, min(1.0, posterize * 1.5));
  }
  if (edges > 0.0) {
    float tl = luma(texture2D(tex, v + texel * vec2(-1.0, 1.0)).rgb), t = luma(texture2D(tex, v + texel * vec2(0.0, 1.0)).rgb);
    float tr = luma(texture2D(tex, v + texel * vec2(1.0, 1.0)).rgb), ml = luma(texture2D(tex, v + texel * vec2(-1.0, 0.0)).rgb);
    float mr = luma(texture2D(tex, v + texel * vec2(1.0, 0.0)).rgb), bl = luma(texture2D(tex, v + texel * vec2(-1.0, -1.0)).rgb);
    float b = luma(texture2D(tex, v + texel * vec2(0.0, -1.0)).rgb), br = luma(texture2D(tex, v + texel * vec2(1.0, -1.0)).rgb);
    float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
    float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;
    float e = smoothstep(0.25, 0.6, length(vec2(gx, gy)));
    c *= 1.0 - e * edges;
  }
  vec2 d = v - 0.5;
  c *= 1.0 - vignette * smoothstep(0.25, 0.75, length(d) * 1.2);
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

const UNIFORMS = ['brightness', 'contrast', 'saturation', 'warmth', 'fade', 'vignette', 'sepia', 'posterize', 'edges'] as const

export class LookRenderer {
  private canvas = document.createElement('canvas')
  private gl: WebGLRenderingContext | null
  private loc: Record<string, WebGLUniformLocation | null> = {}
  private broken = false

  constructor() {
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: false, antialias: false, preserveDrawingBuffer: true })
    this.gl = gl
    if (!gl) return
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader')
      return s
    }
    try {
      const prog = gl.createProgram()!
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS))
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS))
      gl.linkProgram(prog)
      gl.useProgram(prog)
      const buf = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, buf)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
      const a = gl.getAttribLocation(prog, 'a')
      gl.enableVertexAttribArray(a)
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      for (const u of [...UNIFORMS, 'texel']) this.loc[u] = gl.getUniformLocation(prog, u)
    } catch (err) {
      console.warn('Looks unavailable:', err)
      this.broken = true
    }
  }

  /**
   * Draw `src` with the look into `out` (resized to w×h). Returns false when WebGL is unavailable, in which case
   * the caller draws the original.
   */
  apply(src: TexImageSource, w: number, h: number, look: Look, out: HTMLCanvasElement | OffscreenCanvas): boolean {
    const gl = this.gl
    if (!gl || this.broken || gl.isContextLost()) return false
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w
      this.canvas.height = h
    }
    gl.viewport(0, 0, w, h)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src)
    const p = params(look)
    for (const u of UNIFORMS) gl.uniform1f(this.loc[u], p[u])
    gl.uniform2f(this.loc.texel, 1 / w, 1 / h)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    if (out.width !== w || out.height !== h) {
      out.width = w
      out.height = h
    }
    const ctx = out.getContext('2d') as CanvasRenderingContext2D | null
    if (!ctx) return false
    ctx.drawImage(this.canvas, 0, 0)
    return true
  }
}

let shared: LookRenderer | null = null
/** One renderer for UI thumbnails. */
export const thumbLooks = () => (shared ??= new LookRenderer())
