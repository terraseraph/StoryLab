// Installing StoryLab as an app. Chrome, Edge and Android offer an install prompt (beforeinstallprompt), which can
// fire before React has mounted, so it's caught here at load. iPhones and iPads never send it; they get the
// Share › Add to Home Screen steps instead.

interface InstallEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: InstallEvent | null = null
let installed = false
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const isStandalone = () =>
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferred = e as InstallEvent
  emit()
})
window.addEventListener('appinstalled', () => {
  installed = true
  deferred = null
  emit()
})

export const subscribeInstall = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

/** 'prompt' (the browser will install it), 'ios' (show the steps), or 'none' (installed, or not offered). */
export function installMode(): 'prompt' | 'ios' | 'none' {
  if (installed || isStandalone()) return 'none'
  if (deferred) return 'prompt'
  return isIOS() ? 'ios' : 'none'
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false
  const ev = deferred
  await ev.prompt().catch(() => undefined)
  const { outcome } = await ev.userChoice.catch(() => ({ outcome: 'dismissed' as const }))
  deferred = null
  if (outcome === 'accepted') installed = true
  emit()
  return outcome === 'accepted'
}
