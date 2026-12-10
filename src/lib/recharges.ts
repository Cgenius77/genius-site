import { useEffect, useState } from 'react'
import { collection, deleteDoc, doc, getDocs, onSnapshot, runTransaction, serverTimestamp, setDoc } from 'firebase/firestore'
import { db } from './firebase'
import { serviceKey } from './site'

// Other recharge services (Wise, USDT…) that work like the Meru top-up: the customer pays in gourdes
// (HTG) with their balance and receives an amount in another currency on their account.
//   recharges/{id} = { name, unit (USD, USDT, EUR…), rate (HTG for 1 unit), feePercent, min, max (HTG, whole
//                      numbers), enabled, order, accountLabel, accountPlaceholder, nameLabel, description }
//   orders/{id}    = kind 'recharge', itemId (= recharge id), itemName (= recharge name), amount (HTG paid),
//                    rechargeAccount, rechargeName, rechargeOut (received), rechargeUnit, rechargeRate,
//                    rechargeFee, fulfillment ('pending' | 'done' | 'issue')
// firestore.rules recomputes rechargeOut from recharges/{id}, so the client cannot change the result.
// Meru keeps its own settings/meru and order format (unchanged).

export type Recharge = {
  id: string; name: string; unit: string; rate: number; feePercent: number; min: number; max: number; enabled: boolean; order: number
  accountLabel: string; accountPlaceholder: string; nameLabel: string; description: string
}
export type RechargeInput = Omit<Recharge, 'id'>

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null
const str = (v: unknown, fallback = '') => typeof v === 'string' ? v : fallback

export function toRecharge(id: string, d: Record<string, unknown> | undefined): Recharge | null {
  const rate = num(d?.rate), feePercent = num(d?.feePercent), min = num(d?.min), max = num(d?.max)
  if (!d || rate === null || rate <= 0 || feePercent === null || min === null || max === null || !str(d.name)) return null
  return {
    id, name: str(d.name), unit: str(d.unit, 'USD'), rate, feePercent, min, max, enabled: d.enabled === true, order: num(d.order) ?? 0,
    accountLabel: str(d.accountLabel, 'Compte du bénéficiaire'), accountPlaceholder: str(d.accountPlaceholder), nameLabel: str(d.nameLabel, 'Nom du bénéficiaire'), description: str(d.description),
  }
}

// Same formula as Meru (src/lib/meru.ts) and firestore.rules.
export const rechargeReceived = (htg: number, r: Pick<Recharge, 'rate' | 'feePercent'>) => Math.round(htg / r.rate * (100 - r.feePercent)) / 100
export function rechargeQuote(htg: number, r: Pick<Recharge, 'rate' | 'feePercent'>) {
  const conversion = Math.round(htg / r.rate * 100) / 100
  const received = rechargeReceived(htg, r)
  return { conversion, fee: Math.round((conversion - received) * 100) / 100, received }
}
export const formatUnit = (v: number, unit: string) => unit === 'USD'
  ? `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  : `${v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${unit}`

// All recharge services (admin: also the closed ones). undefined = loading.
export function useRecharges(includeClosed = false) {
  const [list, setList] = useState<Recharge[] | undefined>(undefined)
  useEffect(() => {
    if (!db) { setList([]); return }
    return onSnapshot(collection(db, 'recharges'), snap => {
      const all = snap.docs.map(d => toRecharge(d.id, d.data())).filter((r): r is Recharge => r !== null)
      setList(all.filter(r => includeClosed || r.enabled).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)))
    }, () => setList([]))
  }, [includeClosed])
  return list
}

// One service by id. undefined = loading, null = unknown or not configured.
export function useRecharge(id: string) {
  const [r, setR] = useState<Recharge | null | undefined>(undefined)
  useEffect(() => {
    if (!db || !id) { setR(null); return }
    return onSnapshot(doc(db, 'recharges', id), snap => setR(snap.exists() ? toRecharge(snap.id, snap.data()) : null), () => setR(null))
  }, [id])
  return r
}

export const rechargeIdOf = (name: string) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)

// A catalogue service (Services et prix) belongs to a recharge when its name contains the recharge name as a
// whole word: « Recharge Wise » ↔ Wise, « Achat et vente d’USDT » ↔ USDT. Used by the site and the admin.
const words = (v: string) => ` ${v.split('-').join(' ')} `
export const rechargeMatches = (serviceName: string, rechargeName: string) => words(serviceKey(serviceName)).includes(words(rechargeIdOf(rechargeName)))

// Admin: the catalogue services (all categories, also hidden ones) that belong to no recharge yet are listed
// here; ensureCatalogService adds « Recharge {name} » to « Recharges et paiements » so it gets its image,
// text and order in Services et prix like Meru. Does nothing if a matching service already exists.
export async function catalogNames() {
  if (!db) throw new Error('firebase-not-configured')
  const snap = await getDocs(collection(db, 'services'))
  return snap.docs.map(d => ({ name: String(d.get('name') ?? ''), category: String(d.get('category') ?? ''), order: Number(d.get('order') ?? 0) }))
}
// Fixed id services/recharge-{id}, created in a transaction: two admin screens (or devices) running at the
// same moment cannot create the same service twice (the second one sees the document and stops).
export async function ensureCatalogService(r: Pick<Recharge, 'id' | 'name' | 'description'>) {
  if (!db) throw new Error('firebase-not-configured')
  const firestore = db
  const all = await catalogNames()
  if (all.some(x => rechargeMatches(x.name, r.name))) return false
  const order = Math.max(0, ...all.filter(x => x.category === 'paiements').map(x => x.order)) + 1
  const description = (r.description.trim() || `Rechargez votre compte ${r.name} en gourdes.`).slice(0, 240)
  const ref = doc(firestore, 'services', `recharge-${r.id}`)
  return runTransaction(firestore, async tx => {
    if ((await tx.get(ref)).exists()) return false
    tx.set(ref, { category: 'paiements', name: `Recharge ${r.name}`.slice(0, 80), description: description.length >= 5 ? description : `Recharge ${r.name} en gourdes.`,
      icon: 'wallet', price: '', bullets: [], group: '', order, published: true, gallery: [] })
    return true
  })
}

// Every recharge without its catalogue service gets one (admin only; run when Services et prix or Recharges opens).
// One run at a time, so two screens opened together cannot create the same service twice.
let syncing: Promise<number> | null = null
export function syncRechargeCatalog(): Promise<number> {
  if (!db) return Promise.resolve(0)
  const firestore = db
  syncing ??= (async () => {
    const snap = await getDocs(collection(firestore, 'recharges'))
    let added = 0
    for (const d of snap.docs) {
      const r = toRecharge(d.id, d.data())
      if (r && await ensureCatalogService(r)) added++
    }
    return added
  })().finally(() => { syncing = null })
  return syncing
}

export async function saveRecharge(id: string, r: RechargeInput, adminUid: string) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'recharges', id), { ...r, updatedAt: serverTimestamp(), updatedBy: adminUid })
}
export async function deleteRecharge(id: string) {
  if (!db) throw new Error('firebase-not-configured')
  await deleteDoc(doc(db, 'recharges', id))
}

// One transaction: debit the HTG balance and create the paid recharge order.
export async function payRechargeWithWallet(p: { uid: string; email: string; name: string; phone: string; referredBy: string | null; htg: number; account: string; accountName: string; recharge: Recharge }) {
  if (!db) throw new Error('firebase-not-configured')
  const firestore = db
  const { uid, htg, recharge: r } = p
  if (!Number.isInteger(htg) || htg < r.min || htg > r.max) throw new Error('amount')
  const orderRef = doc(collection(firestore, 'orders'))
  await runTransaction(firestore, async tx => {
    const walletRef = doc(firestore, 'wallets', uid)
    const wallet = await tx.get(walletRef)
    const balance = Number(wallet.data()?.htg ?? 0)
    if (!wallet.exists() || balance < htg) throw new Error('insufficient-funds')
    tx.set(orderRef, {
      userId: uid, userName: p.name, userPhone: p.phone, userEmail: p.email, referredBy: p.referredBy,
      kind: 'recharge', itemId: r.id, itemName: r.name, amount: htg, currency: 'HTG',
      method: 'Solde du compte', reference: '', status: 'paid', paidWith: 'wallet', createdAt: serverTimestamp(),
      rechargeAccount: p.account, rechargeName: p.accountName, rechargeOut: rechargeReceived(htg, r), rechargeUnit: r.unit, rechargeRate: r.rate, rechargeFee: r.feePercent,
      fulfillment: 'pending',
    })
    tx.update(walletRef, { htg: Math.round((balance - htg) * 100) / 100, lastOrderId: orderRef.id })
  })
  return orderRef.id
}
