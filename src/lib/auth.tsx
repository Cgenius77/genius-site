import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile } from 'firebase/auth'
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import { PENDING_KEY, REF_KEY, storedReferral } from './session'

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
  }
  return (code && messages[code]) || 'Une erreur est survenue. Réessayez.'
}
