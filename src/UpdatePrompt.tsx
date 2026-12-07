// When a new version of StoryLab has been downloaded in the background, offer to reload into it. The service worker
// checks for updates on open, whenever the app comes back to the foreground, and every 30 minutes.
import { AnimatePresence, motion } from 'motion/react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { Icon } from './icons'

const CHECK_EVERY = 30 * 60 * 1000

export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => {
        if (navigator.onLine && !reg.installing) reg.update().catch(() => undefined)
      }
      setInterval(check, CHECK_EVERY)
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
    },
  })

  return (
    <AnimatePresence>
      {needRefresh && (
        <motion.div
          className="update"
          role="status"
          initial={{ y: -40, opacity: 0, x: '-50%', scale: 0.9 }}
          animate={{ y: 0, opacity: 1, x: '-50%', scale: 1 }}
          exit={{ y: -30, opacity: 0, x: '-50%' }}
          transition={{ type: 'spring', bounce: 0.4, visualDuration: 0.4 }}
        >
          <span className="update-dot" />
          <span>New version ready</span>
          <motion.button className="update-go" whileTap={{ scale: 0.92 }} onClick={() => updateServiceWorker(true)}>
            {Icon.reset} Reload
          </motion.button>
          <button className="update-later" onClick={() => setNeedRefresh(false)} aria-label="Later">
            {Icon.close}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
