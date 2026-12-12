import { useEffect, useState } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { auth, db } from './firebase'
import { DEFAULT_CONFIG, activeParams, legacyActive } from '../../functions/meru-pricing.js'
import type { ActivePricing, PricingConfig, PricingMode } from '../../functions/meru-pricing.js'

// Meru top-up: the customer pays in gourdes (HTG) and receives US dollars on their Meru account.
//   settings/meru = { rate (HTG for 1 USD), feePercent, min, max (HTG, whole numbers), enabled }
//   orders/{id}   = kind 'meru', amount (HTG paid), meruTag, meruName, meruUsd (received), meruRate,
//                   meruFee, fulfillment ('pending' | 'done' | 'issue'), fulfillmentNote
// Fees: the active tariffs of meruPricing/active (3 modes, functions/meru-pricing.js). Payment goes through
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

// The tariffs in force (undefined = loading, null = unavailable). Before the first activation by an
// admin, meruPricing/active does not exist and the historical percentage of settings/meru applies.
export function useMeruPricing(settings: MeruSettings | null | undefined) {
  const [active, setActive] = useState<ActivePricing | null | undefined>(undefined)
  const state = settings === undefined ? 'loading' : settings === null ? 'none' : 'ok'
  const feePercent = settings?.feePercent ?? 0
  useEffect(() => {
    // Local preview only: /recharge-meru?demo (historical 7 %) or ?demo=tranches
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')) { setActive(new URLSearchParams(window.location.search).get('demo') === 'tranches' ? { mode: 'tiers', params: activeParams('tiers', DEFAULT_CONFIG), version: 1 } : legacyActive(7)); return }
    if (state === 'loading') { setActive(undefined); return }
    if (!db || state === 'none') { setActive(null); return }
    return onSnapshot(doc(db, 'meruPricing', 'active'), snap => {
      const d = snap.data()
      setActive(d && typeof d.mode === 'string' && d.params && Number.isInteger(d.version) ? { mode: d.mode as PricingMode, params: d.params, version: d.version, activatedAt: d.activatedAt } : legacyActive(feePercent))
    }, () => setActive(null))
  }, [state, feePercent])
  return active
}

export class PricingChanged extends Error { constructor() { super('pricing-changed') } }

async function meruApi<T>(action: 'pay' | 'save' | 'activate', body: Record<string, unknown>): Promise<T> {
  const user = auth?.currentUser
  if (!user) throw new Error('auth')
  const r = await fetch(`/api/meru/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  })
  const data = await r.json().catch(() => ({}))
  if (r.status === 409 && data.error === 'pricing-changed') throw new PricingChanged()
  if (!r.ok) throw Object.assign(new Error(String(data.error ?? 'server')), { data })
  return data as T
}

// Paid by the server in one transaction. requestId makes a repeated tap harmless (same order, one debit).
// version / rate / netUsd = the summary the customer confirmed: if the tariffs changed, nothing is debited
// and PricingChanged is thrown so the page can show the new summary.
export async function payMeru(p: { htg: number; meruTag: string; meruName: string; requestId: string; version: number; rate: number; netUsd: number }) {
  const r = await meruApi<{ orderId: string; netUsd: number }>('pay', p)
  return r.orderId
}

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

// ---------- Admin : tariffs ----------
export type PricingConfigDoc = PricingConfig & { revision: number; updatedAt?: { toDate: () => Date }; updatedByEmail?: string }
export type PricingHistory = { id: string; action: 'save' | 'activate'; mode: PricingMode | null; version?: number; activeVersion?: number; config: PricingConfig; at?: { toDate: () => Date }; byEmail?: string }

// undefined = loading, null = never saved yet.
export function useMeruPricingConfig(enabled: boolean) {
  const [config, setConfig] = useState<PricingConfigDoc | null | undefined>(undefined)
  useEffect(() => {
    if (!db || !enabled) { setConfig(null); return }
    return onSnapshot(doc(db, 'meruPricing', 'config'), snap => setConfig(snap.exists() ? snap.data() as PricingConfigDoc : null), () => setConfig(null))
  }, [enabled])
  return config
}

export function useMeruPricingHistory(enabled: boolean) {
  const [items, setItems] = useState<PricingHistory[] | null>(null)
  useEffect(() => {
    if (!db || !enabled) { setItems([]); return }
    return onSnapshot(query(collection(db, 'meruPricingHistory'), orderBy('at', 'desc'), limit(30)),
      snap => setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<PricingHistory, 'id'>) }))), () => setItems([]))
  }, [enabled])
  return items
}

// The server validates again and refuses any invalid configuration.
export const savePricing = (action: 'save' | 'activate', mode: PricingMode, config: PricingConfig, baseRevision: number) =>
  meruApi<{ revision: number; version: number }>(action, { mode, config, baseRevision })
