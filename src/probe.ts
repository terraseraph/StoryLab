// "Test this phone": how many 1080p videos can this phone decode at once at full speed, and does it have software
// decoders. Browsers don't say how many hardware decoders there are, so we measure: encode two seconds of busy 1080p
// video once, then decode it on 1, 2, 3… decoders at the same time until it stops keeping up or a decoder fails.

export interface ProbeResult {
  /** Clips (1080p) decoded at once with time to spare; 0 if even one couldn't. */
  live: number
  /** Frames per second each decoder managed at that count. */
  fps: number
  software: { avc: boolean; hevc: boolean }
  hardware: { avc: boolean; hevc: boolean }
}

const W = 1920
const H = 1080
const FRAMES = 60
const AVC = 'avc1.640028'
const HEVC = 'hvc1.1.6.L120.90'

async function supported(codec: string, hardwareAcceleration: HardwareAcceleration) {
  try {
    const r = await VideoDecoder.isConfigSupported({ codec, codedWidth: W, codedHeight: H, hardwareAcceleration })
    return !!r.supported
  } catch {
    return false
  }
}

/** Two seconds of 1080p with plenty of movement and detail, so it decodes like real footage. */
async function testClip(): Promise<{ chunks: EncodedVideoChunk[]; config: VideoDecoderConfig }> {
  const chunks: EncodedVideoChunk[] = []
  let config: VideoDecoderConfig | null = null
  let failed: Error | null = null
  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      chunks.push(chunk)
      if (meta?.decoderConfig) config = meta.decoderConfig
    },
    error: (e) => (failed = e),
  })
  enc.configure({ codec: AVC, width: W, height: H, bitrate: 12_000_000, framerate: 30 })
  const canvas = new OffscreenCanvas(W, H)
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < FRAMES; i++) {
    const g = ctx.createLinearGradient(0, 0, W, H)
    g.addColorStop(0, `hsl(${i * 6} 70% 50%)`)
    g.addColorStop(1, `hsl(${i * 6 + 180} 70% 40%)`)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, H)
    for (let k = 0; k < 120; k++) {
      ctx.fillStyle = `hsl(${(k * 37 + i * 11) % 360} 80% ${30 + (k % 5) * 10}%)`
      const x = (k * 151 + i * (8 + (k % 7))) % W
      const y = (k * 97 + i * (5 + (k % 5))) % H
      ctx.fillRect(x, y, 40 + (k % 9) * 12, 30 + (k % 6) * 14)
    }
    const frame = new VideoFrame(canvas, { timestamp: (i * 1e6) / 30, duration: 1e6 / 30 })
    enc.encode(frame, { keyFrame: i % 30 === 0 })
    frame.close()
  }
  await enc.flush()
  enc.close()
  if (failed || !config) throw failed ?? new Error('no decoder config')
  return { chunks, config }
}

/** Decode the clip on `n` decoders at once; the slowest one's frames per second, or 0 if any failed. */
async function run(n: number, chunks: EncodedVideoChunk[], config: VideoDecoderConfig): Promise<number> {
  const began = performance.now()
  const times = await Promise.all(
    Array.from({ length: n }, async () => {
      let failed = false
      const dec = new VideoDecoder({ output: (f) => f.close(), error: () => (failed = true) })
      try {
        dec.configure(config)
        for (const c of chunks) {
          // Don't flood it: real playback feeds a few frames ahead.
          while (dec.decodeQueueSize > 4) await new Promise((r) => setTimeout(r, 1))
          dec.decode(c)
        }
        await dec.flush()
      } catch {
        failed = true
      } finally {
        if (dec.state !== 'closed') dec.close()
      }
      return failed ? Infinity : performance.now() - began
    }),
  )
  const worst = Math.max(...times)
  return worst === Infinity ? 0 : (FRAMES * 1000) / worst
}

export async function probePhone(onStep: (n: number) => void): Promise<ProbeResult> {
  const [swAvc, swHevc, hwAvc, hwHevc] = await Promise.all([
    supported(AVC, 'prefer-software'),
    supported(HEVC, 'prefer-software'),
    supported(AVC, 'prefer-hardware'),
    supported(HEVC, 'prefer-hardware'),
  ])
  const { chunks, config } = await testClip()
  let live = 0
  let fps = 0
  // 45 fps per decoder leaves room for drawing the frame and the copies being made meanwhile.
  for (let n = 1; n <= 8; n++) {
    onStep(n)
    const got = await run(n, chunks, config)
    if (got < 45) break
    live = n
    fps = got
  }
  return { live, fps, software: { avc: swAvc, hevc: swHevc }, hardware: { avc: hwAvc, hevc: hwHevc } }
}
