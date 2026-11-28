import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createUserWithEmailAndPassword, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth'
import type { User } from 'firebase/auth'
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'

// Customer roles only. Admins are not a profile role: they live in the separate `admins`
// collection (see firestore.rules), managed from the Firebase console only.
export type Role = 'client' | 'agent'
export type Profile = { fullName: string; phone: string; email: string; role: Role; referredBy: string | null; referralCode: string | null; createdAt?: { toDate(): Date } }

// profile: undefined = still loading for this user, null = no profile document.
type AuthState = { user: User | null; profile: Profile | null | undefined; loading: boolean }
// Exported so isolated previews/tests can provide a fake session; the app uses AuthProvider.
export const AuthContext = createContext<AuthState>({ user: null, profile: null, loading: true })

// createMissingProfile: the public site creates a customer profile when one is missing;
// the admin site passes false so admin accounts never get a customer profile.
export function AuthProvider({ children, createMissingProfile = true }: { children: ReactNode; createMissingProfile?: boolean }) {
  const [state, setState] = useState<AuthState>({ user: null, profile: null, loading: Boolean(auth) })
  useEffect(() => {
    if (!auth || !db) return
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
  }, [])
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)

// ---------- Missing profile repair ----------
const PENDING_KEY = 'genius-pending-profile'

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

// ---------- Return after sign-in (e.g. back to a checkout) ----------
const RETURN_KEY = 'genius-return-to'
export function rememberReturn(hash: string) { try { sessionStorage.setItem(RETURN_KEY, hash) } catch { /* ignore */ } }
export function takeReturn(fallback: string) {
  try { const value = sessionStorage.getItem(RETURN_KEY); sessionStorage.removeItem(RETURN_KEY); return value?.startsWith('#/') ? value : fallback } catch { return fallback }
}

// ---------- Referral link (?ref=CODE) ----------
const REF_KEY = 'genius-ref'

export function captureReferral() {
  const code = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
  if (!code || !/^[A-Z0-9-]{3,20}$/.test(code)) return
  try { localStorage.setItem(REF_KEY, code) } catch { /* storage unavailable */ }
}

export function storedReferral() {
  try { return localStorage.getItem(REF_KEY) } catch { return null }
}

// ---------- Actions ----------
function requireFirebase() {
  if (!auth || !db) throw new Error('firebase-not-configured')
  return { auth, db }
}

export async function signUp({ fullName, phone, email, password }: { fullName: string; phone: string; email: string; password: string }) {
  const { auth, db } = requireFirebase()
  const { user } = await createUserWithEmailAndPassword(auth, email, password)
  await updateProfile(user, { displayName: fullName })
  let referredBy: string | null = null
  const code = storedReferral()
  if (code) {
    const snap = await getDoc(doc(db, 'referralCodes', code)).catch(() => null)
    referredBy = snap?.exists() ? String(snap.data().uid) : null
  }
  const profile = { fullName, phone, email, role: 'client', referredBy, referralCode: null, createdAt: serverTimestamp() }
  try {
    await setDoc(doc(db, 'users', user.uid), profile)
  } catch {
    // An invalid/stale referral code must not block the sign-up.
    try { await setDoc(doc(db, 'users', user.uid), { ...profile, referredBy: null }) }
    catch {
      // The account exists but the profile could not be saved (e.g. database unavailable):
      // keep it locally and let AuthProvider retry on the next session.
      try { localStorage.setItem(`${PENDING_KEY}-${user.uid}`, JSON.stringify({ fullName, phone })) } catch { /* ignore */ }
    }
  }
  try { localStorage.removeItem(REF_KEY) } catch { /* ignore */ }
}

export const signIn = (email: string, password: string) => signInWithEmailAndPassword(requireFirebase().auth, email, password)
export const signOutUser = () => signOut(requireFirebase().auth)
export const resetPassword = (email: string) => sendPasswordResetEmail(requireFirebase().auth, email)

export function authErrorMessage(error: unknown) {
  const code = (error as { code?: string; message?: string })?.code ?? (error as Error)?.message
  const messages: Record<string, string> = {
    'firebase-not-configured': 'Les comptes ne sont pas encore activés sur ce site.',
    'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
    'auth/invalid-email': 'Adresse e-mail invalide.',
    'auth/weak-password': 'Le mot de passe doit contenir au moins 6 caractères.',
    'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
    'auth/user-not-found': 'Aucun compte avec cet e-mail.',
    'auth/wrong-password': 'E-mail ou mot de passe incorrect.',
    'auth/too-many-requests': 'Trop de tentatives. Réessayez dans quelques minutes.',
    'auth/network-request-failed': 'Problème de connexion internet. Réessayez.',
    'auth/expired-action-code': 'Ce code a expiré. Demandez un nouvel e-mail de réinitialisation.',
    'auth/invalid-action-code': 'Ce code n’est plus valide (déjà utilisé ou incorrect). Demandez un nouvel e-mail.',
    'auth/user-disabled': 'Ce compte a été désactivé. Contactez-nous sur WhatsApp.',
    'auth/requires-recent-login': 'Pour votre sécurité, reconnectez-vous puis réessayez.',
    'auth/missing-password': 'Saisissez votre mot de passe.',
    'permission-denied': 'Action non autorisée.',
    'auth/configuration-not-found': 'Les inscriptions ne sont pas encore activées. Réessayez plus tard.',
    'auth/operation-not-allowed': 'Les inscriptions ne sont pas encore activées. Réessayez plus tard.',
  }
  return (code && messages[code]) || 'Une erreur est survenue. Réessayez.'
}
