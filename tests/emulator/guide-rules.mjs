// Guide vidéo rules (guideVideos, settings/welcomeVideo) on the LOCAL Firestore emulator (demo project, throwaway data).
// Run: firebase emulators:exec --only firestore --project demo-genius "node tests/emulator/guide-rules.mjs"
const HOST = process.env.FIRESTORE_EMULATOR_HOST
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-genius'
if (!HOST || !PROJECT.startsWith('demo-')) { console.error('À lancer avec firebase emulators:exec sur un projet demo-*'); process.exit(1) }
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const tokenFor = uid => {
  const now = Math.floor(Date.now() / 1000)
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: uid, user_id: uid, auth_time: now, iat: now, exp: now + 3600, email: `${uid.toLowerCase()}@example.com`, email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } })}.`
}
const AUTH = { A: tokenFor('A'), ADM: tokenFor('ADM'), owner: 'owner' }
function val(v) {
  if (v === null) return { nullValue: null }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  return { mapValue: { fields: fields(v) } }
}
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]))
const headers = who => ({ 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${AUTH[who]}` } : {}) })
const req = async (who, method, path, body) => (await fetch(`${BASE}${path}`, { method, headers: headers(who), body: body && JSON.stringify(body) })).status
const get = (who, path) => req(who, 'GET', `/${path}`)
const set = (who, path, data) => req(who, 'PATCH', `/${path}`, { fields: fields(data) })
const del = (who, path) => req(who, 'DELETE', `/${path}`)
const query = (who, where) => req(who, 'POST', ':runQuery', { structuredQuery: { from: [{ collectionId: 'guideVideos' }], ...(where ? { where: { fieldFilter: { field: { fieldPath: where[0] }, op: 'EQUAL', value: val(where[1]) } } } : {}) } })

const now = new Date()
const gv = (o = {}) => ({ title: 'Créer mon compte', description: 'Étape par étape', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', category: 'compte', order: 1, published: true, updatedAt: now, ...o })
const wv = (o = {}) => ({ enabled: true, url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Bienvenue', text: '', version: 1, updatedAt: now, ...o })
await set('owner', 'admins/ADM', { role: 'admin' })
await set('owner', 'guideVideos/pub', gv())
await set('owner', 'guideVideos/hid', gv({ published: false }))
await set('owner', 'settings/welcomeVideo', wv())

const ok = s => s === 200, no = s => s === 403
const cases = [
  ['Visiteur lit un tutoriel publié', ok, () => get(null, 'guideVideos/pub')],
  ['Visiteur lit un tutoriel masqué', no, () => get(null, 'guideVideos/hid')],
  ['Visiteur liste les tutoriels publiés (requête du site)', ok, () => query(null, ['published', true])],
  ['Visiteur liste tous les tutoriels', no, () => query(null)],
  ['Admin liste tous les tutoriels', ok, () => query('ADM')],
  ['Admin lit un tutoriel masqué', ok, () => get('ADM', 'guideVideos/hid')],
  ['Client ajoute un tutoriel', no, () => set('A', 'guideVideos/x1', gv())],
  ['Admin ajoute un tutoriel', ok, () => set('ADM', 'guideVideos/x2', gv())],
  ['Admin ajoute un Short avec ?si=', ok, () => set('ADM', 'guideVideos/x3', gv({ url: 'https://youtube.com/shorts/dQw4w9WgXcQ?si=abc' }))],
  ['Admin ajoute un lien youtu.be avec ?t=', ok, () => set('ADM', 'guideVideos/x4', gv({ url: 'https://youtu.be/dQw4w9WgXcQ?t=30' }))],
  ['Admin ajoute un lien non YouTube', no, () => set('ADM', 'guideVideos/x5', gv({ url: 'https://evil.example.com/watch?v=dQw4w9WgXcQ' }))],
  ['Admin ajoute un faux domaine youtube', no, () => set('ADM', 'guideVideos/x6', gv({ url: 'https://youtube.com.evil.io/watch?v=dQw4w9WgXcQ' }))],
  ['Admin ajoute un champ inconnu', no, () => set('ADM', 'guideVideos/x7', gv({ html: '<script>' }))],
  ['Admin met un thème inconnu', no, () => set('ADM', 'guideVideos/x8', gv({ category: 'x' }))],
  ['Admin met un titre vide', no, () => set('ADM', 'guideVideos/x9', gv({ title: '' }))],
  ['Client supprime un tutoriel', no, () => del('A', 'guideVideos/pub')],
  ['Admin supprime un tutoriel', ok, () => del('ADM', 'guideVideos/x2')],
  ['Visiteur lit la vidéo d’accueil', ok, () => get(null, 'settings/welcomeVideo')],
  ['Client modifie la vidéo d’accueil', no, () => set('A', 'settings/welcomeVideo', wv({ version: 9 }))],
  ['Admin enregistre la vidéo d’accueil', ok, () => set('ADM', 'settings/welcomeVideo', wv({ version: 2 }))],
  ['Admin désactive sans vidéo', ok, () => set('ADM', 'settings/welcomeVideo', wv({ enabled: false, url: '', version: 2 }))],
  ['Admin active sans lien', no, () => set('ADM', 'settings/welcomeVideo', wv({ url: '' }))],
  ['Admin met un lien non YouTube en accueil', no, () => set('ADM', 'settings/welcomeVideo', wv({ url: 'https://example.com/x' }))],
  ['Admin met une version 0', no, () => set('ADM', 'settings/welcomeVideo', wv({ version: 0 }))],
]
let failed = 0
for (const [label, expect, run] of cases) {
  const status = await run(); const pass = expect(status); if (!pass) failed++
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${label} (${status})`)
}
console.log(`\n${cases.length - failed}/${cases.length} OK`)
process.exit(failed ? 1 : 0)
