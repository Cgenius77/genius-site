// Phase 08 — unauthorized access tests on the REAL project (throwaway accounts and data, deleted at the end).
// Part 1: Firestore rules (direct access). Part 2: the server endpoint /api/academy/* (skipped if not published).
// Usage: node tests/security/content.mjs [siteUrl]   (siteUrl = a site whose hosting has the /api/academy rewrite)
// Note: part 2 sets settings/academy.maxSessions to 1 for a few seconds and then restores the previous value.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
import { deleteAutoNotifications } from './_notif-cleanup.mjs'
const SITE = (process.argv[2] ?? 'https://geniusagency.net').replace(/\/$/, '')
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }
const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const F = `zz-test-${rnd}`, G = `zz-test-${rnd}-b`
const s = v => ({ stringValue: v }), b = v => ({ booleanValue: v }), i = v => ({ integerValue: String(v) })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
const signUp = async tag => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${tag}-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const A = await signUp('content-a'), B = await signUp('content-b'), C = await signUp('content-c')
const outcome = async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json().catch(() => ({}))).error?.status ?? r.status) + ')'
const get = (token, path) => fetch(`${BASE}/${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).then(outcome)
const list = (token, path) => fetch(`${BASE}/${path}?pageSize=5`, { headers: { Authorization: `Bearer ${token}` } }).then(async r => { if (!r.ok) return outcome(r); const j = await r.json(); return (j.documents ?? []).length ? 'ALLOWED' : 'ALLOWED (vide)' })
const commit = (token, writes) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }).then(outcome)
const upd = (path, fields) => ({ update: { name: `${P}/${path}`, fields } })

// Setup: two unpublished throwaway formations; A enrolled in F, B enrolled in G, C nothing.
for (const f of [F, G]) {
  await ownerReq(`formations/${f}`, 'PATCH', { fields: { title: s('Test'), published: b(false) } })
  await ownerReq(`formationContent/${f}/lessons/l1`, 'PATCH', { fields: { title: s('Leçon test'), order: i(1), videoUrl: s('https://youtu.be/test') } })
}
await ownerReq(`enrollments/${A.localId}_${F}`, 'PATCH', { fields: { userId: s(A.localId), formationId: s(F), formationName: s('Test'), orderId: s('test') } })
await ownerReq(`enrollments/${B.localId}_${G}`, 'PATCH', { fields: { userId: s(B.localId), formationId: s(G), formationName: s('Test'), orderId: s('test') } })
await ownerReq(`wallets/${B.localId}`, 'PATCH', { fields: { htg: i(0), usd: i(0) } })

const results = []
const add = (label, expected, got) => results.push([label, expected, got])
add('Visiteur non connecté : lire une leçon', 'DENIED', await get(null, `formationContent/${F}/lessons/l1`))
add('Non inscrit : lire une leçon', 'DENIED', await get(C.idToken, `formationContent/${F}/lessons/l1`))
add('Non inscrit : lister les leçons', 'DENIED', await list(C.idToken, `formationContent/${F}/lessons`))
add('Inscrit à une autre formation : lire la leçon', 'DENIED', await get(B.idToken, `formationContent/${F}/lessons/l1`))
add('Inscrit : modifier une leçon', 'DENIED', await commit(A.idToken, [upd(`formationContent/${F}/lessons/l1`, { title: s('piraté') })]))
add('S’inscrire soi-même sans payer', 'DENIED', await commit(A.idToken, [upd(`enrollments/${A.localId}_${G}`, { userId: s(A.localId), formationId: s(G), formationName: s('x'), orderId: s('x') })]))
add('Réactiver soi-même son inscription', 'DENIED', await commit(A.idToken, [{ ...upd(`enrollments/${A.localId}_${F}`, { status: s('active') }), updateMask: { fieldPaths: ['status'] } }]))
add('Lire l’inscription d’un autre', 'DENIED', await get(A.idToken, `enrollments/${B.localId}_${G}`))
add('Lire le solde d’un autre', 'DENIED', await get(A.idToken, `wallets/${B.localId}`))
add('Lire la progression d’un autre', 'DENIED', await get(A.idToken, `progress/${B.localId}_${G}`))
add('Écrire la progression d’un autre', 'DENIED', await commit(A.idToken, [{ ...upd(`progress/${B.localId}_${G}`, { userId: s(B.localId), formationId: s(G), completed: { arrayValue: { values: [] } }, lastLessonId: s(''), notes: { mapValue: { fields: {} } } }), updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] }]))
add('Fabriquer ses propres sessions', 'DENIED', await commit(A.idToken, [upd(`userSessions/${A.localId}`, { sids: { arrayValue: { values: [s('fausse-session-123')] } } })]))
add('Changer la limite d’appareils', 'DENIED', await commit(A.idToken, [upd('settings/academy', { maxSessions: i(0) })]))
add('Lire le journal admin', 'DENIED', await list(A.idToken, 'adminLogs'))

// ---- Part 2: server endpoint
const api = (token, path, body = {}) => fetch(`${SITE}/api/academy/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  .then(async r => { const j = await r.json().catch(() => null); return j === null ? 'ABSENT' : r.ok ? 'ALLOWED' : `DENIED (${j.error})` })
// Like the site: take a device session first (needed when the admin set a device limit), then free it.
const firstClaim = await fetch(`${SITE}/api/academy/session`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A.idToken}` }, body: '{}' }).then(r => r.json()).catch(() => null)
const probe = await api(A.idToken, 'lessons', { formationId: F, sid: firstClaim?.sid ?? '' })
if (firstClaim?.sid) await fetch(`${SITE}/api/academy/release`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A.idToken}` }, body: JSON.stringify({ sid: firstClaim.sid }) })
let prevMax = null
if (probe === 'ABSENT') console.log(`(partie serveur ignorée : /api/academy n’est pas publié sur ${SITE})`)
else {
  add('Serveur : inscrit reçoit ses leçons', 'ALLOWED', probe)
  add('Serveur : non connecté', 'DENIED', await api(null, 'lessons', { formationId: F }))
  add('Serveur : non inscrit', 'DENIED', await api(C.idToken, 'lessons', { formationId: F }))
  add('Serveur : inscrit à une autre formation', 'DENIED', await api(B.idToken, 'lessons', { formationId: F }))
  const cur = await (await ownerReq('settings/academy', 'GET')).json()
  prevMax = cur.fields ? cur : 'absent'
  await ownerReq('settings/academy', 'PATCH', { fields: { maxSessions: i(1) } })
  add('Limite 1 : appareil sans session', 'DENIED', await api(A.idToken, 'lessons', { formationId: F, sid: '' }))
  const claim = async (sid = '') => { const r = await fetch(`${SITE}/api/academy/session`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A.idToken}` }, body: JSON.stringify({ sid }) }); const j = await r.json(); return r.ok ? j.sid : `DENIED (${j.error})` }
  const release = sid => fetch(`${SITE}/api/academy/release`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${A.idToken}` }, body: JSON.stringify({ sid }) })
  const s1 = await claim()
  add('Limite 1 : 1er appareil', 'ALLOWED', await api(A.idToken, 'lessons', { formationId: F, sid: s1 }))
  add('Limite 1 : 2e appareil pendant que le 1er est actif', 'DENIED', await claim())
  add('Limite 1 : le 1er appareil garde son accès', 'ALLOWED', await api(A.idToken, 'lessons', { formationId: F, sid: s1 }))
  add('Session inventée', 'DENIED', await api(A.idToken, 'lessons', { formationId: F, sid: 'fausse-session-123' }))
  await release(s1)
  const s2 = await claim()
  add('Après sortie du 1er : 2e appareil accepté', 'ALLOWED', await api(A.idToken, 'lessons', { formationId: F, sid: s2 }))
  add('Ancienne session après sortie', 'DENIED', await api(A.idToken, 'lessons', { formationId: F, sid: s1 }))
  await ownerReq(`enrollments/${A.localId}_${F}?updateMask.fieldPaths=status`, 'PATCH', { fields: { status: s('suspended') } })
  add('Serveur : inscription suspendue', 'DENIED', await api(A.idToken, 'lessons', { formationId: F, sid: s2 }))
  if (prevMax === 'absent') await ownerReq('settings/academy', 'DELETE')
  else await ownerReq('settings/academy', 'PATCH', { fields: prevMax.fields })
}
for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(50)} → ${got}`)

// --- cleanup (the administration log keeps its lines about this test data: never erased)
for (const p of [`userSessions/${A.localId}`, `enrollments/${A.localId}_${F}`, `enrollments/${B.localId}_${G}`, `wallets/${B.localId}`, `formationContent/${F}/lessons/l1`, `formationContent/${G}/lessons/l1`, `formations/${F}`, `formations/${G}`]) await ownerReq(p, 'DELETE')
await deleteAutoNotifications(owner, [A.localId, B.localId, C.localId])
for (const u of [A, B, C]) await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: u.idToken }) })
console.log('cleanup done' + (prevMax ? ' (limite d’appareils remise à sa valeur d’origine)' : ''))
