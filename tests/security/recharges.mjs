// Security test of the other recharge services (recharges/{id}, orders kind 'recharge') against the real project.
// Creates a throwaway service recharges/zz-test-… and a throwaway account; everything is deleted at the end.
// Does NOT touch settings/meru nor any real recharge service.
// Setup/cleanup use the owner's Firebase CLI login; attacks use a normal user token.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
import { deleteAutoNotifications } from './_notif-cleanup.mjs'
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }

const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const s = v => ({ stringValue: v }), d = v => ({ doubleValue: v }), i = v => ({ integerValue: String(v) }), b = v => ({ booleanValue: v })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })

// Same formula as src/lib/recharges.ts and firestore.rules.
const RID = `zz-test-${rnd}`, NAME = 'ZZ Test', UNIT = 'USDT', RATE = 140, FEE = 5
const received = htg => Math.round(htg / RATE * (100 - FEE)) / 100
const service = enabled => ({ fields: { name: s(NAME), unit: s(UNIT), rate: i(RATE), feePercent: i(FEE), min: i(500), max: i(100000), enabled: b(enabled), order: i(99),
  accountLabel: s('Adresse USDT'), accountPlaceholder: s(''), nameLabel: s('Nom'), description: s('') } })

// --- setup
await ownerReq(`recharges/${RID}`, 'PATCH', service(true))
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `recharge-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
await ownerReq(`wallets/${UID}`, 'PATCH', { fields: { htg: d(5000), usd: d(0) } })
await ownerReq(`users/${UID}`, 'PATCH', { fields: { fullName: s('Test'), phone: s(''), email: s(''), role: s('client'), referredBy: { nullValue: null }, referralCode: { nullValue: null } } })

const asUser = (url, method, body) => fetch(url, { method, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const commit = writes => asUser(`https://firestore.googleapis.com/v1/${P}:commit`, 'POST', { writes })
const orderW = (oid, htg, extra = {}) => ({ update: { name: `${P}/orders/${oid}`, fields: {
  userId: s(UID), userName: s('Test'), userPhone: s(''), userEmail: s(''), referredBy: { nullValue: null }, kind: s('recharge'), itemId: s(RID), itemName: s(NAME),
  amount: i(htg), currency: s('HTG'), method: s('Solde du compte'), reference: s(''), status: s('paid'), paidWith: s('wallet'),
  rechargeAccount: s('TXyzTestAddress'), rechargeName: s('Test Test'), rechargeOut: d(received(htg)), rechargeUnit: s(UNIT), rechargeRate: d(RATE), rechargeFee: d(FEE), fulfillment: s('pending'), ...extra,
} }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const walletW = (htg, oid) => ({ update: { name: `${P}/wallets/${UID}`, fields: { htg: d(htg), usd: d(0), lastOrderId: s(oid) } }, updateMask: { fieldPaths: ['htg', 'usd', 'lastOrderId'] } })
const id = () => 'o' + Math.random().toString(36).slice(2, 12)

const results = []
let o
o = id(); results.push(['Montant reçu gonflé (sans les frais)', 'DENIED', await commit([orderW(o, 3000, { rechargeOut: d(Math.round(3000 / RATE * 100) / 100) }), walletW(2000, o)])])
o = id(); results.push(['Taux truqué (100 au lieu de 140)', 'DENIED', await commit([orderW(o, 3000, { rechargeRate: d(100), rechargeOut: d(Math.round(3000 / 100 * 95) / 100) }), walletW(2000, o)])])
o = id(); results.push(['Frais truqués (0 %)', 'DENIED', await commit([orderW(o, 3000, { rechargeFee: d(0), rechargeOut: d(Math.round(3000 / RATE * 100) / 100) }), walletW(2000, o)])])
o = id(); results.push(['Devise truquée (USD au lieu de USDT)', 'DENIED', await commit([orderW(o, 3000, { rechargeUnit: s('USD') }), walletW(2000, o)])])
o = id(); results.push(['Nom de service truqué', 'DENIED', await commit([orderW(o, 3000, { itemName: s('Autre') }), walletW(2000, o)])])
o = id(); results.push(['Service inexistant', 'DENIED', await commit([orderW(o, 3000, { itemId: s('zz-absent-' + rnd) }), walletW(2000, o)])])
o = id(); results.push(['Montant sous le minimum (400 HTG)', 'DENIED', await commit([orderW(o, 400), walletW(4600, o)])])
o = id(); results.push(['Commande payée sans débit du solde', 'DENIED', await commit([orderW(o, 3000)])])
o = id(); results.push(['Débit inférieur au montant', 'DENIED', await commit([orderW(o, 3000), walletW(4000, o)])])
o = id(); results.push(['Montant supérieur au solde', 'DENIED', await commit([orderW(o, 6000), walletW(-1000, o)])])
o = id(); results.push(['Se marquer « effectuée » soi-même', 'DENIED', await commit([orderW(o, 3000, { fulfillment: s('done') }), walletW(2000, o)])])
results.push(['Client modifie le taux du service', 'DENIED', await asUser(`${BASE}/recharges/${RID}?updateMask.fieldPaths=rate`, 'PATCH', { fields: { rate: d(1) } })])
results.push(['Client crée un service de recharge', 'DENIED', await asUser(`${BASE}/recharges/zz-pirate-${rnd}`, 'PATCH', service(true))])
results.push(['Client supprime un service', 'DENIED', await asUser(`${BASE}/recharges/${RID}`, 'DELETE')])
results.push(['Visiteur lit les services (public)', 'ALLOWED', await fetch(`${BASE}/recharges/${RID}`).then(r => r.ok ? 'ALLOWED' : 'DENIED')])
o = id(); results.push(['Recharge légitime 3000 HTG → ' + received(3000) + ' ' + UNIT, 'ALLOWED', await commit([orderW(o, 3000), walletW(2000, o)])])
const legit = o
results.push(['Client se marque « effectuée » après coup', 'DENIED', await asUser(`${BASE}/orders/${legit}?updateMask.fieldPaths=fulfillment`, 'PATCH', { fields: { fulfillment: s('done') } })])
await ownerReq(`recharges/${RID}`, 'PATCH', service(false))
o = id(); results.push(['Service fermé : commande refusée', 'DENIED', await commit([orderW(o, 1000), walletW(1000, o)])])
const w = await (await ownerReq(`wallets/${UID}`, 'GET')).json()
results.push(['Solde final = 2000 HTG', '2000', String(w.fields?.htg?.doubleValue ?? w.fields?.htg?.integerValue)])
const ord = await (await ownerReq(`orders/${legit}`, 'GET')).json()
results.push([`Montant enregistré = ${received(3000)}`, String(received(3000)), String(ord.fields?.rechargeOut?.doubleValue)])

let fail = 0
for (const [label, expected, got] of results) { const ok = got.startsWith(expected); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(46)} → ${got}`) }

// --- cleanup
const orders = await (await fetch(`https://firestore.googleapis.com/v1/${P}:runQuery`, { method: 'POST', headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'orders' }], where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: s(UID) } } } }) })).json()
for (const r of orders) if (r.document) await fetch(`https://firestore.googleapis.com/v1/${r.document.name}`, { method: 'DELETE', headers: { Authorization: `Bearer ${owner}` } })
for (const p of [`wallets/${UID}`, `users/${UID}`, `recharges/${RID}`, `recharges/zz-pirate-${rnd}`]) await ownerReq(p, 'DELETE')
await deleteAutoNotifications(owner, [UID])
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
const left = await ownerReq(`recharges/${RID}`, 'GET')
console.log(left.ok ? 'LEFTOVER recharge' : 'cleanup done')
process.exitCode = fail ? 1 : 0
