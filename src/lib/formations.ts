import { useEffect, useState } from 'react'
import { collection, doc, getDoc, onSnapshot, query, runTransaction, serverTimestamp, where } from 'firebase/firestore'
import { db } from './firebase'

// ---------- Data model (Firestore) ----------
// formations/{id}            public card + detail page data (managed from the admin site)
// formationCovers/{id}       { image } large "fiche" image, loaded on the detail page only
// formationContent/{id}/lessons/{lessonId}   course content, readable only by enrolled users and admins
export type Currency = 'HTG' | 'USD'
export type Formation = {
  id: string
  title: string
  short: string            // one-line summary (cards)
  description: string      // full presentation (detail page)
  learn: string[]          // "Ce que vous allez apprendre"
  duration: string
  level: string
  format: string
  price: number | null     // null = "Prix à confirmer" (no online payment)
  currency: Currency
  thumb: string            // small JPEG data URL for cards ('' = none)
  hasCover: boolean        // a large fiche exists in formationCovers/{id}
  published: boolean
  order: number
  // Special price (discount). Active when promoPrice is set and promoEnds is empty or in the future.
  promoPrice: number | null
  promoLabel: string       // e.g. "Offre de lancement"
  promoEnds: number | null // end date (ms since epoch), null = no end date
  // Access conditions set per formation in the admin (shown only when true / non-empty).
  lifetimeAccess: boolean  // accès à vie
  certificate: boolean     // certificat délivré
  mentoring: boolean       // suivi personnalisé
  perks: string[]          // avantages supplémentaires
}

// The price actually charged right now (promo if active). firestore.rules applies the same logic.
export function isPromoActive(f: Pick<Formation, 'price' | 'promoPrice' | 'promoEnds'>, now = Date.now()) {
  return f.promoPrice !== null && f.price !== null && f.promoPrice < f.price && (f.promoEnds === null || now < f.promoEnds)
}
export const effectivePrice = (f: Formation) => isPromoActive(f) ? f.promoPrice : f.price
export const discountPercent = (f: Formation) => isPromoActive(f) && f.price ? Math.round((1 - (f.promoPrice ?? 0) / f.price) * 100) : 0

// resources: downloadable documents / useful links attached to a lesson (PDF, Google Drive, site…).
export type LessonResource = { label: string; url: string }
export type Lesson = { id: string; section: string; title: string; videoUrl: string; text: string; order: number; resources?: LessonResource[] }

export const formatPrice = (price: number | null, currency: Currency = 'HTG') => price === null
  ? 'Prix à confirmer'
  : price === 0 ? 'Gratuit' : `${price.toLocaleString('fr-FR')} ${currency}`

export const toFormation = (id: string, d: Partial<Formation>): Formation => ({
  id, title: d.title ?? '', short: d.short ?? '', description: d.description ?? '', learn: d.learn ?? [],
  duration: d.duration ?? '', level: d.level ?? '', format: d.format ?? '',
  price: typeof d.price === 'number' ? d.price : null, currency: d.currency === 'USD' ? 'USD' : 'HTG',
  thumb: d.thumb ?? '', hasCover: Boolean(d.hasCover), published: Boolean(d.published), order: Number(d.order ?? 0),
  promoPrice: typeof d.promoPrice === 'number' ? d.promoPrice : null, promoLabel: d.promoLabel ?? '',
  promoEnds: toMillis((d as { promoEnds?: unknown }).promoEnds),
  lifetimeAccess: Boolean(d.lifetimeAccess), certificate: Boolean(d.certificate), mentoring: Boolean(d.mentoring),
  perks: Array.isArray(d.perks) ? d.perks.filter((p): p is string => typeof p === 'string') : [],
})

function toMillis(v: unknown): number | null {
  if (!v) return null
  if (typeof v === 'number') return v
  if (typeof (v as { toMillis?: () => number }).toMillis === 'function') return (v as { toMillis: () => number }).toMillis()
  return null
}

// ---------- Public reads ----------
export function useFormations() {
  const [state, setState] = useState<{ items: Formation[]; loading: boolean; error: boolean }>({ items: [], loading: true, error: false })
  useEffect(() => {
    if (!db) { setState({ items: [], loading: false, error: true }); return }
    // Only published formations are readable by visitors (see firestore.rules).
    return onSnapshot(query(collection(db, 'formations'), where('published', '==', true)),
      snap => setState({ items: snap.docs.map(d => toFormation(d.id, d.data())).sort((a, b) => a.order - b.order), loading: false, error: false }),
      () => setState({ items: [], loading: false, error: true }))
  }, [])
  return state
}

export function useFormation(id: string) {
  const [state, setState] = useState<{ formation: Formation | null; loading: boolean }>({ formation: null, loading: true })
  useEffect(() => {
    if (!db || !id) { setState({ formation: null, loading: false }); return }
    return onSnapshot(doc(db, 'formations', id),
      snap => setState({ formation: snap.exists() ? toFormation(snap.id, snap.data()) : null, loading: false }),
      () => setState({ formation: null, loading: false }))
  }, [id])
  return state
}

export function useCover(id: string, enabled: boolean) {
  const [cover, setCover] = useState('')
  useEffect(() => {
    if (!db || !id || !enabled) return
    getDoc(doc(db, 'formationCovers', id)).then(s => setCover(s.exists() ? String(s.data().image ?? '') : '')).catch(() => setCover(''))
  }, [id, enabled])
  return cover
}

// ---------- Enrollment & content ----------
export function useEnrollment(uid: string | undefined, formationId: string) {
  const [enrolled, setEnrolled] = useState<boolean | null>(null)
  useEffect(() => {
    if (!db || !uid || !formationId) { setEnrolled(false); return }
    return onSnapshot(doc(db, 'enrollments', `${uid}_${formationId}`), s => setEnrolled(s.exists()), () => setEnrolled(false))
  }, [uid, formationId])
  return enrolled
}

export function useLessons(formationId: string, enabled: boolean) {
  const [state, setState] = useState<{ lessons: Lesson[]; loading: boolean; denied: boolean }>({ lessons: [], loading: true, denied: false })
  useEffect(() => {
    if (!db || !formationId || !enabled) return
    return onSnapshot(collection(db, 'formationContent', formationId, 'lessons'),
      snap => setState({ lessons: snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Lesson, 'id'>) })).sort((a, b) => a.order - b.order), loading: false, denied: false }),
      () => setState({ lessons: [], loading: false, denied: true }))
  }, [formationId, enabled])
  return state
}

// YouTube / Vimeo / Google Drive share links -> embeddable player URLs.
export function toEmbedUrl(url: string) {
  try {
    const u = new URL(url.trim())
    const host = u.hostname.replace(/^www\.|^m\./, '')
    if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1)}`
    if (host === 'youtube.com') {
      if (u.pathname.startsWith('/embed/')) return `https://www.youtube-nocookie.com${u.pathname}`
      if (u.pathname.startsWith('/shorts/')) return `https://www.youtube-nocookie.com/embed/${u.pathname.split('/')[2]}`
      const v = u.searchParams.get('v'); if (v) return `https://www.youtube-nocookie.com/embed/${v}`
    }
    if (host === 'vimeo.com') { const idPart = u.pathname.split('/').filter(Boolean)[0]; if (idPart) return `https://player.vimeo.com/video/${idPart}` }
    if (host === 'player.vimeo.com') return u.toString()
    if (host === 'drive.google.com') { const m = u.pathname.match(/\/file\/d\/([^/]+)/); if (m) return `https://drive.google.com/file/d/${m[1]}/preview` }
  } catch { /* not a URL */ }
  return ''
}

// ---------- Paying with the account balance ----------
// One transaction: debit the wallet, create a paid order and the enrollment.
// firestore.rules re-checks everything server-side (price from the formation document,
// exact debit, same user), so a modified client cannot pay less or skip the debit.
export async function payWithWallet(params: { uid: string; email: string; name: string; phone: string; referredBy: string | null; formation: Formation }) {
  if (!db) throw new Error('firebase-not-configured')
  const firestore = db
  const { uid, formation } = params
  const price = effectivePrice(formation)
  if (price === null || price <= 0) throw new Error('no-price')
  const field = formation.currency === 'USD' ? 'usd' : 'htg'
  const orderRef = doc(collection(firestore, 'orders'))
  await runTransaction(firestore, async tx => {
    const walletRef = doc(firestore, 'wallets', uid)
    const enrollRef = doc(firestore, 'enrollments', `${uid}_${formation.id}`)
    const [wallet, enrolled] = [await tx.get(walletRef), await tx.get(enrollRef)]
    if (enrolled.exists()) throw new Error('already-enrolled')
    const balance = Number(wallet.data()?.[field] ?? 0)
    if (!wallet.exists() || balance < price) throw new Error('insufficient-funds')
    tx.set(orderRef, {
      userId: uid, userName: params.name, userPhone: params.phone, userEmail: params.email, referredBy: params.referredBy,
      kind: 'formation', itemId: formation.id, itemName: formation.title, amount: price, currency: formation.currency,
      method: 'Solde du compte', reference: '', status: 'paid', paidWith: 'wallet', createdAt: serverTimestamp(),
    })
    tx.update(walletRef, { [field]: Math.round((balance - price) * 100) / 100, lastOrderId: orderRef.id })
    tx.set(enrollRef, { userId: uid, formationId: formation.id, formationName: formation.title, orderId: orderRef.id, createdAt: serverTimestamp() })
  })
  return orderRef.id
}
