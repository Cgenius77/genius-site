// Offline test of the Meru tariffs (functions/pricing.js) and of the payment / activation server
// (functions/meru.js): in-memory Firestore, fake tokens. No network, no real money, no real data.
// Run: node tests/meru-pricing/handler.mjs
import { DEFAULT_CONFIG, activeParams, legacyActive, minHtgFor, quote, startingConfig, tariffLines, validateConfig } from '../../functions/pricing.js'
import { makeMeruHandler } from '../../functions/meru.js'

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra) } }
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))

// ---------- 1. Pure calculations ----------
const TIERS = { mode: 'tiers', params: activeParams('tiers', DEFAULT_CONFIG), version: 1 }
const HYBRID = { mode: 'hybrid', params: activeParams('hybrid', DEFAULT_CONFIG), version: 2 }
const PCT6 = { mode: 'percent', params: { rate: 6 }, version: 3 }
// Rate 100 and HTG = USD × 100: the converted amount is exactly the USD amount of the spec.
const at = (usd, active) => quote(Math.round(usd * 100), 100, active)
for (const [usd, fee] of [[5, 1], [9.99, 1], [10, 1.5], [19.99, 1.5], [20, 2], [30, 2], [30.01, 3], [40, 3], [50, 3], [50.01, 3], [100, 6], [200, 12], [500, 30]]) {
  const q = at(usd, TIERS)
  eq(`tranches ${usd} USD -> ${fee}`, [q.ok, q.feeUsd, q.netUsd], [true, fee, Math.round((usd - fee) * 100) / 100])
}
eq('tranches 4.99 USD refusé (sous le minimum)', at(4.99, TIERS).reason, 'below-min')
eq('tranches : règle utilisée 30.01', at(30.01, TIERS).ruleLabel, 'De 30,01 à 50 USD : 3 USD')
// Real rate (144): 1439 HTG = 9.99 USD, 1440 = 10.00 USD.
eq('taux 144 : 1439 HTG = 9,99 USD, frais 1', [quote(1439, 144, TIERS).grossUsd, quote(1439, 144, TIERS).feeUsd], [9.99, 1])
eq('taux 144 : 1440 HTG = 10 USD, frais 1,50', [quote(1440, 144, TIERS).grossUsd, quote(1440, 144, TIERS).feeUsd], [10, 1.5])
eq('frais HTG = frais USD × taux', quote(1440, 144, TIERS).feeHtg, 216)
eq('minimum HTG pour 5 USD au taux 144', minHtgFor(144, TIERS), 720)
ok('720 HTG accepté, 719 refusé', quote(720, 144, TIERS).ok && !quote(719, 144, TIERS).ok)

for (const [usd, fee] of [[5, 1], [19.99, 1], [20, 1.2], [100, 6]]) eq(`hybride ${usd} USD -> ${fee}`, at(usd, HYBRID).feeUsd, fee)
for (const [usd, fee] of [[10, 0.6], [100, 6], [33.33, 2]]) eq(`pourcentage 6 % ${usd} USD -> ${fee}`, at(usd, PCT6).feeUsd, fee)

// Percentage mode = the historical formula, to the cent, for many amounts and rates.
let mism = 0
for (let htg = 500; htg <= 150000; htg += 7) for (const [rate, fee] of [[144, 7], [145, 6], [144.5, 6.5], [132.25, 7]]) {
  const q = quote(htg, rate, legacyActive(fee))
  if (q.netUsd !== Math.round(htg / rate * (100 - fee)) / 100) mism++
}
eq('pourcentage = ancienne formule (85 000 cas)', mism, 0)
let neg = 0
for (let htg = 720; htg <= 150000; htg += 13) for (const a of [TIERS, HYBRID, PCT6]) { const q = quote(htg, 144, a); if (!q.ok || q.feeUsd < 0 || q.netUsd <= 0 || Math.abs(q.grossUsd - q.feeUsd - q.netUsd) > 1e-9) neg++ }
eq('jamais de frais négatifs, net > 0, brut = frais + net', neg, 0)
ok('montant non entier refusé', !quote(1000.5, 144, TIERS).ok && !quote(-5, 144, TIERS).ok && !quote(0, 144, TIERS).ok)

// Validation
const bad = tiers => validateConfig('tiers', { ...DEFAULT_CONFIG, tiers })
eq('config par défaut valide (3 modes)', ['tiers', 'percent', 'hybrid'].flatMap(m => validateConfig(m, DEFAULT_CONFIG)), [])
ok('chevauchement refusé', bad([{ min: 5, max: 10, type: 'fixed', value: 1 }, { min: 10, max: null, type: 'percent', value: 6 }]).some(e => e.includes('chevauchent')))
ok('trou refusé', bad([{ min: 5, max: 10, type: 'fixed', value: 1 }, { min: 10.5, max: null, type: 'percent', value: 6 }]).some(e => e.includes('non couvert')))
ok('« sans limite » seulement en dernier', bad([{ min: 5, max: null, type: 'fixed', value: 1 }, { min: 10, max: null, type: 'percent', value: 6 }]).length > 0)
ok('frais fixes ≥ minimum refusés', bad([{ min: 5, max: null, type: 'fixed', value: 5 }]).length > 0)
ok('pourcentage > 50 refusé', bad([{ min: 5, max: null, type: 'percent', value: 60 }]).length > 0)
ok('frais négatifs refusés', bad([{ min: 5, max: null, type: 'fixed', value: -1 }]).length > 0)
ok('max < min refusé', bad([{ min: 10, max: 5, type: 'fixed', value: 1 }]).length > 0)
ok('3 décimales refusées', bad([{ min: 5.001, max: null, type: 'fixed', value: 1 }]).length > 0)
ok('aucune tranche refusé', bad([]).length > 0)
ok('hybride : frais ≥ seuil refusé', validateConfig('hybrid', { ...DEFAULT_CONFIG, hybrid: { fixed: 20, threshold: 20, rate: 6 } }).length > 0)
ok('pourcentage NaN refusé', validateConfig('percent', { ...DEFAULT_CONFIG, percent: { rate: NaN } }).length > 0)
eq('liste client (tranches)', tariffLines(TIERS)[4], 'À partir de 50,01 USD : 6 %')

// ---------- 2. Server: in-memory Firestore ----------
const store = new Map()
const TS = { __ts: true }
let autoId = 0
const FieldValue = { serverTimestamp: () => TS }
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v) })
const ref = path => ({ path, get: async () => snap(path, store.get(path)) })
const db = {
  doc: ref,
  collection: name => ({ doc: id => ref(`${name}/${id ?? `auto${++autoId}`}`) }),
  runTransaction: async fn => {
    const writes = []
    const tx = {
      get: async r => { if (writes.length) throw new Error('read-after-write'); return snap(r.path, store.get(r.path)) },
      set: (r, d) => writes.push(() => store.set(r.path, clone(d))),
      update: (r, d) => writes.push(() => { if (!store.has(r.path)) throw new Error('not-found'); store.set(r.path, { ...store.get(r.path), ...clone(d) }) }),
    }
    const out = await fn(tx)
    for (const w of writes) w()
    return out
  },
}
const tokens = { alice: { uid: 'alice', email: 'a@example.com', email_verified: true }, bob: { uid: 'bob', email: 'b@example.com', email_verified: true },
  newbie: { uid: 'newbie', email: 'n@example.com', email_verified: false }, boss: { uid: 'boss', email: 'admin@example.com', email_verified: true } }
const auth = { verifyIdToken: async t => { if (!tokens[t]) throw new Error('bad'); return tokens[t] } }
const { handle } = makeMeruHandler({ db, auth, FieldValue })
const call = (action, token, body = {}, method = 'POST') => handle({ method, path: `/api/meru/${action}`, headers: token ? { authorization: `Bearer ${token}` } : {}, body })

store.set('settings/meru', { rate: 144, feePercent: 7, min: 500, max: 150000, enabled: true })
store.set('users/alice', { fullName: 'Alice Test', phone: '+509', referredBy: null, createdAt: { _seconds: 1 } })
store.set('users/newbie', { fullName: 'New', createdAt: { _seconds: 2_000_000_000 } })
store.set('wallets/alice', { htg: 10000, usd: 0 })
store.set('wallets/bob', { htg: 100, usd: 0 })
store.set('admins/boss', { role: 'admin' })
const meruOrders = () => [...store.keys()].filter(k => k.startsWith('orders/'))

// Before any activation: the historical 7 % applies (version 0).
const legacyQ = quote(3000, 144, legacyActive(7))
const payBody = (extra = {}) => ({ htg: 3000, meruTag: '$alice', meruName: 'Alice Test', requestId: 'req-000001', version: 0, rate: 144, netUsd: legacyQ.netUsd, ...extra })
eq('sans jeton : 401', (await call('pay', null, payBody()))[0], 401)
eq('GET refusé', (await call('pay', 'alice', payBody(), 'GET'))[0], 405)
eq('nouveau compte non vérifié : 403', (await call('pay', 'newbie', payBody()))[0], 403)
let r = await call('pay', 'alice', payBody())
eq('paiement ancien système (7 %) accepté', r[0], 200)
const o1 = store.get(`orders/${r[1].orderId}`)
eq('commande : net = ancienne formule', o1.meruUsd, Math.round(3000 / 144 * 93) / 100)
eq('commande : champs enregistrés', [o1.amount, o1.meruRate, o1.pricingMode, o1.pricingVersion, o1.debitedHtg, o1.kind, o1.status, o1.fulfillment], [3000, 144, 'percent', 0, 3000, 'meru', 'paid', 'pending'])
ok('commande : frais USD + HTG + brut', o1.meruFeeUsd === legacyQ.feeUsd && o1.meruFeeHtg === legacyQ.feeHtg && o1.meruGrossUsd === legacyQ.grossUsd)
eq('solde débité une fois', store.get('wallets/alice').htg, 7000)
r = await call('pay', 'alice', payBody())
eq('même requestId : même commande, pas de 2e débit', [r[0], r[1].repeated, store.get('wallets/alice').htg, meruOrders().length], [200, true, 7000, 1])
eq('solde insuffisant : 402', (await call('pay', 'bob', payBody({ requestId: 'req-bob-01' })))[0], 402)
eq('solde de bob inchangé', store.get('wallets/bob').htg, 100)
eq('montant décimal refusé', (await call('pay', 'alice', payBody({ htg: 3000.5, requestId: 'req-000002' })))[0], 400)
eq('montant sous le minimum refusé', (await call('pay', 'alice', payBody({ htg: 400, requestId: 'req-000003', netUsd: quote(400, 144, legacyActive(7)).netUsd })))[0], 400)
eq('net gonflé par le navigateur : 409', (await call('pay', 'alice', payBody({ requestId: 'req-000004', netUsd: 999 })))[0], 409)
eq('taux du navigateur différent : 409', (await call('pay', 'alice', payBody({ requestId: 'req-000005', rate: 100 })))[0], 409)

// Admin actions
const cfg = clone(DEFAULT_CONFIG)
eq('client : activation refusée (403)', (await call('activate', 'alice', { mode: 'tiers', config: cfg, baseRevision: 0 }))[0], 403)
eq('config invalide refusée (400)', (await call('activate', 'boss', { mode: 'tiers', config: { ...cfg, tiers: [{ min: 5, max: 10, type: 'fixed', value: 1 }, { min: 12, max: null, type: 'percent', value: 6 }] }, baseRevision: 0 }))[0], 400)
eq('aucune écriture après refus', [store.has('meruPricing/active'), store.has('meruPricing/config')], [false, false])
r = await call('save', 'boss', { mode: 'tiers', config: cfg, baseRevision: 0 })
eq('enregistrer sans activer', [r[0], store.has('meruPricing/active'), store.get('meruPricing/config').revision], [200, false, 1])
eq('révision périmée refusée (409)', (await call('activate', 'boss', { mode: 'tiers', config: cfg, baseRevision: 0 }))[0], 409)
r = await call('activate', 'boss', { mode: 'tiers', config: cfg, baseRevision: 1 })
eq('activation tranches', [r[0], r[1].version, store.get('meruPricing/active').mode], [200, 1, 'tiers'])
ok('active ne contient que le mode actif', JSON.stringify(Object.keys(store.get('meruPricing/active').params)) === '["tiers"]')
ok('historique + journal admin écrits', [...store.keys()].some(k => k.startsWith('meruPricingHistory/') && store.get(k).action === 'activate') && [...store.keys()].some(k => k.startsWith('adminLogs/') && store.get(k).collection === 'meruPricing'))

// Tariffs changed while the customer's summary was open (version 0 -> 1): nothing debited.
const before = store.get('wallets/alice').htg
r = await call('pay', 'alice', payBody({ requestId: 'req-000006' }))
eq('tarifs changés : 409 + nouveaux tarifs, aucun débit', [r[0], r[1].error, r[1].pricing?.version, store.get('wallets/alice').htg], [409, 'pricing-changed', 1, before])
const tq = quote(3000, 144, { mode: 'tiers', params: activeParams('tiers', cfg), version: 1 })
r = await call('pay', 'alice', payBody({ requestId: 'req-000006', version: 1, netUsd: tq.netUsd }))
const o2 = store.get(`orders/${r[1].orderId}`)
eq('reconfirmé : payé avec les tranches', [r[0], o2.pricingMode, o2.pricingVersion, o2.meruFeeUsd, o2.meruUsd], [200, 'tiers', 1, 2, 18.83])
eq('montant sous 5 USD refusé en tranches', (await call('pay', 'alice', payBody({ htg: 600, requestId: 'req-000007', version: 1, netUsd: 0 })))[0], 400)

// Switch to hybrid: old orders unchanged.
const snapshotO1 = JSON.stringify(store.get(`orders/${o1 ? meruOrders()[0].split('/')[1] : ''}`))
r = await call('activate', 'boss', { mode: 'hybrid', config: cfg, baseRevision: 2 })
eq('changement de mode : hybride v2', [r[0], r[1].version], [200, 2])
eq('anciennes commandes intactes', JSON.stringify(store.get(meruOrders()[0])), snapshotO1)
eq('commande tranches intacte', store.get(`orders/${o2 ? meruOrders()[1].split('/')[1] : ''}`).pricingMode, 'tiers')
store.set('settings/meru', { ...store.get('settings/meru'), enabled: false })
eq('service en pause : 409', (await call('pay', 'alice', payBody({ requestId: 'req-000008', version: 2 })))[0], 409)
store.delete('settings/meru')
eq('réglages indisponibles : paiement bloqué (503)', (await call('pay', 'alice', payBody({ requestId: 'req-000009', version: 2 })))[0], 503)

// ---------- 3. Other recharge services: same engine, independent configurations ----------
store.set('settings/meru', { rate: 144, feePercent: 7, min: 500, max: 150000, enabled: true })
store.set('recharges/wise', { name: 'Wise', unit: 'USD', rate: 140, feePercent: 6, min: 500, max: 150000, enabled: true })
store.set('recharges/usdt', { name: 'USDT', unit: 'USDT', rate: 135, feePercent: 5, min: 500, max: 150000, enabled: true })
store.set('wallets/alice', { htg: 20000, usd: 0 })
const rc = (action, token, body = {}) => handle({ method: 'POST', path: `/api/recharge/${action}`, headers: token ? { authorization: `Bearer ${token}` } : {}, body })
const meruActiveBefore = JSON.stringify(store.get('meruPricing/active'))
const meruConfigBefore = JSON.stringify(store.get('meruPricing/config'))
const wiseLegacy = quote(3000, 140, legacyActive(6), 'USD')
const wBody = (extra = {}) => ({ serviceId: 'wise', htg: 3000, account: 'alice@example.com', accountName: 'Alice Test', requestId: 'wise-req-01', version: 0, rate: 140, net: wiseLegacy.netUsd, ...extra })
eq('recharge : sans jeton 401', (await rc('pay', null, wBody()))[0], 401)
eq('recharge : service inconnu (paiement) 503', (await rc('pay', 'alice', wBody({ serviceId: 'ghost' })))[0], 503)
eq('recharge : identifiant invalide 400', (await rc('pay', 'alice', wBody({ serviceId: '../meru' })))[0], 400)
eq('recharge : Meru refusé par ce chemin', (await rc('pay', 'alice', wBody({ serviceId: 'meru' })))[0], 400)
r = await rc('pay', 'alice', wBody())
const w1 = store.get(`orders/${r[1].orderId}`)
eq('Wise avant activation : son propre % (6), pas celui de Meru', [r[0], w1?.rechargeOut, w1?.pricingMode, w1?.pricingVersion], [200, Math.round(3000 / 140 * 94) / 100, 'percent', 0])
eq('commande Wise : champs', [w1.kind, w1.itemId, w1.itemName, w1.rechargeUnit, w1.rechargeRate, Math.round(w1.rechargeFee), w1.debitedHtg, w1.status, w1.source], ['recharge', 'wise', 'Wise', 'USD', 140, 6, 3000, 'paid', 'server'])
ok('commande Wise : frais en USD + HTG', w1.rechargeFeeAmount === wiseLegacy.feeUsd && w1.rechargeFeeHtg === wiseLegacy.feeHtg && w1.rechargeGross === wiseLegacy.grossUsd)
eq('Wise : débit une seule fois', [store.get('wallets/alice').htg, (await rc('pay', 'alice', wBody()))[1].repeated, store.get('wallets/alice').htg], [17000, true, 17000])
eq('Wise : net du navigateur gonflé 409', (await rc('pay', 'alice', wBody({ requestId: 'wise-req-02', net: 99 })))[0], 409)
eq('même requestId sur 2 services : 2 commandes distinctes', (await rc('pay', 'alice', { ...wBody({ serviceId: 'usdt', rate: 135, net: quote(3000, 135, legacyActive(5), 'USDT').netUsd }) }))[0], 200)

// Admin: per-service configuration, units in messages, unknown service.
eq('recharge admin : client refusé 403', (await rc('activate', 'alice', { serviceId: 'wise', mode: 'percent', config: startingConfig(6), baseRevision: 0 }))[0], 403)
eq('recharge admin : service inconnu 404', (await rc('activate', 'boss', { serviceId: 'ghost', mode: 'percent', config: startingConfig(6), baseRevision: 0 }))[0], 404)
const badU = await rc('save', 'boss', { serviceId: 'usdt', mode: 'tiers', config: { ...startingConfig(5), tiers: [{ min: 5, max: 10, type: 'fixed', value: 1 }, { min: 12, max: null, type: 'percent', value: 5 }] }, baseRevision: 0 })
ok('erreurs dans l’unité du service (USDT)', badU[0] === 400 && badU[1].errors.some(e => e.includes('USDT')), JSON.stringify(badU[1]))
eq('startingConfig garde le % actuel du service', [startingConfig(6).percent.rate, startingConfig(6).tiers[0].value, startingConfig(6).hybrid.rate], [6, 6, 6])
const wiseHybrid = { ...startingConfig(6), hybrid: { fixed: 1.5, threshold: 25, rate: 4 } }
r = await rc('activate', 'boss', { serviceId: 'wise', mode: 'hybrid', config: wiseHybrid, baseRevision: 0 })
eq('Wise : hybride activé v1', [r[0], r[1].version, store.get('rechargePricing/wise').mode], [200, 1, 'hybrid'])
ok('Wise : config et historique sous son id', store.get('rechargePricing/wise/private/config')?.revision === 1 && [...store.keys()].some(k => k.startsWith('rechargePricing/wise/history/') && store.get(k).serviceId === 'wise'))
ok('journal admin : rechargePricing/wise', [...store.keys()].some(k => k.startsWith('adminLogs/') && store.get(k).collection === 'rechargePricing' && store.get(k).docId === 'wise'))
eq('Meru inchangé par Wise (actif + config)', [JSON.stringify(store.get('meruPricing/active')), JSON.stringify(store.get('meruPricing/config'))], [meruActiveBefore, meruConfigBefore])
eq('USDT inchangé par Wise', [store.has('rechargePricing/usdt'), store.has('rechargePricing/usdt/private/config')], [false, false])
eq('révision périmée par service (Wise) 409', (await rc('save', 'boss', { serviceId: 'wise', mode: 'hybrid', config: wiseHybrid, baseRevision: 0 }))[0], 409)
eq('USDT a sa propre révision (0)', (await rc('save', 'boss', { serviceId: 'usdt', mode: 'percent', config: startingConfig(5), baseRevision: 0 }))[0], 200)
eq('USDT : enregistrer sans activer = toujours son ancien %', store.has('rechargePricing/usdt'), false)
const w1Snap = JSON.stringify(w1)
r = await rc('pay', 'alice', wBody({ requestId: 'wise-req-03' }))
eq('Wise : tarifs changés 409 (v0 → v1)', [r[0], r[1].error, r[1].pricing?.version], [409, 'pricing-changed', 1])
const hq = quote(3000, 140, { mode: 'hybrid', params: activeParams('hybrid', wiseHybrid), version: 1 }, 'USD')
r = await rc('pay', 'alice', wBody({ requestId: 'wise-req-03', version: 1, net: hq.netUsd }))
const w2 = store.get(`orders/${r[1].orderId}`)
eq('Wise hybride : 4 % au-dessus de 25 USD', [r[0], w2.pricingMode, w2.rechargeFeeAmount, w2.rechargeOut], [200, 'hybrid', hq.feeUsd, hq.netUsd])
ok('Wise hybride : libellé de règle', typeof w2.pricingRuleLabel === 'string' && w2.pricingRuleLabel.length > 0)
eq('ancienne commande Wise intacte', JSON.stringify(store.get(`orders/${Object.keys(Object.fromEntries(store)).find(k => k.startsWith('orders/rc') && store.get(k).requestId === 'wise-req-01')?.slice(7)}`)), w1Snap)
const mq = quote(3000, 144, { mode: 'hybrid', params: activeParams('hybrid', cfg), version: 2 })
store.set('settings/meru', { ...store.get('settings/meru'), enabled: true })
eq('Meru garde son hybride à lui (v2)', (await call('pay', 'alice', payBody({ requestId: 'req-000010', version: 2, netUsd: mq.netUsd })))[0], 200)
const uq = quote(3000, 135, legacyActive(5), 'USDT')
r = await rc('pay', 'alice', wBody({ serviceId: 'usdt', rate: 135, requestId: 'usdt-req-02', net: uq.netUsd }))
eq('USDT : toujours 5 % (version 0)', [r[0], store.get(`orders/${r[1].orderId}`)?.rechargeOut, store.get(`orders/${r[1].orderId}`)?.rechargeUnit], [200, uq.netUsd, 'USDT'])
eq('Meru gérable aussi par /api/recharge (admin)', (await rc('save', 'boss', { serviceId: 'meru', mode: 'hybrid', config: cfg, baseRevision: store.get('meruPricing/config').revision }))[0], 200)
eq('tariffLines dans l’unité', tariffLines({ mode: 'hybrid', params: activeParams('hybrid', wiseHybrid), version: 1 }, 'USDT')[0].includes('USDT'), true)

// ---------- 4. The 13 amounts of the spec, the 3 modes with their initial settings ----------
const AMOUNTS = [5, 9.99, 10, 15, 19.99, 20, 30, 30.01, 40, 50, 50.01, 100, 500]
const WANT = {
  percent: [0.30, 0.60, 0.60, 0.90, 1.20, 1.20, 1.80, 1.80, 2.40, 3.00, 3.00, 6.00, 30.00],
  tiers:   [1.00, 1.00, 1.50, 1.50, 1.50, 2.00, 2.00, 3.00, 3.00, 3.00, 3.00, 6.00, 30.00],
  hybrid:  [1.00, 1.00, 1.00, 1.00, 1.00, 1.20, 1.80, 1.80, 2.40, 3.00, 3.00, 6.00, 30.00],
}
for (const m of ['percent', 'tiers', 'hybrid']) {
  const act = { mode: m, params: activeParams(m, DEFAULT_CONFIG), version: 1 }
  const got = AMOUNTS.map(a => at(a, act).feeUsd)
  eq(`13 montants : ${m}`, got, WANT[m])
  ok(`${m} : net = montant − frais, jamais négatif`, AMOUNTS.every(a => { const q = at(a, act); return q.ok && q.feeUsd >= 0 && Math.round((q.grossUsd - q.feeUsd) * 100) === Math.round(q.netUsd * 100) && q.debitHtg === Math.round(a * 100) }))
}
eq('valeurs initiales = demande (6 %, tranches, hybride 1/20/6)', [DEFAULT_CONFIG.percent.rate, DEFAULT_CONFIG.tiers.length, DEFAULT_CONFIG.hybrid], [6, 5, { fixed: 1, threshold: 20, rate: 6 }])
eq('hybride : fixe et % jamais additionnés (19,99 → 1 ; 20 → 1,20)', [at(19.99, HYBRID).feeUsd, at(20, HYBRID).feeUsd], [1, 1.2])
eq('tranches : seuils 30 / 30,01 et 50 / 50,01', [at(30, TIERS).feeUsd, at(30.01, TIERS).feeUsd, at(50, TIERS).feeUsd, at(50.01, TIERS).feeUsd], [2, 3, 3, 3])
eq('tranches : sous 5 USD refusé', at(4.99, TIERS).ok, false)

// Simulator (same quote()) = amount the server actually charges, for each mode, on an independent service.
store.set('recharges/sim', { name: 'Sim', unit: 'USD', rate: 100, feePercent: 6, min: 100, max: 1000000, enabled: true })
store.set('wallets/alice', { htg: 1_000_000, usd: 0 })
let simRev = 0, simN = 0
for (const m of ['tiers', 'percent', 'hybrid']) {
  r = await rc('activate', 'boss', { serviceId: 'sim', mode: m, config: DEFAULT_CONFIG, baseRevision: simRev++ })
  const act = { mode: m, params: activeParams(m, DEFAULT_CONFIG), version: r[1].version }
  const res = []
  for (const a of [5, 19.99, 20, 30.01, 50.01]) {
    const sim = quote(Math.round(a * 100), 100, act, 'USD')
    const p = await rc('pay', 'alice', { serviceId: 'sim', htg: Math.round(a * 100), account: 'alice@example.com', accountName: 'Alice Test', requestId: `sim-${++simN}-req`, version: act.version, rate: 100, net: sim.netUsd })
    const o = store.get(`orders/${p[1].orderId}`)
    res.push(p[0] === 200 && o.rechargeFeeAmount === sim.feeUsd && o.rechargeOut === sim.netUsd && o.debitedHtg === sim.debitHtg && o.pricingMode === m)
  }
  ok(`simulateur = calcul réel du serveur (${m})`, res.every(Boolean), JSON.stringify(res))
}
const simCfg = store.get('rechargePricing/sim/private/config')
eq('changement de mode : les 3 réglages restent enregistrés', [simCfg.tiers.length, simCfg.percent.rate, simCfg.hybrid.threshold], [5, 6, 20])
eq('commande : identifiant du service, mode, version, taux, total, net, date', Object.keys(store.get([...store.keys()].filter(k => k.startsWith('orders/rc') && store.get(k).itemId === 'sim').pop())).filter(k => ['itemId', 'amount', 'pricingMode', 'pricingVersion', 'rechargeFeeAmount', 'rechargeRate', 'debitedHtg', 'rechargeOut', 'createdAt'].includes(k)).length, 9)

console.log(`${pass}/${pass + fail} OK`)
process.exit(fail ? 1 : 0)
