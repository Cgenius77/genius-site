// Phase 6 — security test of the Firestore rules against the real project, with a throwaway user.
// Part 1: plain customer (must be refused everywhere sensitive).
// Part 2: the same user temporarily listed in admins/ (owner credential) to check the admin-side
// validations (commissions locked, field formats). Everything is deleted at the end.
// Existing real settings documents are never overwritten (write tests skipped if they exist).
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
// Run from the project root (see tests/README.md). Owner operations use the Firebase CLI login
// stored on this computer; the web API key is read from .env.local (never committed).
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }

const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const s = v => ({ stringValue: v }), n = v => ({ doubleValue: v }), b = v => ({ booleanValue: v }), nul = { nullValue: null }
const arr = vals => ({ arrayValue: { values: vals.map(s) } })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })

const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `v2-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
if (!UID) { console.log('signup failed', su); process.exit(1) }
const OTHER = `zz-other-${rnd}`
await ownerReq(`users/${UID}`, 'PATCH', { fields: { fullName: s('Test V2'), phone: s(''), email: s(''), role: s('client'), referredBy: nul, referralCode: nul } })
await ownerReq(`users/${OTHER}`, 'PATCH', { fields: { fullName: s('Autre'), phone: s(''), email: s(''), role: s('client'), referredBy: nul, referralCode: nul } })
await ownerReq(`services/zz-hidden-${rnd}`, 'PATCH', { fields: { category: s('design'), name: s('Service masqué test'), description: s('Ne doit pas être lisible'), icon: s('pen'), price: s(''), bullets: arr([]), group: s('identite'), order: n(999), published: b(false) } })

const res = r => r.ok ? 'ALLOWED' : r.json().then(j => 'DENIED (' + (j.error?.status ?? r.status) + ')')
const as = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(res)
const anon = (path) => fetch(`${BASE}/${path}`).then(res)
const query = (token, structuredQuery) => fetch(`${BASE}:runQuery`, { method: 'POST', headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery }) }).then(res)
const svc = (extra = {}) => ({ fields: { category: s('design'), name: s('Test service'), description: s('Description de test'), icon: s('pen'), price: s(''), bullets: arr([]), group: s('identite'), order: n(1), published: b(true), ...extra } })
const createIn = (col, id, body) => as(`${col}?documentId=${id}`, 'POST', body)

const results = []
const t = (label, expected, got) => results.push([label, expected, got])

// ---------- Part 1: customer ----------
t('Client : créer un service', 'DENIED', await createIn('services', `zz-a-${rnd}`, svc()))
t('Client : créer un chiffre clé', 'DENIED', await createIn('stats', `zz-a-${rnd}`, { fields: { value: s('999+'), label: s('faux'), order: n(1) } }))
t('Client : créer un témoignage', 'DENIED', await createIn('testimonials', `zz-a-${rnd}`, { fields: { name: s('Faux client'), role: s(''), text: s('Témoignage inventé de test'), rating: n(5), order: n(1), published: b(true) } }))
t('Client : activer les commissions', 'DENIED', await as('settings/affiliation', 'PATCH', { fields: { servicesRate: n(50), formationsRate: nul, agentsRate: nul, commissionsEnabled: b(true) } }))
t('Client : modifier les délais', 'DENIED', await as('settings/delivery', 'PATCH', { fields: { times: { mapValue: { fields: { x: s('1 h') } } } } }))
t('Client : se déclarer admin', 'DENIED', await createIn('admins', UID, { fields: {} }))
t('Client : se passer agent', 'DENIED', await as(`users/${UID}?updateMask.fieldPaths=role`, 'PATCH', { fields: { role: s('agent') } }))
t('Client : modifier son nom (autorisé)', 'ALLOWED', await as(`users/${UID}?updateMask.fieldPaths=fullName`, 'PATCH', { fields: { fullName: s('Test V2 bis') } }))
t('Client : lire le profil d’un autre', 'DENIED', await as(`users/${OTHER}`, 'GET'))
t('Client : se créditer 10 000 HTG', 'DENIED', await createIn('wallets', UID, { fields: { htg: n(10000), usd: n(0) } }))
t('Client : dépôt de 0 HTG', 'DENIED', await createIn('deposits', `zz-d-${rnd}`, { fields: { userId: s(UID), userName: s('T'), userEmail: s(''), methodId: s('moncash'), methodName: s('MonCash'), amount: n(0), currency: s('HTG'), reference: s('ABCD1234'), hasProof: b(false), status: s('pending') } }))
t('Client : dépôt déjà « approuvé »', 'DENIED', await createIn('deposits', `zz-d2-${rnd}`, { fields: { userId: s(UID), userName: s('T'), userEmail: s(''), methodId: s('moncash'), methodName: s('MonCash'), amount: n(500), currency: s('HTG'), reference: s('ABCD1234'), hasProof: b(false), status: s('approved') } }))
t('Client : mettre le boost à 1 HTG', 'DENIED', await as('settings/boost', 'PATCH', { fields: { facebookPlans: { arrayValue: { values: [{ mapValue: { fields: { id: s('jour'), title: s('Plan test'), duration: s('24 heures'), options: { arrayValue: { values: [{ mapValue: { fields: { views: s('1K'), price: n(1) } } }] } } } } }] } }, tiktokDaily: { arrayValue: { values: [] } } } }))
const reviewBody = (pub) => ({ fields: { name: s('Client test'), role: s(''), text: s('Très bon service, merci !'), rating: n(5), order: n(0), published: b(pub), userId: s(UID) } })
const reviewCommit = (pub, id = UID) => fetch(`https://firestore.googleapis.com/v1/${P}:commit`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name: `${P}/testimonials/${id}`, ...reviewBody(pub) }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } }] }) }).then(res)
t('Client : publier directement son avis', 'DENIED', await reviewCommit(true))
t('Client : déposer un avis au nom d’un autre', 'DENIED', await reviewCommit(false, OTHER))
t('Client : déposer son avis (en attente)', 'ALLOWED', await reviewCommit(false))
t('Client : relire son propre avis', 'ALLOWED', await as(`testimonials/${UID}`, 'GET'))
t('Client : se publier lui-même ensuite', 'DENIED', await as(`testimonials/${UID}?updateMask.fieldPaths=published`, 'PATCH', { fields: { published: b(true) } }))
t('Visiteur : lire l’avis non validé', 'DENIED', await anon(`testimonials/${UID}`))
t('Visiteur : ancienne règle settings/catalog', 'DENIED', await anon('settings/catalog'))
const heroImg = (image, extra = {}) => ({ fields: { image: s(image), order: n(999), ...extra } })
t('Client : ajouter une image d’accueil', 'DENIED', await createIn('heroImages', `zz-a-${rnd}`, heroImg('data:image/webp;base64,AAAA')))
t('Visiteur : lire les images d’accueil', 'ALLOWED', await query(null, { from: [{ collectionId: 'heroImages' }] }))
t('Client : ajouter une image de service', 'DENIED', await createIn('serviceImages', `zz-a-${rnd}`, { fields: { thumb: s('data:image/webp;base64,AAAA') } }))
t('Client : remplacer une grande image de service', 'DENIED', await createIn('serviceImagesFull', `zz-a-${rnd}`, { fields: { image: s('data:image/jpeg;base64,AAAA') } }))
t('Visiteur : lire les images de service', 'ALLOWED', await query(null, { from: [{ collectionId: 'serviceImages' }] }))
t('Visiteur : lire un service masqué', 'DENIED', await anon(`services/zz-hidden-${rnd}`))
t('Visiteur : lister tous les services', 'DENIED', await query(null, { from: [{ collectionId: 'services' }] }))
t('Visiteur : lister les services publiés', 'ALLOWED', await query(null, { from: [{ collectionId: 'services' }], where: { fieldFilter: { field: { fieldPath: 'published' }, op: 'EQUAL', value: b(true) } } }))
t('Visiteur : lire les chiffres clés', 'ALLOWED', await query(null, { from: [{ collectionId: 'stats' }] }))
t('Visiteur : lister tous les témoignages', 'DENIED', await query(null, { from: [{ collectionId: 'testimonials' }] }))

// ---------- Part 2: temporary admin ----------
await ownerReq(`admins/${UID}`, 'PATCH', { fields: { note: s('compte de test temporaire') } })
t('Admin : créer un service valide', 'ALLOWED', await createIn('services', `zz-b-${rnd}`, svc()))
t('Admin : service, catégorie inconnue', 'DENIED', await createIn('services', `zz-c-${rnd}`, svc({ category: s('pirate') })))
t('Admin : service, champ en trop', 'DENIED', await createIn('services', `zz-e-${rnd}`, svc({ hack: s('x') })))
t('Admin : image d’accueil valide', 'ALLOWED', await createIn('heroImages', `zz-b-${rnd}`, heroImg('data:image/webp;base64,AAAA')))
t('Admin : image d’accueil, lien externe', 'DENIED', await createIn('heroImages', `zz-c-${rnd}`, heroImg('https://example.com/x.png')))
t('Admin : image d’accueil trop lourde', 'DENIED', await createIn('heroImages', `zz-d-${rnd}`, heroImg('data:image/webp;base64,' + 'A'.repeat(210000))))
t('Client-admin : supprimer l’image de test', 'ALLOWED', await as(`heroImages/zz-b-${rnd}`, 'DELETE'))
t('Admin : miniature de service valide', 'ALLOWED', await createIn('serviceImages', `zz-b-${rnd}`, { fields: { thumb: s('data:image/webp;base64,AAAA') } }))
t('Admin : miniature de service, lien externe', 'DENIED', await createIn('serviceImages', `zz-c-${rnd}`, { fields: { thumb: s('https://example.com/x.png') } }))
t('Admin : miniature de service trop lourde', 'DENIED', await createIn('serviceImages', `zz-d-${rnd}`, { fields: { thumb: s('data:image/webp;base64,' + 'A'.repeat(61000)) } }))
t('Admin : miniature de service, champ en trop', 'DENIED', await createIn('serviceImages', `zz-e-${rnd}`, { fields: { thumb: s('data:image/webp;base64,AAAA'), hack: s('x') } }))
t('Admin : grande image de service valide', 'ALLOWED', await createIn('serviceImagesFull', `zz-b-${rnd}`, { fields: { image: s('data:image/jpeg;base64,AAAA') } }))
t('Visiteur : lire la grande image de service', 'ALLOWED', await anon(`serviceImagesFull/zz-b-${rnd}`))
t('Admin : supprimer l’image de service', 'ALLOWED', await as(`serviceImages/zz-b-${rnd}`, 'DELETE'))
t('Admin : chiffre clé valide', 'ALLOWED', await createIn('stats', `zz-b-${rnd}`, { fields: { value: s('10+'), label: s('test'), order: n(1) } }))
t('Admin : chiffre clé trop long', 'DENIED', await createIn('stats', `zz-c-${rnd}`, { fields: { value: s('x'.repeat(30)), label: s('test'), order: n(1) } }))
t('Admin : témoignage note 7/5', 'DENIED', await createIn('testimonials', `zz-c-${rnd}`, { fields: { name: s('Test'), role: s(''), text: s('Texte de test valide'), rating: n(7), order: n(1), published: b(false) } }))
t('Admin : témoignage valide', 'ALLOWED', await createIn('testimonials', `zz-b-${rnd}`, { fields: { name: s('Test'), role: s(''), text: s('Texte de test valide'), rating: n(5), order: n(1), published: b(false) } }))
t('Admin : activer les commissions', 'DENIED', await as('settings/affiliation', 'PATCH', { fields: { servicesRate: n(10), formationsRate: nul, agentsRate: nul, commissionsEnabled: b(true) } }))
t('Admin : taux de 150 %', 'DENIED', await as('settings/affiliation', 'PATCH', { fields: { servicesRate: n(150), formationsRate: nul, agentsRate: nul, commissionsEnabled: b(false) } }))
const affExists = (await ownerReq('settings/affiliation', 'GET')).ok
const delExists = (await ownerReq('settings/delivery', 'GET')).ok
if (!affExists) t('Admin : taux valides (doc de test)', 'ALLOWED', await as('settings/affiliation', 'PATCH', { fields: { servicesRate: n(10), formationsRate: nul, agentsRate: nul, commissionsEnabled: b(false) } }))
else t('Admin : taux valides', 'SKIPPED', 'SKIPPED (réglages réels existants, non modifiés)')
if (!delExists) t('Admin : délais valides (doc de test)', 'ALLOWED', await as('settings/delivery', 'PATCH', { fields: { times: { mapValue: { fields: { 'creation-de-logo': s('48 h') } } } } }))
else t('Admin : délais valides', 'SKIPPED', 'SKIPPED (réglages réels existants, non modifiés)')
const boostExists = (await ownerReq('settings/boost', 'GET')).ok
t('Admin : tarifs boost, champ en trop', 'DENIED', await as('settings/boost', 'PATCH', { fields: { ...({ fields: { facebookPlans: { arrayValue: { values: [{ mapValue: { fields: { id: s('jour'), title: s('Plan test'), duration: s('24 heures'), options: { arrayValue: { values: [{ mapValue: { fields: { views: s('1K'), price: n(1) } } }] } } } } }] } }, tiktokDaily: { arrayValue: { values: [] } } } }).fields, hack: s('x') } }))
if (!boostExists) t('Admin : tarifs boost valides (doc de test)', 'ALLOWED', await as('settings/boost', 'PATCH', { fields: { facebookPlans: { arrayValue: { values: [{ mapValue: { fields: { id: s('jour'), title: s('Plan test'), duration: s('24 heures'), options: { arrayValue: { values: [{ mapValue: { fields: { views: s('1K'), price: n(1) } } }] } } } } }] } }, tiktokDaily: { arrayValue: { values: [] } } } }))
else t('Admin : tarifs boost valides', 'SKIPPED', 'SKIPPED (tarifs réels existants, non modifiés)')
t('Admin : publier l’avis du client', 'ALLOWED', await as(`testimonials/${UID}?updateMask.fieldPaths=published&updateMask.fieldPaths=order`, 'PATCH', { fields: { published: b(true), order: n(1) } }))
t('Visiteur : lire l’avis une fois publié', 'ALLOWED', await anon(`testimonials/${UID}`))
t('Admin : se donner les droits admin à un autre', 'DENIED', await createIn('admins', OTHER, { fields: {} }))

for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(46)} → ${got}`)
console.log(`${results.filter(([, e, g]) => g.startsWith(e)).length}/${results.length} conformes`)

// ---------- cleanup ----------
await ownerReq(`admins/${UID}`, 'DELETE')
for (const col of ['heroImages', 'services', 'stats', 'testimonials', 'deposits', 'serviceImages', 'serviceImagesFull']) for (const p of ['a', 'b', 'c', 'd', 'd2', 'e']) await ownerReq(`${col}/zz-${p}-${rnd}`, 'DELETE')
await ownerReq(`services/zz-hidden-${rnd}`, 'DELETE')
if (!affExists) await ownerReq('settings/affiliation', 'DELETE')
if (!delExists) await ownerReq('settings/delivery', 'DELETE')
if (!boostExists) await ownerReq('settings/boost', 'DELETE')
for (const p of [`users/${UID}`, `users/${OTHER}`, `wallets/${UID}`, `admins/${OTHER}`, `testimonials/${UID}`, `testimonials/${OTHER}`]) await ownerReq(p, 'DELETE')
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
// Verify nothing is left behind.
const left = []
for (const p of [`heroImages/zz-b-${rnd}`, `serviceImages/zz-b-${rnd}`, `serviceImagesFull/zz-b-${rnd}`, `admins/${UID}`, `users/${UID}`, `testimonials/${UID}`, `services/zz-b-${rnd}`, `stats/zz-b-${rnd}`, `testimonials/zz-b-${rnd}`, `services/zz-hidden-${rnd}`]) if ((await ownerReq(p, 'GET')).ok) left.push(p)
if (!affExists && (await ownerReq('settings/affiliation', 'GET')).ok) left.push('settings/affiliation')
if (!delExists && (await ownerReq('settings/delivery', 'GET')).ok) left.push('settings/delivery')
if (!boostExists && (await ownerReq('settings/boost', 'GET')).ok) left.push('settings/boost')
console.log(left.length ? `LEFTOVER: ${left.join(', ')}` : 'cleanup done: nothing left (user, admin entry, test documents deleted)')
