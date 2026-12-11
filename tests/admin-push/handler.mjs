// Offline test of the admin push notifications (functions/admin-push.js): in-memory Firestore,
// fake push sender. No network, no real notification, no real data.  Run: node tests/admin-push/handler.mjs
import { describe, makeAdminPush } from '../../functions/admin-push.js'

const results = []
const check = (label, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(62)} ${detail}`)

// ---------- In-memory Firestore ----------
const store = new Map()
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const ref = path => ({
  path,
  get: async () => { const v = store.get(path); return { id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v), get: k => v?.[k], ref: ref(path) } },
  set: async d => { store.set(path, clone(d)) },
  update: async d => { store.set(path, { ...(store.get(path) ?? {}), ...clone(d) }) },
  delete: async () => { store.delete(path) },
})
const db = {
  doc: ref,
  collection: col => ({ limit: () => ({ get: async () => {
    const docs = [...store.keys()].filter(k => k.startsWith(col + '/') && k.split('/').length === 2).map(k => ({ id: k.split('/')[1], data: () => clone(store.get(k)), get: f => store.get(k)?.[f], ref: ref(k) }))
    return { docs, size: docs.length }
  } }) }),
}
const FieldValue = { serverTimestamp: () => 'ts' }
const tokens = { 'tok-admin': 'ADM', 'tok-client': 'CLI' }
const auth = { verifyIdToken: async t => { if (!tokens[t]) throw new Error('bad'); return { uid: tokens[t] } } }
store.set('admins/ADM', { role: 'owner' })

const sent = []
const gone = new Set()
const send = async (sub, payload) => { if (gone.has(sub.endpoint)) { const e = new Error('Gone'); e.statusCode = 410; throw e } sent.push({ endpoint: sub.endpoint, msg: JSON.parse(payload) }) }
const push = makeAdminPush({ db, auth, send, FieldValue })
const req = (action, token, body) => ({ method: 'POST', path: `/api/adminpush/${action}`, headers: token ? { authorization: `Bearer ${token}` } : {}, body })
const sub = n => ({ endpoint: `https://fcm.googleapis.com/fcm/send/device-${n}`, keys: { p256dh: 'BKey' + n, auth: 'auth' + n } })

// ---------- describe(): which changes notify ----------
const dep = { userName: 'Alice Test', amount: 1500, currency: 'HTG', methodName: 'NatCash', status: 'pending' }
let m = describe('deposits', 'd1', null, dep)
check('Dépôt en attente créé : notifie', m?.title === 'Nouveau dépôt à vérifier' && m.url === '/#depots', m?.body)
check('Dépôt : montant et moyen dans le texte', /1\s?500 HTG/.test(m?.body) && /NatCash/.test(m?.body))
check('Dépôt modifié (validé par l’admin) : rien', describe('deposits', 'd1', null, null) === null)
check('Dépôt déjà approuvé à la création : rien', describe('deposits', 'd2', null, { ...dep, status: 'approved' }) === null)
m = describe('withdrawals', 'w1', null, { userName: 'Bob', amount: 25, currency: 'USD', methodName: 'USDT', status: 'pending' })
check('Retrait en attente : notifie', m?.title === 'Demande de retrait' && /\$25\.00/.test(m.body) && m.url === '/#retraits', m?.body)
m = describe('orders', 'o1', null, { userName: 'Carl', itemName: 'Canva Pro', amount: 2500, currency: 'HTG', method: 'MonCash', status: 'pending', kind: 'formation' })
check('Paiement formation à vérifier : notifie', m?.title === 'Paiement à vérifier' && m.url === '/#demandes', m?.body)
const meru = { userName: 'Dan', itemName: 'Recharge Meru', amount: 1000, currency: 'HTG', status: 'paid', fulfillment: 'pending', kind: 'meru' }
m = describe('orders', 'o2', null, meru)
check('Recharge payée par solde : « à effectuer »', m?.title === 'Recharge à effectuer' && m.url === '/#recharges', m?.body)
check('Recharge déjà signalée, autre modif : rien', describe('orders', 'o2', meru, { ...meru, note: 'x' }) === null)
check('Recharge livrée (done) : rien', describe('orders', 'o2', meru, { ...meru, fulfillment: 'done' }) === null)
m = describe('orders', 'o3', { ...meru, status: 'pending' }, meru)
check('Paiement validé puis recharge à faire : notifie', m?.title === 'Recharge à effectuer')
check('Paiement validé (formation) : rien', describe('orders', 'o1', { status: 'pending', kind: 'formation' }, { status: 'paid', kind: 'formation' }) === null)
const rev = { userId: 'U1', name: 'Eve', rating: 5, text: 'Très bon service', published: false }
m = describe('testimonials', 'U1', null, rev)
check('Avis client envoyé : notifie', m?.title === 'Nouvel avis client à publier' && m.url === '/#avis' && /5\/5/.test(m.body), m?.body)
check('Avis publié par l’admin : rien', describe('testimonials', 'U1', rev, { ...rev, published: true }) === null)
check('Avis ajouté par l’admin (sans client) : rien', describe('testimonials', 't9', null, { name: 'X', text: 'y', published: false }) === null)
check('Avis modifié par le client : notifie', describe('testimonials', 'U1', rev, { ...rev, text: 'Modifié' })?.title === 'Nouvel avis client à publier')
check('Avis inchangé : rien', describe('testimonials', 'U1', rev, { ...rev }) === null)
m = describe('examAttempts', 'a1', { status: 'in-progress' }, { status: 'pending-review', examTitle: 'Examen final Canva' })
check('Examen à corriger : notifie', m?.title === 'Examen à corriger' && /Canva/.test(m.body) && m.url === '/#academy', m?.body)
check('Essai d’examen par l’admin (preview) : rien', describe('examAttempts', 'a2', { status: 'in-progress' }, { status: 'pending-review', preview: true }) === null)
check('Examen déjà en attente : rien', describe('examAttempts', 'a1', { status: 'pending-review' }, { status: 'pending-review', score: 3 }) === null)
m = describe('certificateRequests', 'c1', null, { status: 'pending', fullName: 'Fanny Test', formationTitle: 'Canva' })
check('Demande de certificat : notifie', m?.title === 'Demande de certificat' && /Fanny Test/.test(m.body), m?.body)
check('Certificat délivré : rien', describe('certificateRequests', 'c1', { status: 'pending' }, { status: 'issued' }) === null)
check('Texte client avec balises : tronqué, pas de HTML interprété', describe('deposits', 'd3', null, { ...dep, userName: '<b>' + 'x'.repeat(200) }).body.length < 140)

// ---------- HTTP endpoint ----------
let r = await push.handle(req('subscribe', null, { subscription: sub(1) }))
check('Abonnement sans connexion : refusé', r[0] === 401, String(r[0]))
r = await push.handle(req('subscribe', 'tok-client', { subscription: sub(1) }))
check('Abonnement par un client (pas admin) : refusé', r[0] === 403, String(r[0]))
r = await push.handle({ ...req('subscribe', 'tok-admin', { subscription: sub(1) }), method: 'GET' })
check('Méthode GET : refusée', r[0] === 405)
r = await push.handle(req('subscribe', 'tok-admin', { subscription: { endpoint: 'http://evil.example/x', keys: { p256dh: 'a', auth: 'b' } } }))
check('Adresse non HTTPS : refusée', r[0] === 400)
r = await push.handle(req('subscribe', 'tok-admin', { subscription: { endpoint: sub(1).endpoint } }))
check('Abonnement sans clés : refusé', r[0] === 400)
r = await push.handle(req('subscribe', 'tok-admin', { subscription: sub(1), device: 'Android' }))
check('Admin abonne son téléphone', r[0] === 200)
await push.handle(req('subscribe', 'tok-admin', { subscription: sub(1), device: 'Android' }))
check('Même appareil abonné deux fois : une seule entrée', [...store.keys()].filter(k => k.startsWith('adminPushSubs/')).length === 1)
await push.handle(req('subscribe', 'tok-admin', { subscription: sub(2), device: 'PC' }))
r = await push.handle(req('test', 'tok-admin', { subscription: sub(2) }))
check('Notification de test : envoyée à cet appareil seulement', r[1].ok === true && sent.length === 1 && sent[0].endpoint === sub(2).endpoint)

// ---------- Delivery ----------
sent.length = 0
r = await push.onChange('deposits', 'd1', null, dep)
check('Nouveau dépôt : envoyé aux 2 appareils', r.sent === 2 && sent.length === 2, JSON.stringify(r))
check('Contenu reçu : titre, texte, lien', sent[0].msg.title === 'Nouveau dépôt à vérifier' && sent[0].msg.url === '/#depots' && sent[0].msg.tag === 'depot-d1')
sent.length = 0
r = await push.onChange('deposits', 'd1', dep, { ...dep, status: 'approved' })
check('Changement sans action requise : rien envoyé', r.skipped === true && sent.length === 0)
gone.add(sub(1).endpoint)
r = await push.onChange('withdrawals', 'w2', null, { userName: 'Bob', amount: 10, currency: 'HTG', methodName: 'MonCash', status: 'pending' })
check('Appareil désinstallé (410) : retiré automatiquement', r.removed === 1 && !store.has(`adminPushSubs/${[...store.keys()].find(k => k.includes('adminPushSubs')) ? '' : ''}`) && [...store.keys()].filter(k => k.startsWith('adminPushSubs/')).length === 1, JSON.stringify(r))
r = await push.handle(req('unsubscribe', 'tok-admin', { subscription: sub(2) }))
check('Désactivation : appareil retiré', r[0] === 200 && [...store.keys()].filter(k => k.startsWith('adminPushSubs/')).length === 0)
sent.length = 0
r = await push.onChange('deposits', 'd4', null, dep)
check('Aucun appareil abonné : rien envoyé, pas d’erreur', r.sent === 0 && sent.length === 0)
check('Clés des appareils jamais renvoyées au navigateur', !JSON.stringify(await push.handle(req('subscribe', 'tok-admin', { subscription: sub(3) }))).includes('BKey'))

console.log(results.join('\n'))
const failed = results.filter(x => x.startsWith('FAIL')).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
