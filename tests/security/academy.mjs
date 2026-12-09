// Security test of the Academy administration rules (phase 06) against the real project:
// suspended enrollments, in-app notifications, and the server-only administration log.
// Throwaway data is deleted at the end; the administration log keeps its lines about it (never erased).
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
const FID = `zz-test-${rnd}`, NID = `zz-test-${rnd}`
const s = v => ({ stringValue: v }), b = v => ({ booleanValue: v })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
const signUp = async tag => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${tag}-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const A = await signUp('academy-a'), B = await signUp('academy-b')
const outcome = async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')'
const get = (token, path) => fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${token}` } }).then(outcome)
const commit = (token, writes) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }).then(outcome)
const progress = (token, uid) => commit(token, [{ update: { name: `${P}/progress/${uid}_${FID}`, fields: { userId: s(uid), formationId: s(FID), completed: { arrayValue: { values: [] } }, lastLessonId: s('l1'), notes: { mapValue: { fields: {} } } } }, updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }])
const notif = (token, uid, id = `${NID}-x`) => commit(token, [{ update: { name: `${P}/notifications/${id}`, fields: { userId: s(uid), title: s('Faux message'), body: s('...'), link: s(''), kind: s('info'), read: b(false), createdBy: s(uid) } }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }] }])
const patch = (token, path, fields, mask) => fetch(`${BASE}/${path}?${mask.map(m => 'updateMask.fieldPaths=' + m).join('&')}`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) }).then(outcome)

// Setup: unpublished throwaway formation with one lesson; A enrolled but SUSPENDED; a notification for A.
await ownerReq(`formations/${FID}`, 'PATCH', { fields: { title: s('Test'), published: b(false) } })
await ownerReq(`formationContent/${FID}/lessons/l1`, 'PATCH', { fields: { title: s('Leçon test'), order: { integerValue: '1' } } })
await ownerReq(`enrollments/${A.localId}_${FID}`, 'PATCH', { fields: { userId: s(A.localId), formationId: s(FID), formationName: s('Test'), orderId: s('test'), status: s('suspended') } })
await ownerReq(`notifications/${NID}`, 'PATCH', { fields: { userId: s(A.localId), title: s('Test'), body: s('Message test'), link: s(''), kind: s('info'), read: b(false), createdBy: s('test') } })

const results = []
results.push(['Suspendu : lire une leçon', 'DENIED', await get(A.idToken, `formationContent/${FID}/lessons/l1`)])
results.push(['Suspendu : enregistrer sa progression', 'DENIED', await progress(A.idToken, A.localId)])
await ownerReq(`enrollments/${A.localId}_${FID}?updateMask.fieldPaths=status`, 'PATCH', { fields: { status: s('active') } })
results.push(['Réactivé : lecture directe d’une leçon (serveur seulement)', 'DENIED', await get(A.idToken, `formationContent/${FID}/lessons/l1`)])
results.push(['Réactivé : enregistrer sa progression', 'ALLOWED', await progress(A.idToken, A.localId)])
results.push(['Lire sa notification', 'ALLOWED', await get(A.idToken, `notifications/${NID}`)])
results.push(['Lire la notification d’un autre', 'DENIED', await get(B.idToken, `notifications/${NID}`)])
results.push(['Marquer sa notification comme lue', 'ALLOWED', await patch(A.idToken, `notifications/${NID}`, { read: b(true) }, ['read'])])
results.push(['Modifier le texte de sa notification', 'DENIED', await patch(A.idToken, `notifications/${NID}`, { title: s('Changé') }, ['title'])])
results.push(['Étudiant : créer une notification', 'DENIED', await notif(B.idToken, A.localId)])
results.push(['Étudiant : lire le journal admin', 'DENIED', await fetch(`${BASE}/adminLogs?pageSize=1`, { headers: { Authorization: `Bearer ${A.idToken}` } }).then(outcome)])
results.push(['Étudiant : écrire dans le journal admin', 'DENIED', await commit(A.idToken, [{ update: { name: `${P}/adminLogs/${NID}`, fields: { action: s('faux') } } }])])
for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${got}`)

// --- cleanup
for (const p of [`progress/${A.localId}_${FID}`, `notifications/${NID}`, `notifications/${NID}-x`, `enrollments/${A.localId}_${FID}`, `formationContent/${FID}/lessons/l1`, `formations/${FID}`]) await ownerReq(p, 'DELETE')
// The audit functions also log the throwaway formation/enrollment: those adminLogs lines are kept on purpose
// (the log is never erased); their docId starts with "zz-test-" so they are easy to recognise.
await deleteAutoNotifications(owner, [A.localId, B.localId])
for (const u of [A, B]) await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: u.idToken }) })
console.log('cleanup done')
