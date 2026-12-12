// Recharges through the server (Meru and every other recharge service: Wise, USDT…): the fee is computed and
// checked HERE with the service's own tariffs (functions/pricing.js), never trusted from the browser.
//
//   POST /api/meru/pay       (customer)  { htg, meruTag, meruName, requestId, version, rate, netUsd }        Meru
//   POST /api/recharge/pay   (customer)  { serviceId, htg, account, accountName, requestId, version, rate, net }
//        One Firestore transaction: reads the service's active tariffs and rate, recomputes the quote, checks the
//        balance, debits the wallet and creates the paid order with every figure stored permanently.
//        If the tariffs or the rate changed since the customer's summary -> 409 + new tariffs, nothing debited.
//        Same requestId twice -> the same order is returned, never a second debit.
//   POST /api/recharge/save|activate  (admin)  { serviceId, mode, config, baseRevision }   (also /api/meru/save|activate)
//        save = stores the 3 modes' settings of THIS service only; activate = validates, then ONE transaction
//        writes the public active tariffs, the configuration, a history entry and an adminLogs entry.
//
// Where each service keeps its tariffs (Meru keeps the documents it already had):
//   meru      settings/meru      meruPricing/active      meruPricing/config                    meruPricingHistory/{auto}
//   {id}      recharges/{id}     rechargePricing/{id}    rechargePricing/{id}/private/config   rechargePricing/{id}/history/{auto}
// Before a service's first activation, its historical percentage (feePercent) keeps applying: prices do not change
// until an admin validates a configuration for that service.
import { createHash } from 'node:crypto'
import { MODES, SERVICE_RE, activeParams, legacyActive, quote, validateConfig } from './pricing.js'
import { isVerifiedOrLegacy } from './moncash.js'
import { pinLocked } from './pin.js'

const REQ_RE = /^[A-Za-z0-9_-]{8,64}$/
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const round2 = n => Math.round(n * 100) / 100
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function servicePaths(id) {
  if (id === 'meru') return { settings: 'settings/meru', active: 'meruPricing/active', config: 'meruPricing/config', history: 'meruPricingHistory' }
  return { settings: `recharges/${id}`, active: `rechargePricing/${id}`, config: `rechargePricing/${id}/private/config`, history: `rechargePricing/${id}/history` }
}
function readSettings(d, id) {
  const rate = num(d?.rate), feePercent = num(d?.feePercent), min = num(d?.min), max = num(d?.max)
  if (rate === null || rate <= 0 || feePercent === null || min === null || max === null) return null
  return { rate, feePercent, min, max, enabled: d.enabled === true, name: id === 'meru' ? 'Meru' : text(d.name, 80), unit: id === 'meru' ? 'USD' : text(d.unit, 10) || 'USD' }
}
// The tariffs in force for a service, or its historical percentage before the first activation.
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

export function makeRechargeHandler({ db, auth, FieldValue }) {
  async function user(req) {
    const token = String(req.headers?.authorization || '').match(/^Bearer (.+)$/)?.[1]
    if (!token) return null
    try { return await auth.verifyIdToken(token) } catch { return null }
  }

  async function pay(u, body, id) {
    const profileSnap = await db.doc(`users/${u.uid}`).get()
    const profile = profileSnap.exists ? profileSnap.data() : null
    if (!isVerifiedOrLegacy(u, profile)) return [403, { error: 'email-not-verified' }]
    if (await pinLocked(db, u)) return [423, { error: 'locked' }]
    const htg = body.htg
    const meru = id === 'meru'
    const account = text(meru ? body.meruTag : body.account, meru ? 100 : 120), accountName = text(meru ? body.meruName : body.accountName, 100)
    const expectedNet = meru ? body.netUsd : body.net
    const requestId = typeof body.requestId === 'string' && REQ_RE.test(body.requestId) ? body.requestId : ''
    if (!Number.isInteger(htg) || htg <= 0 || htg > 10_000_000) return [400, { error: 'amount' }]
    if (account.length < 3 || accountName.length < 2 || !requestId) return [400, { error: 'fields' }]
    // Deterministic id: a repeated request (double tap, network retry) finds the same order.
    const orderId = meru ? 'meru' + createHash('sha256').update(`${u.uid}:${requestId}`).digest('hex').slice(0, 20)
      : 'rc' + createHash('sha256').update(`${u.uid}:${id}:${requestId}`).digest('hex').slice(0, 20)
    const paths = servicePaths(id)
    const orderRef = db.doc(`orders/${orderId}`), walletRef = db.doc(`wallets/${u.uid}`)
    return db.runTransaction(async tx => {
      const existing = await tx.get(orderRef)
      if (existing.exists) {
        const o = existing.data()
        if (o.userId !== u.uid) return [409, { error: 'conflict' }]
        return [200, { ok: true, orderId, repeated: true, net: meru ? o.meruUsd : o.rechargeOut, netUsd: meru ? o.meruUsd : undefined, debitHtg: o.amount }]
      }
      const [settingsSnap, activeSnap, wallet] = [await tx.get(db.doc(paths.settings)), await tx.get(db.doc(paths.active)), await tx.get(walletRef)]
      const settings = readSettings(settingsSnap.exists ? settingsSnap.data() : null, id)
      const active = activeFrom(activeSnap, settings)
      if (!settings || !active) return [503, { error: 'pricing-unavailable' }]
      if (!settings.enabled) return [409, { error: 'disabled' }]
      // The customer confirmed a summary: same tariffs version, same rate, same net amount, or reconfirm.
      const q = quote(htg, settings.rate, active, settings.unit)
      if (body.version !== active.version || body.rate !== settings.rate || (q.ok && expectedNet !== q.netUsd)) {
        return [409, { error: 'pricing-changed', pricing: publicPricing(active, settings) }]
      }
      if (htg < settings.min || htg > settings.max || !q.ok) return [400, { error: 'amount', reason: q.ok ? 'limits' : q.reason }]
      const balance = Number(wallet.exists ? wallet.data().htg ?? 0 : 0)
      if (!wallet.exists || !(balance >= htg)) return [402, { error: 'insufficient-funds' }]
      const effective = q.grossUsd > 0 ? round2(q.feeUsd / q.grossUsd * 100) : 0 // effective %, as the older orders show
      const pricing = { pricingMode: q.mode, pricingVersion: q.version, pricingRule: q.rule, pricingRuleLabel: q.ruleLabel, debitedHtg: htg, requestId, source: 'server' }
      // Stored once and never recomputed: later tariff changes do not touch this order.
      const item = meru ? {
        kind: 'meru', itemId: 'meru', itemName: 'Recharge Meru', meruTag: account, meruName: accountName,
        meruRate: settings.rate, meruGrossUsd: q.grossUsd, meruFeeUsd: q.feeUsd, meruFeeHtg: q.feeHtg, meruUsd: q.netUsd, meruFee: effective,
      } : {
        kind: 'recharge', itemId: id, itemName: settings.name, rechargeAccount: account, rechargeName: accountName,
        rechargeRate: settings.rate, rechargeUnit: settings.unit, rechargeGross: q.grossUsd, rechargeFeeAmount: q.feeUsd, rechargeFeeHtg: q.feeHtg, rechargeOut: q.netUsd, rechargeFee: effective,
      }
      tx.set(orderRef, {
        userId: u.uid, userName: text(profile?.fullName, 100) || accountName, userPhone: text(profile?.phone, 40), userEmail: text(u.email, 200),
        referredBy: typeof profile?.referredBy === 'string' ? profile.referredBy : null,
        amount: htg, currency: 'HTG', method: 'Solde du compte', reference: '', status: 'paid', paidWith: 'wallet', createdAt: FieldValue.serverTimestamp(),
        fulfillment: 'pending', ...item, ...pricing,
      })
      tx.update(walletRef, { htg: round2(balance - htg), lastOrderId: orderId, updatedAt: FieldValue.serverTimestamp() })
      return [200, { ok: true, orderId, net: q.netUsd, netUsd: meru ? q.netUsd : undefined, debitHtg: htg }]
    })
  }

  async function admin(u, action, body, id) {
    if (!(await db.doc(`admins/${u.uid}`).get()).exists) return [403, { error: 'not-admin' }]
    const mode = body.mode
    if (!MODES.includes(mode)) return [400, { error: 'mode' }]
    const paths = servicePaths(id)
    const config = cleanConfig(body.config)
    const activeRef = db.doc(paths.active), configRef = db.doc(paths.config)
    return db.runTransaction(async tx => {
      const [activeSnap, configSnap, settingsSnap] = [await tx.get(activeRef), await tx.get(configRef), await tx.get(db.doc(paths.settings))]
      const settings = readSettings(settingsSnap.exists ? settingsSnap.data() : null, id)
      // The service must exist (a recharge created in the admin, with its rate and limits).
      if (!settings) return [404, { error: 'unknown-service' }]
      const errors = MODES.flatMap(m => validateConfig(m, config, settings.unit).map(e => `${m}: ${e}`))
      if (errors.length) return [400, { error: 'invalid-config', errors }]
      const current = activeFrom(activeSnap, settings)
      const currentVersion = current ? current.version : 0
      // Two admins editing at once: the second one must reload instead of overwriting silently.
      const base = configSnap.exists ? Number(configSnap.data().revision ?? 0) : 0
      if (body.baseRevision !== base) return [409, { error: 'stale', revision: base, version: currentVersion }]
      const by = { uid: u.uid, email: text(u.email, 200) }
      tx.set(configRef, { ...config, revision: base + 1, updatedAt: FieldValue.serverTimestamp(), updatedBy: by.uid, updatedByEmail: by.email })
      const histRef = db.collection(paths.history).doc()
      if (action === 'save') {
        tx.set(histRef, { serviceId: id, action: 'save', mode: current ? current.mode : null, activeVersion: currentVersion, config, revision: base + 1, at: FieldValue.serverTimestamp(), by: by.uid, byEmail: by.email })
        return [200, { ok: true, revision: base + 1, version: currentVersion }]
      }
      const version = currentVersion + 1
      const params = activeParams(mode, config)
      tx.set(activeRef, { mode, params, version, activatedAt: FieldValue.serverTimestamp(), activatedBy: by.uid })
      tx.set(histRef, { serviceId: id, action: 'activate', mode, params, config, version, previous: current ? { mode: current.mode, version: current.version, params: current.params } : null, revision: base + 1, at: FieldValue.serverTimestamp(), by: by.uid, byEmail: by.email })
      tx.set(db.collection('adminLogs').doc(), {
        collection: id === 'meru' ? 'meruPricing' : 'rechargePricing', docId: id === 'meru' ? 'active' : id, action: activeSnap.exists ? 'update' : 'create', fields: ['mode', 'params', 'version'],
        before: current ? { mode: current.mode, version: current.version } : null, after: { mode, version },
        actorType: 'user', actorId: by.uid, actorRole: 'admin', userId: '', at: FieldValue.serverTimestamp(),
      })
      return [200, { ok: true, revision: base + 1, version }]
    })
  }

  // Returns [status, body].
  async function handle(req) {
    if (req.method !== 'POST') return [405, { error: 'method' }]
    const parts = String(req.path || '').split('/').filter(Boolean)
    const action = parts.pop(), group = parts.pop()
    if (!['pay', 'save', 'activate'].includes(action) || !['meru', 'recharge'].includes(group)) return [404, { error: 'not-found' }]
    const u = await user(req)
    if (!u) return [401, { error: 'auth' }]
    const body = typeof req.body === 'object' && req.body ? req.body : {}
    const id = group === 'meru' ? 'meru' : String(body.serviceId ?? '')
    if (!SERVICE_RE.test(id)) return [400, { error: 'service' }]
    // Meru is paid through /api/meru/pay only (its own fields); its tariffs can be managed from either path.
    if (action === 'pay' && group === 'recharge' && id === 'meru') return [400, { error: 'service' }]
    return action === 'pay' ? pay(u, body, id) : admin(u, action, body, id)
  }
  return { handle }
}

// Former name, kept for existing imports.
export const makeMeruHandler = makeRechargeHandler
