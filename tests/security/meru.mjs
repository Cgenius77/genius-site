// Security test of the Meru top-up rules against the real project, with throwaway data that is
// deleted at the end. settings/meru is saved first and restored afterwards (or deleted if it did not exist).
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

// Same formula as src/lib/meru.ts and firestore.rules.
const RATE = 145, FEE = 7
const received = htg => Math.round(htg / RATE * (100 - FEE)) / 100

// --- setup
const saved = await ownerReq('settings/meru', 'GET')
const previous = saved.ok ? (await saved.json()).fields : null
const meruSettings = enabled => ({ fields: { rate: i(RATE), feePercent: i(FEE), min: i(500), max: i(150000), enabled: b(enabled) } })
await ownerReq('settings/meru', 'PATCH', meruSettings(true))
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `meru-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
await ownerReq(`wallets/${UID}`, 'PATCH', { fields: { htg: d(5000), usd: d(0) } })
await ownerReq(`users/${UID}`, 'PATCH', { fields: { fullName: s('Test'), phone: s(''), email: s(''), role: s('client'), referredBy: { nullValue: null }, referralCode: { nullValue: null } } })

const asUser = (url, method, body) => fetch(url, { method, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const commit = writes => asUser(`https://firestore.googleapis.com/v1/${P}:commit`, 'POST', { writes })
const orderW = (oid, htg, extra = {}) => ({ update: { name: `${P}/orders/${oid}`, fields: {
  userId: s(UID), userName: s('Test'), userPhone: s(''), userEmail: s(''), referredBy: { nullValue: null }, kind: s('meru'), itemId: s('meru'), itemName: s('Recharge Meru'),
  amount: i(htg), currency: s('HTG'), method: s('Solde du compte'), reference: s(''), status: s('paid'), paidWith: s('wallet'),
  meruTag: s('$testtag'), meruName: s('Test Test'), meruUsd: d(received(htg)), meruRate: d(RATE), meruFee: d(FEE), fulfillment: s('pending'), ...extra,
} }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const walletW = (htg, oid) => ({ update: { name: `${P}/wallets/${UID}`, fields: { htg: d(htg), usd: d(0), lastOrderId: s(oid) } }, updateMask: { fieldPaths: ['htg', 'usd', 'lastOrderId'] } })
const id = () => 'o' + Math.random().toString(36).slice(2, 12)

const results = []
let o
o = id(); results.push(['Dollars reçus gonflés (sans les frais)', 'DENIED', await commit([orderW(o, 3000, { meruUsd: d(20.69) }), walletW(2000, o)])])
o = id(); results.push(['Taux truqué (100 au lieu de 145)', 'DENIED', await commit([orderW(o, 3000, { meruRate: d(100), meruUsd: d(Math.round(3000 / 100 * 93) / 100) }), walletW(2000, o)])])
o = id(); results.push(['Frais truqués (0 %)', 'DENIED', await commit([orderW(o, 3000, { meruFee: d(0), meruUsd: d(Math.round(3000 / RATE * 100) / 100) }), walletW(2000, o)])])
o = id(); results.push(['Montant sous le minimum (400 HTG)', 'DENIED', await commit([orderW(o, 400), walletW(4600, o)])])
o = id(); results.push(['Montant non entier (3000,5 HTG)', 'DENIED', await commit([orderW(o, 3000, { amount: d(3000.5) }), walletW(1999.5, o)])])
o = id(); results.push(['Commande payée sans débit du solde', 'DENIED', await commit([orderW(o, 3000)])])
o = id(); results.push(['Débit inférieur au montant', 'DENIED', await commit([orderW(o, 3000), walletW(4000, o)])])
o = id(); results.push(['Montant supérieur au solde (solde négatif)', 'DENIED', await commit([orderW(o, 6000), walletW(-1000, o)])])
o = id(); results.push(['Se marquer « effectuée » soi-même', 'DENIED', await commit([orderW(o, 3000, { fulfillment: s('done') }), walletW(2000, o)])])
results.push(['Client modifie le taux (settings/meru)', 'DENIED', await asUser(`${BASE}/settings/meru?updateMask.fieldPaths=rate`, 'PATCH', { fields: { rate: d(1) } })])
o = id(); results.push(['Recharge légitime 3000 HTG → $' + received(3000), 'ALLOWED', await commit([orderW(o, 3000), walletW(2000, o)])])
const legit = o
results.push(['Client se marque « effectuée » après coup', 'DENIED', await asUser(`${BASE}/orders/${legit}?updateMask.fieldPaths=fulfillment`, 'PATCH', { fields: { fulfillment: s('done') } })])
await ownerReq('settings/meru', 'PATCH', meruSettings(false))
o = id(); results.push(['Service fermé : commande refusée', 'DENIED', await commit([orderW(o, 1000), walletW(1000, o)])])
const w = await (await ownerReq(`wallets/${UID}`, 'GET')).json()
results.push(['Solde final = 2000 HTG', '2000', String(w.fields?.htg?.doubleValue ?? w.fields?.htg?.integerValue)])
const ord = await (await ownerReq(`orders/${legit}`, 'GET')).json()
results.push(['Dollars enregistrés = 19.24', '19.24', String(ord.fields?.meruUsd?.doubleValue)])

for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(52)} → ${got}`)

// --- cleanup
const orders = await (await fetch(`https://firestore.googleapis.com/v1/${P}:runQuery`, { method: 'POST', headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'orders' }], where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: s(UID) } } } }) })).json()
for (const r of orders) if (r.document) await fetch(`https://firestore.googleapis.com/v1/${r.document.name}`, { method: 'DELETE', headers: { Authorization: `Bearer ${owner}` } })
for (const p of [`wallets/${UID}`, `users/${UID}`]) await ownerReq(p, 'DELETE')
if (previous) await ownerReq('settings/meru', 'PATCH', { fields: previous })
else await ownerReq('settings/meru', 'DELETE')
await deleteAutoNotifications(owner, [UID])
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
const left = await ownerReq(`wallets/${UID}`, 'GET')
console.log(left.ok ? 'LEFTOVER wallet' : 'cleanup done')
