import { useEffect, useState } from 'react'
import { applyActionCode, confirmPasswordReset, EmailAuthProvider, reauthenticateWithCredential, sendEmailVerification, updatePassword, updateProfile, verifyPasswordResetCode } from 'firebase/auth'
import { doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { auth, db } from './firebase'

// ---------- Wallet ----------
// wallets/{uid} = { htg, usd } — read by the owner, written only by an admin (see firestore.rules).
export type Wallet = { htg: number; usd: number }

export function useWallet(uid: string | undefined) {
  const [wallet, setWallet] = useState<Wallet | null>(null)
  useEffect(() => {
    if (!db || !uid) { setWallet(null); return }
    return onSnapshot(doc(db, 'wallets', uid),
      snap => { const d = snap.data(); setWallet({ htg: Number(d?.htg ?? 0), usd: Number(d?.usd ?? 0) }) },
      () => setWallet({ htg: 0, usd: 0 }))
  }, [uid])
  return wallet
}

export const formatMoney = (amount: number, currency: 'HTG' | 'USD') => currency === 'USD'
  ? amount.toLocaleString('fr-FR', { style: 'currency', currency: 'USD' })
  : `${amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} HTG`

// ---------- Profile ----------
export async function saveProfile(fullName: string, phone: string) {
  const user = auth?.currentUser
  if (!user || !db) throw new Error('firebase-not-configured')
  await updateDoc(doc(db, 'users', user.uid), { fullName: fullName.slice(0, 100), phone: phone.slice(0, 32) })
  await updateProfile(user, { displayName: fullName })
}

export async function changePassword(current: string, next: string) {
  const user = auth?.currentUser
  if (!user?.email) throw new Error('firebase-not-configured')
  // Firebase requires a recent sign-in to change the password: confirm the current one first.
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, current))
  await updatePassword(user, next)
}

export async function sendVerification() {
  const user = auth?.currentUser
  if (!user) throw new Error('firebase-not-configured')
  await sendEmailVerification(user)
}

// ---------- Password reset (code from the e-mail link) ----------
// The reset e-mail contains a one-time code (oobCode). It opens our own page, which checks the
// code with Firebase and lets the user choose a new password.
const RESET_KEY = 'genius-reset-code'

const VERIFY_KEY = 'genius-verify-code'

// Called once at startup: picks up ?mode=…&oobCode=… that Firebase adds to e-mail links
// (password reset and e-mail verification) once the site is set as the action URL.
export function captureResetLink() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('oobCode')
  const mode = params.get('mode')
  if (!code || (mode !== 'resetPassword' && mode !== 'verifyEmail')) return
  try { sessionStorage.setItem(mode === 'resetPassword' ? RESET_KEY : VERIFY_KEY, code) } catch { /* ignore */ }
  // Clean the address bar (the code must not stay in history) and open the matching page.
  window.history.replaceState(null, '', `${window.location.pathname}#/${mode === 'resetPassword' ? 'reinitialiser' : 'verification'}`)
}

export function storedVerifyCode() {
  try { return sessionStorage.getItem(VERIFY_KEY) } catch { return null }
}

export async function applyVerifyCode(code: string) {
  if (!auth) throw new Error('firebase-not-configured')
  await applyActionCode(auth, code)
  try { sessionStorage.removeItem(VERIFY_KEY) } catch { /* ignore */ }
  await auth.currentUser?.reload().catch(() => undefined)
}

export function storedResetCode() {
  try { return sessionStorage.getItem(RESET_KEY) } catch { return null }
}
export function clearResetCode() { try { sessionStorage.removeItem(RESET_KEY) } catch { /* ignore */ } }

export async function checkResetCode(code: string) {
  if (!auth) throw new Error('firebase-not-configured')
  return verifyPasswordResetCode(auth, code) // resolves to the account e-mail
}

export async function applyResetCode(code: string, password: string) {
  if (!auth) throw new Error('firebase-not-configured')
  await confirmPasswordReset(auth, code, password)
  clearResetCode()
}
