// Stats for nerds, and the More panel (device settings).
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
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
    ['decoders', `${s.decoders}${s.stills ? ` (+${s.stills} still)` : ''}`],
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
          <Seg key={n} on={settings.maxLength === n} onClick={() => setSettings({ maxLength: n })} group="maxlen">
            {n}s
          </Seg>
        ))}
      </div>
      <p className="hint">
        Each video is only decoded for this long from where its trim starts, so a long clip never costs more than this. Shorter is quicker to prepare and lighter on memory. Moving a clip's trim start later decodes the new part again.
      </p>
    </Sheet>
  )
}
