// Quizzes, exams and certificates (Genius Agency Academy, phase 09). Everything that decides a grade or a
// certificate happens HERE, on the server:
//   - exams/{examId} (admin only, never readable by students) holds the questions AND the correct answers;
//     a student only ever receives the questions without the answers;
//   - examAttempts/{attemptId} and certificates/{code} are written only by the server;
//   - a certificate is issued automatically only when the formation's conditions are really met
//     (certificate enabled, all lessons finished if required, required exam passed), or manually by an admin.
import { randomBytes, randomInt } from 'node:crypto'

const ID_RE = /^[A-Za-z0-9_-]{1,128}$/
export const CODE_RE = /^GA-\d{4}-[A-Z2-9]{8}$/
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I: easy to read on paper
export const GRACE_MS = 60_000 // network delay allowed after the exam's end
export const TYPES = ['single', 'multiple', 'truefalse', 'text']

const shuffle = list => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]] } return a }
const ms = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0)
export const newCode = year => `GA-${year}-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`
// "Jean-Marc Pierre Louis" -> "Jean-Marc P. L." : enough to match a paper certificate, not a full identity.
// Certificate request (manual delivery): full name printed on the certificate + WhatsApp number to send it.
export const cleanName = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
export const cleanWhatsapp = v => { const d = String(v ?? '').replace(/[^\d+]/g, ''); const digits = d.replace(/\D/g, ''); return digits.length >= 8 && digits.length <= 15 ? (d.startsWith('+') ? '+' : '') + digits : '' }

export const maskName = name => {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return ''
  return [parts[0], ...parts.slice(1).map(p => `${p[0].toUpperCase()}.`)].join(' ')
}

// Questions as stored by the admin -> clean list (also protects against malformed data).
export function cleanQuestions(raw) {
  return (Array.isArray(raw) ? raw : []).slice(0, 200).map(q => {
    const type = TYPES.includes(q?.type) ? q.type : 'single'
    const choices = type === 'truefalse' ? [{ id: 'true', text: 'Vrai' }, { id: 'false', text: 'Faux' }]
      : type === 'text' ? [] : (Array.isArray(q?.choices) ? q.choices : []).slice(0, 12).map(c => ({ id: String(c?.id ?? ''), text: String(c?.text ?? '').slice(0, 500) })).filter(c => ID_RE.test(c.id))
    const correct = (Array.isArray(q?.correct) ? q.correct : []).map(String).filter(id => choices.some(c => c.id === id))
    return { id: String(q?.id ?? ''), type, prompt: String(q?.prompt ?? '').slice(0, 2000), choices, correct, points: Math.max(1, Math.min(100, Math.round(Number(q?.points) || 1))) }
  }).filter(q => ID_RE.test(q.id) && q.prompt)
}
// What a student may see of a question: never `correct`.
const publicQuestion = (q, mix) => ({ id: q.id, type: q.type, prompt: q.prompt, points: q.points, choices: q.type === 'single' || q.type === 'multiple' ? (mix ? shuffle(q.choices) : q.choices) : q.choices })

// Automatic correction. Multiple choice = all the right choices and none of the wrong ones.
export function gradeAnswers(questions, answers) {
  let auto = 0, max = 0, needsReview = false
  const detail = {}
  for (const q of questions) {
    max += q.points
    const a = answers[q.id]
    if (q.type === 'text') { needsReview = true; detail[q.id] = { result: 'review', points: null }; continue }
    const given = Array.isArray(a) ? [...new Set(a.map(String))].sort() : []
    const right = [...q.correct].sort()
    const ok = right.length > 0 && given.length === right.length && given.every((x, i) => x === right[i])
    if (ok) auto += q.points
    detail[q.id] = { result: ok ? 'correct' : 'wrong', points: ok ? q.points : 0 }
  }
  return { auto, max, needsReview, detail }
}
const cleanAnswers = (raw, questions) => {
  const out = {}
  for (const q of questions) {
    const a = raw?.[q.id]
    if (q.type === 'text') out[q.id] = typeof a === 'string' ? a.slice(0, 5000) : ''
    else out[q.id] = (Array.isArray(a) ? a : [a]).map(String).filter(id => q.choices.some(c => c.id === id)).slice(0, 12)
  }
  return out
}

export function makeExams({ db, FieldValue, now = () => Date.now(), newId = () => randomBytes(12).toString('base64url'), codeFor = newCode }) {
  const isAdmin = async uid => (await db.doc(`admins/${uid}`).get()).exists
  const enrolled = async (uid, fid) => { const e = await db.doc(`enrollments/${uid}_${fid}`).get(); return e.exists && (e.get('status') ?? 'active') === 'active' }
  const adminLog = (uid, collection, docId, action, after) => db.collection('adminLogs').add({ collection, docId, action, fields: [], before: null, after, actorType: 'admin', actorId: uid, actorRole: 'admin', userId: String(after?.userId ?? ''), at: FieldValue.serverTimestamp() })
  const userAttempts = async (uid, fid) => (await db.collection('examAttempts').where('userId', '==', uid).where('formationId', '==', fid).get()).docs.map(d => ({ id: d.id, ...d.data() }))
  const counts = a => a.status !== 'in-progress' || (a.deadline && a.deadline + GRACE_MS < now())

  // ---------- eligibility + issuing ----------
  // 'manual' (default): the student asks for the certificate (name + WhatsApp) and the admin issues and sends it.
  // 'auto': the server issues it as soon as the conditions are met.
  const deliveryMode = async () => { const c = await db.doc('settings/certificates').get(); return c.exists && c.get('delivery') === 'auto' ? 'auto' : 'manual' }

  async function eligibility(uid, fid) {
    const f = await db.doc(`formations/${fid}`).get()
    if (!f.exists || f.get('certificate') !== true) return { ok: false, missing: ['certificate-off'] }
    const missing = []
    if (!(await enrolled(uid, fid))) missing.push('not-enrolled')
    if (f.get('certRequireLessons') !== false) {
      const lessons = (await db.collection(`formationContent/${fid}/lessons`).get()).docs.map(d => d.id)
      const p = await db.doc(`progress/${uid}_${fid}`).get()
      const done = new Set(p.exists && Array.isArray(p.get('completed')) ? p.get('completed') : [])
      if (!lessons.length || lessons.some(id => !done.has(id))) missing.push('lessons')
    }
    const examId = String(f.get('certExamId') ?? '')
    if (examId) {
      const passed = (await userAttempts(uid, fid)).some(a => a.examId === examId && a.status === 'graded' && a.passed === true)
      if (!passed) missing.push('exam')
    }
    return { ok: missing.length === 0, missing, formation: f }
  }

  async function issue(uid, fid, { source, by = '', formation }) {
    const f = formation ?? await db.doc(`formations/${fid}`).get()
    const u = await db.doc(`users/${uid}`).get()
    const reqRef = db.doc(`certificateRequests/${uid}_${fid}`)
    const rq = await reqRef.get()
    // The name the student typed in the request wins over the account name.
    const studentName = cleanName((rq.exists && rq.get('fullName')) || (u.exists && (u.get('fullName') || u.get('name'))) || '')
    const out = await db.runTransaction(async tx => {
      const existing = await tx.get(db.collection('certificates').where('userId', '==', uid).where('formationId', '==', fid).where('status', '==', 'valid').limit(1))
      if (!existing.empty) return { code: existing.docs[0].id, created: false }
      const t = now(), code = codeFor(new Date(t).getUTCFullYear())
      tx.set(db.doc(`certificates/${code}`), {
        code, userId: uid, formationId: fid, studentName, formationTitle: String(f.get('title') ?? '').slice(0, 200),
        issuedAt: FieldValue.serverTimestamp(), issuedAtMs: t, status: 'valid', source, issuedBy: by,
      })
      return { code, created: true }
    })
    if (rq.exists && rq.get('status') === 'pending') await reqRef.update({ status: 'issued', code: out.code, issuedAt: now() })
    return out
  }
  const tryAuto = async (uid, fid) => {
    if (await deliveryMode() === 'manual') return null
    const e = await eligibility(uid, fid); return e.ok ? issue(uid, fid, { source: 'auto', formation: e.formation }) : null
  }

  // ---------- student ----------
  async function list(uid, { formationId }) {
    if (!ID_RE.test(String(formationId ?? ''))) return [400, { error: 'bad-request' }]
    if (!(await isAdmin(uid)) && !(await enrolled(uid, formationId))) return [403, { error: 'not-enrolled' }]
    const exams = (await db.collection('exams').where('formationId', '==', formationId).where('published', '==', true).get()).docs
    const attempts = await userAttempts(uid, formationId)
    const t = now()
    const items = exams.map(d => {
      const e = d.data(), qs = cleanQuestions(e.questions)
      const mine = attempts.filter(a => a.examId === d.id)
      const used = mine.filter(counts).length
      const graded = mine.filter(a => a.status === 'graded')
      const open = mine.find(a => a.status === 'in-progress' && !(a.deadline && a.deadline + GRACE_MS < t))
      return {
        id: d.id, title: String(e.title ?? ''), description: String(e.description ?? ''), durationMinutes: Number(e.durationMinutes ?? 0),
        passingScore: Number(e.passingScore ?? 0), maxAttempts: Number(e.maxAttempts ?? 0), questionCount: Number(e.questionCount) > 0 ? Math.min(Number(e.questionCount), qs.length) : qs.length,
        used, best: graded.length ? Math.max(...graded.map(a => Number(a.percent ?? 0))) : null, passed: graded.some(a => a.passed === true),
        pending: mine.some(a => a.status === 'pending-review'), inProgress: open ? open.id : '',
      }
    }).sort((a, b) => a.title.localeCompare(b.title, 'fr'))
    return [200, { exams: items }]
  }

  async function start(uid, { examId }) {
    if (!ID_RE.test(String(examId ?? ''))) return [400, { error: 'bad-request' }]
    const ex = await db.doc(`exams/${examId}`).get()
    if (!ex.exists || ex.get('published') !== true) return [404, { error: 'not-found' }]
    const e = ex.data(), fid = String(e.formationId ?? '')
    const admin = await isAdmin(uid)
    if (!admin && !(await enrolled(uid, fid))) return [403, { error: 'not-enrolled' }]
    const qs = cleanQuestions(e.questions)
    if (!qs.length) return [409, { error: 'empty-exam' }]
    const t = now()
    const mine = (await userAttempts(uid, fid)).filter(a => a.examId === examId)
    const open = mine.find(a => a.status === 'in-progress' && !(a.deadline && a.deadline + GRACE_MS < t))
    const byId = new Map(qs.map(q => [q.id, q]))
    const shuffleOn = e.shuffle === true
    if (open) {
      const questions = (open.questionIds ?? []).map(id => byId.get(id)).filter(Boolean).map(q => publicQuestion(q, false))
      return [200, { attemptId: open.id, deadline: open.deadline ?? null, title: String(e.title ?? ''), passingScore: Number(e.passingScore ?? 0), questions, resumed: true }]
    }
    const max = Number(e.maxAttempts ?? 0)
    if (!admin && max > 0 && mine.filter(counts).length >= max) return [409, { error: 'no-attempts-left' }]
    const count = Number(e.questionCount) > 0 ? Math.min(Number(e.questionCount), qs.length) : qs.length
    const picked = (shuffleOn ? shuffle(qs) : qs).slice(0, count)
    const duration = Math.max(0, Math.min(600, Number(e.durationMinutes ?? 0)))
    const deadline = duration > 0 ? t + duration * 60_000 : null
    const id = newId()
    await db.doc(`examAttempts/${id}`).set({
      userId: uid, examId, formationId: fid, examTitle: String(e.title ?? '').slice(0, 200), questionIds: picked.map(q => q.id),
      status: 'in-progress', startedAt: t, deadline, answers: {}, preview: admin,
    })
    return [200, { attemptId: id, deadline, title: String(e.title ?? ''), passingScore: Number(e.passingScore ?? 0), questions: picked.map(q => publicQuestion(q, shuffleOn)), resumed: false }]
  }

  async function submit(uid, { attemptId, answers }) {
    if (!ID_RE.test(String(attemptId ?? ''))) return [400, { error: 'bad-request' }]
    const ref = db.doc(`examAttempts/${attemptId}`)
    const at = await ref.get()
    if (!at.exists || at.get('userId') !== uid) return [404, { error: 'not-found' }]
    if (at.get('status') !== 'in-progress') return [409, { error: 'already-submitted' }]
    const ex = await db.doc(`exams/${at.get('examId')}`).get()
    if (!ex.exists) return [404, { error: 'not-found' }]
    const e = ex.data(), byId = new Map(cleanQuestions(e.questions).map(q => [q.id, q]))
    const questions = (at.get('questionIds') ?? []).map(id => byId.get(id)).filter(Boolean)
    const t = now(), deadline = at.get('deadline')
    if (deadline && t > deadline + GRACE_MS) {
      await ref.update({ status: 'graded', expired: true, score: 0, maxScore: questions.reduce((s, q) => s + q.points, 0), percent: 0, passed: false, submittedAt: t })
      return [200, { status: 'graded', expired: true, percent: 0, passed: false }]
    }
    const clean = cleanAnswers(answers, questions)
    const g = gradeAnswers(questions, clean)
    const passing = Number(e.passingScore ?? 0)
    const percent = g.max ? Math.round(g.auto / g.max * 100) : 0
    const status = g.needsReview ? 'pending-review' : 'graded'
    await ref.update({ status, answers: clean, detail: g.detail, autoScore: g.auto, score: g.auto, maxScore: g.max, percent, passed: status === 'graded' && percent >= passing, submittedAt: t, passingScore: passing })
    let certificate = null
    if (status === 'graded' && percent >= passing && !at.get('preview')) certificate = await tryAuto(uid, at.get('formationId'))
    // Per question: right / wrong / to be reviewed. The right answers themselves are not sent (next attempts).
    return [200, { status, percent, passed: status === 'graded' && percent >= passing, score: g.auto, maxScore: g.max, passingScore: passing, detail: Object.fromEntries(Object.entries(g.detail).map(([k, v]) => [k, v.result])), certificate: certificate?.code ?? '' }]
  }

  async function claim(uid, { formationId }) {
    if (!ID_RE.test(String(formationId ?? ''))) return [400, { error: 'bad-request' }]
    const e = await eligibility(uid, formationId)
    if (!e.ok) return [409, { error: 'not-eligible', missing: e.missing }]
    if (await deliveryMode() === 'manual') return [409, { error: 'manual' }]
    const r = await issue(uid, formationId, { source: 'auto', formation: e.formation })
    return [200, { code: r.code }]
  }

  // Manual delivery: the eligible student leaves their full name and WhatsApp number; the admin issues and sends.
  async function request(uid, { formationId, fullName, whatsapp }) {
    if (!ID_RE.test(String(formationId ?? ''))) return [400, { error: 'bad-request' }]
    const name = cleanName(fullName), phone = cleanWhatsapp(whatsapp)
    if (name.length < 3 || !name.includes(' ')) return [400, { error: 'bad-name' }]
    if (!phone) return [400, { error: 'bad-whatsapp' }]
    const e = await eligibility(uid, formationId)
    if (!e.ok) return [409, { error: 'not-eligible', missing: e.missing }]
    const ref = db.doc(`certificateRequests/${uid}_${formationId}`)
    const cur = await ref.get()
    if (cur.exists && cur.get('status') !== 'pending') return [200, { status: cur.get('status'), code: cur.get('code') ?? '' }]
    const t = now()
    await ref.set({ userId: uid, formationId, formationTitle: String(e.formation.get('title') ?? '').slice(0, 200), fullName: name, whatsapp: phone,
      status: 'pending', createdAt: cur.exists ? cur.get('createdAt') : t, updatedAt: t })
    return [200, { status: 'pending' }]
  }

  // ---------- admin ----------
  async function grade(uid, { attemptId, points }) {
    if (!(await isAdmin(uid))) return [403, { error: 'not-admin' }]
    if (!ID_RE.test(String(attemptId ?? ''))) return [400, { error: 'bad-request' }]
    const ref = db.doc(`examAttempts/${attemptId}`)
    const at = await ref.get()
    if (!at.exists) return [404, { error: 'not-found' }]
    if (at.get('status') !== 'pending-review') return [409, { error: 'not-pending' }]
    const ex = await db.doc(`exams/${at.get('examId')}`).get()
    const byId = new Map(cleanQuestions(ex.exists ? ex.get('questions') : []).map(q => [q.id, q]))
    const questions = (at.get('questionIds') ?? []).map(id => byId.get(id)).filter(Boolean)
    const detail = { ...(at.get('detail') ?? {}) }
    let manual = 0
    for (const q of questions.filter(q => q.type === 'text')) {
      const p = Number(points?.[q.id])
      if (!Number.isFinite(p) || p < 0 || p > q.points) return [400, { error: 'bad-points', question: q.id }]
      manual += p
      detail[q.id] = { result: p >= q.points ? 'correct' : p > 0 ? 'partial' : 'wrong', points: p }
    }
    const max = questions.reduce((s, q) => s + q.points, 0)
    const score = Number(at.get('autoScore') ?? 0) + manual
    const percent = max ? Math.round(score / max * 100) : 0
    const passing = Number(at.get('passingScore') ?? (ex.exists ? ex.get('passingScore') : 0) ?? 0)
    const passed = percent >= passing
    await ref.update({ status: 'graded', detail, score, maxScore: max, percent, passed, gradedBy: uid, gradedAt: now() })
    await adminLog(uid, 'examAttempts', attemptId, 'update', { userId: at.get('userId'), examTitle: at.get('examTitle'), percent, passed })
    let certificate = null
    if (passed && !at.get('preview')) certificate = await tryAuto(at.get('userId'), at.get('formationId'))
    return [200, { percent, passed, certificate: certificate?.code ?? '' }]
  }

  async function adminIssue(uid, { userId, formationId }) {
    if (!(await isAdmin(uid))) return [403, { error: 'not-admin' }]
    if (!ID_RE.test(String(userId ?? '')) || !ID_RE.test(String(formationId ?? ''))) return [400, { error: 'bad-request' }]
    const f = await db.doc(`formations/${formationId}`).get()
    const u = await db.doc(`users/${userId}`).get()
    if (!f.exists || !u.exists) return [404, { error: 'not-found' }]
    const r = await issue(userId, formationId, { source: 'manual', by: uid, formation: f })
    if (r.created) await adminLog(uid, 'certificates', r.code, 'create', { userId, formationId, source: 'manual' })
    return [200, { code: r.code, created: r.created }]
  }

  async function revoke(uid, { code, reason }) {
    if (!(await isAdmin(uid))) return [403, { error: 'not-admin' }]
    if (!CODE_RE.test(String(code ?? ''))) return [400, { error: 'bad-request' }]
    const ref = db.doc(`certificates/${code}`)
    const c = await ref.get()
    if (!c.exists) return [404, { error: 'not-found' }]
    if (c.get('status') === 'revoked') return [200, { ok: true }]
    const why = String(reason ?? '').slice(0, 300)
    await ref.update({ status: 'revoked', revokedAt: now(), revokedReason: why, revokedBy: uid })
    await adminLog(uid, 'certificates', code, 'update', { userId: c.get('userId'), status: 'revoked', reason: why })
    return [200, { ok: true }]
  }

  // ---------- public verification (no account needed, minimal personal data) ----------
  async function verify({ code }) {
    const c0 = String(code ?? '').trim().toUpperCase()
    if (!CODE_RE.test(c0)) return [200, { found: false }]
    const c = await db.doc(`certificates/${c0}`).get()
    if (!c.exists) return [200, { found: false }]
    return [200, { found: true, code: c0, status: c.get('status'), holder: maskName(c.get('studentName')), formationTitle: String(c.get('formationTitle') ?? ''), issuedAt: Number(c.get('issuedAtMs') ?? ms(c.get('issuedAt'))) }]
  }

  return { list, start, submit, claim, request, grade, adminIssue, revoke, verify, eligibility, deliveryMode }
}
