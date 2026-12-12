// Meru top-ups through the server: the fee is computed and checked HERE, never trusted from the browser.
//
//   POST /api/meru/pay       (signed-in customer)  { htg, meruTag, meruName, requestId, version, rate, netUsd }
//        One Firestore transaction: reads the active tariffs and the rate, recomputes the quote, checks the
//        balance, debits the wallet and creates the paid order with every figure stored permanently.
//        If the tariffs or the rate changed since the customer's summary -> 409 + new tariffs, nothing debited.
//        Same requestId twice -> the same order is returned, never a second debit.
//   POST /api/meru/save      (admin)  { mode, config, baseRevision }  stores the 3 modes' settings, active one unchanged
//   POST /api/meru/activate  (admin)  { mode, config, baseRevision }  validates, then ONE transaction writes:
//        meruPricing/active (public: active mode only), meruPricing/config (all modes, admins only),
//        meruPricingHistory/{auto} and an adminLogs entry.
//
// Before the first activation, meruPricing/active does not exist and the historical percentage of
// settings/meru (feePercent) keeps applying: prices do not change until an admin validates a configuration.
import { createHash } from 'node:crypto'
import { MODES, activeParams, legacyActive, quote, validateConfig } from './meru-pricing.js'
import { isVerifiedOrLegacy } from './moncash.js'

const REQ_RE = /^[A-Za-z0-9_-]{8,64}$/
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const round2 = n => Math.round(n * 100) / 100
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)

function readSettings(d) {
  const rate = num(d?.rate), feePercent = num(d?.feePercent), min = num(d?.min), max = num(d?.max)
  if (rate === null || rate <= 0 || feePercent === null || min === null || max === null) return null
  return { rate, feePercent, min, max, enabled: d.enabled === true }
}
// The tariffs in force: meruPricing/active, or the historical percentage before the first activation.
export function activeFrom(activeDoc, settings) {
  const a = activeDoc && activeDoc.exists ? activeDoc.data() : null
  if (a && MODES.includes(a.mode) && a.params && Number.isInteger(a.version)) return { mode: a.mode, params: a.params, version: a.version }
  return settings ? legacyActive(settings.feePercent) : null
}
// Only plain numbers / nulls / known strings are kept from the admin's request.
function cleanConfig(c) {
  const n = v => (typeof v === 'number' ? v : NaN)
  return {
    tiers: Array.isArray(c?.tiers) ? c.tiers.slice(0, 50).map(t => ({ min: n(t?.min), max: t?.max === null ? null : n(t?.max), type: t?.type === 'percent' ? 'percent' : t?.type === 'fixed' ? 'fixed' : '', value: n(t?.value) })) : [],
    percent: { rate: n(c?.percent?.rate) },
    hybrid: { fixed: n(c?.hybrid?.fixed), threshold: n(c?.hybrid?.threshold), rate: n(c?.hybrid?.rate) },
  }
}
const publicPricing = (active, settings) => ({ mode: active.mode, params: active.params, version: active.version, rate: settings.rate })

export function makeMeruHandler({ db, auth, FieldValue }) {
  async function user(req) {
    const token = String(req.headers?.authorization || '').match(/^Bearer (.+)$/)?.[1]
    if (!token) return null
    try { return await auth.verifyIdToken(token) } catch { return null }
  }

  async function pay(u, body) {
    const profileSnap = await db.doc(`users/${u.uid}`).get()
    const profile = profileSnap.exists ? profileSnap.data() : null
    if (!isVerifiedOrLegacy(u, profile)) return [403, { error: 'email-not-verified' }]
    const htg = body.htg
    const meruTag = text(body.meruTag, 100), meruName = text(body.meruName, 100)
    const requestId = typeof body.requestId === 'string' && REQ_RE.test(body.requestId) ? body.requestId : ''
    if (!Number.isInteger(htg) || htg <= 0 || htg > 10_000_000) return [400, { error: 'amount' }]
    if (meruTag.length < 3 || meruName.length < 2 || !requestId) return [400, { error: 'fields' }]
    // Deterministic id: a repeated request (double tap, network retry) finds the same order.
    const orderId = 'meru' + createHash('sha256').update(`${u.uid}:${requestId}`).digest('hex').slice(0, 20)
    const orderRef = db.doc(`orders/${orderId}`), walletRef = db.doc(`wallets/${u.uid}`)
    return db.runTransaction(async tx => {
      const existing = await tx.get(orderRef)
      if (existing.exists) {
        const o = existing.data()
        if (o.userId !== u.uid) return [409, { error: 'conflict' }]
        return [200, { ok: true, orderId, repeated: true, netUsd: o.meruUsd, debitHtg: o.amount }]
      }
      const [settingsSnap, activeSnap, wallet] = [await tx.get(db.doc('settings/meru')), await tx.get(db.doc('meruPricing/active')), await tx.get(walletRef)]
      const settings = readSettings(settingsSnap.exists ? settingsSnap.data() : null)
      const active = activeFrom(activeSnap, settings)
      if (!settings || !active) return [503, { error: 'pricing-unavailable' }]
      if (!settings.enabled) return [409, { error: 'disabled' }]
      // The customer confirmed a summary: same tariffs version, same rate, same net amount, or reconfirm.
      const q = quote(htg, settings.rate, active)
      if (body.version !== active.version || body.rate !== settings.rate || (q.ok && body.netUsd !== q.netUsd)) {
        return [409, { error: 'pricing-changed', pricing: publicPricing(active, settings) }]
      }
      if (htg < settings.min || htg > settings.max || !q.ok) return [400, { error: 'amount', reason: q.ok ? 'limits' : q.reason }]
      const balance = Number(wallet.exists ? wallet.data().htg ?? 0 : 0)
      if (!wallet.exists || !(balance >= htg)) return [402, { error: 'insufficient-funds' }]
      tx.set(orderRef, {
        userId: u.uid, userName: text(profile?.fullName, 100) || meruName, userPhone: text(profile?.phone, 40), userEmail: text(u.email, 200),
        referredBy: typeof profile?.referredBy === 'string' ? profile.referredBy : null,
        kind: 'meru', itemId: 'meru', itemName: 'Recharge Meru', amount: htg, currency: 'HTG',
        method: 'Solde du compte', reference: '', status: 'paid', paidWith: 'wallet', createdAt: FieldValue.serverTimestamp(),
        meruTag, meruName, fulfillment: 'pending',
        // Stored once and never recomputed: later tariff changes do not touch this order.
        meruRate: settings.rate, meruGrossUsd: q.grossUsd, meruFeeUsd: q.feeUsd, meruFeeHtg: q.feeHtg, meruUsd: q.netUsd,
        meruFee: q.grossUsd > 0 ? round2(q.feeUsd / q.grossUsd * 100) : 0, // effective %, as the older orders show
        pricingMode: q.mode, pricingVersion: q.version, pricingRule: q.rule, pricingRuleLabel: q.ruleLabel,
        debitedHtg: htg, requestId, source: 'server',
      })
      tx.update(walletRef, { htg: round2(balance - htg), lastOrderId: orderId, updatedAt: FieldValue.serverTimestamp() })
      return [200, { ok: true, orderId, netUsd: q.netUsd, debitHtg: htg }]
    })
  }

  async function admin(u, action, body) {
    if (!(await db.doc(`admins/${u.uid}`).get()).exists) return [403, { error: 'not-admin' }]
    const mode = body.mode
    if (!MODES.includes(mode)) return [400, { error: 'mode' }]
    const config = cleanConfig(body.config)
    const errors = MODES.flatMap(m => validateConfig(m, config).map(e => `${m}: ${e}`))
    if (errors.length) return [400, { error: 'invalid-config', errors }]
    const activeRef = db.doc('meruPricing/active'), configRef = db.doc('meruPricing/config')
    return db.runTransaction(async tx => {
      const [activeSnap, configSnap, settingsSnap] = [await tx.get(activeRef), await tx.get(configRef), await tx.get(db.doc('settings/meru'))]
      const settings = readSettings(settingsSnap.exists ? settingsSnap.data() : null)
      const current = activeFrom(activeSnap, settings)
      const currentVersion = current ? current.version : 0
      // Two admins editing at once: the second one must reload instead of overwriting silently.
      const base = configSnap.exists ? Number(configSnap.data().revision ?? 0) : 0
      if (body.baseRevision !== base) return [409, { error: 'stale', revision: base, version: currentVersion }]
      const by = { uid: u.uid, email: text(u.email, 200) }
      tx.set(configRef, { ...config, revision: base + 1, updatedAt: FieldValue.serverTimestamp(), updatedBy: by.uid, updatedByEmail: by.email })
      const histRef = db.collection('meruPricingHistory').doc()
      if (action === 'save') {
        tx.set(histRef, { action: 'save', mode: current ? current.mode : null, activeVersion: currentVersion, config, revision: base + 1, at: FieldValue.serverTimestamp(), by: by.uid, byEmail: by.email })
        return [200, { ok: true, revision: base + 1, version: currentVersion }]
      }
      const version = currentVersion + 1
      const params = activeParams(mode, config)
      tx.set(activeRef, { mode, params, version, activatedAt: FieldValue.serverTimestamp(), activatedBy: by.uid })
      tx.set(histRef, { action: 'activate', mode, params, config, version, previous: current ? { mode: current.mode, version: current.version, params: current.params } : null, revision: base + 1, at: FieldValue.serverTimestamp(), by: by.uid, byEmail: by.email })
      tx.set(db.collection('adminLogs').doc(), {
        collection: 'meruPricing', docId: 'active', action: activeSnap.exists ? 'update' : 'create', fields: ['mode', 'params', 'version'],
        before: current ? { mode: current.mode, version: current.version } : null, after: { mode, version },
        actorType: 'user', actorId: by.uid, actorRole: 'admin', userId: '', at: FieldValue.serverTimestamp(),
      })
      return [200, { ok: true, revision: base + 1, version }]
    })
  }

  // Returns [status, body].
  async function handle(req) {
    if (req.method !== 'POST') return [405, { error: 'method' }]
    const action = String(req.path || '').split('/').filter(Boolean).pop()
    if (!['pay', 'save', 'activate'].includes(action)) return [404, { error: 'not-found' }]
    const u = await user(req)
    if (!u) return [401, { error: 'auth' }]
    const body = typeof req.body === 'object' && req.body ? req.body : {}
    return action === 'pay' ? pay(u, body) : admin(u, action, body)
  }
  return { handle }
}
