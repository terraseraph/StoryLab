// Stats for nerds, and the More panel (device settings).
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { autoBase } from './live'
import { probePhone, type ProbeResult } from './probe'
import { Seg, Switch } from './Panels'
import type { Player } from './player'
import { proxyCounts } from './proxies'
import { BUDGETS, MAX_LENGTHS, getSettings, setSettings, type PreviewQuality } from './settings'
import { Sheet } from './Sheets'

const mb = (b: number) => `${Math.round(b / 1e6)} MB`
const mp = (px: number) => (px >= 1e6 ? `${(px / 1e6).toFixed(2)} MP` : `${Math.round(px / 1e3)} kP`)

type Mem = { usedJSHeapSize: number; totalJSHeapSize: number; jsHeapSizeLimit: number }

/** A small live readout over the story. Chrome reports the heap; other browsers don't. */
export function StatsOverlay({ player }: { player: Player }) {
  const [s, setS] = useState(() => player.stats())
  const [storage, setStorage] = useState('')
  useEffect(() => {
    const id = window.setInterval(() => setS(player.stats()), 500)
    const st = async () => {
      const e = await navigator.storage?.estimate?.().catch(() => null)
      if (e?.usage !== undefined) setStorage(`${mb(e.usage)} of ${mb(e.quota ?? 0)}`)
    }
    st()
    const id2 = window.setInterval(st, 5000)
    return () => {
      clearInterval(id)
      clearInterval(id2)
    }
  }, [player])
  const mem = (performance as Performance & { memory?: Mem }).memory
  const nav = navigator as Navigator & { deviceMemory?: number }
  const pc = proxyCounts()
  const tone = (ms: number) => (ms < 17 ? 'ok' : ms < 34 ? 'warn' : 'bad')
  const rows: [string, string, string?][] = [
    ['fps', s.fps.toFixed(0)],
    ['frame', `${s.avgMs.toFixed(1)} avg · ${s.maxMs.toFixed(0)} max ms`, tone(s.avgMs)],
    ['dropped', String(s.dropped), s.dropped ? 'warn' : undefined],
    ['heap', mem ? `${mb(mem.usedJSHeapSize)} / ${mb(mem.totalJSHeapSize)}` : 'n/a'],
    ['max heap', mem ? mb(mem.jsHeapSizeLimit) : 'n/a'],
    ['decoders', `${s.decoders}`],
    ['live', `${s.live} original${s.live === 1 ? '' : 's'} · limit ${s.liveLimit}${s.backedOff ? ` (backed off ${s.backedOff})` : ''}`, s.backedOff ? 'warn' : undefined],
    ['catch-up', s.catchUp ? `${s.catchUp} clip${s.catchUp === 1 ? '' : 's'} · ${Math.round(s.grabMs)} ms a frame` : 'none'],
    ['decoded', `${mp(s.pixels)} / ${mp(s.budget)}`, s.pixels > s.budget * 1.05 ? 'warn' : undefined],
    ['copies', `${pc.ready} ready · ${pc.building} making · ${pc.queued} waiting${pc.failed ? ` · ${pc.failed} failed` : ''}`],
    ['canvas', `${s.canvas} @${Math.min(2, window.devicePixelRatio || 1)}x`],
    ['audio', `${s.audio} · ${s.sources} src`],
    ['storage', storage || '…'],
    ['device', `${nav.deviceMemory ? `${nav.deviceMemory} GB · ` : ''}${navigator.hardwareConcurrency ?? '?'} cores`],
  ]
  return (
    <motion.div className="nerds" initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} aria-hidden>
      {rows.map(([k, v, t]) => (
        <div key={k} className={t ? `n-${t}` : ''}>
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
      {s.suspended && <div className="n-warn">preview paused for export</div>}
    </motion.div>
  )
}

const QUALITY: { key: PreviewQuality; label: string; hint: string }[] = [
  { key: 'saver', label: 'Saver', hint: 'Lightest on memory; a little softer.' },
  { key: 'balanced', label: 'Balanced', hint: 'The default.' },
  { key: 'sharp', label: 'Sharp', hint: 'Crisper previews; needs more memory.' },
]

export function MoreSheet({ onClose, settings }: { onClose: () => void; settings: ReturnType<typeof getSettings> }) {
  const q = QUALITY.find((x) => x.key === settings.quality)!
  return (
    <Sheet title="More" onClose={onClose}>
      <div className="more-row">
        <span>
          <b>Stats for nerds</b>
          <small>Frame time, memory, decoders, copies</small>
        </span>
        <Switch on={settings.stats} onChange={(stats) => setSettings({ stats })} label="Stats for nerds" />
      </div>
      <p className="sub">Preview quality</p>
      <div className="chips">
        {QUALITY.map((x) => (
          <Seg key={x.key} on={settings.quality === x.key} onClick={() => setSettings({ quality: x.key })} group="quality">
            {x.label}
          </Seg>
        ))}
      </div>
      <p className="hint">
        {q.hint} Up to {(BUDGETS[q.key] / 1e6).toFixed(1)} megapixels of video decoded per frame, shared by every clip. Export is always full quality.
      </p>
      <p className="sub">Preview copies made at once</p>
      <div className="chips">
        {([1, 2, 3] as const).map((n) => (
          <Seg key={n} on={settings.parallel === n} onClick={() => setSettings({ parallel: n })} group="parallel">
            {n}
          </Seg>
        ))}
      </div>
      <p className="hint">More is faster to get going but works the phone harder. 2 suits most phones.</p>
      <p className="sub">Longest story</p>
      <div className="chips">
        {MAX_LENGTHS.map((n) => (
          <Seg key={n} on={settings.storyMax === n} onClick={() => setSettings({ storyMax: n })} group="maxlen">
            {n}s
          </Seg>
        ))}
      </div>
      <p className="hint">
        Each video is only decoded for this long from where its trim starts, so a long clip never costs more than this. Shorter is quicker to prepare and lighter on memory. Moving a clip's trim start later decodes the new part again.
      </p>
      <PlaybackLab settings={settings} />
    </Sheet>
  )
}

const PROBE_KEY = 'storylab.probe'
const savedProbe = (): ProbeResult | null => {
  try {
    return JSON.parse(localStorage.getItem(PROBE_KEY) ?? 'null')
  } catch {
    return null
  }
}

/** One row of options. */
function Row<T extends string | number>({ label, value, options, onPick, group, hint }: {
  label: string
  value: T
  options: [T, ReactNode][]
  onPick: (v: T) => void
  group: string
  hint?: ReactNode
}) {
  return (
    <>
      <p className="sub">{label}</p>
      <div className="chips">
        {options.map(([v, text]) => (
          <Seg key={String(v)} on={value === v} onClick={() => onPick(v)} group={group}>
            {text}
          </Seg>
        ))}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </>
  )
}

/** Knobs for how videos play while their copies are made: for trying things out on real phones. */
function PlaybackLab({ settings }: { settings: ReturnType<typeof getSettings> }) {
  const [probe, setProbe] = useState(savedProbe)
  const [testing, setTesting] = useState<number | null>(null)
  const [failed, setFailed] = useState('')
  const test = async () => {
    setFailed('')
    setTesting(1)
    try {
      const r = await probePhone(setTesting)
      localStorage.setItem(PROBE_KEY, JSON.stringify(r))
      setProbe(r)
      setSettings({ probe: Math.max(1, r.live) })
    } catch (err) {
      setFailed(err instanceof Error ? err.message : String(err))
    } finally {
      setTesting(null)
    }
  }
  const yes = (b: boolean) => (b ? '✓' : '✗')
  return (
    <>
      <p className="sub lab-title">Playback lab</p>
      <p className="hint">While a video's light copy is being made, the biggest panels play the original live and the rest show catch-up frames. Auto adapts to this phone.</p>
      <Row
        label="Originals playing live"
        group="livemax"
        value={settings.liveMax}
        options={[['auto', `Auto · ${autoBase()}`], [0, '0'], [1, '1'], [2, '2'], [3, '3'], [4, '4'], [6, '6']]}
        onPick={(liveMax) => setSettings({ liveMax })}
        hint="Counted in 1080p videos: a 4K video counts as 4. 0 is the old behaviour (catch-up frames only)."
      />
      <div className="more-row">
        <span>
          <b>Back off when frames drop</b>
          <small>One fewer live when it stutters, back again after 10 s smooth</small>
        </span>
        <Switch on={settings.backoff} onChange={(backoff) => setSettings({ backoff })} label="Back off when frames drop" />
      </div>
      <Row
        label="Catch-up frames"
        group="catchup"
        value={settings.catchUp}
        options={[[0, 'Off'], [1, '1/s'], [2, '2/s'], [4, '4/s']]}
        onPick={(catchUp) => setSettings({ catchUp })}
        hint="Per waiting clip, one clip at a time. Off shows each waiting clip's first frame."
      />
      <Row
        label="Copy size"
        group="copysize"
        value={settings.copySize}
        options={[[240, '240'], [360, '360'], [480, '480']]}
        onPick={(copySize) => setSettings({ copySize })}
        hint="Short side of new preview copies, in pixels. Smaller is quicker to make and play."
      />
      <Row
        label="Copy frame rate"
        group="copyfps"
        value={settings.copyFps}
        options={[[15, '15 fps'], [30, '30 fps']]}
        onPick={(copyFps) => setSettings({ copyFps })}
        hint="15 fps copies are about twice as quick to make. The export only reuses 30 fps copies."
      />
      <Row
        label="Decoder for copies and catch-up"
        group="decoder"
        value={settings.decoder}
        options={[['auto', 'Auto'], ['hardware', 'Hardware'], ['software', 'Software']]}
        onPick={(decoder) => setSettings({ decoder })}
        hint="Software uses the processor and leaves the video chip free for live playback, if the phone has a software decoder (Test this phone tells you)."
      />
      <p className="sub">Test this phone</p>
      <motion.button whileTap={{ scale: 0.95 }} className="big-btn" disabled={testing !== null} onClick={test}>
        {testing !== null ? `Testing ${testing} at once…` : probe ? 'Test again' : 'Test this phone'}
      </motion.button>
      {failed && <p className="error">{failed}</p>}
      {probe && (
        <p className="hint">
          Plays {probe.live} 1080p video{probe.live === 1 ? '' : 's'} at once{probe.live ? ` (${Math.round(probe.fps)} fps each)` : ''}; Auto starts there.
          Hardware H.264 {yes(probe.hardware.avc)} HEVC {yes(probe.hardware.hevc)} · Software H.264 {yes(probe.software.avc)} HEVC {yes(probe.software.hevc)}
        </p>
      )}
    </>
  )
}
