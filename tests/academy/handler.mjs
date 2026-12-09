// Offline test of lesson access through the server + device sessions (functions/academy.js):
// in-memory Firestore, fake Auth. No network, no real data.  Run: node tests/academy/handler.mjs
import { makeAcademyHandler, RATE_MAX, LESSONS_PER_MIN, SESSION_TTL, SUSPICIOUS_PER_DAY } from '../../functions/academy.js'

const store = new Map(), logs = []
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v), get: k => v?.[k] })
const db = {
  doc: path => ({ path, get: async () => snap(path, store.get(path)) }),
  collection: name => name === 'adminLogs' ? { add: async d => { logs.push(d) } } : {
    get: async () => ({ docs: [...store.entries()].filter(([p]) => p.startsWith(name + '/') && p.split('/').length === name.split('/').length + 1).map(([p, d]) => snap(p, d)) }),
  },
  runTransaction: async fn => {
    const writes = []
    const out = await fn({ get: async r => snap(r.path, store.get(r.path)), set: (r, d) => writes.push([r.path, d]) })
    for (const [p, d] of writes) store.set(p, clone(d))
    return out
  },
}
const FieldValue = { serverTimestamp: () => 'TS' }
const tokens = { ADMIN: 'admin', A: 'a', B: 'b', S: 's' }
let t = 1_800_000_000_000, n = 0
const h = makeAcademyHandler({ db, FieldValue, now: () => t, newId: () => `session-id-${++n}`, verifyIdToken: async tok => { if (!tokens[tok]) throw new Error('bad'); return { uid: tokens[tok] } } })
store.set('admins/admin', {})
store.set('formationContent/f1/lessons/l1', { title: 'Leçon 1', order: 1, videoUrl: 'https://youtu.be/x', text: 'Texte', resources: [{ label: 'PDF', url: 'https://x' }], secretAdminNote: 'ne pas envoyer' })
store.set('formationContent/f1/lessons/l2', { title: 'Leçon 2', order: 2 })
store.set('formationContent/f2/lessons/z1', { title: 'Autre formation', order: 1 })
store.set('enrollments/a_f1', { userId: 'a', formationId: 'f1' })
store.set('enrollments/b_f2', { userId: 'b', formationId: 'f2' })
store.set('enrollments/s_f1', { userId: 's', formationId: 'f1', status: 'suspended' })

let UA = 'Mozilla/5.0 (Linux; Android 14) Chrome/120'
const call = async (path, token, body = {}, method = 'POST') => {
  let code = 0, out = null
  const res = { set() {}, status(c) { code = c; return this }, json(d) { out = d; return this } }
  await h({ method, path, body, headers: { authorization: token ? `Bearer ${token}` : '', 'user-agent': UA } }, res)
  return { code, out }
}
const L = (token, body) => call('/api/academy/lessons', token, { formationId: 'f1', ...body })
const S = (token, sid = '') => call('/api/academy/session', token, { sid })
const PING = (token, sid) => call('/api/academy/ping', token, { sid })
const REL = (token, sid) => call('/api/academy/release', token, { sid })
const PHONE = 'Mozilla/5.0 (Linux; Android 14) Chrome/120', PC = 'Mozilla/5.0 (Windows NT 10.0) Chrome/120'
const results = []
const check = (label, ok, got) => results.push([label, ok, got])

let r = await L(null); check('Sans connexion : refusé', r.code === 401, r.code)
r = await L('FAUX'); check('Jeton invalide : refusé', r.code === 401, r.code)
r = await L('A'); check('Inscrit (sans limite) : leçons reçues dans l’ordre', r.code === 200 && r.out.lessons.map(l => l.id).join() === 'l1,l2', r.code)
check('Aucun champ interne envoyé', r.code === 200 && !JSON.stringify(r.out).includes('secretAdminNote'), '')
r = await L('B'); check('Inscrit à une AUTRE formation : refusé', r.code === 403, r.code)
r = await L('S'); check('Suspendu : refusé', r.code === 403 && r.out.error === 'suspended', r.code)
r = await call('/api/academy/lessons', 'A', { formationId: '../admins' }); check('Identifiant piégé : refusé', r.code === 400, r.code)
r = await call('/api/academy/lessons', 'A', { formationId: 'f2' }); check('Leçons d’une formation non achetée : refusé', r.code === 403, r.code)
r = await L('ADMIN'); check('Admin : aperçu autorisé', r.code === 200, r.code)
r = await call('/api/academy/lessons', 'A', {}, 'GET'); check('GET refusé', r.code === 405, r.code)

store.set('settings/academy', { maxSessions: 1 })
r = await L('A'); check('Limite 1 : sans session → refusé', r.code === 409 && r.out.error === 'no-session', r.code)
UA = PHONE; t += 120_000; const s1 = (await S('A')).out.sid
r = await L('A', { sid: s1 }); check('Limite 1 : téléphone (1er appareil) autorisé', r.code === 200, r.code)
UA = PC; r = await S('A'); check('Limite 1 : 2e appareil REFUSÉ pendant que le 1er est actif', r.code === 409 && r.out.error === 'device-limit', r.out?.error)
check('… le refus indique l’appareil actif', r.out?.devices?.[0] === 'Chrome · Android', r.out?.devices)
r = await L('A', { sid: 'invente-123456' }); check('Session inventée : refusée', r.code === 409, r.code)
UA = PHONE; r = await L('A', { sid: s1 }); check('Le 1er appareil garde son accès', r.code === 200, r.code)
UA = PC; r = await L('A', { sid: s1 }); check('Identifiant copié sur un autre appareil : leçons refusées', r.code === 409, r.code)
r = await S('A', s1); check('Identifiant copié : session refusée', r.code === 409, r.code)
check('… et signalé au journal', logs.some(l => String(l.after?.reason).startsWith('Identifiant de session réutilisé')), logs.length)
UA = PHONE; t += SESSION_TTL - 30_000; r = await PING('A', s1); check('Signal « toujours là » : place gardée', r.code === 200, r.code)
UA = PC; t += 60_000; r = await S('A'); check('Toujours refusé tant que le 1er envoie son signal', r.code === 409, r.code)
UA = PHONE; await REL('A', s1); UA = PC; r = await S('A'); check('1er appareil quitte le cours → 2e accepté', r.code === 200, r.code)
const s2 = r.out.sid
UA = PHONE; r = await PING('A', s1); check('Ancien appareil : signal refusé (place prise)', r.code === 409 && r.out.error === 'session-ended', r.code)
UA = PC; t += SESSION_TTL + 1000; UA = PHONE; r = await S('A'); check('Appareil silencieux 5 min → place libérée', r.code === 200, r.code)
UA = PC; r = await L('A', { sid: s2 }); check('… et l’appareil silencieux perd l’accès', r.code === 409, r.code)
r = await L('ADMIN'); check('Admin : jamais bloqué par la limite', r.code === 200, r.code)
store.set('settings/academy', { maxSessions: 2 })
UA = PC; r = await S('A'); check('Limite 2 : deux appareils en même temps', r.code === 200 && store.get('userSessions/a').active.length === 2, store.get('userSessions/a').active.length)
UA = 'Mozilla/5.0 (iPhone) Safari/604'; r = await S('A'); check('Limite 2 : 3e appareil refusé', r.code === 409, r.code)
logs.length = 0
const uaOf = { 'Chrome · Android': PHONE, 'Chrome · Windows': PC }
store.set('userSessions/a', { ...store.get('userSessions/a'), refused: [], flaggedAt: 0 })
for (let i = 0; i < SUSPICIOUS_PER_DAY + 3; i++) { t += 61_000; for (const a of store.get('userSessions/a').active) { UA = uaOf[a.device]; await PING('A', a.sid) } UA = 'Mozilla/5.0 (iPhone) Safari/604'; await S('A') }
check('Tentatives répétées : signalées une fois', logs.filter(l => l.fields[0] === 'sessions').length === 1, logs.length)
store.delete('userSessions/a'); store.set('settings/academy', { maxSessions: 1 })
let last
for (let i = 0; i < RATE_MAX + 1; i++) { t += 1000; await REL('A', last?.out?.sid ?? ''); last = await S('A') }
check('Trop de connexions en 1 min : bloqué (429)', last.code === 429, last.code)
store.set('settings/academy', { maxSessions: 0 })
t += 3_600_000; let codes = []
for (let i = 0; i < LESSONS_PER_MIN + 2; i++) codes.push((await L('A')).code)
check('Trop de demandes de leçons : bloqué (429)', codes.at(-1) === 429 && codes[0] === 200, codes.at(-1))

let fail = 0
for (const [label, ok, got] of results) { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(48)} → ${got}`) }
console.log(fail ? `${fail} échec(s)` : `${results.length}/${results.length} PASS`)
process.exitCode = fail ? 1 : 0
