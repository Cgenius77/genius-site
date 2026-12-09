// Security test of the learning-progress rules (progress/{uid}_{formationId}) against the real project,
// with throwaway data deleted at the end. Setup/cleanup use the owner's Firebase CLI login.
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
const FID = `zz-test-${rnd}`
const s = v => ({ stringValue: v })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
const signUp = async tag => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${tag}-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const A = await signUp('progress-a'), B = await signUp('progress-b')
// Unpublished throwaway formation (never shown on the site); A is enrolled, B is not.
await ownerReq(`formations/${FID}`, 'PATCH', { fields: { title: s('Test'), published: { booleanValue: false } } })
await ownerReq(`enrollments/${A.localId}_${FID}`, 'PATCH', { fields: { userId: s(A.localId), formationId: s(FID), formationName: s('Test'), orderId: s('test') } })

const write = (token, uid, fid, extra = {}) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{
  update: { name: `${P}/progress/${uid}_${fid}`, fields: { userId: s(uid), formationId: s(fid), completed: { arrayValue: { values: [s('l1')] } }, lastLessonId: s('l1'), notes: { mapValue: { fields: { l1: s('note') } } }, ...extra } },
  updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }] }) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const get = (token, path) => fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${token}` } }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')

const results = []
results.push(['Inscrit : enregistrer sa progression', 'ALLOWED', await write(A.idToken, A.localId, FID)])
results.push(['Inscrit : relire sa progression', 'ALLOWED', await get(A.idToken, `progress/${A.localId}_${FID}`)])
results.push(['Non inscrit : enregistrer une progression', 'DENIED', await write(B.idToken, B.localId, FID)])
results.push(['Modifier la progression d’un autre étudiant', 'DENIED', await write(B.idToken, A.localId, FID)])
results.push(['Lire la progression d’un autre étudiant', 'DENIED', await get(B.idToken, `progress/${A.localId}_${FID}`)])
results.push(['Ajouter un champ non prévu (ex. certificat)', 'DENIED', await write(A.idToken, A.localId, FID, { certified: { booleanValue: true } })])
for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(52)} → ${got}`)

// --- cleanup
for (const p of [`progress/${A.localId}_${FID}`, `progress/${B.localId}_${FID}`, `enrollments/${A.localId}_${FID}`, `formations/${FID}`]) await ownerReq(p, 'DELETE')
await deleteAutoNotifications(owner, [A.localId, B.localId])
for (const u of [A, B]) await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: u.idToken }) })
console.log('cleanup done')
