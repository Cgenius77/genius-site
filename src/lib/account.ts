import { useEffect, useState } from 'react'
import { confirmPasswordReset, EmailAuthProvider, reauthenticateWithCredential, sendEmailVerification, updatePassword, updateProfile, verifyPasswordResetCode } from 'firebase/auth'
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

// Called once at startup: picks up ?mode=resetPassword&oobCode=… added by Firebase to the link.
export function captureResetLink() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('oobCode')
  if (params.get('mode') !== 'resetPassword' || !code) return
  try { sessionStorage.setItem(RESET_KEY, code) } catch { /* ignore */ }
  // Clean the address bar (the code must not stay in history) and open the reset page.
  window.history.replaceState(null, '', `${window.location.pathname}#/reinitialiser`)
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
