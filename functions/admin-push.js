// Push notifications to the admins' phones and computers (standard Web Push with VAPID keys),
// for every request that waits for an admin: deposits, withdrawals, payments to check, recharges
// to deliver, customer reviews, exams to grade and certificate requests.
//
// adminPushSubs/{sha256(endpoint)} = uid, endpoint, keys {p256dh, auth}, device, createdAt, lastOkAt
//   Server-only collection (no rule = closed to every client). Devices are added and removed through
//   /api/adminpush/{subscribe|unsubscribe|test}, which checks the Firebase ID token and admins/{uid}.
// The VAPID private key is a secret (Google Secret Manager); the public key below is public by design.
import { createHash } from 'node:crypto'

export const VAPID_PUBLIC_KEY = 'BHmwLHoeSQLwjcIAbgF0s2gb7GXUM2kwUglKgotCGXfR_AoGTmf3pD9erhKoutTw3RXAqLaopB3v_Om3dZKGGDk'
export const VAPID_SUBJECT = 'https://geniusagency.net'
const COL = 'adminPushSubs'
const MAX_SUBS = 50 // safety limit on devices

const subId = endpoint => createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 40)
const text = (v, n = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)
export function money(amount, currency) {
  const n = Number(amount)
  if (!Number.isFinite(n)) return ''
  return currency === 'USD' ? `${n.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}` : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} HTG`
}
const line = (...parts) => parts.map(p => text(p)).filter(Boolean).join(' · ')

// What a document change means for the admin: a notification, or null (nothing to do).
// Pure function, tested in tests/admin-push/handler.mjs.
export function describe(kind, id, before, after) {
  if (!after) return null
  const created = !before
  switch (kind) {
    case 'deposits':
      if (!created || after.status !== 'pending') return null
      return { title: 'Nouveau dépôt à vérifier', body: line(after.userName, money(after.amount, after.currency), after.methodName), url: '/#depots', tag: `depot-${id}` }
    case 'withdrawals':
      if (!created || after.status !== 'pending') return null
      return { title: 'Demande de retrait', body: line(after.userName, money(after.amount, after.currency), after.methodName), url: '/#retraits', tag: `retrait-${id}` }
    case 'orders': {
      if (created && after.status === 'pending')
        return { title: 'Paiement à vérifier', body: line(after.userName, after.itemName, money(after.amount, after.currency), after.method), url: '/#demandes', tag: `paiement-${id}` }
      const toDeliver = d => d && d.status === 'paid' && d.fulfillment === 'pending'
      if (toDeliver(after) && !toDeliver(before))
        return { title: 'Recharge à effectuer', body: line(after.userName, after.itemName, money(after.amount, after.currency)), url: '/#recharges', tag: `recharge-${id}` }
      return null
    }
    case 'testimonials': {
      if (!after.userId || after.published !== false) return null
      if (!created && before.published === false && before.text === after.text && before.rating === after.rating) return null
      const stars = Number(after.rating) > 0 ? `${Number(after.rating)}/5` : ''
      return { title: 'Nouvel avis client à publier', body: line(after.name, stars, text(after.text, 60)), url: '/#avis', tag: `avis-${id}` }
    }
    case 'examAttempts':
      // preview: an admin trying the exam, nothing to grade.
      if (after.preview || after.status !== 'pending-review' || before?.status === 'pending-review') return null
      return { title: 'Examen à corriger', body: line(after.examTitle) || 'Une copie attend votre correction.', url: '/#academy', tag: `examen-${id}` }
    case 'certificateRequests':
      if (after.status !== 'pending' || before?.status === 'pending') return null
      return { title: 'Demande de certificat', body: line(after.fullName, after.formationTitle) || 'Un étudiant demande son certificat.', url: '/#academy', tag: `certificat-${id}` }
    default:
      return null
  }
}

// send(subscription, payloadString) -> Promise; rejects with { statusCode } like web-push.
export function makeAdminPush({ db, auth, send, FieldValue, now = () => Date.now() }) {
  async function deliver(subs, message) {
    const payload = JSON.stringify(message)
    let sent = 0, removed = 0
    await Promise.all(subs.map(async doc => {
      const s = doc.data()
      try {
        await send({ endpoint: s.endpoint, keys: s.keys }, payload)
        sent++
        await doc.ref.update({ lastOkAt: FieldValue.serverTimestamp() }).catch(() => {})
      } catch (e) {
        // 404/410: the device unsubscribed or the app was removed. Forget it.
        if (e?.statusCode === 404 || e?.statusCode === 410) { removed++; await doc.ref.delete().catch(() => {}) }
        else console.warn('[adminpush] send failed', e?.statusCode ?? '', String(e?.message ?? e).slice(0, 200))
      }
    }))
    return { sent, removed }
  }

  async function onChange(kind, id, before, after) {
    const message = describe(kind, id, before, after)
    if (!message) return { sent: 0, removed: 0, skipped: true }
    const subs = (await db.collection(COL).limit(MAX_SUBS).get()).docs
    if (!subs.length) return { sent: 0, removed: 0 }
    return deliver(subs, message)
  }

  // HTTP: POST /api/adminpush/{subscribe|unsubscribe|test}, Authorization: Bearer <Firebase ID token>
  async function handle(req) {
    if (req.method !== 'POST') return [405, { error: 'method' }]
    const action = String(req.path || '').split('/').filter(Boolean).pop()
    const token = String(req.headers?.authorization || '').match(/^Bearer (.+)$/)?.[1]
    if (!token) return [401, { error: 'auth' }]
    let uid
    try { uid = (await auth.verifyIdToken(token)).uid } catch { return [401, { error: 'auth' }] }
    if (!(await db.doc(`admins/${uid}`).get()).exists) return [403, { error: 'not-admin' }]
    const body = typeof req.body === 'object' && req.body ? req.body : {}
    const sub = body.subscription
    const endpoint = typeof sub?.endpoint === 'string' ? sub.endpoint : ''
    const validEndpoint = endpoint.length <= 1000 && /^https:\/\/[^\s/]+\//.test(endpoint)

    if (action === 'subscribe') {
      const keys = sub?.keys
      if (!validEndpoint || typeof keys?.p256dh !== 'string' || typeof keys?.auth !== 'string' || keys.p256dh.length > 200 || keys.auth.length > 100) return [400, { error: 'subscription' }]
      const ref = db.doc(`${COL}/${subId(endpoint)}`)
      const cur = await ref.get()
      if (!cur.exists && (await db.collection(COL).limit(MAX_SUBS).get()).size >= MAX_SUBS) return [409, { error: 'too-many-devices' }]
      await ref.set({ uid, endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth }, device: text(body.device, 120), createdAt: cur.exists ? cur.get('createdAt') : FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
      return [200, { ok: true }]
    }
    if (action === 'unsubscribe') {
      if (!validEndpoint) return [400, { error: 'subscription' }]
      await db.doc(`${COL}/${subId(endpoint)}`).delete()
      return [200, { ok: true }]
    }
    if (action === 'test') {
      if (!validEndpoint) return [400, { error: 'subscription' }]
      const doc = await db.doc(`${COL}/${subId(endpoint)}`).get()
      if (!doc.exists) return [404, { error: 'not-subscribed' }]
      const r = await deliver([doc], { title: 'Notifications activées', body: 'Vous serez prévenu ici à chaque nouvelle demande.', url: '/#tableau-de-bord', tag: `test-${now()}` })
      return [200, { ok: r.sent === 1 }]
    }
    return [404, { error: 'action' }]
  }

  return { onChange, handle }
}
