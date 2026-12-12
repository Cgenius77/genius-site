// MonCash automatic deposits (HTG balance top-up).
//
// Flow:
//   1. POST /api/moncash/create  {amount}         (signed-in user, Firebase ID token)
//      -> moncashPayments/{orderId} = created, MonCash CreatePayment, returns the gateway URL.
//   2. The customer pays on MonCash, then comes back to the Return URL (/moncash/retour?transactionId=…).
//   3. POST /api/moncash/verify  {transactionId | orderId}   (from the return page)
//      and  /api/moncash/alert   (MonCash notification, Alert URL)
//      -> the payment is ALWAYS re-read from the MonCash API (never trusted from the request),
//         then settle(): one Firestore transaction marks the payment paid, credits the wallet and
//         writes an approved deposit (history). A payment already paid is never credited twice.
import { randomBytes } from 'node:crypto'
import { pinLocked } from './pin.js'

export const HOSTS = {
  sandbox: { api: 'https://sandbox.moncashbutton.digicelgroup.com/Api', gateway: 'https://sandbox.moncashbutton.digicelgroup.com/Moncash-middleware' },
  live: { api: 'https://moncashbutton.digicelgroup.com/Api', gateway: 'https://moncashbutton.digicelgroup.com/Moncash-middleware' },
}

export const ORDER_RE = /^mc[0-9a-f]{20}$/
const TX_RE = /^[0-9A-Za-z_-]{3,64}$/
const round2 = n => Math.round(n * 100) / 100
// E-mail code (OTP) went live on 11 Dec. 2026 03:06 UTC: older accounts keep working unverified.
export const OTP_SINCE_MS = Date.parse('2026-12-11T03:06:00Z')
const millis = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : t && t._seconds ? t._seconds * 1000 : NaN)
export const isVerifiedOrLegacy = (user, profile) => user.email_verified === true || millis(profile && profile.createdAt) < OTP_SINCE_MS

// ---------- MonCash REST client (credentials stay on the server) ----------
export function moncashClient({ mode, clientId, secret, fetchImpl = fetch }) {
  const host = HOSTS[mode]
  if (!host) throw new Error('moncash-mode')
  let cached = null
  async function token() {
    if (cached && cached.until > Date.now()) return cached.value
    const r = await fetchImpl(`${host.api}/oauth/token`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${clientId}:${secret}`).toString('base64'), Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'scope=read,write&grant_type=client_credentials',
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.access_token) throw new Error('moncash-auth')
    // The token lives 59 s: keep it a little less.
    cached = { value: j.access_token, until: Date.now() + Math.max(5, (Number(j.expires_in) || 59) - 15) * 1000 }
    return cached.value
  }
  async function call(path, body) {
    const r = await fetchImpl(`${host.api}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${await token()}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { ok: r.ok, status: r.status, data: await r.json().catch(() => ({})) }
  }
  // null = not found / not paid yet; throws on server or network errors (retry later).
  async function retrieve(path, body) {
    const { ok, status, data } = await call(path, body)
    if (ok && data && data.payment) return data.payment
    if (status >= 400 && status < 500) return null
    throw new Error('moncash-retrieve')
  }
  return {
    async createPayment(amount, orderId) {
      const { ok, data } = await call('/v1/CreatePayment', { amount, orderId })
      const t = data && data.payment_token && data.payment_token.token
      if (!ok || !t) throw new Error('moncash-create')
      return `${host.gateway}/Payment/Redirect?token=${encodeURIComponent(t)}`
    },
    byTransaction: transactionId => retrieve('/v1/RetrieveTransactionPayment', { transactionId }),
    byOrder: orderId => retrieve('/v1/RetrieveOrderPayment', { orderId }),
  }
}

// ---------- Crediting (idempotent) ----------
// payment = MonCash "payment" object: { reference, transaction_id, cost, message, payer }.
export async function settle(db, FieldValue, payment) {
  if (!payment || String(payment.message || '').toLowerCase() !== 'successful') return { status: 'pending' }
  const orderId = String(payment.reference || '')
  if (!ORDER_RE.test(orderId)) return { status: 'unknown' }
  const transactionId = String(payment.transaction_id || '').slice(0, 64)
  const cost = Number(payment.cost)
  const payRef = db.doc(`moncashPayments/${orderId}`)
  return db.runTransaction(async tx => {
    const p = await tx.get(payRef)
    if (!p.exists) return { status: 'unknown' }
    const d = p.data()
    if (d.status === 'paid') return { status: 'paid', amount: d.amount, userId: d.userId }
    if (d.status === 'mismatch') return { status: 'mismatch', userId: d.userId }
    // Amount paid must be exactly the amount asked; otherwise nothing is credited (admin checks).
    if (!(Number.isFinite(cost) && Math.abs(cost - d.amount) < 0.001)) {
      tx.update(payRef, { status: 'mismatch', transactionId, cost: Number.isFinite(cost) ? cost : null, checkedAt: FieldValue.serverTimestamp() })
      return { status: 'mismatch', userId: d.userId }
    }
    const walletRef = db.doc(`wallets/${d.userId}`)
    const w = await tx.get(walletRef)
    const wd = w.exists ? w.data() : {}
    tx.set(walletRef, {
      htg: round2(Number(wd.htg || 0) + d.amount), usd: Number(wd.usd || 0),
      updatedAt: FieldValue.serverTimestamp(), updatedBy: 'moncash',
    }, { merge: true })
    tx.update(payRef, { status: 'paid', transactionId, payer: String(payment.payer || '').slice(0, 40), paidAt: FieldValue.serverTimestamp() })
    // Same id as the payment: a second write would fail the whole transaction (create = must not exist).
    tx.create(db.doc(`deposits/${orderId}`), {
      userId: d.userId, userName: d.userName || '', userEmail: d.userEmail || '',
      methodId: 'moncash-auto', methodName: 'MonCash (automatique)', amount: d.amount, currency: 'HTG',
      reference: transactionId, hasProof: false, status: 'approved', auto: true,
      createdAt: FieldValue.serverTimestamp(), reviewedAt: FieldValue.serverTimestamp(), reviewedBy: 'moncash',
    })
    return { status: 'paid', amount: d.amount, userId: d.userId }
  })
}

// ---------- HTTP handler (/api/moncash/create | verify | alert) ----------
export function makeHandler({ db, FieldValue, verifyIdToken, client, mode, now = () => Date.now(), log = console }) {
  const send = (res, code, body) => res.status(code).set('Cache-Control', 'no-store').json(body)

  async function currentUser(req) {
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '')
    if (!m) return null
    try { return await verifyIdToken(m[1]) } catch { return null }
  }

  async function create(req, res, user) {
    const s = (await db.doc('settings/moncash').get()).data() || {}
    if (s.enabled !== true) return send(res, 403, { error: 'disabled' })
    // Same rule as firestore.rules verifiedOrLegacy(): new accounts must have confirmed their e-mail.
    const profile = (await db.doc(`users/${user.uid}`).get()).data() || {}
    if (!isVerifiedOrLegacy(user, profile)) return send(res, 403, { error: 'email-not-verified' })
    // PIN account whose session is locked (quick unlock not done): refused like the database does.
    if (await pinLocked(db, user, now())) return send(res, 423, { error: 'locked' })
    const amount = Number(req.body && req.body.amount)
    const min = Number(s.min) || 50, max = Number(s.max) || 75000
    if (!Number.isInteger(amount) || amount < min || amount > max) return send(res, 400, { error: 'amount', min, max })
    // Anti-abuse: at most 5 unfinished payments started in the last 15 minutes.
    const recent = await db.collection('moncashPayments').where('userId', '==', user.uid).where('status', '==', 'created').get()
    if (recent.docs.filter(x => Number(x.data().createdAtMs) > now() - 15 * 60_000).length >= 5) return send(res, 429, { error: 'too-many' })
    const orderId = 'mc' + randomBytes(10).toString('hex')
    const payRef = db.doc(`moncashPayments/${orderId}`)
    await payRef.create({
      userId: user.uid, userName: String(profile.fullName || user.name || '').slice(0, 100), userEmail: String(user.email || '').slice(0, 200),
      amount, currency: 'HTG', status: 'created', mode, createdAt: FieldValue.serverTimestamp(), createdAtMs: now(),
    })
    try {
      const url = await client.createPayment(amount, orderId)
      return send(res, 200, { url, orderId })
    } catch (e) {
      log.error('moncash create failed', orderId, e && e.message)
      await payRef.update({ status: 'failed' }).catch(() => {})
      return send(res, 502, { error: 'moncash' })
    }
  }

  async function verify(req, res, user) {
    const transactionId = String((req.body && req.body.transactionId) || '')
    const orderId = String((req.body && req.body.orderId) || '')
    let payment = null
    if (transactionId) {
      if (!TX_RE.test(transactionId)) return send(res, 400, { error: 'bad-id' })
      payment = await client.byTransaction(transactionId)
    } else if (ORDER_RE.test(orderId)) {
      const p = await db.doc(`moncashPayments/${orderId}`).get()
      if (!p.exists || p.data().userId !== user.uid) return send(res, 404, { error: 'not-found' })
      if (p.data().status === 'paid') return send(res, 200, { status: 'paid', amount: p.data().amount })
      payment = await client.byOrder(orderId)
    } else return send(res, 400, { error: 'bad-id' })
    const r = await settle(db, FieldValue, payment)
    // Someone else's payment: say nothing about it.
    if (r.userId && r.userId !== user.uid) return send(res, 404, { error: 'not-found' })
    return send(res, 200, { status: r.status, amount: r.amount })
  }

  // MonCash notification. Its content is only used to know WHICH payment to re-check.
  async function alert(req, res) {
    const src = { ...(req.query || {}), ...(typeof req.body === 'object' && req.body ? req.body : {}) }
    const transactionId = String(src.transactionId || src.transaction_id || src.transactionID || '')
    const orderId = String(src.orderId || src.reference || src.order_id || '')
    try {
      let payment = null
      if (TX_RE.test(transactionId)) payment = await client.byTransaction(transactionId)
      if (!payment && ORDER_RE.test(orderId)) payment = await client.byOrder(orderId)
      const r = await settle(db, FieldValue, payment)
      log.info('moncash alert', transactionId || orderId || '-', r.status)
    } catch (e) {
      log.error('moncash alert failed', e && e.message)
      return send(res, 500, { ok: false })
    }
    return send(res, 200, { ok: true })
  }

  return async function handler(req, res) {
    const action = String(req.path || '').replace(/\/+$/, '').split('/').pop()
    try {
      if (action === 'alert') return await alert(req, res)
      if (req.method !== 'POST') return send(res, 405, { error: 'method' })
      if (action !== 'create' && action !== 'verify') return send(res, 404, { error: 'not-found' })
      const user = await currentUser(req)
      if (!user) return send(res, 401, { error: 'auth' })
      return action === 'create' ? await create(req, res, user) : await verify(req, res, user)
    } catch (e) {
      log.error('moncash handler error', action, e && e.message)
      return send(res, 500, { error: 'server' })
    }
  }
}
