import { useEffect, useState } from 'react'
import { collection, doc, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { auth, db } from './firebase'
import { DEFAULT_CONFIG, activeParams, legacyActive } from '../../functions/pricing.js'
import type { ActivePricing, PricingConfig, PricingMode } from '../../functions/pricing.js'

// Tariffs of every recharge service (Meru, Wise, USDT… and future ones), one independent configuration per
// service id. The server (functions/meru.js) is the only writer and recomputes every payment; the site displays.
//   meru : meruPricing/active · meruPricing/config · meruPricingHistory        (documents Meru already had)
//   {id} : rechargePricing/{id} · rechargePricing/{id}/private/config · rechargePricing/{id}/history

export function pricingPaths(serviceId: string) {
  return serviceId === 'meru'
    ? { active: ['meruPricing', 'active'], config: ['meruPricing', 'config'], history: ['meruPricingHistory'] }
    : { active: ['rechargePricing', serviceId], config: ['rechargePricing', serviceId, 'private', 'config'], history: ['rechargePricing', serviceId, 'history'] }
}

// The tariffs in force for a service (undefined = loading, null = unavailable). Before the service's first
// activation, its historical percentage (feePercent) applies, so prices never change without the admin.
export function useServicePricing(serviceId: string, feePercent: number | null | undefined) {
  const [active, setActive] = useState<ActivePricing | null | undefined>(undefined)
  const state = feePercent === undefined ? 'loading' : feePercent === null ? 'none' : 'ok'
  const fee = feePercent ?? 0
  useEffect(() => {
    // Local preview only (removed from the production build): ?demo (historical 7 %) or ?demo=tranches
    if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')) { setActive(new URLSearchParams(window.location.search).get('demo') === 'tranches' ? { mode: 'tiers', params: activeParams('tiers', DEFAULT_CONFIG), version: 1 } : legacyActive(7)); return }
    if (state === 'loading') { setActive(undefined); return }
    if (!db || state === 'none' || !serviceId) { setActive(null); return }
    const [c, ...rest] = pricingPaths(serviceId).active
    return onSnapshot(doc(db, c, ...rest), snap => {
      const d = snap.data()
      setActive(d && typeof d.mode === 'string' && d.params && Number.isInteger(d.version) ? { mode: d.mode as PricingMode, params: d.params, version: d.version, activatedAt: d.activatedAt } : legacyActive(fee))
    }, () => setActive(null))
  }, [serviceId, state, fee])
  return active
}

export class PricingChanged extends Error { constructor() { super('pricing-changed') } }

export async function rechargeApi<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const user = auth?.currentUser
  if (!user) throw new Error('auth')
  const r = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  })
  const data = await r.json().catch(() => ({}))
  if (r.status === 409 && data.error === 'pricing-changed') throw new PricingChanged()
  if (!r.ok) throw Object.assign(new Error(String(data.error ?? 'server')), { data })
  return data as T
}

// Any recharge other than Meru, paid by the server (same guarantees as Meru: one debit, tariffs checked).
export async function payRecharge(p: { serviceId: string; htg: number; account: string; accountName: string; requestId: string; version: number; rate: number; net: number }) {
  return (await rechargeApi<{ orderId: string }>('/api/recharge/pay', p)).orderId
}

// ---------- Admin ----------
export type PricingConfigDoc = PricingConfig & { revision: number; updatedAt?: { toDate: () => Date }; updatedByEmail?: string }
export type PricingHistory = { id: string; action: 'save' | 'activate'; mode: PricingMode | null; version?: number; activeVersion?: number; config: PricingConfig; at?: { toDate: () => Date }; byEmail?: string }

// undefined = loading, null = never saved yet.
export function usePricingConfig(serviceId: string) {
  const [config, setConfig] = useState<PricingConfigDoc | null | undefined>(undefined)
  useEffect(() => {
    setConfig(undefined)
    if (!db || !serviceId) { setConfig(null); return }
    const [c, ...rest] = pricingPaths(serviceId).config
    return onSnapshot(doc(db, c, ...rest), snap => setConfig(snap.exists() ? snap.data() as PricingConfigDoc : null), () => setConfig(null))
  }, [serviceId])
  return config
}

export function usePricingHistory(serviceId: string) {
  const [items, setItems] = useState<PricingHistory[] | null>(null)
  useEffect(() => {
    setItems(null)
    if (!db || !serviceId) { setItems([]); return }
    const [c, ...rest] = pricingPaths(serviceId).history
    return onSnapshot(query(collection(db, c, ...rest), orderBy('at', 'desc'), limit(30)),
      snap => setItems(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<PricingHistory, 'id'>) }))), () => setItems([]))
  }, [serviceId])
  return items
}

// The server validates again (for this service only) and refuses any invalid configuration.
export const savePricing = (serviceId: string, action: 'save' | 'activate', mode: PricingMode, config: PricingConfig, baseRevision: number) =>
  rechargeApi<{ revision: number; version: number }>(`/api/recharge/${action}`, { serviceId, mode, config, baseRevision })
