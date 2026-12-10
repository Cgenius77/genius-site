import { useEffect, useState } from 'react'
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where, writeBatch } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from './firebase'

export function formatAmount(amount: number | null, currency = 'HTG') {
  return amount === null ? 'Prix à confirmer' : `${amount.toLocaleString('fr-FR')} ${currency}`
}

// ---------- Orders ----------
export type OrderStatus = 'pending' | 'paid' | 'rejected'
export type Order = {
  id: string
  userId: string; userName: string; userPhone: string; userEmail: string
  referredBy: string | null
  kind: 'formation' | 'meru' | 'recharge'; itemId: string; itemName: string
  // Meru top-up only (see lib/meru.ts).
  meruTag?: string; meruName?: string; meruUsd?: number; fulfillment?: 'pending' | 'done' | 'issue'; fulfillmentNote?: string
  // Other recharges (Wise, USDT…, see lib/recharges.ts). fulfillment is shared with Meru.
  rechargeAccount?: string; rechargeName?: string; rechargeOut?: number; rechargeUnit?: string
  amount: number | null; currency: string
  method: string; reference: string
  status: OrderStatus; rejectReason?: string; paidWith?: string
  createdAt?: Timestamp; validatedAt?: Timestamp
}

export type NewOrder = Omit<Order, 'id' | 'status' | 'createdAt' | 'validatedAt' | 'rejectReason'>

export async function createOrder(order: NewOrder) {
  if (!db) throw new Error('firebase-not-configured')
  const ref = await addDoc(collection(db, 'orders'), { ...order, status: 'pending', createdAt: serverTimestamp() })
  return ref.id
}

const byDateDesc = (a: Order, b: Order) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now())

function useOrdersQuery(build: (() => ReturnType<typeof query> | null), deps: unknown[]) {
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const q = build()
    if (!q) { setOrders([]); return }
    return onSnapshot(q,
      snap => { setOrders(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Order, 'id'>) })).sort(byDateDesc)); setError('') },
      e => { setError(e.message); setOrders([]) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return { orders, error }
}

// Sorted client-side to avoid needing a composite index (where + orderBy).
export const useMyOrders = (uid: string | undefined) =>
  useOrdersQuery(() => db && uid ? query(collection(db, 'orders'), where('userId', '==', uid)) : null, [uid])

export const useAllOrders = (enabled: boolean) =>
  useOrdersQuery(() => db && enabled ? query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(200)) : null, [enabled])

export async function validateOrder(order: Order, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  const batch = writeBatch(db)
  batch.update(doc(db, 'orders', order.id), { status: 'paid', validatedAt: serverTimestamp(), validatedBy: adminUid })
  if (order.kind === 'formation') {
    batch.set(doc(db, 'enrollments', `${order.userId}_${order.itemId}`), {
      userId: order.userId, formationId: order.itemId, formationName: order.itemName, orderId: order.id, createdAt: serverTimestamp(),
    })
  }
  await batch.commit()
}

export async function rejectOrder(order: Order, reason: string, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await updateDoc(doc(db, 'orders', order.id), { status: 'rejected', rejectReason: reason.slice(0, 300), validatedAt: serverTimestamp(), validatedBy: adminUid })
}

// ---------- Enrollments ----------
export type Enrollment = { id: string; formationId: string; formationName: string; status?: 'active' | 'suspended' }

export function useMyEnrollments(uid: string | undefined) {
  const [items, setItems] = useState<Enrollment[]>([])
  useEffect(() => {
    if (!db || !uid) { setItems([]); return }
    return onSnapshot(query(collection(db, 'enrollments'), where('userId', '==', uid)),
      snap => setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Enrollment, 'id'>) }))),
      () => setItems([]))
  }, [uid])
  return items
}
