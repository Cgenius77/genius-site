import { useEffect, useState } from 'react'
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from './firebase'

// MonCash automatic deposits. The MonCash credentials live only in the server function
// (functions/moncash.js, reached at /api/moncash/…); the site never talks to MonCash directly.
// settings/moncash : enabled, min, max (HTG, whole gourdes) — managed in the admin.
export type MoncashSettings = { enabled: boolean; min: number; max: number }
export const MONCASH_DEFAULTS: MoncashSettings = { enabled: false, min: 50, max: 75000 }

export function useMoncashSettings() {
  const [state, setState] = useState<{ settings: MoncashSettings; loading: boolean }>({ settings: MONCASH_DEFAULTS, loading: true })
  useEffect(() => {
    if (!db) { setState({ settings: MONCASH_DEFAULTS, loading: false }); return }
    return onSnapshot(doc(db, 'settings', 'moncash'), snap => {
      const d = snap.data() ?? {}
      setState({ loading: false, settings: {
        enabled: d.enabled === true,
        min: Number.isInteger(d.min) ? d.min : MONCASH_DEFAULTS.min,
        max: Number.isInteger(d.max) ? d.max : MONCASH_DEFAULTS.max,
      } })
    }, () => setState({ settings: MONCASH_DEFAULTS, loading: false }))
  }, [])
  return state
}

export async function saveMoncashSettings(s: MoncashSettings, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'settings', 'moncash'), { enabled: s.enabled, min: s.min, max: s.max, updatedAt: serverTimestamp(), updatedBy: adminUid })
}

const LAST_ORDER = 'genius:moncash-order'

async function api<T>(action: 'create' | 'verify', body: Record<string, unknown>): Promise<T> {
  const user = auth?.currentUser
  if (!user) throw new Error('auth')
  const r = await fetch(`/api/moncash/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
    body: JSON.stringify(body),
  })
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(String(data.error ?? 'server')), { data })
  return data as T
}

// Creates the payment on the server, then sends the customer to the MonCash payment page.
export async function startMoncashDeposit(amount: number) {
  const { url, orderId } = await api<{ url: string; orderId: string }>('create', { amount })
  try { sessionStorage.setItem(LAST_ORDER, orderId) } catch { /* private mode */ }
  window.location.assign(url)
}

export type MoncashCheck = { status: 'paid' | 'pending' | 'mismatch' | 'unknown'; amount?: number }

// Called from the return page: the server re-reads the payment from MonCash and credits once.
export function verifyMoncash(transactionId: string): Promise<MoncashCheck> {
  let orderId = ''
  try { orderId = sessionStorage.getItem(LAST_ORDER) ?? '' } catch { /* private mode */ }
  return api<MoncashCheck>('verify', transactionId ? { transactionId } : { orderId })
}

export function forgetMoncashOrder() { try { sessionStorage.removeItem(LAST_ORDER) } catch { /* ignore */ } }
