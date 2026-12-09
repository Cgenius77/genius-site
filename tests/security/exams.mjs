// Phase 09 — exams and certificates on the REAL project (throwaway accounts and data, deleted at the end).
// Usage: node tests/security/exams.mjs [siteUrl]   (siteUrl = a site whose hosting has the /api/academy rewrite)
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
const F = `zz-test-${rnd}`, E = `zz-test-${rnd}`
const s = v => ({ stringValue: v }), b = v => ({ booleanValue: v }), i = v => ({ integerValue: String(v) })
const arr = vals => ({ arrayValue: { values: vals } })
const map = fields => ({ mapValue: { fields } })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
const signUp = async tag => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `${tag}-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const A = await signUp('exam-a'), B = await signUp('exam-b')
const outcome = async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json().catch(() => ({}))).error?.status ?? r.status) + ')'
const get = (token, path) => fetch(`${BASE}/${path}`, { headers: { Authorization: `Bearer ${token}` } }).then(outcome)
const commit = (token, writes) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }).then(outcome)
const api = async (token, path, body = {}) => { const r = await fetch(`${SITE}/api/academy/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { ok: r.ok, status: r.status, data: await r.json().catch(() => null) } }

// Setup: unpublished throwaway formation with certificate (all lessons + exam required), 1 lesson, 1 published exam.
await ownerReq(`formations/${F}`, 'PATCH', { fields: { title: s('Formation test'), published: b(false), certificate: b(true), certRequireLessons: b(true), certExamId: s(E) } })
await ownerReq(`formationContent/${F}/lessons/l1`, 'PATCH', { fields: { title: s('Leçon'), order: i(1) } })
await ownerReq(`users/${A.localId}`, 'PATCH', { fields: { fullName: s('Testeur Automatique') } })
await ownerReq(`enrollments/${A.localId}_${F}`, 'PATCH', { fields: { userId: s(A.localId), formationId: s(F), formationName: s('Test'), orderId: s('test') } })
await ownerReq(`exams/${E}`, 'PATCH', { fields: {
  formationId: s(F), title: s('Examen test'), published: b(true), passingScore: i(50), maxAttempts: i(2), durationMinutes: i(10), shuffle: b(true), questionCount: i(0),
  questions: arr([
    map({ id: s('q1'), type: s('single'), prompt: s('2 + 2 ?'), points: i(1), choices: arr([map({ id: s('a'), text: s('4') }), map({ id: s('b'), text: s('5') })]), correct: arr([s('a')]) }),
    map({ id: s('q2'), type: s('truefalse'), prompt: s('Le ciel est bleu ?'), points: i(1), correct: arr([s('true')]) }),
  ]),
} })

const results = []
const add = (label, expected, got) => results.push([label, expected, got])
add('Élève : lire l’examen (et ses réponses) directement', 'DENIED', await get(A.idToken, `exams/${E}`))
let r = await api(B.idToken, 'exam/start', { examId: E }); add('Non inscrit : démarrer l’examen', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
r = await api(A.idToken, 'exam/start', { examId: E })
add('Inscrit : démarrer l’examen', 'ALLOWED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
add('Aucune bonne réponse envoyée au navigateur', 'ALLOWED', r.ok && !JSON.stringify(r.data).includes('correct') ? 'ALLOWED' : 'DENIED (réponses exposées)')
const attemptId = r.data?.attemptId
add('Élève : se mettre 100 % en écrivant la tentative', 'DENIED', await commit(A.idToken, [{ update: { name: `${P}/examAttempts/${attemptId}`, fields: { userId: s(A.localId), status: s('graded'), percent: i(100), passed: b(true) } }, updateMask: { fieldPaths: ['status', 'percent', 'passed'] } }]))
r = await api(B.idToken, 'exam/submit', { attemptId, answers: {} }); add('Soumettre la tentative d’un autre', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
r = await api(A.idToken, 'certificate/claim', { formationId: F }); add('Certificat avant les conditions', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error}: ${r.data?.missing})`)
r = await api(A.idToken, 'exam/submit', { attemptId, answers: { q1: ['a'], q2: ['true'] } })
add('Correction serveur : 100 %, réussi', 'ALLOWED', r.ok && r.data.percent === 100 && r.data.passed ? 'ALLOWED' : `DENIED (${JSON.stringify(r.data)})`)
add('Pas de certificat tant que les leçons ne sont pas terminées', 'ALLOWED', r.ok && !r.data.certificate ? 'ALLOWED' : 'DENIED (délivré trop tôt)')
await ownerReq(`progress/${A.localId}_${F}`, 'PATCH', { fields: { userId: s(A.localId), formationId: s(F), completed: arr([s('l1')]), lastLessonId: s('l1'), notes: map({}) } })
// Manual delivery (WhatsApp request): the current mode is read and restored at the end.
const certSettings = await ownerReq('settings/certificates', 'GET').then(x => x.json())
const prevDelivery = certSettings.fields?.delivery?.stringValue ?? null
const setDelivery = v => ownerReq(`settings/certificates?updateMask.fieldPaths=delivery`, 'PATCH', v ? { fields: { delivery: s(v) } } : { fields: {} })
await setDelivery('manual')
r = await api(A.idToken, 'certificate/claim', { formationId: F }); add('Mode manuel : pas de certificat automatique', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
r = await api(A.idToken, 'certificate/request', { formationId: F, fullName: 'Testeur Auto', whatsapp: '12' }); add('Demande : WhatsApp invalide', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
r = await api(B.idToken, 'certificate/request', { formationId: F, fullName: 'Autre Eleve', whatsapp: '+50937000000' }); add('Demande : élève non inscrit', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
r = await api(A.idToken, 'certificate/request', { formationId: F, fullName: 'Testeur Automatique', whatsapp: '+509 3700 0000' }); add('Demande : nom complet + WhatsApp', 'ALLOWED', r.ok && r.data.status === 'pending' ? 'ALLOWED' : `DENIED (${JSON.stringify(r.data)})`)
const RQ = `certificateRequests/${A.localId}_${F}`
add('Élève : lire sa demande', 'ALLOWED', await get(A.idToken, RQ))
add('Autre élève : lire cette demande', 'DENIED', await get(B.idToken, RQ))
add('Élève : marquer sa demande « envoyée »', 'DENIED', await commit(A.idToken, [{ update: { name: `${P}/${RQ}`, fields: { status: s('sent') } }, updateMask: { fieldPaths: ['status'] } }]))
add('Élève : créer une demande sans le serveur', 'DENIED', await commit(B.idToken, [{ update: { name: `${P}/certificateRequests/${B.localId}_${F}`, fields: { userId: s(B.localId), formationId: s(F), status: s('pending') } } }]))
add('Élève : changer le mode de délivrance', 'DENIED', await commit(A.idToken, [{ update: { name: `${P}/settings/certificates`, fields: { delivery: s('auto') } }, updateMask: { fieldPaths: ['delivery'] } }]))
await setDelivery('auto')
r = await api(A.idToken, 'certificate/claim', { formationId: F })
const code = r.data?.code
add('Conditions remplies : certificat délivré', 'ALLOWED', r.ok && /^GA-\d{4}-[A-Z2-9]{8}$/.test(code ?? '') ? 'ALLOWED' : `DENIED (${JSON.stringify(r.data)})`)
add('Élève : lire son certificat', 'ALLOWED', await get(A.idToken, `certificates/${code}`))
add('Autre élève : lire ce certificat', 'DENIED', await get(B.idToken, `certificates/${code}`))
add('Élève : fabriquer un certificat', 'DENIED', await commit(B.idToken, [{ update: { name: `${P}/certificates/GA-2026-FAUXFAUX`, fields: { userId: s(B.localId), status: s('valid'), formationTitle: s('x') } } }]))
r = await api(null, 'verify', { code })
add('Vérification publique (sans compte) : authentique', 'ALLOWED', r.ok && r.data.found && r.data.status === 'valid' ? 'ALLOWED' : `DENIED (${JSON.stringify(r.data)})`)
add('… nom masqué, aucune donnée de compte', 'ALLOWED', r.data?.holder === 'Testeur A.' && !JSON.stringify(r.data).includes(A.localId) ? 'ALLOWED' : `DENIED (${JSON.stringify(r.data)})`)
r = await api(null, 'verify', { code: 'GA-2026-ZZZZZZZZ' }); add('Faux numéro : introuvable', 'ALLOWED', r.ok && r.data.found === false ? 'ALLOWED' : 'DENIED')
r = await api(A.idToken, 'admin/revoke', { code, reason: 'x' }); add('Élève : révoquer', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
r = await api(A.idToken, 'admin/issue', { userId: B.localId, formationId: F }); add('Élève : délivrer un certificat', 'DENIED', r.ok ? 'ALLOWED' : `DENIED (${r.data?.error})`)
for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(56)} → ${got}`)

// --- cleanup (the administration log keeps its lines: never erased)
await setDelivery(prevDelivery)
await ownerReq(`certificateRequests/${A.localId}_${F}`, 'DELETE')
const q = await fetch(`${BASE}:runQuery`, { method: 'POST', headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'examAttempts' }], where: { fieldFilter: { field: { fieldPath: 'examId' }, op: 'EQUAL', value: s(E) } } } }) }).then(r => r.json())
for (const row of q) if (row.document) await fetch(`https://firestore.googleapis.com/v1/${row.document.name}`, { method: 'DELETE', headers: { Authorization: `Bearer ${owner}` } })
for (const p of [code && `certificates/${code}`, `exams/${E}`, `progress/${A.localId}_${F}`, `enrollments/${A.localId}_${F}`, `users/${A.localId}`, `formationContent/${F}/lessons/l1`, `formations/${F}`].filter(Boolean)) await ownerReq(p, 'DELETE')
await deleteAutoNotifications(owner, [A.localId, B.localId])
for (const u of [A, B]) await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: u.idToken }) })
console.log('cleanup done')
