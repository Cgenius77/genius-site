import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { User } from 'firebase/auth'
import { firebaseReady } from './firebase-config'

// Lightweight session layer: no Firebase SDK here. The SDK is downloaded by session-impl.ts
// right after the first render, so the home page paints without waiting for it.

// Customer roles only. Admins are not a profile role: they live in the separate `admins`
// collection (see firestore.rules), managed from the Firebase console only.
export type Role = 'client' | 'agent'
export type Profile = { fullName: string; phone: string; email: string; role: Role; referredBy: string | null; referralCode: string | null; createdAt?: { toDate(): Date } }

// profile: undefined = still loading for this user, null = no profile document.
// lock (security PIN, public site only): 'none' = no PIN or unlocked, 'checking' = asking the server,
// 'locked' = the PIN must be entered. hasPin = the account has a PIN; authTime = full sign-in (ms).
export type Lock = 'none' | 'checking' | 'locked'
export type AuthState = { user: User | null; profile: Profile | null | undefined; loading: boolean; lock?: Lock; hasPin?: boolean; authTime?: number; lockError?: string }
// Exported so isolated previews/tests can provide a fake session; the app uses AuthProvider.
export const AuthContext = createContext<AuthState>({ user: null, profile: null, loading: true })

export const PENDING_KEY = 'genius-pending-profile'

// createMissingProfile: the public site creates a customer profile when one is missing;
// the admin site passes false so admin accounts never get a customer profile.
// pinLock: only the customer site uses the security PIN (the admin site keeps its own sign-in, unchanged).
export function AuthProvider({ children, createMissingProfile = true, pinLock = false }: { children: ReactNode; createMissingProfile?: boolean; pinLock?: boolean }) {
  const [state, setState] = useState<AuthState>({ user: null, profile: null, loading: firebaseReady })
  useEffect(() => {
    // Build-time snapshot (scripts/prerender.mjs): stay in the neutral "loading" state, so the
    // prerendered HTML never shows a signed-in or signed-out variant.
    if (!firebaseReady || (window as { __PRERENDER__?: boolean }).__PRERENDER__) return
    let cancelled = false
    let stop: (() => void) | undefined
    import('./session-impl')
      .then(m => { if (!cancelled) stop = m.watchSession(setState, createMissingProfile, pinLock) })
      .catch(() => { if (!cancelled) setState({ user: null, profile: null, loading: false }) })
    return () => { cancelled = true; stop?.() }
  }, [createMissingProfile, pinLock])
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

// ---------- Referral link (?ref=CODE) ----------
export const REF_KEY = 'genius-ref'

export function captureReferral() {
  const code = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
  if (!code || !/^[A-Z0-9-]{3,20}$/.test(code)) return
  try { localStorage.setItem(REF_KEY, code) } catch { /* storage unavailable */ }
}

export function storedReferral() {
  try { return localStorage.getItem(REF_KEY) } catch { return null }
}

// ---------- E-mail action links (?mode=…&oobCode=…) ----------
// The reset / verification e-mails contain a one-time code. It opens our own page, which checks
// the code with Firebase.
export const RESET_KEY = 'genius-reset-code'
export const VERIFY_KEY = 'genius-verify-code'

// Called once at startup: picks up ?mode=…&oobCode=… that Firebase adds to e-mail links
// (password reset and e-mail verification) once the site is set as the action URL.
export function captureResetLink() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('oobCode')
  const mode = params.get('mode')
  if (!code || (mode !== 'resetPassword' && mode !== 'verifyEmail')) return
  try { sessionStorage.setItem(mode === 'resetPassword' ? RESET_KEY : VERIFY_KEY, code) } catch { /* ignore */ }
  // Clean the address bar (the code must not stay in history) and open the matching page.
  window.history.replaceState(null, '', `/${mode === 'resetPassword' ? 'reinitialiser' : 'verification'}`)
}
