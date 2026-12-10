import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, where, writeBatch } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from './firebase'
import { compressLarge } from './image'

// ---------- Payment methods (managed from the admin site) ----------
// paymentMethods/{id} : name, account (number or address), holder, currency, instruction,
// logo (small image data URL, optional), color (badge colour when no logo), enabled, order,
// agentCode (optional, 6 digits: agent account where the customer makes a cash-out, e.g. NatCash agent),
// subtitle (short line under the name), videoUrl (YouTube tutorial), steps (numbered how-to lines),
// qr (true when a QR code image exists in paymentQr/{id}), qrText (explanation shown under the QR code).
// paymentQr/{id} = { image } : QR code image (JPEG data URL), read only when the customer picks this method.
export type PaymentMethod = {
  id: string; name: string; account: string; holder: string; currency: 'HTG' | 'USD'
  instruction: string; logo: string; color: string; enabled: boolean; order: number; agentCode: string
  subtitle: string; videoUrl: string; steps: string[]; qr: boolean; qrText: string
}

export const toMethod = (id: string, d: Partial<PaymentMethod>): PaymentMethod => ({
  id, name: d.name ?? '', account: d.account ?? '', holder: d.holder ?? '', currency: d.currency === 'USD' ? 'USD' : 'HTG',
  instruction: d.instruction ?? '', logo: d.logo ?? '', color: d.color ?? '#0a7cff', enabled: d.enabled !== false, order: Number(d.order ?? 0), agentCode: d.agentCode ?? '',
  subtitle: d.subtitle ?? '', videoUrl: d.videoUrl ?? '', steps: Array.isArray(d.steps) ? d.steps.filter(s => typeof s === 'string').slice(0, 8) : [],
  qr: d.qr === true, qrText: typeof d.qrText === 'string' ? d.qrText : '',
})

// QR code image of a payment method (undefined = loading, '' = none).
export function usePaymentQr(methodId: string, enabled: boolean) {
  const [image, setImage] = useState<string | undefined>(enabled ? undefined : '')
  useEffect(() => {
    if (!db || !enabled || !methodId) { setImage(''); return }
    setImage(undefined)
    return onSnapshot(doc(db, 'paymentQr', methodId), snap => {
      const v = snap.data()?.image
      setImage(typeof v === 'string' && v.startsWith('data:image/') ? v : '')
    }, () => setImage(''))
  }, [methodId, enabled])
  return image
}

export function usePaymentMethods() {
  const [state, setState] = useState<{ methods: PaymentMethod[]; loading: boolean }>({ methods: [], loading: true })
  useEffect(() => {
    if (!db) { setState({ methods: [], loading: false }); return }
    return onSnapshot(collection(db, 'paymentMethods'),
      snap => setState({ methods: snap.docs.map(d => toMethod(d.id, d.data())).filter(m => m.enabled).sort((a, b) => a.order - b.order), loading: false }),
      () => setState({ methods: [], loading: false }))
  }, [])
  return state
}

// ---------- Deposits (top-up of the account balance) ----------
// deposits/{id}       : userId, userName, userEmail, methodId, methodName, amount, currency, reference,
//                       hasProof, status (pending | approved | rejected), rejectReason, createdAt, reviewedAt
// depositProofs/{id}  : userId, image (proof screenshot, JPEG data URL) — readable by the owner and admins
export type DepositStatus = 'pending' | 'approved' | 'rejected'
export type Deposit = {
  id: string; userId: string; userName: string; userEmail: string; methodId: string; methodName: string
  amount: number; currency: 'HTG' | 'USD'; reference: string; hasProof: boolean; status: DepositStatus
  rejectReason?: string; createdAt?: Timestamp; reviewedAt?: Timestamp
}

export const MAX_DEPOSIT = { HTG: 1_000_000, USD: 10_000 }

export async function createDeposit(p: { uid: string; name: string; email: string; method: PaymentMethod; amount: number; reference: string; proof: File | null }) {
  if (!db) throw new Error('firebase-not-configured')
  const proofImage = p.proof ? await compressLarge(p.proof) : ''
  const ref = doc(collection(db, 'deposits'))
  const batch = writeBatch(db)
  batch.set(ref, {
    userId: p.uid, userName: p.name.slice(0, 100), userEmail: p.email, methodId: p.method.id, methodName: p.method.name,
    amount: Math.round(p.amount * 100) / 100, currency: p.method.currency, reference: p.reference.trim().slice(0, 100),
    hasProof: Boolean(proofImage), status: 'pending', createdAt: serverTimestamp(),
  })
  if (proofImage) batch.set(doc(db, 'depositProofs', ref.id), { userId: p.uid, image: proofImage })
  await batch.commit()
  return ref.id
}

export function useMyDeposits(uid: string | undefined) {
  const [deposits, setDeposits] = useState<Deposit[] | null>(null)
  useEffect(() => {
    if (!db || !uid) { setDeposits([]); return }
    return onSnapshot(query(collection(db, 'deposits'), where('userId', '==', uid)),
      snap => setDeposits(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Deposit, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()))),
      () => setDeposits([]))
  }, [uid])
  return deposits
}
