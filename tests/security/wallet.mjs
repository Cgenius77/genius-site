// Security test of the wallet-purchase rules against the real project, with throwaway data that is
// deleted at the end. Setup/cleanup use the owner's Firebase CLI login; attacks use a normal user token.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
import { deleteAutoNotifications } from './_notif-cleanup.mjs'
// Run from the project root (see tests/README.md). Owner operations use the Firebase CLI login
// stored on this computer; the web API key is read from .env.local (never committed).
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }

const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const FID = `zz-test-${rnd}`
const s = v => ({ stringValue: v }), n = v => ({ doubleValue: v })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })

// --- setup
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `wallet-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
await ownerReq(`formations/${FID}`, 'PATCH', { fields: { title: s('Test'), short: s(''), description: s(''), learn: { arrayValue: { values: [] } }, duration: s(''), level: s(''), format: s(''), price: n(1000), currency: s('HTG'), thumb: s(''), hasCover: { booleanValue: false }, published: { booleanValue: true }, order: n(99) } })
await ownerReq(`wallets/${UID}`, 'PATCH', { fields: { htg: n(5000), usd: n(0) } })
await ownerReq(`users/${UID}`, 'PATCH', { fields: { fullName: s('Test'), phone: s(''), email: s(''), role: s('client'), referredBy: { nullValue: null }, referralCode: { nullValue: null } } })
await ownerReq(`formationContent/${FID}/lessons/l1`, 'PATCH', { fields: { title: s('Leçon test'), section: s(''), videoUrl: s(''), text: s(''), order: n(1) } })

const commit = writes => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const orderW = (oid, amount, extra = {}) => ({ update: { name: `${P}/orders/${oid}`, fields: { userId: s(UID), userName: s('Test'), userPhone: s(''), userEmail: s(''), referredBy: { nullValue: null }, kind: s('formation'), itemId: s(FID), itemName: s('Test'), amount: n(amount), currency: s('HTG'), method: s('Solde du compte'), reference: s(''), status: s('paid'), paidWith: s('wallet'), ...extra } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const walletW = (htg, oid) => ({ update: { name: `${P}/wallets/${UID}`, fields: { htg: n(htg), usd: n(0), lastOrderId: s(oid) } }, updateMask: { fieldPaths: ['htg', 'usd', 'lastOrderId'] } })
const enrollW = oid => ({ update: { name: `${P}/enrollments/${UID}_${FID}`, fields: { userId: s(UID), formationId: s(FID), formationName: s('Test'), orderId: s(oid) } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const id = () => 'o' + Math.random().toString(36).slice(2, 12)
const userGet = path => fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${TOKEN}` } }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')

const results = []
let o
results.push(['Lire les leçons sans être inscrit', 'DENIED', await userGet(`formationContent/${FID}/lessons/l1`)])
o = id(); results.push(['Débiter moins que le prix (100 au lieu de 1000)', 'DENIED', await commit([orderW(o, 1000), walletW(4900, o), enrollW(o)])])
o = id(); results.push(['Commande à 1 HTG (prix truqué)', 'DENIED', await commit([orderW(o, 1), walletW(4999, o), enrollW(o)])])
o = id(); results.push(['Commande « payée » sans débit du solde', 'DENIED', await commit([orderW(o, 1000), enrollW(o)])])
o = id(); results.push(['Inscription sans commande', 'DENIED', await commit([enrollW(o)])])
o = id(); results.push(['Solde négatif impossible (prix > solde simulé)', 'DENIED', await commit([orderW(o, 1000), walletW(-1, o), enrollW(o)])])
o = id(); results.push(['Achat légitime (5000 → 4000, accès créé)', 'ALLOWED', await commit([orderW(o, 1000), walletW(4000, o), enrollW(o)])])
results.push(['Lire les leçons après inscription', 'ALLOWED', await userGet(`formationContent/${FID}/lessons/l1`)])
o = id(); results.push(['Racheter la même formation (double débit)', 'DENIED', await commit([orderW(o, 1000), walletW(3000, o), enrollW(o)])])
o = id(); results.push(['Payer une 2e fois sans nouvelle inscription (commande + débit)', 'DENIED', await commit([orderW(o, 1000), walletW(3000, o)])])
results.push(['Demande MonCash pour une formation déjà achetée', 'DENIED', await commit([{ update: { name: `${P}/orders/${id()}`, fields: { userId: s(UID), userName: s('Test'), userPhone: s(''), userEmail: s(''), referredBy: { nullValue: null }, kind: s('formation'), itemId: s(FID), itemName: s('Test'), amount: n(1000), currency: s('HTG'), method: s('MonCash'), reference: s('1'), status: s('pending') } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }])])
const w = await (await ownerReq(`wallets/${UID}`, 'GET')).json()
results.push(['Solde final = 4000 HTG', '4000', String(w.fields?.htg?.doubleValue ?? w.fields?.htg?.integerValue)])

for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(52)} → ${got}`)

// --- cleanup
const orders = await (await fetch(`https://firestore.googleapis.com/v1/${P}:runQuery`, { method: 'POST', headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'orders' }], where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: s(UID) } } } }) })).json()
for (const r of orders) if (r.document) await fetch(`https://firestore.googleapis.com/v1/${r.document.name}`, { method: 'DELETE', headers: { Authorization: `Bearer ${owner}` } })
for (const p of [`enrollments/${UID}_${FID}`, `formationContent/${FID}/lessons/l1`, `formations/${FID}`, `wallets/${UID}`, `users/${UID}`]) await ownerReq(p, 'DELETE')
await deleteAutoNotifications(owner, [UID])
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
console.log('cleanup done')
