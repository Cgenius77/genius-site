// Security test of serviceIncome (service payments recorded by the admin on the dashboard) against the real project.
// A client account and a visitor must not read, list, create or delete entries. Uses one throwaway account,
// deleted at the end. Nothing is written to serviceIncome (every write is expected to be refused).
import { readFileSync as readEnvFile } from 'node:fs'
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const rnd = Math.random().toString(36).slice(2, 8)
const s = v => ({ stringValue: v }), n = v => ({ integerValue: String(v) })
const A = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: `service-income-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const auth = token => token ? { Authorization: `Bearer ${token}` } : {}
const outcome = async r => { if (r.ok) return 'ALLOWED'; const st = (await r.json()).error?.status; return st === 'NOT_FOUND' ? 'ALLOWED (document absent)' : 'DENIED (' + st + ')' }
const get = (token, path) => fetch(`${BASE}/${path}`, { headers: auth(token) }).then(outcome)
const create = (token, id) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { ...auth(token), 'Content-Type': 'application/json' },
  body: JSON.stringify({ writes: [{ update: { name: `${P}/serviceIncome/${id}`, fields: { service: s('Test'), client: s(''), amount: n(100), currency: s('HTG'), method: s(''), note: s(''),
    at: { timestampValue: new Date().toISOString() }, createdBy: s(A.localId) } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] }) }).then(outcome)

const results = [
  ['Client : lister les paiements de services', 'DENIED', await get(A.idToken, 'serviceIncome')],
  ['Client : lire une entrée', 'DENIED', await get(A.idToken, `serviceIncome/zz-${rnd}`)],
  ['Client : enregistrer un paiement', 'DENIED', await create(A.idToken, `zz-${rnd}`)],
  ['Client : supprimer une entrée', 'DENIED', await fetch(`${BASE}/serviceIncome/zz-${rnd}`, { method: 'DELETE', headers: auth(A.idToken) }).then(outcome)],
  ['Visiteur : lister les paiements de services', 'DENIED', await get('', 'serviceIncome')],
  ['Visiteur : enregistrer un paiement', 'DENIED', await create('', `zz-${rnd}-v`)],
]
let fail = 0
for (const [label, expected, got] of results) { const ok = got.startsWith(expected); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(46)} → ${got}`) }

await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: A.idToken }) })
console.log('cleanup done')
process.exitCode = fail ? 1 : 0
