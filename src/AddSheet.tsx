// What can go into a story: media into the layout, media floating on top, or solid colour.
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Icon } from './icons'
import { Seg } from './Panels'
import { Sheet, SPRING } from './Sheets'

export type AddKind = 'layout' | 'floating' | 'colorPanel' | 'colorBlock'

const OPTIONS: { kind: AddKind; icon: ReactNode; title: string; sub: string }[] = [
  { kind: 'layout', icon: Icon.layout, title: 'Photos & videos', sub: 'Into the layout' },
  { kind: 'floating', icon: Icon.sticker, title: 'On top', sub: 'Photo, GIF or video you can move' },
  { kind: 'colorPanel', icon: Icon.palette, title: 'Colour panel', sub: 'A solid or gradient tile' },
  { kind: 'colorBlock', icon: Icon.blank, title: 'Colour block', sub: 'A shape on top' },
]

export function AddSheet({ room, onPick, onClose, source, onSource }: {
  room: number
  onPick: (k: AddKind) => void
  onClose: () => void
  source: 'gallery' | 'files'
  onSource: (s: 'gallery' | 'files') => void
}) {
  return (
    <Sheet title="Add" onClose={onClose} extra={<span className="hint inline">{room} left</span>}>
      <div className="chips source-row">
        <span className="chip-label">From</span>
        <Seg on={source === 'gallery'} onClick={() => onSource('gallery')} group="source">
          {Icon.image} Gallery
        </Seg>
        <Seg on={source === 'files'} onClick={() => onSource('files')} group="source">
          {Icon.folder} Files
        </Seg>
        <span className="hint inline source-hint">{source === 'files' ? 'Drive, Downloads, other apps' : 'Your photos and videos'}</span>
      </div>
      <div className="add-grid">
        {OPTIONS.map((o, i) => (
          <motion.button
            key={o.kind}
            className="add-card"
            disabled={room <= 0}
            onClick={() => onPick(o.kind)}
            initial={{ opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ ...SPRING, delay: i * 0.04 }}
            whileTap={{ scale: 0.94 }}
          >
            <span className="add-icon">{o.icon}</span>
            <b>{o.title}</b>
            <span>{o.sub}</span>
          </motion.button>
        ))}
      </div>
    </Sheet>
  )
}
