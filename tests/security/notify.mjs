// Security test of the automatic-notification settings (phase 10) against the real project:
// settings/notifications (admin only) and notificationPrefs/{uid} (the student's own opt-outs).
// Uses two throwaway accounts; their preference documents and the accounts are deleted at the end.
// Does not touch settings/notifications (read only).
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }
const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const b = v => ({ booleanValue: v }), i = v => ({ integerValue: String(v) })
const ownerReq = (path, method) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}` } })
const signUp = async tag => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${tag}-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const A = await signUp('notify-a'), B = await signUp('notify-b')
const outcome = async r => { if (r.ok) return 'ALLOWED'; const st = (await r.json()).error?.status; return st === 'NOT_FOUND' ? 'ALLOWED (document absent)' : 'DENIED (' + st + ')' }
const get = (token, path) => fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${token}` } }).then(outcome)
const write = (token, path, fields) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ writes: [{ update: { name: `${P}/${path}`, fields }, updateMask: { fieldPaths: Object.keys(fields) } }] }) }).then(outcome)

const results = []
results.push(['Étudiant : lire les réglages de notification', 'ALLOWED', await get(A.idToken, 'settings/notifications')])
results.push(['Étudiant : modifier les réglages (admin)', 'DENIED', await write(A.idToken, 'settings/notifications', { rappel: b(false) })])
results.push(['Étudiant : couper ses rappels', 'ALLOWED', await write(A.idToken, `notificationPrefs/${A.localId}`, { rappel: b(false) })])
results.push(['Étudiant : relire ses préférences', 'ALLOWED', await get(A.idToken, `notificationPrefs/${A.localId}`)])
results.push(['Lire les préférences d’un autre', 'DENIED', await get(B.idToken, `notificationPrefs/${A.localId}`)])
results.push(['Modifier les préférences d’un autre', 'DENIED', await write(B.idToken, `notificationPrefs/${A.localId}`, { lecon: b(false) })])
results.push(['Couper une confirmation obligatoire', 'DENIED', await write(A.idToken, `notificationPrefs/${A.localId}`, { paiement: b(false) })])
results.push(['Valeur non booléenne', 'DENIED', await write(A.idToken, `notificationPrefs/${A.localId}`, { lecon: i(0) })])
results.push(['Effacer ses préférences', 'DENIED', await fetch(`${BASE}/notificationPrefs/${A.localId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${A.idToken}` } }).then(outcome)])
let fail = 0
for (const [label, expected, got] of results) { const ok = got.startsWith(expected); if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${got}`) }

// --- cleanup
for (const u of [A, B]) await ownerReq(`notificationPrefs/${u.localId}`, 'DELETE')
for (const u of [A, B]) await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: u.idToken }) })
console.log('cleanup done')
process.exitCode = fail ? 1 : 0
