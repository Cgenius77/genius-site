import { onIdTokenChanged, signOut } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import { PENDING_KEY, REF_KEY, storedReferral } from './session'
import type { AuthState, Profile } from './session'
import { IDLE_MS, PIN_LOCK, PIN_UNLOCKED, TOUCH_MS, pinCall, pinMessage, setAuthNotice } from './pin'

// Loaded on demand by AuthProvider (session.tsx): follows the signed-in user and their profile.
// With pinLock (customer site), an account that has a security PIN is first checked with the server:
// its profile and private data are only read once this session is unlocked (PIN entered, or full
// sign-in a moment ago), and the session locks again after 5 minutes without activity.
export function watchSession(setState: (s: AuthState) => void, createMissingProfile: boolean, pinLock = false) {
  if (!auth || !db) { setState({ user: null, profile: null, loading: false }); return () => {} }
  const firebaseAuth = auth
  const firestore = db
  let stopProfile: (() => void) | undefined
  let stopIdle: (() => void) | undefined
  let key = ''      // uid:authTime:hasPin of the session being followed (hourly token refresh = same key)
  let generation = 0
  let extra: { hasPin: boolean; authTime: number } = { hasPin: false, authTime: 0 }

  const stopAll = () => { stopProfile?.(); stopProfile = undefined; stopIdle?.(); stopIdle = undefined }

  function follow(user: User) {
    stopAll()
    setState({ user, profile: undefined, loading: false, lock: 'none', ...extra })
    let repaired = false
    stopProfile = onSnapshot(doc(firestore, 'users', user.uid),
      snap => {
        setState({ user, profile: snap.exists() ? snap.data() as Profile : null, loading: false, lock: 'none', ...extra })
        if (createMissingProfile && !snap.exists() && !repaired) { repaired = true; void repairProfile(user) }
      },
      () => setState({ user, profile: null, loading: false, lock: 'none', ...extra }))
    if (pinLock && extra.hasPin) stopIdle = watchIdle(user)
  }

  function lockNow(user: User, tellServer: boolean) {
    stopAll()
    setState({ user, profile: undefined, loading: false, lock: 'locked', ...extra })
    if (tellServer) void pinCall(user, 'lock')
  }

  async function check(user: User) {
    const g = generation
    setState({ user, profile: undefined, loading: false, lock: 'checking', ...extra })
    const r = await pinCall(user, 'session')
    if (g !== generation) return
    if (r.unlocked) { follow(user); return }
    if (r.blocked || r.error === 'auth') {
      setAuthNotice(r.blocked ? pinMessage({ error: 'blocked' }) : pinMessage(r))
      await signOut(firebaseAuth).catch(() => {})
      return
    }
    // Network or server problem: stay locked, the lock screen offers to retry.
    setState({ user, profile: undefined, loading: false, lock: 'locked', lockError: r.error, ...extra })
  }

  // Inactivity: 5 minutes without touch/click/key -> locked. While active, the server unlock is extended.
  function watchIdle(user: User) {
    let last = Date.now(), lastTouch = Date.now()
    const expired = () => Date.now() - last > IDLE_MS
    const onActivity = () => {
      if (expired()) { lockNow(user, true); return }
      last = Date.now()
      if (last - lastTouch < TOUCH_MS) return
      lastTouch = last
      void pinCall(user, 'touch').then(r => {
        if (r.error === 'locked') lockNow(user, false)
        else if (r.error === 'auth') void signOut(firebaseAuth)
      })
    }
    const onVisible = () => { if (document.visibilityState === 'visible' && expired()) lockNow(user, true) }
    const events = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const
    events.forEach(e => window.addEventListener(e, onActivity, { passive: true }))
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(() => { if (expired()) lockNow(user, true) }, 15_000)
    return () => {
      events.forEach(e => window.removeEventListener(e, onActivity))
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }

  const stopAuth = onIdTokenChanged(firebaseAuth, async user => {
    generation++
    if (!user) { key = ''; stopAll(); setState({ user: null, profile: null, loading: false, lock: 'none' }); return }
    let claims: Record<string, unknown> = {}
    try { claims = (await user.getIdTokenResult()).claims } catch { /* offline: claims from the cached token are unknown */ }
    const hasPin = claims.pin === true
    const authTime = Number(claims.auth_time) * 1000 || 0
    const next = `${user.uid}:${authTime}:${hasPin}`
    if (next === key) return
    key = next
    extra = { hasPin, authTime }
    if (pinLock && hasPin) void check(user)
    else follow(user)
  })
  const onUnlocked = () => { const u = firebaseAuth.currentUser; if (u) { generation++; follow(u) } }
  const onLock = () => { const u = firebaseAuth.currentUser; if (u && extra.hasPin) lockNow(u, true) }
  window.addEventListener(PIN_UNLOCKED, onUnlocked)
  window.addEventListener(PIN_LOCK, onLock)
  return () => { stopAll(); stopAuth(); window.removeEventListener(PIN_UNLOCKED, onUnlocked); window.removeEventListener(PIN_LOCK, onLock) }
}

// ---------- Missing profile repair (also creates the profile of a new Google account) ----------
async function repairProfile(user: User) {
  if (!db) return
  let saved: { fullName?: string; phone?: string } = {}
  try { saved = JSON.parse(localStorage.getItem(`${PENDING_KEY}-${user.uid}`) ?? '{}') } catch { /* ignore */ }
  // Referral link (?ref=CODE) kept since the visit, as in the e-mail sign-up.
  let referredBy: string | null = null
  const code = storedReferral()
  if (code) {
    const snap = await getDoc(doc(db, 'referralCodes', code)).catch(() => null)
    referredBy = snap?.exists() ? String(snap.data().uid) : null
  }
  const profile = {
    fullName: (saved.fullName ?? user.displayName ?? '').slice(0, 100), phone: (saved.phone ?? '').slice(0, 32),
    email: user.email ?? '', role: 'client', referredBy, referralCode: null, createdAt: serverTimestamp(),
  }
  try {
    await setDoc(doc(db, 'users', user.uid), profile).catch(e => (referredBy ? setDoc(doc(db!, 'users', user.uid), { ...profile, referredBy: null }) : Promise.reject(e)))
    localStorage.removeItem(`${PENDING_KEY}-${user.uid}`)
    if (referredBy) localStorage.removeItem(REF_KEY)
  } catch { /* database still unavailable: retried on next sign-in */ }
}
