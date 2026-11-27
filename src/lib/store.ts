import { useEffect, useState } from 'react'
import { addDoc, collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from './firebase'
import type { Formation } from '../data/formations'
import { paymentMethods } from '../data/payments'
import type { PaymentMethod } from '../data/payments'

// ---------- Catalog (prices + payment accounts), editable from the admin page ----------
// Stored in settings/catalog. Values there override the defaults in src/data/*.
export type Catalog = {
  prices: Record<string, number | null>
  payments: Record<string, { account: string; holder: string }>
}

const emptyCatalog: Catalog = { prices: {}, payments: {} }

export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog>(emptyCatalog)
  useEffect(() => {
    if (!db) return
    return onSnapshot(doc(db, 'settings', 'catalog'),
      snap => setCatalog({ ...emptyCatalog, ...(snap.data() as Partial<Catalog> | undefined) }),
      () => setCatalog(emptyCatalog))
  }, [])
  return catalog
}

export function priceOf(formation: Formation, catalog: Catalog) {
  const override = catalog.prices[formation.id]
  return override === undefined ? formation.price : override
}

export function formatAmount(amount: number | null, currency = 'HTG') {
  return amount === null ? 'Prix à confirmer' : `${amount.toLocaleString('fr-FR')} ${currency}`
}

export function methodsWithAccounts(catalog: Catalog): PaymentMethod[] {
  return paymentMethods.map(m => ({ ...m, account: catalog.payments[m.id]?.account || m.account, holder: catalog.payments[m.id]?.holder || m.holder }))
}

export async function saveCatalog(catalog: Catalog) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'settings', 'catalog'), catalog)
}

// ---------- Orders ----------
export type OrderStatus = 'pending' | 'paid' | 'rejected'
export type Order = {
  id: string
  userId: string; userName: string; userPhone: string; userEmail: string
  referredBy: string | null
  kind: 'formation'; itemId: string; itemName: string
  amount: number | null; currency: string
  method: string; reference: string
  status: OrderStatus; rejectReason?: string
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
export type Enrollment = { id: string; formationId: string; formationName: string }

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
