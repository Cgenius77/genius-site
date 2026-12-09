// Offline test of the Bunny Stream server logic (functions/bunny.js): in-memory Firestore and a fake
// Bunny API. No network, no Bunny account, no real data.  Run: node tests/bunny/handler.mjs
import { createHash } from 'node:crypto'
import { makeBunnyHandler, uploadSignature, GUID_RE } from '../../functions/bunny.js'

const store = new Map()
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, get: k => v?.[k], data: () => v })
const logs = []
const db = {
  doc: path => ({ get: async () => snap(path, store.get(path)) }),
  collection: name => {
    if (name === 'adminLogs') return { add: async d => { logs.push(d) } }
    const filters = []
    const q = {
      select: () => q, limit: () => q,
      where: (f, _op, v) => { filters.push([f, v]); return q },
      get: async () => ({ docs: [...store.entries()].filter(([p, d]) => p.startsWith(name + '/') && p.split('/').length === name.split('/').length + 1 && filters.every(([f, v]) => d[f] === v)).map(([p, d]) => snap(p, d)) }),
    }
    return q
  },
}
const FieldValue = { serverTimestamp: () => 'TS' }
const tokens = { admin: 'ADMIN', a: 'STUDENT_A', b: 'STUDENT_B', s: 'STUDENT_S' }
const verifyIdToken = async t => { const uid = Object.entries(tokens).find(([, v]) => v === t)?.[0]; if (!uid) throw new Error('bad'); return { uid } }
const VID = '11111111-2222-3333-4444-555555555555', VID2 = '99999999-2222-3333-4444-555555555555'
const videos = new Map([[VID, { guid: VID, title: 'Leçon 1', status: 4, encodeProgress: 100, length: 300, storageSize: 1e8 }], [VID2, { guid: VID2, title: 'Libre', status: 3, encodeProgress: 40 }]])
const client = {
  create: async title => { const guid = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'; videos.set(guid, { guid, title, status: 0 }); return videos.get(guid) },
  get: async id => videos.get(id) ?? null,
  list: async () => ({ items: [...videos.values()], totalItems: videos.size }),
  remove: async id => { videos.delete(id); return {} },
}
store.set('admins/admin', { role: 'admin' })
store.set('formations/f1', { title: 'F1' })
store.set('formationContent/f1/lessons/l1', { title: 'Leçon 1', bunnyVideoId: VID })
store.set('formationContent/f1/lessons/l2', { title: 'Sans vidéo' })
store.set('enrollments/a_f1', { userId: 'a', formationId: 'f1' })
store.set('enrollments/s_f1', { userId: 's', formationId: 'f1', status: 'suspended' })
const config = { libraryId: '759', apiKey: 'API-SECRET', tokenKey: 'TOKEN-SECRET' }
const NOW = 1_800_000_000_000
const handler = makeBunnyHandler({ db, FieldValue, verifyIdToken, config, client, now: () => NOW })

const call = async (path, token, body = {}, method = 'POST', h = handler) => {
  let code = 0, out = null
  const res = { set() {}, status(c) { code = c; return this }, json(d) { out = d; return this } }
  await h({ method, path, body, headers: token ? { authorization: `Bearer ${token}` } : {} }, res)
  return { code, out }
}
const results = []
const check = (label, ok, got) => results.push([label, ok, got])

let r = await call('/api/bunny/play', tokens.a, { formationId: 'f1', lessonId: 'l1' })
const exp = Math.floor(NOW / 1000) + 7200
check('Inscrit : lien de lecture signé', r.code === 200 && r.out.url.includes(`token=${createHash('sha256').update(`TOKEN-SECRET${VID}${exp}`).digest('hex')}&expires=${exp}`), r.code)
check('Le lien ne contient aucune clé', r.code === 200 && !r.out.url.includes('SECRET'), r.out?.url?.slice(0, 60))
r = await call('/api/bunny/play', tokens.b, { formationId: 'f1', lessonId: 'l1' }); check('Non inscrit : refusé', r.code === 403, r.code)
r = await call('/api/bunny/play', tokens.s, { formationId: 'f1', lessonId: 'l1' }); check('Suspendu : refusé', r.code === 403 && r.out.error === 'suspended', r.code)
r = await call('/api/bunny/play', null, { formationId: 'f1', lessonId: 'l1' }); check('Sans connexion : refusé', r.code === 401, r.code)
r = await call('/api/bunny/play', 'FAUX', { formationId: 'f1', lessonId: 'l1' }); check('Jeton invalide : refusé', r.code === 401, r.code)
r = await call('/api/bunny/play', tokens.a, { formationId: 'f1', lessonId: 'l2' }); check('Leçon sans vidéo Bunny : 404', r.code === 404, r.code)
r = await call('/api/bunny/play', tokens.a, { formationId: '../admins', lessonId: 'l1' }); check('Identifiant piégé : refusé', r.code === 400, r.code)
r = await call('/api/bunny/play', tokens.admin, { formationId: 'f1', lessonId: 'l1' }); check('Admin : lecture autorisée', r.code === 200, r.code)
r = await call('/api/bunny/admin/upload', tokens.a, { title: 'x' }); check('Étudiant : import refusé', r.code === 403, r.code)
r = await call('/api/bunny/admin/delete', tokens.a, { videoId: VID2 }); check('Étudiant : suppression refusée', r.code === 403 && videos.has(VID2), r.code)
r = await call('/api/bunny/admin/list', tokens.b); check('Étudiant : liste refusée', r.code === 403, r.code)
r = await call('/api/bunny/admin/upload', tokens.admin, { title: 'Nouvelle vidéo' })
const uexp = Math.floor(NOW / 1000) + 6 * 3600
check('Admin : import → signature TUS correcte', r.code === 200 && GUID_RE.test(r.out.videoId) && r.out.signature === uploadSignature('759', 'API-SECRET', uexp, r.out.videoId) && !JSON.stringify(r.out).includes('SECRET'), r.code)
check('Import inscrit au journal', logs.some(l => l.action === 'create' && l.actorId === 'admin'), logs.length)
r = await call('/api/bunny/admin/status', tokens.admin, { videoId: VID2 }); check('Admin : statut (encodage 40 %)', r.code === 200 && r.out.status === 'transcoding' && r.out.progress === 40, r.out?.status)
r = await call('/api/bunny/admin/list', tokens.admin); check('Admin : liste des vidéos', r.code === 200 && r.out.items.length === 3, r.out?.items?.length)
r = await call('/api/bunny/admin/delete', tokens.admin, { videoId: VID }); check('Suppression refusée si une leçon l’utilise', r.code === 409 && videos.has(VID), r.code)
r = await call('/api/bunny/admin/delete', tokens.admin, { videoId: VID2 }); check('Admin : suppression d’une vidéo libre', r.code === 200 && !videos.has(VID2), r.code)
check('Suppression inscrite au journal', logs.some(l => l.action === 'delete' && l.docId === VID2), logs.length)
r = await call('/api/bunny/admin/status', tokens.admin, { videoId: 'pas-un-guid' }); check('Identifiant vidéo invalide : refusé', r.code === 400, r.code)
r = await call('/api/bunny/play', tokens.a, {}, 'GET'); check('Méthode GET refusée', r.code === 405, r.code)
const off = makeBunnyHandler({ db, FieldValue, verifyIdToken, config: { libraryId: '', apiKey: '', tokenKey: '' }, client })
r = await call('/api/bunny/play', tokens.a, { formationId: 'f1', lessonId: 'l1' }, 'POST', off); check('Bunny non configuré : 503 propre', r.code === 503, r.code)

let fail = 0
for (const [label, ok, got] of results) { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${got}`) }
console.log(fail ? `${fail} échec(s)` : `${results.length}/${results.length} PASS`)
process.exitCode = fail ? 1 : 0
