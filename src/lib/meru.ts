import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { db } from './firebase'
import { PricingChanged, rechargeApi, useServicePricing } from './pricing'

// Meru top-up: the customer pays in gourdes (HTG) and receives US dollars on their Meru account.
//   settings/meru = { rate (HTG for 1 USD), feePercent, min, max (HTG, whole numbers), enabled }
//   orders/{id}   = kind 'meru', amount (HTG paid), meruTag, meruName, meruUsd (received), meruRate,
//                   meruFee, fulfillment ('pending' | 'done' | 'issue'), fulfillmentNote
// Fees: the active tariffs of meruPricing/active (3 modes, functions/pricing.js). Payment goes through
// the server (functions/meru.js, /api/meru/pay), which recomputes everything: the browser only displays.

export type MeruSettings = { rate: number; feePercent: number; min: number; max: number; enabled: boolean }
export type Fulfillment = 'pending' | 'done' | 'issue'

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null

export function toMeruSettings(d: Record<string, unknown> | undefined): MeruSettings | null {
  const rate = num(d?.rate), feePercent = num(d?.feePercent), min = num(d?.min), max = num(d?.max)
  if (rate === null || rate <= 0 || feePercent === null || min === null || max === null) return null
  return { rate, feePercent, min, max, enabled: d?.enabled === true }
}

// The exact same expression is used in firestore.rules (same order of operations, so the same result).
export const meruReceived = (htg: number, s: Pick<MeruSettings, 'rate' | 'feePercent'>) => Math.round(htg / s.rate * (100 - s.feePercent)) / 100
export function meruQuote(htg: number, s: MeruSettings) {
  const conversion = Math.round(htg / s.rate * 100) / 100
  const received = meruReceived(htg, s)
  return { conversion, fee: Math.round((conversion - received) * 100) / 100, received }
}

export const formatUsd = (v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const formatHtg = (v: number) => `${v.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} HTG`

// undefined = loading, null = not configured.
export function useMeruSettings() {
  const [settings, setSettings] = useState<MeruSettings | null | undefined>(undefined)
  useEffect(() => {
    // Local preview only (removed from the production build): /recharge-meru?demo
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')) { setSettings({ rate: 145, feePercent: 7, min: 500, max: 150000, enabled: true }); return }
    if (!db) { setSettings(null); return }
    return onSnapshot(doc(db, 'settings', 'meru'), snap => setSettings(toMeruSettings(snap.data())), () => setSettings(null))
  }, [])
  return settings
}

export async function saveMeruSettings(s: MeruSettings, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'settings', 'meru'), { ...s, updatedAt: serverTimestamp(), updatedBy: adminUid })
}

// Paid by the server in one transaction (functions/meru.js). requestId makes a repeated tap harmless (same
// order, one debit). version / rate / netUsd = the summary the customer confirmed: if the tariffs changed,
// nothing is debited and PricingChanged is thrown so the page can show the new summary.
export async function payMeru(p: { htg: number; meruTag: string; meruName: string; requestId: string; version: number; rate: number; netUsd: number }) {
  return (await rechargeApi<{ orderId: string }>('/api/meru/pay', p)).orderId
}

// The tariffs in force for Meru (same as every recharge service, see pricing.ts).
export const useMeruPricing = (settings: MeruSettings | null | undefined) => useServicePricing('meru', settings === undefined ? undefined : settings?.feePercent ?? null)
export { PricingChanged }

// ---------- Admin ----------
export type MeruOrder = {
  id: string; userId: string; userName: string; userPhone: string; userEmail: string
  amount: number; meruTag: string; meruName: string; meruUsd: number; meruRate: number; meruFee: number
  fulfillment: Fulfillment; fulfillmentNote?: string; createdAt?: { toDate: () => Date }
}

export function useMeruOrders(enabled: boolean) {
  const [orders, setOrders] = useState<MeruOrder[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!db || !enabled) { setOrders([]); return }
    return onSnapshot(query(collection(db, 'orders'), where('kind', '==', 'meru')),
      snap => {
        setOrders(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<MeruOrder, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toDate().getTime() ?? Date.now()) - (a.createdAt?.toDate().getTime() ?? Date.now())))
        setError('')
      },
      e => { setError(e.message); setOrders([]) })
  }, [enabled])
  return { orders, error }
}

export async function setFulfillment(orderId: string, fulfillment: Fulfillment, note: string, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await updateDoc(doc(db, 'orders', orderId), { fulfillment, fulfillmentNote: note.slice(0, 300), fulfilledAt: serverTimestamp(), fulfilledBy: adminUid })
}

export const fulfillmentLabel: Record<Fulfillment, string> = { pending: 'En cours', done: 'Effectuée', issue: 'À régler' }
