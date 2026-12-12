import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth'
import type { AuthCredential, UserCredential } from 'firebase/auth'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import { PENDING_KEY, REF_KEY, storedReferral } from './session'
import { markPinReset, pinCall } from './pin'

// Session (context, provider, referral capture) lives in session.tsx, which has no Firebase SDK
// so the home page does not wait for it. Re-exported here for existing imports.
export { AuthContext, AuthProvider, captureReferral, storedReferral, useAuth } from './session'
export type { Profile, Role } from './session'

// ---------- Return after sign-in (e.g. back to a checkout) ----------
const RETURN_KEY = 'genius-return-to'
export function rememberReturn(hash: string) { try { sessionStorage.setItem(RETURN_KEY, hash) } catch { /* ignore */ } }
export function takeReturn(fallback: string) {
  try { const value = sessionStorage.getItem(RETURN_KEY); sessionStorage.removeItem(RETURN_KEY); return value?.startsWith('/') && !value.startsWith('//') ? value : fallback } catch { return fallback }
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

// E-mail + password. If a Google sign-in was waiting for this account (same e-mail), Google is attached
// now that the password proved who the customer is: same account, same UID, balance and history.
export async function signIn(email: string, password: string) {
  const cred = await signInWithEmailAndPassword(requireFirebase().auth, email, password)
  const pending = pendingGoogle
  pendingGoogle = null
  if (pending && cred.user.email?.toLowerCase() === pending.email.toLowerCase()) {
    const { linkWithCredential } = await import('firebase/auth')
    await linkWithCredential(cred.user, pending.credential).catch(() => { /* already linked or refused: the password sign-in still worked */ })
  }
  return cred
}

// Voluntary sign-out: ends the unlock of this session on the server, then the local Firebase session.
export async function signOutUser() {
  const { auth } = requireFirebase()
  markPinReset(false)
  const user = auth.currentUser
  // Only accounts with a PIN have a server unlock to end (the admin site is not concerned).
  const hasPin = user ? await user.getIdTokenResult().then(r => r.claims.pin === true, () => false) : false
  if (user && hasPin) await Promise.race([pinCall(user, 'lock'), new Promise(r => setTimeout(r, 1500))])
  await signOut(auth)
}

// ---------- Google ----------
// A Google sign-in whose e-mail already belongs to an e-mail/password account (Firebase refuses to
// merge them on its own): kept in memory only until the customer signs in with the password.
let pendingGoogle: { email: string; credential: AuthCredential } | null = null
export const pendingGoogleEmail = () => pendingGoogle?.email ?? ''
const REDIRECT_KEY = 'genius-google-redirect'

export async function signInWithGoogle(): Promise<UserCredential | null> {
  const { auth } = requireFirebase()
  // Loaded only when the button is used: the popup helper is not part of the normal page load.
  const { GoogleAuthProvider, browserPopupRedirectResolver, signInWithPopup, signInWithRedirect } = await import('firebase/auth')
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    return await signInWithPopup(auth, provider, browserPopupRedirectResolver)
  } catch (error) {
    const code = (error as { code?: string }).code
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      // Popups refused (some installed apps / browsers): full-page Google sign-in instead.
      try { sessionStorage.setItem(REDIRECT_KEY, '1') } catch { /* ignore */ }
      await signInWithRedirect(auth, provider, browserPopupRedirectResolver)
      return null
    }
    if (code === 'auth/account-exists-with-different-credential') {
      const credential = GoogleAuthProvider.credentialFromError(error as never)
      const email = (error as { customData?: { email?: string } }).customData?.email ?? ''
      if (credential && email) pendingGoogle = { email, credential }
    }
    throw error
  }
}

// After a full-page Google sign-in, picks up its result (errors such as an existing account).
export async function googleRedirectResult() {
  try { if (sessionStorage.getItem(REDIRECT_KEY) !== '1') return null; sessionStorage.removeItem(REDIRECT_KEY) } catch { return null }
  const { auth } = requireFirebase()
  const { GoogleAuthProvider, browserPopupRedirectResolver, getRedirectResult } = await import('firebase/auth')
  try { return await getRedirectResult(auth, browserPopupRedirectResolver) }
  catch (error) {
    if ((error as { code?: string }).code === 'auth/account-exists-with-different-credential') {
      const credential = GoogleAuthProvider.credentialFromError(error as never)
      const email = (error as { customData?: { email?: string } }).customData?.email ?? ''
      if (credential && email) pendingGoogle = { email, credential }
    }
    throw error
  }
}
export const resetPassword = (email: string) => sendPasswordResetEmail(requireFirebase().auth, email)

export function authErrorMessage(error: unknown) {
  const code = (error as { code?: string; message?: string })?.code ?? (error as Error)?.message
  const messages: Record<string, string> = {
    'firebase-not-configured': 'Les comptes ne sont pas encore activés sur ce site.',
    'auth/email-already-in-use': 'Un compte existe déjà avec cet e-mail. Connectez-vous.',
    'auth/invalid-email': 'Adresse e-mail invalide.',
    'auth/weak-password': 'Le mot de passe doit contenir au moins 6 caractères.',
    'auth/invalid-credential': 'E-mail ou mot de passe incorrect.',
    'auth/user-not-found': 'E-mail ou mot de passe incorrect.',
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
    'auth/account-exists-with-different-credential': 'Un compte existe déjà avec cette adresse. Connectez-vous avec votre mot de passe : Google sera ensuite associé à ce compte.',
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/unauthorized-domain': 'La connexion Google n’est pas encore autorisée sur ce site.',
  }
  if (code && code in messages) return messages[code]
  return 'Une erreur est survenue. Réessayez.'
}
