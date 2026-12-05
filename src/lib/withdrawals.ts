import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, getDoc, onSnapshot, query, runTransaction, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from './firebase'

// Withdrawals: a request validated and paid by hand by the admin.
//   settings/withdrawals      = { enabled }   (general switch)
//   withdrawalMethods/{id}    = name, currency ('HTG' | 'USD' = balance debited), kind ('mobile' | 'crypto'),
//                               network (e.g. 'TRC20'), feePercent, min, max, color, logo, instruction, enabled, order
//   withdrawals/{id}          = userId, userName, userEmail, userPhone, amount, currency, methodId, methodName,
//                               network, feePercent, fee, received, account, accountName, hasQr,
//                               status ('pending' | 'paid' | 'refused'), refuseReason, createdAt, processedAt
//   withdrawalQr/{id}         = { userId, image } optional QR code of the receiving account
// The request (and its QR) and the balance debit are written in one transaction; firestore.rules
// check the switch, the method (enabled, currency, network, fee, limits), the fee arithmetic and
// that the balance is debited by exactly the amount, never below zero. The request id is created
// once per form, so sending the same request twice cannot debit twice.

export type Currency = 'HTG' | 'USD'
export type WithdrawalMethod = {
  id: string; name: string; currency: Currency; kind: 'mobile' | 'crypto'; network: string
  feePercent: number; min: number; max: number; color: string; logo: string; instruction: string; enabled: boolean; order: number
}
export type WithdrawalStatus = 'pending' | 'paid' | 'refused'
export type Withdrawal = {
  id: string; userId: string; userName: string; userEmail: string; userPhone: string
  amount: number; currency: Currency; methodId: string; methodName: string; network?: string
  feePercent?: number; fee?: number; received?: number; account: string; accountName: string; hasQr?: boolean
  status: WithdrawalStatus; refuseReason?: string; createdAt?: Timestamp; processedAt?: Timestamp
}

// Same formulas as firestore.rules.
export const withdrawalFee = (amount: number, feePercent: number) => Math.round(amount * feePercent) / 100
export const withdrawalReceived = (amount: number, feePercent: number) => Math.round((amount - withdrawalFee(amount, feePercent)) * 100) / 100

export const toWithdrawalMethod = (id: string, d: Record<string, unknown>): WithdrawalMethod => ({
  id, name: String(d.name ?? ''), currency: d.currency === 'USD' ? 'USD' : 'HTG', kind: d.kind === 'crypto' ? 'crypto' : 'mobile',
  network: String(d.network ?? ''), feePercent: Number(d.feePercent ?? 0), min: Number(d.min ?? 1), max: Number(d.max ?? 1),
  color: String(d.color ?? '#0066ff'), logo: String(d.logo ?? ''), instruction: String(d.instruction ?? ''), enabled: d.enabled === true, order: Number(d.order ?? 0),
})

// undefined = loading. Withdrawals stay unavailable until the admin turns them on.
export function useWithdrawalsEnabled() {
  const [enabled, setEnabled] = useState<boolean | undefined>(undefined)
  useEffect(() => {
    if (!db) { setEnabled(false); return }
    return onSnapshot(doc(db, 'settings', 'withdrawals'), snap => setEnabled(snap.data()?.enabled === true), () => setEnabled(false))
  }, [])
  return enabled
}

// all = false: only the enabled methods (customer side).
export function useWithdrawalMethods(all = false) {
  const [methods, setMethods] = useState<WithdrawalMethod[] | null>(null)
  useEffect(() => {
    if (!db) { setMethods([]); return }
    return onSnapshot(collection(db, 'withdrawalMethods'),
      snap => setMethods(snap.docs.map(d => toWithdrawalMethod(d.id, d.data())).filter(m => all || m.enabled).sort((a, b) => a.order - b.order)),
      () => setMethods([]))
  }, [all])
  return methods
}

export const newWithdrawalId = () => db ? doc(collection(db, 'withdrawals')).id : ''

export async function requestWithdrawal(p: { id: string; uid: string; name: string; email: string; phone: string; amount: number; method: WithdrawalMethod; account: string; accountName: string; qr: string }) {
  if (!db) throw new Error('firebase-not-configured')
  const firestore = db
  const { method: m } = p
  if (!p.id) throw new Error('no-id')
  if (!(p.amount > 0)) throw new Error('amount')
  const field = m.currency === 'USD' ? 'usd' : 'htg'
  const fee = withdrawalFee(p.amount, m.feePercent)
  await runTransaction(firestore, async tx => {
    const walletRef = doc(firestore, 'wallets', p.uid)
    // (The request itself is not read here: the rules refuse reading a document that does not exist
    // yet, and they already refuse a second creation with the same id.)
    const wallet = await tx.get(walletRef)
    const balance = Number(wallet.data()?.[field] ?? 0)
    if (!wallet.exists() || balance < p.amount) throw new Error('insufficient-funds')
    tx.set(doc(firestore, 'withdrawals', p.id), {
      userId: p.uid, userName: p.name.slice(0, 100), userEmail: p.email.slice(0, 200), userPhone: p.phone.slice(0, 40),
      amount: p.amount, currency: m.currency, methodId: m.id, methodName: m.name.slice(0, 60), network: m.network,
      feePercent: m.feePercent, fee, received: withdrawalReceived(p.amount, m.feePercent),
      account: p.account.slice(0, 120), accountName: p.accountName.slice(0, 100), hasQr: !!p.qr, status: 'pending', createdAt: serverTimestamp(),
    })
    if (p.qr) tx.set(doc(firestore, 'withdrawalQr', p.id), { userId: p.uid, image: p.qr })
    tx.update(walletRef, { [field]: Math.round((balance - p.amount) * 100) / 100, lastWithdrawalId: p.id })
  })
}

export async function loadWithdrawalQr(id: string) {
  if (!db) return null
  const snap = await getDoc(doc(db, 'withdrawalQr', id))
  return snap.exists() ? String(snap.data().image ?? '') : null
}

const byDateDesc = (a: Withdrawal, b: Withdrawal) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now())

function useWithdrawalsQuery(uid: string | undefined, all: boolean) {
  const [items, setItems] = useState<Withdrawal[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!db || (!all && !uid)) { setItems([]); return }
    const source = all ? collection(db, 'withdrawals') : query(collection(db, 'withdrawals'), where('userId', '==', uid))
    return onSnapshot(source,
      snap => { setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Withdrawal, 'id'>) })).sort(byDateDesc)); setError('') },
      e => { setError(e.message); setItems([]) })
  }, [uid, all])
  return { items, error }
}
export const useMyWithdrawals = (uid: string | undefined) => useWithdrawalsQuery(uid, false)
export const useAllWithdrawals = () => useWithdrawalsQuery(undefined, true)

// ---------- Admin ----------
export async function setWithdrawalsEnabled(enabled: boolean, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'settings', 'withdrawals'), { enabled, updatedAt: serverTimestamp(), updatedBy: adminUid })
}

export async function saveWithdrawalMethod(m: WithdrawalMethod) {
  if (!db) throw new Error('firebase-not-configured')
  const { id, ...data } = m
  const key = id || m.name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || `retrait-${Date.now()}`
  await setDoc(doc(db, 'withdrawalMethods', key), data)
}

export async function deleteWithdrawalMethod(id: string) {
  if (!db) throw new Error('firebase-not-configured')
  await deleteDoc(doc(db, 'withdrawalMethods', id))
}

export async function markWithdrawalPaid(id: string, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await updateDoc(doc(db, 'withdrawals', id), { status: 'paid', processedAt: serverTimestamp(), processedBy: adminUid })
}

// Refuse and give the whole reserved amount back to the balance of its currency, in one
// transaction (only once: the request must still be pending).
export async function refuseWithdrawal(id: string, reason: string, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  const firestore = db
  await runTransaction(firestore, async tx => {
    const ref = doc(firestore, 'withdrawals', id)
    const w = await tx.get(ref)
    if (!w.exists() || w.data().status !== 'pending') throw new Error('not-pending')
    const { userId, amount, currency } = w.data() as Withdrawal
    const walletRef = doc(firestore, 'wallets', userId)
    const wallet = await tx.get(walletRef)
    const current = { htg: Number(wallet.data()?.htg ?? 0), usd: Number(wallet.data()?.usd ?? 0) }
    const field = currency === 'USD' ? 'usd' : 'htg'
    current[field] = Math.round((current[field] + amount) * 100) / 100
    tx.update(ref, { status: 'refused', refuseReason: reason.slice(0, 300), processedAt: serverTimestamp(), processedBy: adminUid })
    tx.set(walletRef, { ...current, updatedAt: serverTimestamp(), updatedBy: adminUid }, { merge: true })
  })
}

export const withdrawalLabel: Record<WithdrawalStatus, string> = { pending: 'En traitement', paid: 'Payé', refused: 'Refusé (remboursé)' }

// Starting list offered in the admin when no withdrawal method exists yet (disabled, 0 % fee:
// the admin sets fees and limits, then enables each one).
export const starterWithdrawalMethods: WithdrawalMethod[] = [
  { id: 'moncash', name: 'MonCash', currency: 'HTG', kind: 'mobile', network: '', feePercent: 0, min: 500, max: 50000, color: '#e11d2e', logo: '', instruction: '', enabled: false, order: 1 },
  { id: 'natcash', name: 'NatCash', currency: 'HTG', kind: 'mobile', network: '', feePercent: 0, min: 500, max: 50000, color: '#f59e0b', logo: '', instruction: '', enabled: false, order: 2 },
  { id: 'binance-usdt-trc20', name: 'Binance USDT', currency: 'USD', kind: 'crypto', network: 'TRC20', feePercent: 0, min: 10, max: 1000, color: '#f3ba2f', logo: '', instruction: '', enabled: false, order: 3 },
]
