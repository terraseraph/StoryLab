// What can go into a story: media into the layout, media floating on top, or solid colour.
import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { Icon } from './icons'
import { Sheet, SPRING } from './Sheets'

export type AddKind = 'layout' | 'floating' | 'colorPanel' | 'colorBlock'

const OPTIONS: { kind: AddKind; icon: ReactNode; title: string; sub: string }[] = [
  { kind: 'layout', icon: Icon.layout, title: 'Photos & videos', sub: 'Into the layout' },
  { kind: 'floating', icon: Icon.sticker, title: 'On top', sub: 'Photo, GIF or video you can move' },
  { kind: 'colorPanel', icon: Icon.palette, title: 'Colour panel', sub: 'A solid or gradient tile' },
  { kind: 'colorBlock', icon: Icon.blank, title: 'Colour block', sub: 'A shape on top' },
]

export function AddSheet({ room, onPick, onClose }: { room: number; onPick: (k: AddKind) => void; onClose: () => void }) {
  return (
    <Sheet title="Add" onClose={onClose} extra={<span className="hint inline">{room} left</span>}>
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
