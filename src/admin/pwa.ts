// Installable admin app: service worker registration, automatic updates and the install button.
import { useSyncExternalStore } from 'react'

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

let installPrompt: InstallPrompt | null = null
let updateReady = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach(l => l())
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
// Chromium browsers (Chrome, Edge, Samsung…) offer the automatic install prompt; others need instructions.
export const supportsPrompt = () => 'onbeforeinstallprompt' in window
export const isAndroid = () => /android/i.test(navigator.userAgent)
export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e as InstallPrompt; notify() })
window.addEventListener('appinstalled', () => { installPrompt = null; notify() })

export function registerAdminServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  let controlled = Boolean(navigator.serviceWorker.controller)
  let shownAt = Date.now()
  let reloading = false
  const reload = () => { if (!reloading) { reloading = true; window.location.reload() } }

  // A new version took over: reload right away if the app was just opened or is in the background,
  // otherwise offer a button (and reload by itself the next time the app goes to the background).
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return } // first install: the page is already the newest version
    if (document.visibilityState === 'hidden' || Date.now() - shownAt < 15_000) reload()
    else { updateReady = true; notify() }
  })

  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => { reg.update().catch(() => {}) }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { shownAt = Date.now(); check() }
      else if (updateReady) reload()
    })
    window.setInterval(check, 30 * 60_000)
  }).catch(() => {})
}

export const applyUpdate = () => window.location.reload()

export async function promptInstall() {
  if (!installPrompt) return
  const p = installPrompt
  installPrompt = null; notify()
  await p.prompt().catch(() => {})
}

let online = navigator.onLine
window.addEventListener('online', () => { online = true; notify() })
window.addEventListener('offline', () => { online = false; notify() })
export const useOnline = () => useSyncExternalStore(subscribe, () => online)

export function usePwa() {
  const canInstall = useSyncExternalStore(subscribe, () => installPrompt !== null)
  const hasUpdate = useSyncExternalStore(subscribe, () => updateReady)
  return { canInstall, hasUpdate }
}
