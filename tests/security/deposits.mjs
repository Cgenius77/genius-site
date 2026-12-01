// Security test of deposit rules with a throwaway user (all test data deleted at the end).
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
// Run from the project root (see tests/README.md). Owner operations use the Firebase CLI login
// stored on this computer; the web API key is read from .env.local (never committed).
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }

// Retry on flaky network (ECONNRESET) so the test and its cleanup complete.
const nativeFetch = globalThis.fetch
globalThis.fetch = async (...args) => { for (let i = 0; ; i++) { try { return await nativeFetch(...args) } catch (e) { if (i >= 4) throw e; await new Promise(r => setTimeout(r, 1500)) } } }
const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const s = v => ({ stringValue: v }), n = v => ({ doubleValue: v })
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `dep-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
const commit = writes => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const userGet = path => fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${TOKEN}` } }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const dep = (id, o = {}) => ({ update: { name: `${P}/deposits/${id}`, fields: { userId: s(UID), userName: s('Test'), userEmail: s(''), methodId: s('moncash'), methodName: s('MonCash'), amount: n(1500), currency: s('HTG'), reference: s('TX123456'), hasProof: { booleanValue: true }, status: s('pending'), ...o } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const proof = (id, uid = UID) => ({ update: { name: `${P}/depositProofs/${id}`, fields: { userId: s(uid), image: s('data:image/jpeg;base64,/9j/4AAQ') } }, currentDocument: { exists: false } })
const id = () => 'd' + Math.random().toString(36).slice(2, 12)
const created = []
const results = []
let d
d = id(); created.push(d); results.push(['Dépôt normal + preuve', 'ALLOWED', await commit([dep(d), proof(d)])])
d = id(); results.push(['Dépôt déjà « approuvé » par le client', 'DENIED', await commit([dep(d, { status: s('approved') })])])
d = id(); results.push(['MonCash déclaré en USD (mauvaise devise)', 'DENIED', await commit([dep(d, { currency: s('USD') })])])
d = id(); results.push(['Montant 0', 'DENIED', await commit([dep(d, { amount: n(0) })])])
d = id(); results.push(['Montant énorme (5 000 000 HTG)', 'DENIED', await commit([dep(d, { amount: n(5000000) })])])
d = id(); results.push(['Dépôt au nom d’un autre client', 'DENIED', await commit([dep(d, { userId: s('someone-else') })])])
d = id(); results.push(['Moyen de paiement inexistant', 'DENIED', await commit([dep(d, { methodId: s('fake') })])])
results.push(['Le client valide lui-même son dépôt', 'DENIED', await fetch(`${BASE}/deposits/${created[0]}?updateMask.fieldPaths=status`, { method: 'PATCH', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { status: s('approved') } }) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')])
results.push(['Lire sa propre preuve', 'ALLOWED', await userGet(`depositProofs/${created[0]}`)])
results.push(['Modifier un moyen de paiement (numéro)', 'DENIED', await fetch(`${BASE}/paymentMethods/moncash?updateMask.fieldPaths=account`, { method: 'PATCH', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { account: s('+509 0000 0000') } }) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')])
for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${got}`)
// cleanup
for (const x of created) for (const c of ['deposits', 'depositProofs']) await fetch(`${BASE}/${c}/${x}`, { method: 'DELETE', headers: { Authorization: `Bearer ${owner}` } })
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
console.log('cleanup done')
