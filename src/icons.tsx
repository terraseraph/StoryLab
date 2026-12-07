// StoryLab's own line icons (24px grid, 1.8 stroke).
import type { ReactNode } from 'react'

const I = ({ children, size = 22 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {children}
  </svg>
)

export const Icon = {
  plus: <I><path d="M12 5v14M5 12h14" /></I>,
  close: <I><path d="M6 6l12 12M18 6L6 18" /></I>,
  back: <I><path d="M15 5l-7 7 7 7" /></I>,
  undo: <I><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 010 12h-3" /></I>,
  redo: <I><path d="M15 14l5-5-5-5" /><path d="M20 9H10a6 6 0 000 12h3" /></I>,
  play: <I><path d="M7 5l12 7-12 7z" fill="currentColor" /></I>,
  pause: <I><path d="M8 5v14M16 5v14" strokeWidth={3} /></I>,
  layout: <I><rect x="4" y="3" width="16" height="18" rx="2.5" /><path d="M4 12h16M12 12v9" /></I>,
  text: <I><path d="M5 6V4.5h14V6M12 4.5V20M9 20h6" /></I>,
  style: <I><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 000 16z" fill="currentColor" /></I>,
  sound: <I><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M16.5 9a4 4 0 010 6M19 6.5a7.5 7.5 0 010 11" /></I>,
  mute: <I><path d="M4 10v4h4l5 4V6L8 10z" /><path d="M17 10l4 4M21 10l-4 4" /></I>,
  trim: <I><rect x="3" y="7" width="18" height="10" rx="2" /><path d="M8 5v14M16 5v14" strokeWidth={2.4} /></I>,
  swap: <I><path d="M7 4L4 7l3 3M4 7h12M17 20l3-3-3-3M20 17H8" /></I>,
  replace: <I><path d="M20 12a8 8 0 01-14.3 4.9M4 12a8 8 0 0114.3-4.9" /><path d="M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" /></I>,
  trash: <I><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" /></I>,
  loop: <I><path d="M17 3l3 3-3 3" /><path d="M20 6H8a4 4 0 00-4 4v1M7 21l-3-3 3-3" /><path d="M4 18h12a4 4 0 004-4v-1" /></I>,
  reset: <I><path d="M4 4v6h6" /><path d="M5.5 15a7.5 7.5 0 101.8-7.7L4 10" /></I>,
  share: <I><path d="M12 15V3M7.5 7.5L12 3l4.5 4.5" /><path d="M5 12v7.5a1.5 1.5 0 001.5 1.5h11a1.5 1.5 0 001.5-1.5V12" /></I>,
  download: <I><path d="M12 3v12M7.5 10.5L12 15l4.5-4.5M4 20h16" /></I>,
  front: <I><rect x="8" y="8" width="12" height="12" rx="2" fill="currentColor" /><path d="M4 16V5.5A1.5 1.5 0 015.5 4H16" /></I>,
  check: <I><path d="M5 12.5l4.5 4.5L19 7" /></I>,
  rotate: <I><path d="M4 12a8 8 0 1 0 2.3-5.7L4 8.5" /><path d="M4 4v4.5h4.5" /></I>,
  flip: <I><path d="M12 3v18" strokeDasharray="2 2.5" /><path d="M9 6L3 18h6zM15 6l6 12h-6z" /></I>,
  music: <I><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></I>,
  mic: <I><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0013 0M12 17.5V21" /></I>,
  filter: <I><circle cx="9" cy="9" r="5.5" /><circle cx="15" cy="9" r="5.5" /><circle cx="12" cy="14.5" r="5.5" /></I>,
  crop: <I><path d="M6 2v14a2 2 0 002 2h14" /><path d="M2 6h14a2 2 0 012 2v14" /></I>,
  caption: <I><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M7 15h6M15 15h2M7 11.5h2M11 11.5h6" /></I>,
  film: <I><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M3 9h18M3 15h18M8 4v5M16 4v5M8 15v5M16 15v5" /></I>,
}
