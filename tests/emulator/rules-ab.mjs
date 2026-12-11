// Firestore rules tested on the LOCAL Firebase Emulator (fake project "demo-genius", throwaway data in memory).
// Two test customers A and B, one test admin ADM. Nothing reaches the real project.
// Run (Java needed):  firebase emulators:exec --only firestore --project demo-genius "node tests/emulator/rules-ab.mjs"
const HOST = process.env.FIRESTORE_EMULATOR_HOST
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-genius'
if (!HOST || !PROJECT.startsWith('demo-')) { console.error('À lancer avec firebase emulators:exec sur un projet demo-*'); process.exit(1) }
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`

// ---------- helpers ----------
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
// The emulator accepts unsigned ID tokens: same claims as a real Firebase Auth token.
const tokenFor = (uid, verified = true) => {
  const now = Math.floor(Date.now() / 1000)
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: uid, user_id: uid, auth_time: now, iat: now, exp: now + 3600, email: `${uid.toLowerCase()}@example.com`, email_verified: verified, firebase: { sign_in_provider: 'password', identities: {} } })}.`
}
const AUTH = { A: tokenFor('A'), B: tokenFor('B'), ADM: tokenFor('ADM'), owner: 'owner' } // "owner" = emulator admin bypass, used only to seed

function val(v) {
  if (v === null) return { nullValue: null }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(val) } }
  return { mapValue: { fields: fields(v) } }
}
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]))
const headers = who => ({ 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${AUTH[who]}` } : {}) })
const req = async (who, method, path, body) => (await fetch(`${BASE}${path}`, { method, headers: headers(who), body: body && JSON.stringify(body) })).status
const get = (who, path) => req(who, 'GET', `/${path}`)
const set = (who, path, data) => req(who, 'PATCH', `/${path}`, { fields: fields(data) })
const patch = (who, path, data) => req(who, 'PATCH', `/${path}?${Object.keys(data).map(k => `updateMask.fieldPaths=${k}`).join('&')}`, { fields: fields(data) })
const create = (who, col, id, data) => req(who, 'POST', `/${col}?documentId=${id}`, { fields: fields(data) })
const del = (who, path) => req(who, 'DELETE', `/${path}`)
const list = (who, col, where) => req(who, 'POST', ':runQuery', { structuredQuery: { from: [{ collectionId: col }], ...(where ? { where: { fieldFilter: { field: { fieldPath: where[0] }, op: 'EQUAL', value: val(where[1]) } } } : {}) } })
const commit = (who, writes) => req(who, 'POST', ':commit', { writes: writes.map(([path, data]) => ({ update: { name: `projects/${PROJECT}/databases/(default)/documents/${path}`, fields: fields(data) } })) })

// ---------- throwaway data ----------
const old = new Date('2026-11-01T10:00:00Z')
const seed = {
  'admins/ADM': { role: 'admin' },
  'users/A': { fullName: 'Client A', phone: '+50900000001', email: 'a@example.com', role: 'client', referredBy: null, referralCode: null, createdAt: old },
  'users/B': { fullName: 'Client B', phone: '+50900000002', email: 'b@example.com', role: 'client', referredBy: null, referralCode: null, createdAt: old },
  'users/ADM': { fullName: 'Admin Test', phone: '', email: 'adm@example.com', role: 'client', referredBy: null, referralCode: null, createdAt: old },
  'wallets/A': { htg: 1000, usd: 10 },
  'wallets/B': { htg: 5000, usd: 0 },
  'deposits/dA': { userId: 'A', userName: 'Client A', methodId: 'natcash', amount: 500, currency: 'HTG', reference: 'TXA001', status: 'pending' },
  'deposits/dB': { userId: 'B', userName: 'Client B', methodId: 'natcash', amount: 700, currency: 'HTG', reference: 'TXB001', status: 'pending' },
  'orders/oA': { userId: 'A', kind: 'formation', itemId: 'f1', amount: 2000, currency: 'HTG', status: 'pending' },
  'orders/oB': { userId: 'B', kind: 'formation', itemId: 'f1', amount: 2000, currency: 'HTG', status: 'paid' },
  'withdrawals/wB': { userId: 'B', amount: 1000, currency: 'HTG', account: '50930000002', status: 'pending' },
  'withdrawalQr/wB': { userId: 'B', image: 'data:image/jpeg;base64,AAAA' },
  'depositProofs/dB': { userId: 'B', image: 'data:image/jpeg;base64,AAAA' },
  'enrollments/B_f1': { userId: 'B', formationId: 'f1', formationName: 'F1', orderId: 'oB' },
  'progress/B_f1': { userId: 'B', formationId: 'f1', completed: [], lastLessonId: '', notes: {} },
  'notifications/nB': { userId: 'B', title: 'Privé B', body: '', read: false },
  'moncashPayments/mcB': { userId: 'B', amount: 500, status: 'paid' },
  'emailOtp/A': { hash: 'x', attempts: 0 },
  'adminLogs/l1': { collection: 'wallets', docId: 'B', actorRole: 'admin' },
  'serviceIncome/s1': { service: 'Boost', amount: 1000, currency: 'HTG' },
  'exams/e1': { formationId: 'f1', questions: [] },
  'formations/f1': { title: 'F1', price: 2000, currency: 'HTG', published: true },
  'formationContent/f1/lessons/l1': { title: 'Leçon payante', videoUrl: 'https://example.com/secret' },
  'settings/withdrawals': { enabled: true },
  'settings/meru': { rate: 144, feePercent: 7, min: 500, max: 150000, enabled: true },
}
for (const [path, data] of Object.entries(seed)) if ((await set('owner', path, data)) !== 200) { console.error('seed failed', path); process.exit(1) }

// ---------- checks ----------
const results = []
const expect = async (group, label, kind, statusPromise) => {
  const status = await statusPromise
  const allowed = status === 200
  const ok = kind === 'ALLOW' ? allowed : status === 403
  results.push({ group, label, kind, status, ok })
}

const G1 = 'A li pwòp done li'
await expect(G1, 'A lit son profil', 'ALLOW', get('A', 'users/A'))
await expect(G1, 'A lit son solde', 'ALLOW', get('A', 'wallets/A'))
await expect(G1, 'A lit son dépôt', 'ALLOW', get('A', 'deposits/dA'))
await expect(G1, 'A liste ses dépôts (filtre userId == A)', 'ALLOW', list('A', 'deposits', ['userId', 'A']))
await expect(G1, 'A lit sa commande', 'ALLOW', get('A', 'orders/oA'))
await expect(G1, 'A modifie son nom', 'ALLOW', patch('A', 'users/A', { fullName: 'Client A2' }))

const G2 = 'A mande done prive B'
await expect(G2, 'A lit le profil de B', 'DENY', get('A', 'users/B'))
await expect(G2, 'A lit le solde de B', 'DENY', get('A', 'wallets/B'))
await expect(G2, 'A lit le dépôt de B', 'DENY', get('A', 'deposits/dB'))
await expect(G2, 'A lit la preuve de dépôt de B', 'DENY', get('A', 'depositProofs/dB'))
await expect(G2, 'A liste les dépôts de B (filtre userId == B)', 'DENY', list('A', 'deposits', ['userId', 'B']))
await expect(G2, 'A liste tous les dépôts (sans filtre)', 'DENY', list('A', 'deposits'))
await expect(G2, 'A lit la commande de B', 'DENY', get('A', 'orders/oB'))
await expect(G2, 'A lit le retrait de B', 'DENY', get('A', 'withdrawals/wB'))
await expect(G2, 'A lit le QR de retrait de B', 'DENY', get('A', 'withdrawalQr/wB'))
await expect(G2, 'A lit l’inscription de B', 'DENY', get('A', 'enrollments/B_f1'))
await expect(G2, 'A lit la progression de B', 'DENY', get('A', 'progress/B_f1'))
await expect(G2, 'A lit une notification de B', 'DENY', get('A', 'notifications/nB'))
await expect(G2, 'A lit un paiement MonCash de B', 'DENY', get('A', 'moncashPayments/mcB'))
await expect(G2, 'A modifie le profil de B', 'DENY', patch('A', 'users/B', { fullName: 'Pirate' }))
await expect(G2, 'Visiteur non connecté lit le profil de A', 'DENY', get(null, 'users/A'))

const G3 = 'A ekri dirèkteman sou balans li'
await expect(G3, 'A met son solde HTG à 99 999', 'DENY', patch('A', 'wallets/A', { htg: 99999 }))
await expect(G3, 'A ajoute 1 USD à son solde', 'DENY', patch('A', 'wallets/A', { usd: 11 }))
await expect(G3, 'A remplace tout son portefeuille', 'DENY', set('A', 'wallets/A', { htg: 1000000, usd: 1000 }))
await expect(G3, 'A débite sans commande (lastOrderId inventé)', 'DENY', patch('A', 'wallets/A', { htg: 900, lastOrderId: 'fake' }))
await expect(G3, 'A supprime son portefeuille', 'DENY', del('A', 'wallets/A'))
await expect(G3, 'A valide son propre dépôt', 'DENY', patch('A', 'deposits/dA', { status: 'approved' }))
await expect(G3, 'A crée une commande déjà « payée » sans débit', 'DENY', create('A', 'orders', 'oFake', { userId: 'A', kind: 'formation', itemId: 'f1', itemName: 'F1', amount: 2000, currency: 'HTG', status: 'paid', paidWith: 'wallet', reference: '', userName: 'A', userPhone: '', userEmail: '', referredBy: null, method: 'Solde', createdAt: new Date() }))
await expect(G3, 'A se donne accès à une formation', 'DENY', create('A', 'enrollments', 'A_f1', { userId: 'A', formationId: 'f1', formationName: 'F1', orderId: 'oA', createdAt: new Date() }))
await expect(G3, 'A lit une leçon payante directement', 'DENY', get('A', 'formationContent/f1/lessons/l1'))

const G4 = 'A mande aksè ak done admin'
await expect(G4, 'A lit le journal admin', 'DENY', get('A', 'adminLogs/l1'))
await expect(G4, 'A liste le journal admin', 'DENY', list('A', 'adminLogs'))
await expect(G4, 'A lit la liste des admins', 'DENY', get('A', 'admins/ADM'))
await expect(G4, 'A s’ajoute comme admin', 'DENY', create('A', 'admins', 'A', { role: 'admin' }))
await expect(G4, 'A lit les revenus des services', 'DENY', get('A', 'serviceIncome/s1'))
await expect(G4, 'A lit un examen (avec réponses)', 'DENY', get('A', 'exams/e1'))
await expect(G4, 'A lit son code OTP (hash)', 'DENY', get('A', 'emailOtp/A'))
await expect(G4, 'A met les retraits en pause', 'DENY', patch('A', 'settings/withdrawals', { enabled: false }))
await expect(G4, 'A change les frais Meru', 'DENY', patch('A', 'settings/meru', { feePercent: 0 }))
await expect(G4, 'A se promeut agent', 'DENY', patch('A', 'users/A', { role: 'agent' }))
await expect(G4, 'A crédite le solde de B', 'DENY', patch('A', 'wallets/B', { htg: 0 }))

const G5 = 'Admin otorize fè travay li'
await expect(G5, 'Admin lit le solde de B', 'ALLOW', get('ADM', 'wallets/B'))
await expect(G5, 'Admin liste tous les dépôts', 'ALLOW', list('ADM', 'deposits'))
await expect(G5, 'Admin lit la preuve de dépôt de B', 'ALLOW', get('ADM', 'depositProofs/dB'))
await expect(G5, 'Admin lit le journal admin', 'ALLOW', get('ADM', 'adminLogs/l1'))
await expect(G5, 'Admin valide le dépôt de B et crédite son solde (même opération)', 'ALLOW', commit('ADM', [['deposits/dB', { ...seed['deposits/dB'], status: 'approved', reviewedBy: 'ADM' }], ['wallets/B', { htg: 5700, usd: 0, updatedBy: 'ADM' }]]))
await expect(G5, 'Admin marque le retrait de B payé', 'ALLOW', patch('ADM', 'withdrawals/wB', { status: 'paid' }))
await expect(G5, 'Admin met les retraits en pause', 'ALLOW', patch('ADM', 'settings/withdrawals', { enabled: false, updatedBy: 'ADM' }))
await expect(G5, 'Admin change le taux Meru (valeur valide)', 'ALLOW', patch('ADM', 'settings/meru', { rate: 145 }))
await expect(G5, 'Admin promeut B agent', 'ALLOW', patch('ADM', 'users/B', { role: 'agent' }))
await expect(G5, 'Admin lit une leçon payante', 'ALLOW', get('ADM', 'formationContent/f1/lessons/l1'))
await expect(G5, 'Admin ne peut pas mettre un solde négatif', 'DENY', patch('ADM', 'wallets/B', { htg: -5 }))
await expect(G5, 'Admin ne peut pas créer d’admin depuis le site (console seulement)', 'DENY', create('ADM', 'admins', 'B', { role: 'admin' }))

// ---------- report ----------
let group = ''
for (const r of results) {
  if (r.group !== group) { group = r.group; console.log(`\n== ${group}`) }
  console.log(`${r.ok ? 'PASE ' : 'ECHWE'}  ${r.label}  (atann ${r.kind === 'ALLOW' ? 'aksepte' : 'refize'}, HTTP ${r.status})`)
}
const failed = results.filter(r => !r.ok).length
console.log(`\n${results.length - failed}/${results.length} pase`)
process.exit(failed ? 1 : 0)
