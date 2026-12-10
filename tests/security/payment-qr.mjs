// Security test of paymentQr/{methodId} (QR code of a payment method) against the real project.
// Everybody may read; a client account must not create, replace or delete a QR code (it could
// redirect customers' payments). Uses one throwaway account, deleted at the end. Nothing is written
// to paymentQr (every write is expected to be refused); real QR codes are only read.
import { readFileSync as readEnvFile } from 'node:fs'
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const rnd = Math.random().toString(36).slice(2, 8)
const A = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: `payment-qr-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const auth = token => token ? { Authorization: `Bearer ${token}` } : {}
const outcome = async r => { if (r.ok) return 'ALLOWED'; const st = (await r.json()).error?.status; return st === 'NOT_FOUND' ? 'ALLOWED (document absent)' : 'DENIED (' + st + ')' }
const fake = { fields: { image: { stringValue: 'data:image/jpeg;base64,AAAA' } } }
const write = (token, id, exists) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { ...auth(token), 'Content-Type': 'application/json' },
  body: JSON.stringify({ writes: [{ update: { name: `${P}/paymentQr/${id}`, ...fake }, ...(exists === false ? { currentDocument: { exists: false } } : {}) }] }) }).then(outcome)

// A real method id (if any) to try to replace its QR code; the write is refused, so nothing changes.
const methods = await (await fetch(`${BASE}/paymentMethods?pageSize=5`)).json()
const realId = methods.documents?.[0]?.name.split('/').pop() ?? 'moncash'

const results = [
  ['Visiteur : lire un QR code', 'ALLOWED', await fetch(`${BASE}/paymentQr/${realId}`).then(outcome)],
  ['Client : créer un QR code', 'DENIED', await write(A.idToken, `zz-${rnd}`, false)],
  [`Client : remplacer le QR de « ${realId} »`, 'DENIED', await write(A.idToken, realId)],
  [`Client : supprimer le QR de « ${realId} »`, 'DENIED', await fetch(`${BASE}/paymentQr/${realId}`, { method: 'DELETE', headers: auth(A.idToken) }).then(outcome)],
  ['Visiteur : créer un QR code', 'DENIED', await write('', `zz-${rnd}-v`, false)],
  [`Client : activer le QR de « ${realId} » (paymentMethods)`, 'DENIED', await fetch(`${BASE}/paymentMethods/${realId}?updateMask.fieldPaths=qr`, { method: 'PATCH', headers: { ...auth(A.idToken), 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { qr: { booleanValue: true } } }) }).then(outcome)],
]
let fail = 0
for (const [label, expected, got] of results) { const ok = got.startsWith(expected); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(50)} → ${got}`) }

await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: A.idToken }) })
console.log('cleanup done')
process.exitCode = fail ? 1 : 0
