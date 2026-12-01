import { onAuthStateChanged } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import { PENDING_KEY } from './session'
import type { AuthState, Profile } from './session'

// Loaded on demand by AuthProvider (session.tsx): follows the signed-in user and their profile.
export function watchSession(setState: (s: AuthState) => void, createMissingProfile: boolean) {
  if (!auth || !db) { setState({ user: null, profile: null, loading: false }); return () => {} }
  const firestore = db
  let stopProfile: (() => void) | undefined
  const stopAuth = onAuthStateChanged(auth, user => {
    stopProfile?.()
    if (!user) { setState({ user: null, profile: null, loading: false }); return }
    setState({ user, profile: undefined, loading: false })
    let repaired = false
    stopProfile = onSnapshot(doc(firestore, 'users', user.uid),
      snap => {
        setState({ user, profile: snap.exists() ? snap.data() as Profile : null, loading: false })
        if (createMissingProfile && !snap.exists() && !repaired) { repaired = true; void repairProfile(user) }
      },
      () => setState({ user, profile: null, loading: false }))
  })
  return () => { stopProfile?.(); stopAuth() }
}

// ---------- Missing profile repair ----------
async function repairProfile(user: User) {
  if (!db) return
  let saved: { fullName?: string; phone?: string } = {}
  try { saved = JSON.parse(localStorage.getItem(`${PENDING_KEY}-${user.uid}`) ?? '{}') } catch { /* ignore */ }
  try {
    await setDoc(doc(db, 'users', user.uid), {
      fullName: (saved.fullName ?? user.displayName ?? '').slice(0, 100), phone: (saved.phone ?? '').slice(0, 32),
      email: user.email ?? '', role: 'client', referredBy: null, referralCode: null, createdAt: serverTimestamp(),
    })
    localStorage.removeItem(`${PENDING_KEY}-${user.uid}`)
  } catch { /* database still unavailable: retried on next sign-in */ }
}
