// Offline test of quizzes, exams and certificates (functions/exams.js): in-memory Firestore, no network,
// no real data.  Run: node tests/academy/exams.mjs
import { makeExams, maskName, CODE_RE } from '../../functions/exams.js'

const store = new Map(), logs = []
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v), get: k => clone(v?.[k]) })
const ref = path => ({
  path,
  get: async () => snap(path, store.get(path)),
  set: async d => { store.set(path, clone(d)) },
  update: async d => { store.set(path, { ...store.get(path), ...clone(d) }) },
})
const query = (name, filters = [], lim = Infinity) => ({
  where: (f, _op, v) => query(name, [...filters, [f, v]], lim),
  limit: n => query(name, filters, n),
  get: async () => {
    const docs = [...store.entries()].filter(([p, d]) => p.startsWith(name + '/') && p.split('/').length === name.split('/').length + 1 && filters.every(([f, v]) => d[f] === v)).slice(0, lim).map(([p, d]) => snap(p, d))
    return { docs, empty: docs.length === 0 }
  },
})
const db = {
  doc: ref,
  collection: name => name === 'adminLogs' ? { add: async d => { logs.push(d) } } : query(name),
  runTransaction: async fn => {
    const writes = []
    const out = await fn({ get: async r => r.get(), set: (r, d) => writes.push([r.path, d]) })
    for (const [p, d] of writes) store.set(p, clone(d))
    return out
  },
}
const FieldValue = { serverTimestamp: () => 'TS' }
let t = 1_800_000_000_000, n = 0
const ex = makeExams({ db, FieldValue, now: () => t, newId: () => `attempt${++n}` })

store.set('admins/admin', {})
store.set('users/a', { fullName: 'Jean-Marc Pierre Louis' })
store.set('users/b', { fullName: 'Marie Joseph' })
store.set('settings/certificates', { delivery: 'auto' }) // automatic mode first; manual mode tested at the end
store.set('formations/f1', { title: 'Design graphique', certificate: true, certRequireLessons: true, certExamId: 'e1' })
store.set('formationContent/f1/lessons/l1', { title: 'L1' })
store.set('formationContent/f1/lessons/l2', { title: 'L2' })
store.set('enrollments/a_f1', { userId: 'a', formationId: 'f1' })
store.set('progress/a_f1', { completed: ['l1', 'l2'] })
const questions = [
  { id: 'q1', type: 'single', prompt: 'Couleur primaire ?', choices: [{ id: 'c1', text: 'Rouge' }, { id: 'c2', text: 'Vert clair' }], correct: ['c1'], points: 2 },
  { id: 'q2', type: 'multiple', prompt: 'Formats vectoriels ?', choices: [{ id: 'a', text: 'SVG' }, { id: 'b', text: 'PDF' }, { id: 'c', text: 'JPG' }], correct: ['a', 'b'], points: 2 },
  { id: 'q3', type: 'truefalse', prompt: 'Le noir est une couleur ?', correct: ['true'], points: 1 },
]
store.set('exams/e1', { formationId: 'f1', title: 'Examen final', published: true, passingScore: 60, maxAttempts: 2, durationMinutes: 30, shuffle: true, questionCount: 0, questions })
store.set('exams/e2', { formationId: 'f1', title: 'Brouillon', published: false, questions })
store.set('exams/e3', { formationId: 'f1', title: 'Rédaction', published: true, passingScore: 50, maxAttempts: 0, questions: [{ id: 't1', type: 'text', prompt: 'Expliquez le contraste.', points: 4 }, { id: 't2', type: 'truefalse', prompt: 'Vrai ?', correct: ['true'], points: 1 }] })

const results = []
const check = (label, ok, got) => results.push([label, ok, got])

let r = await ex.list('b', { formationId: 'f1' }); check('Non inscrit : liste refusée', r[0] === 403, r[0])
r = await ex.list('a', { formationId: 'f1' }); check('Inscrit : seuls les examens publiés', r[0] === 200 && r[1].exams.map(e => e.id).sort().join() === 'e1,e3', r[1].exams?.map(e => e.id))
r = await ex.start('b', { examId: 'e1' }); check('Non inscrit : examen refusé', r[0] === 403, r[0])
r = await ex.start('a', { examId: 'e2' }); check('Examen non publié : refusé', r[0] === 404, r[0])
r = await ex.start('a', { examId: 'e1' })
check('Démarrage : questions envoyées', r[0] === 200 && r[1].questions.length === 3, r[0])
check('Les bonnes réponses ne sont JAMAIS envoyées', !JSON.stringify(r[1]).includes('correct'), '')
check('Durée : heure limite fixée par le serveur', r[1].deadline === t + 30 * 60_000, r[1].deadline)
const a1 = r[1].attemptId
r = await ex.start('a', { examId: 'e1' }); check('Reprise de la tentative en cours (pas de nouvelle tentative)', r[1].attemptId === a1 && r[1].resumed, r[1].attemptId)
r = await ex.submit('b', { attemptId: a1, answers: {} }); check('Soumettre la tentative d’un autre : refusé', r[0] === 404, r[0])
r = await ex.submit('a', { attemptId: a1, answers: { q1: ['c2'], q2: ['a'], q3: ['true'] } })
check('Correction auto : 1/5 → 20 %, échec', r[0] === 200 && r[1].percent === 20 && r[1].passed === false, `${r[1].percent} %`)
check('Choix multiple incomplet = faux', r[1].detail.q2 === 'wrong', r[1].detail.q2)
check('Pas de certificat sans réussite', !r[1].certificate && ![...store.keys()].some(k => k.startsWith('certificates/')), r[1].certificate)
r = await ex.submit('a', { attemptId: a1, answers: {} }); check('Soumettre deux fois : refusé', r[0] === 409, r[0])
t += 1000; r = await ex.start('a', { examId: 'e1' }); const a2 = r[1].attemptId
t += 31 * 60_000 + 61_000; r = await ex.submit('a', { attemptId: a2, answers: { q1: ['c1'], q2: ['a', 'b'], q3: ['true'] } })
check('Après la durée (+1 min) : refusé, 0 %', r[1].expired === true && r[1].percent === 0, r[1].percent)
r = await ex.start('a', { examId: 'e1' }); check('Nombre de tentatives atteint (2) : refusé', r[0] === 409 && r[1].error === 'no-attempts-left', r[1].error)
store.set('exams/e1', { ...store.get('exams/e1'), maxAttempts: 3 })
r = await ex.start('a', { examId: 'e1' }); const a3 = r[1].attemptId
store.set('progress/a_f1', { completed: ['l1'] })
r = await ex.submit('a', { attemptId: a3, answers: { q1: ['c1'], q2: ['b', 'a'], q3: ['true'] } })
check('Réussite 100 %', r[1].percent === 100 && r[1].passed, r[1].percent)
check('… mais leçons pas toutes terminées → pas de certificat', !r[1].certificate, r[1].certificate)
r = await ex.claim('a', { formationId: 'f1' }); check('Demande de certificat : refusée, il manque les leçons', r[0] === 409 && r[1].missing.join() === 'lessons', r[1].missing)
store.set('progress/a_f1', { completed: ['l1', 'l2'] })
r = await ex.claim('a', { formationId: 'f1' }); const code = r[1].code
check('Conditions remplies : certificat délivré', r[0] === 200 && CODE_RE.test(code), code)
r = await ex.claim('a', { formationId: 'f1' }); check('Un seul certificat valide par formation', r[1].code === code, r[1].code)
r = await ex.claim('b', { formationId: 'f1' }); check('Non inscrit : pas de certificat', r[0] === 409, r[0])
r = await ex.verify({ code }); check('Vérification publique : valide', r[1].found && r[1].status === 'valid' && r[1].formationTitle === 'Design graphique', r[1].status)
check('… nom partiellement masqué, aucune donnée personnelle', r[1].holder === 'Jean-Marc P. L.' && !JSON.stringify(r[1]).includes('userId'), r[1].holder)
r = await ex.verify({ code: 'GA-2026-ZZZZZZZZ' }); check('Code inconnu : introuvable', r[1].found === false, r[1].found)
r = await ex.verify({ code: "'; DROP" }); check('Code invalide : introuvable', r[1].found === false, r[1].found)
r = await ex.revoke('a', { code, reason: 'x' }); check('Étudiant : révocation refusée', r[0] === 403, r[0])
r = await ex.revoke('admin', { code, reason: 'Fraude constatée' }); r = await ex.verify({ code })
check('Admin : révocation → affiché « révoqué »', r[1].status === 'revoked', r[1].status)
check('Révocation inscrite au journal', logs.some(l => l.collection === 'certificates' && l.after?.status === 'revoked'), logs.length)
r = await ex.adminIssue('a', { userId: 'b', formationId: 'f1' }); check('Étudiant : délivrance manuelle refusée', r[0] === 403, r[0])
r = await ex.adminIssue('admin', { userId: 'b', formationId: 'f1' }); check('Admin : délivrance manuelle', r[0] === 200 && r[1].created && store.get(`certificates/${r[1].code}`).source === 'manual', r[0])
// Free-text question: manual correction.
r = await ex.start('a', { examId: 'e3' }); const a4 = r[1].attemptId
r = await ex.submit('a', { attemptId: a4, answers: { t1: 'Le contraste…', t2: ['true'] } })
check('Réponse libre : en attente de correction', r[1].status === 'pending-review' && !r[1].passed, r[1].status)
r = await ex.grade('a', { attemptId: a4, points: { t1: 4 } }); check('Étudiant : correction refusée', r[0] === 403, r[0])
r = await ex.grade('admin', { attemptId: a4, points: { t1: 9 } }); check('Note au-delà du barème : refusée', r[0] === 400, r[0])
r = await ex.grade('admin', { attemptId: a4, points: { t1: 2 } }); check('Correction manuelle : 3/5 = 60 %, réussi', r[0] === 200 && r[1].percent === 60 && r[1].passed, r[1].percent)
check('maskName', maskName('Marie') === 'Marie' && maskName('') === '', '')

// Manual delivery (default mode): name + WhatsApp request, then the admin issues with that name.
store.set('settings/certificates', { delivery: 'manual' })
store.set('users/c', { fullName: 'Compte C' })
store.set('formations/f2', { title: 'Montage vidéo', certificate: true, certRequireLessons: true })
store.set('formationContent/f2/lessons/m1', { title: 'M1' })
store.set('enrollments/c_f2', { userId: 'c', formationId: 'f2' })
store.set('progress/c_f2', { completed: [] })
r = await ex.claim('c', { formationId: 'f2' }); check('Manuel : pas éligible → leçons manquantes', r[0] === 409 && r[1].error === 'not-eligible', r[1])
store.set('progress/c_f2', { completed: ['m1'] })
r = await ex.claim('c', { formationId: 'f2' }); check('Manuel : pas de délivrance automatique', r[0] === 409 && r[1].error === 'manual', r[1])
r = await ex.request('c', { formationId: 'f2', fullName: 'Paul', whatsapp: '+509 3700 0000' }); check('Demande : nom complet obligatoire', r[0] === 400 && r[1].error === 'bad-name', r[1])
r = await ex.request('c', { formationId: 'f2', fullName: 'Paul Saint-Fleur', whatsapp: '12' }); check('Demande : numéro WhatsApp invalide', r[0] === 400 && r[1].error === 'bad-whatsapp', r[1])
r = await ex.request('b', { formationId: 'f2', fullName: 'Marie Joseph', whatsapp: '+509 3700 0000' }); check('Demande : non inscrit refusé', r[0] === 409, r[0])
r = await ex.request('c', { formationId: 'f2', fullName: '  Paul   Saint-Fleur ', whatsapp: '+509 37-00 00 00' })
const rq = store.get('certificateRequests/c_f2')
check('Demande enregistrée (nom nettoyé, numéro chiffres)', r[0] === 200 && rq?.status === 'pending' && rq.fullName === 'Paul Saint-Fleur' && rq.whatsapp === '+50937000000', rq)
r = await ex.adminIssue('admin', { userId: 'c', formationId: 'f2' }); const c2 = r[1].code
check('Admin délivre : nom de la demande imprimé', r[0] === 200 && store.get(`certificates/${c2}`)?.studentName === 'Paul Saint-Fleur', store.get(`certificates/${c2}`)?.studentName)
check('Demande marquée « délivrée » avec le numéro', store.get('certificateRequests/c_f2')?.status === 'issued' && store.get('certificateRequests/c_f2')?.code === c2, store.get('certificateRequests/c_f2'))
r = await ex.request('c', { formationId: 'f2', fullName: 'Autre Nom', whatsapp: '+50937000001' }); check('Après délivrance : demande non modifiable', r[1].status === 'issued' && r[1].code === c2 && store.get('certificateRequests/c_f2').fullName === 'Paul Saint-Fleur', r[1])

let fail = 0
for (const [label, ok, got] of results) { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(56)} → ${typeof got === 'object' ? JSON.stringify(got) : got}`) }
console.log(fail ? `${fail} échec(s)` : `${results.length}/${results.length} PASS`)
process.exitCode = fail ? 1 : 0
