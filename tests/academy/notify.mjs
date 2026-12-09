// Offline test of the automatic notifications (functions/notify.js): in-memory Firestore, no network,
// no real data.  Run: node tests/academy/notify.mjs
import { makeNotifier } from '../../functions/notify.js'

const store = new Map()
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v), get: k => clone(v?.[k]) })
const ref = path => ({
  path,
  get: async () => snap(path, store.get(path)),
  create: async d => { if (store.has(path)) { const e = new Error('6 ALREADY_EXISTS: Document already exists'); e.code = 6; throw e } store.set(path, clone(d)) },
})
const query = (name, filters = []) => ({
  where: (f, _op, v) => query(name, [...filters, [f, v]]),
  get: async () => {
    const docs = [...store.entries()].filter(([p, d]) => p.startsWith(name + '/') && p.split('/').length === name.split('/').length + 1 && filters.every(([f, v]) => d[f] === v)).map(([p, d]) => snap(p, d))
    return { docs, size: docs.length, empty: docs.length === 0 }
  },
})
const db = { doc: ref, collection: name => query(name) }
const FieldValue = { serverTimestamp: () => 'TS' }
const DAY = 86_400_000
let t = Date.UTC(2026, 11, 9, 15)
const nt = makeNotifier({ db, FieldValue, now: () => t })
const notifs = () => [...store.entries()].filter(([p]) => p.startsWith('notifications/')).map(([p, d]) => ({ id: p.slice(14), ...d }))
const of = (uid, kind) => notifs().filter(n => n.userId === uid && n.kind === kind)

store.set('formations/f1', { title: 'Design graphique' })
store.set('formationContent/f1/lessons/l1', {})
store.set('formationContent/f1/lessons/l2', {})
store.set('enrollments/a_f1', { userId: 'a', formationId: 'f1', createdAt: t - 20 * DAY })
store.set('enrollments/b_f1', { userId: 'b', formationId: 'f1', createdAt: t - 20 * DAY })
store.set('enrollments/c_f1', { userId: 'c', formationId: 'f1', status: 'suspended', createdAt: t - 20 * DAY })

const results = []
const check = (label, ok, got) => results.push([label, ok, got])

// Enrollment
check('Inscription : notification créée', await nt.enrollmentCreated('a_f1', store.get('enrollments/a_f1')) === true && of('a', 'inscription').length === 1, of('a', 'inscription'))
check('Inscription : pas de doublon (même événement)', await nt.enrollmentCreated('a_f1', store.get('enrollments/a_f1')) === false && of('a', 'inscription').length === 1, of('a', 'inscription').length)
const n0 = of('a', 'inscription')[0]
check('Notification : champs conformes aux règles', Object.keys(n0).sort().join() === 'body,createdAt,createdBy,id,kind,link,read,title,userId' && n0.read === false && n0.createdBy === 'system' && n0.link === '/cours/f1', n0)

// Payment
const order = { kind: 'formation', status: 'paid', userId: 'b', itemId: 'f1', itemName: 'Design graphique', amount: 5000, currency: 'HTG' }
check('Paiement : pending → paid notifié', await nt.orderWritten('o1', { ...order, status: 'pending' }, order) === true && of('b', 'paiement').length === 1, of('b', 'paiement'))
check('Paiement : paid → paid (autre modification) ignoré', await nt.orderWritten('o1', order, { ...order, note: 'x' }) === false, of('b', 'paiement').length)
check('Paiement : commande en attente ignorée', await nt.orderWritten('o2', null, { ...order, status: 'pending' }) === false, 0)
check('Paiement : commande Meru ignorée', await nt.orderWritten('o3', null, { ...order, kind: 'meru' }) === false, 0)
check('Paiement : montant affiché', /5\s?000 HTG/.test(of('b', 'paiement')[0]?.body ?? ''), of('b', 'paiement')[0]?.body)

// New lesson: active students only, one per day
let sent = await nt.lessonCreated('f1')
check('Nouvelle leçon : élèves actifs seulement (pas le suspendu)', sent === 2 && of('c', 'lecon').length === 0, sent)
sent = await nt.lessonCreated('f1')
check('Nouvelle leçon : une seule par jour', sent === 0, sent)
store.set('notificationPrefs/b', { lecon: false })
t += DAY
sent = await nt.lessonCreated('f1')
check('Nouvelle leçon : préférence de l’élève respectée', sent === 1 && of('b', 'lecon').length === 1 && of('a', 'lecon').length === 2, sent)

// Formation finished
check('Terminée : pas encore toutes les leçons', await nt.progressWritten({ userId: 'a', formationId: 'f1', completed: ['l1'] }, null) === false, 0)
check('Terminée : toutes les leçons → notifié', await nt.progressWritten({ userId: 'a', formationId: 'f1', completed: ['l1', 'l2'] }, { completed: ['l1'] }) === true, of('a', 'termine'))
check('Terminée : une seule fois', await nt.progressWritten({ userId: 'a', formationId: 'f1', completed: ['l1', 'l2'] }, { completed: ['l1'] }) === false && of('a', 'termine').length === 1, of('a', 'termine').length)
check('Terminée : écriture sans nouvelle leçon ignorée', await nt.progressWritten({ userId: 'b', formationId: 'f1', completed: ['l1', 'l2'] }, { completed: ['l1', 'l2'] }) === false, 0)

// Exam result
const at = { userId: 'a', examId: 'e1', formationId: 'f1', examTitle: 'Examen final', status: 'graded', percent: 80, passed: true }
check('Examen : corrigé → notifié', await nt.attemptWritten('t1', { ...at, status: 'in-progress' }, at) === true && /80 %/.test(of('a', 'examen')[0]?.body ?? ''), of('a', 'examen'))
check('Examen : en attente de correction ignoré', await nt.attemptWritten('t2', null, { ...at, status: 'pending' }) === false, 0)
check('Examen : aperçu admin ignoré', await nt.attemptWritten('t3', null, { ...at, preview: true }) === false, 0)

// Certificate
check('Certificat : notifié', await nt.certificateCreated('GA-2026-ABCD2345', { userId: 'a', status: 'valid', formationTitle: 'Design graphique' }) === true && of('a', 'certificat')[0]?.link === '/certificat/GA-2026-ABCD2345', of('a', 'certificat'))

store.set('progress/a_f1', { userId: 'a', formationId: 'f1', completed: ['l1', 'l2'], updatedAt: t - 10 * DAY })
// Reminders: b (no progress, enrolled 20+ days ago) gets one; a finished → none; c suspended → none
sent = await nt.reminders()
check('Rappel : seulement l’élève inactif non terminé', sent === 1 && of('b', 'rappel').length === 1 && of('a', 'rappel').length === 0 && of('c', 'rappel').length === 0, notifs().filter(n => n.kind === 'rappel'))
sent = await nt.reminders()
check('Rappel : pas deux fois dans la même période', sent === 0, sent)
store.set('progress/b_f1', { userId: 'b', formationId: 'f1', completed: ['l1'], updatedAt: t - DAY })
t += 30 * DAY
store.set('progress/b_f1', { userId: 'b', formationId: 'f1', completed: ['l1'], updatedAt: t - DAY })
check('Rappel : activité récente → pas de rappel', await nt.reminders() === 0, 0)
store.set('notificationPrefs/b', { lecon: false, rappel: false })
store.set('progress/b_f1', { userId: 'b', formationId: 'f1', completed: ['l1'], updatedAt: t - 20 * DAY })
check('Rappel : désactivé par l’élève', await nt.reminders() === 0, 0)

// Admin switches
store.set('settings/notifications', { inscription: false, rappel: true, reminderDays: 3 })
check('Admin : type désactivé → rien', await nt.enrollmentCreated('b_f1', store.get('enrollments/b_f1')) === false && of('b', 'inscription').length === 0, 0)
store.set('notificationPrefs/b', {})
check('Admin : délai de rappel configurable', await nt.reminders() === 1, of('b', 'rappel').length)
check('Identifiants sûrs (pas de / dans les ids)', notifs().every(n => /^[A-Za-z0-9_-]+$/.test(n.id)), notifs().map(n => n.id))

let fail = 0
for (const [label, ok, got] of results) { console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}`); if (!ok) { fail++; console.log('     ', JSON.stringify(got)) } }
console.log(`\n${results.length - fail}/${results.length} réussis`)
process.exit(fail ? 1 : 0)
