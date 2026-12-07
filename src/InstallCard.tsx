// The "Install StoryLab" card on the home screen: one tap on Android / desktop Chrome, a short how-to on iPhone.
import { AnimatePresence, motion } from 'motion/react'
import { useState, useSyncExternalStore } from 'react'
import { Icon } from './icons'
import { installMode, promptInstall, subscribeInstall } from './install'

const SPRING = { type: 'spring', bounce: 0.3, visualDuration: 0.35 } as const

const ShareGlyph = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M12 15V3M7.5 7.5L12 3l4.5 4.5" />
    <path d="M5 11v8.5A1.5 1.5 0 006.5 21h11a1.5 1.5 0 001.5-1.5V11" />
  </svg>
)

export function InstallCard() {
  const mode = useSyncExternalStore(subscribeInstall, installMode)
  const [steps, setSteps] = useState(false)
  if (mode === 'none') return null
  return (
    <>
      <motion.button
        className="install-card"
        onClick={() => (mode === 'prompt' ? void promptInstall() : setSteps(true))}
        initial={{ y: 18, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ ...SPRING, delay: 0.7 }}
        whileTap={{ scale: 0.97 }}
      >
        <img src={`${import.meta.env.BASE_URL}pwa-192x192.png`} alt="" />
        <span className="ic-text">
          <b>Install StoryLab</b>
          <span>Full screen from your home screen, and it works offline.</span>
        </span>
        <span className="ic-go">{mode === 'prompt' ? Icon.download : Icon.plus}</span>
      </motion.button>

      <AnimatePresence>
        {steps && (
          <motion.div className="install-steps-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSteps(false)}>
            <motion.div
              className="install-steps"
              role="dialog"
              aria-label="Add StoryLab to your Home Screen"
              initial={{ y: 60, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              transition={SPRING}
              onClick={(e) => e.stopPropagation()}
            >
              <b>Add StoryLab to your Home Screen</b>
              <ol>
                <li>
                  Tap <span className="kbd"><ShareGlyph /> Share</span> in Safari's toolbar.
                </li>
                <li>
                  Scroll down and tap <span className="kbd">{Icon.plus} Add to Home Screen</span>.
                </li>
                <li>
                  Tap <span className="kbd">Add</span>. StoryLab opens full screen from its icon.
                </li>
              </ol>
              <button className="big-btn primary" onClick={() => setSteps(false)}>
                Got it
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
