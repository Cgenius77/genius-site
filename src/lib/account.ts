import { useEffect, useState } from 'react'
import { applyActionCode, confirmPasswordReset, EmailAuthProvider, reauthenticateWithCredential, sendEmailVerification, updatePassword, updateProfile, verifyPasswordResetCode } from 'firebase/auth'
import { doc, getDocFromServer, onSnapshot, updateDoc } from 'firebase/firestore'
import { auth, db } from './firebase'
import { RESET_KEY, VERIFY_KEY } from './session'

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

// Re-reads the wallet from the server (the listener above then shows the latest value).
export async function refreshWallet(uid: string) {
  if (!db) return
  await getDocFromServer(doc(db, 'wallets', uid))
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
// Keys and captureResetLink() live in session.tsx (no Firebase SDK, runs at startup).
export { captureResetLink } from './session'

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
