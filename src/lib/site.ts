import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore'
import { db } from './firebase'

// Site content managed from the admin (nothing here is hard-coded: empty = hidden on the site).
//   stats/{id}            : value ("500+"), label ("clients accompagnés"), order
//   testimonials/{id}     : name, role, text, rating (0 = none, 1–5), order, published
//   settings/affiliation  : servicesRate, formationsRate, agentsRate (percent or null), commissionsEnabled (always false for now)
//   settings/delivery     : times { serviceKey: "24 à 48 h" }

export type Stat = { id: string; value: string; label: string; order: number }
// userId / createdAt: set when the review was submitted by a customer from their account.
export type Testimonial = { id: string; name: string; role: string; text: string; rating: number; order: number; published: boolean; userId?: string; createdAt?: Date }
export type AffiliationSettings = { servicesRate: number | null; formationsRate: number | null; agentsRate: number | null; commissionsEnabled: boolean }
export type RateKey = 'servicesRate' | 'formationsRate' | 'agentsRate'

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : null
const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order

export const toStat = (id: string, d: Record<string, unknown>): Stat => ({
  id, value: String(d.value ?? ''), label: String(d.label ?? ''), order: Number(d.order ?? 0),
})
export const toTestimonial = (id: string, d: Record<string, unknown>): Testimonial => ({
  id, name: String(d.name ?? ''), role: String(d.role ?? ''), text: String(d.text ?? ''),
  rating: Math.max(0, Math.min(5, Number(d.rating ?? 0) || 0)), order: Number(d.order ?? 0), published: d.published === true,
  userId: typeof d.userId === 'string' ? d.userId : undefined,
  createdAt: (d.createdAt as { toDate?: () => Date } | undefined)?.toDate?.(),
})
export const emptyAffiliation: AffiliationSettings = { servicesRate: null, formationsRate: null, agentsRate: null, commissionsEnabled: false }

// Stable key for a service name, used in settings/delivery.times.
export const serviceKey = (name: string) =>
  name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)

export const formatRate = (rate: number | null) => rate === null ? null : `${rate.toLocaleString('fr-FR')} %`

export function useStats() {
  const [stats, setStats] = useState<Stat[] | null>(null)
  useEffect(() => {
    if (!db) { setStats([]); return }
    return onSnapshot(collection(db, 'stats'), snap => setStats(snap.docs.map(d => toStat(d.id, d.data())).sort(byOrder)), () => setStats([]))
  }, [])
  return stats
}

// Public site: published testimonials only (the rules refuse reading the others).
// Admin: everything.
export function useTestimonials(all = false) {
  const [items, setItems] = useState<Testimonial[] | null>(null)
  useEffect(() => {
    if (!db) { setItems([]); return }
    const source = all ? collection(db, 'testimonials') : query(collection(db, 'testimonials'), where('published', '==', true))
    return onSnapshot(source, snap => setItems(snap.docs.map(d => toTestimonial(d.id, d.data())).sort(byOrder)), () => setItems([]))
  }, [all])
  return items
}

// ---------- Customer reviews ----------
// One review per customer: testimonials/{uid}, unpublished until the admin approves it.
export function useMyReview(uid: string | undefined) {
  const [review, setReview] = useState<Testimonial | null | undefined>(undefined)
  useEffect(() => {
    if (!db || !uid) { setReview(null); return }
    return onSnapshot(doc(db, 'testimonials', uid), snap => setReview(snap.exists() ? toTestimonial(snap.id, snap.data()) : null), () => setReview(null))
  }, [uid])
  return review // undefined = loading, null = none yet
}

export async function submitReview(uid: string, r: { name: string; role: string; text: string; rating: number }) {
  if (!db) throw new Error('firebase-not-configured')
  await setDoc(doc(db, 'testimonials', uid), {
    name: r.name.trim().slice(0, 80), role: r.role.trim().slice(0, 80), text: r.text.trim().slice(0, 600),
    rating: Math.max(1, Math.min(5, Math.round(r.rating))), order: 0, published: false, userId: uid, createdAt: serverTimestamp(),
  })
}

export function useAffiliationSettings() {
  const [settings, setSettings] = useState<AffiliationSettings | null>(null)
  useEffect(() => {
    if (!db) { setSettings(emptyAffiliation); return }
    return onSnapshot(doc(db, 'settings', 'affiliation'), snap => {
      const d = snap.data() ?? {}
      setSettings({ servicesRate: num(d.servicesRate), formationsRate: num(d.formationsRate), agentsRate: num(d.agentsRate), commissionsEnabled: false })
    }, () => setSettings(emptyAffiliation))
  }, [])
  return settings
}

export function useDeliveryTimes() {
  // null while loading; {} when nothing is configured.
  const [times, setTimes] = useState<Record<string, string> | null>(null)
  useEffect(() => {
    if (!db) { setTimes({}); return }
    return onSnapshot(doc(db, 'settings', 'delivery'), snap => {
      const raw = (snap.data()?.times ?? {}) as Record<string, unknown>
      setTimes(Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'string' && v.trim()).map(([k, v]) => [k, String(v)])))
    }, () => setTimes({}))
  }, [])
  return times
}
