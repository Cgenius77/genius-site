import type { User } from 'firebase/auth'

// Security PIN (4 digits) — quick unlock of the session already open on this device.
// Everything is decided by OUR server (functions/pin.js, /api/pin/…): the PIN and its hash never stay in
// the browser (no localStorage, no sessionStorage), and the database refuses private data to a locked
// session (firestore.rules unlocked()). The site only shows the right screen.

// Customers whose full sign-in (auth_time) is after this moment must create a PIN; sessions opened
// before keep working and are asked at their next full sign-in, as decided.
export const PIN_SINCE = Date.parse('2026-12-12T12:54:00Z')
export const IDLE_MS = 5 * 60_000      // locks after 5 min without activity
export const TOUCH_MS = 60_000         // tells the server "still active" at most once a minute

export type PinResult = { hasPin?: boolean; unlocked?: boolean; blocked?: boolean; ok?: boolean; mode?: string; error?: string; left?: number }

export async function pinCall(user: User, action: 'session' | 'verify' | 'set' | 'touch' | 'lock', body: Record<string, string> = {}): Promise<PinResult> {
  let r: Response
  try {
    r = await fetch(`/api/pin/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
      body: JSON.stringify(body),
      keepalive: action === 'lock',
    })
  } catch { return { error: 'network' } }
  try { return await r.json() as PinResult } catch { return { error: 'server' } }
}

// Signals between the lock screen / PIN pages and the session (session-impl.ts).
export const PIN_UNLOCKED = 'genius:pin-unlocked'
export const PIN_LOCK = 'genius:pin-lock'
export const announceUnlocked = () => window.dispatchEvent(new Event(PIN_UNLOCKED))

// One-shot notes kept for the next screen (no secret inside).
const RESET_KEY = 'genius-pin-reset'
const NOTICE_KEY = 'genius-auth-notice'
export const markPinReset = (on: boolean) => { try { if (on) sessionStorage.setItem(RESET_KEY, '1'); else sessionStorage.removeItem(RESET_KEY) } catch { /* ignore */ } }
export const pinResetPending = () => { try { return sessionStorage.getItem(RESET_KEY) === '1' } catch { return false } }
export const setAuthNotice = (text: string) => { try { sessionStorage.setItem(NOTICE_KEY, text) } catch { /* ignore */ } }
export const takeAuthNotice = () => { try { const t = sessionStorage.getItem(NOTICE_KEY) ?? ''; sessionStorage.removeItem(NOTICE_KEY); return t } catch { return '' } }

export function pinMessage(r: PinResult) {
  switch (r.error) {
    case 'wrong': return 'PIN incorrect. Veuillez réessayer.'
    case 'blocked': return 'Trop de tentatives. Connectez-vous avec votre mot de passe ou Google.'
    case 'format': return 'Le PIN contient 4 chiffres.'
    case 'reauth': return 'Pour votre sécurité, reconnectez-vous avant de créer un nouveau PIN.'
    case 'email-not-verified': return 'Confirmez d’abord votre adresse e-mail.'
    case 'network': return 'Problème de connexion internet. Réessayez.'
    case 'auth': return 'Votre session a expiré. Reconnectez-vous.'
    default: return 'Une erreur est survenue. Réessayez.'
  }
}
