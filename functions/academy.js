// Lesson access through the server + simultaneous sessions (Genius Agency Academy, phase 08).
//
// The lessons (video links, texts, resources) are no longer read directly from Firestore by students:
// the site asks POST /api/academy/lessons and the server checks, every time:
//   1. the Firebase ID token (identity) and that the session was not revoked,
//   2. the enrollment in THIS formation (enrollments/{uid}_{formationId}) and that it is not suspended,
//   3. the device session when a limit is set (settings/academy.maxSessions > 0),
//   4. lessons come from formationContent/{formationId}/lessons only (a lesson cannot be borrowed from
//      another formation).
// The admin is always allowed (to preview courses).
//
// Sessions (strict): with settings/academy.maxSessions = N > 0, at most N devices can follow the courses of
// one account AT THE SAME TIME. The devices already in keep their place: another device is REFUSED (no
// take-over) until one of them leaves. A device in a course says "still here" every 2 minutes
// (POST /api/academy/ping); it leaves with POST /api/academy/release, or automatically 5 minutes after its
// last signal (phone switched off, connection lost). The admin can free all places of an account.
// Also: per-account rate limit, and an entry in the administration log when an account keeps trying
// to open the courses on another device while the limit is reached (possible account sharing).
import { randomBytes } from 'node:crypto'
import { pinLocked } from './pin.js'

export const MAX_SESSIONS = 5
export const RATE_WINDOW = 60_000          // session claims: at most RATE_MAX per minute per account
export const RATE_MAX = 6
export const LESSONS_PER_MIN = 40          // lesson fetches per minute per account (per server instance)
export const SESSION_TTL = 5 * 60_000      // a device that gave no signal for 5 min frees its place
export const SUSPICIOUS_PER_DAY = 5        // refused attempts in 24 h before an alert (logged once a day)
const DAY = 86_400_000
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const SID_RE = /^[A-Za-z0-9_-]{8,40}$/
const activeOf = (prev, t) => (Array.isArray(prev.active) ? prev.active : []).filter(a => a && SID_RE.test(String(a.sid)) && typeof a.lastSeen === 'number' && a.lastSeen > t - SESSION_TTL)

export const clampMax = v => (Number.isInteger(v) && v >= 0 && v <= MAX_SESSIONS ? v : 0)
const device = ua => {
  const s = String(ua ?? '')
  const os = /iPhone|iPad/.test(s) ? 'iPhone/iPad' : /Android/.test(s) ? 'Android' : /Windows/.test(s) ? 'Windows' : /Mac OS/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : 'Autre'
  const br = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Chrome\//.test(s) ? 'Chrome' : /Firefox\//.test(s) ? 'Firefox' : /Safari\//.test(s) ? 'Safari' : 'Navigateur'
  return `${br} · ${os}`
}
const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '')
// Only the fields a student needs (no admin-only data ever leaves through this endpoint).
const publicLesson = (id, d) => ({
  id, section: str(d.section, 200), title: str(d.title, 300), order: Number(d.order ?? 0),
  videoUrl: str(d.videoUrl, 1000), text: str(d.text, 20000), bunnyVideoId: str(d.bunnyVideoId, 64),
  resources: Array.isArray(d.resources) ? d.resources.slice(0, 50).map(r => ({ label: str(r?.label, 200), url: str(r?.url, 1000) })) : [],
})

export function makeAcademyHandler({ db, FieldValue, verifyIdToken, exams = null, now = () => Date.now(), newId = () => randomBytes(12).toString('base64url') }) {
  const verifyHits = new Map() // ip -> recent verification times (public page, this instance only)
  const hits = new Map() // uid -> recent lesson fetch times (this instance only)
  const log = (uid, fields, after) => db.collection('adminLogs').add({ collection: 'userSessions', docId: uid, action: 'suspicious', fields, before: null, after, actorType: 'system', actorId: '', actorRole: 'serveur', userId: uid, at: FieldValue.serverTimestamp() })
  const maxSessions = async () => { const c = await db.doc('settings/academy').get(); return clampMax(c.exists ? c.get('maxSessions') : 0) }

  // mode 'claim': enter (or stay) ; 'ping': stay only if still in ; 'release': leave.
  async function session(uid, req, body, mode) {
    const max = await maxSessions()
    const ref = db.doc(`userSessions/${uid}`)
    const t = now()
    const mine = SID_RE.test(String(body.sid ?? '')) ? String(body.sid) : ''
    const label = device(req.get?.('user-agent') ?? req.headers?.['user-agent'])
    const out = await db.runTransaction(async tx => {
      const snap = await tx.get(ref)
      const prev = snap.exists ? snap.data() : {}
      let active = activeOf(prev, t)
      const history = (Array.isArray(prev.history) ? prev.history : []).filter(x => typeof x === 'number' && x > t - DAY)
      const refused = (Array.isArray(prev.refused) ? prev.refused : []).filter(x => typeof x === 'number' && x > t - DAY)
      const keepFlag = typeof prev.flaggedAt === 'number' ? prev.flaggedAt : 0
      const save = extra => tx.set(ref, { userId: uid, active, history, refused, maxSessions: max, flaggedAt: keepFlag, updatedAt: FieldValue.serverTimestamp(), ...extra })
      const same = active.find(a => a.sid === mine)
      // A session id copied to another kind of device (browser / system) is refused and reported.
      const copied = Boolean(same && same.device !== label)
      const inside = copied ? undefined : same
      if (copied) {
        const report = !(keepFlag > t - DAY) // reported at most once a day
        tx.set(ref, { userId: uid, active, history, refused: [...refused, t].slice(-50), maxSessions: max, flaggedAt: report ? t : keepFlag, updatedAt: FieldValue.serverTimestamp() })
        return { code: 409, data: { error: 'device-limit', maxSessions: max, devices: active.map(a => a.device), retryAfter: SESSION_TTL / 1000 }, copied: report }
      }
      if (mode === 'release') { active = active.filter(a => a.sid !== mine); save({}); return { code: 200, data: { ok: true } } }
      if (inside) { inside.lastSeen = t; save({}); return { code: 200, data: { sid: mine, maxSessions: max } } }
      const room = max === 0 || active.length < max
      // A device whose place expired (asleep > 5 min) gets it back if there is still room; otherwise it is out.
      if (mode === 'ping' && !(room && mine)) { save({}); return { code: 409, data: { error: 'session-ended', maxSessions: max } } }
      // New device (or a device coming back).
      if (mode === 'claim' && history.filter(x => x > t - RATE_WINDOW).length >= RATE_MAX) return { code: 429, data: { error: 'too-many' }, limited: history.length }
      if (!room) {
        const nextRefused = [...refused, t].slice(-50)
        const flag = nextRefused.length >= SUSPICIOUS_PER_DAY && !(keepFlag > t - DAY)
        tx.set(ref, { userId: uid, active, history, refused: nextRefused, maxSessions: max, flaggedAt: flag ? t : keepFlag, updatedAt: FieldValue.serverTimestamp() })
        const freeAt = Math.min(...active.map(a => a.lastSeen)) + SESSION_TTL
        return { code: 409, data: { error: 'device-limit', maxSessions: max, devices: active.map(a => a.device), retryAfter: Math.max(0, Math.ceil((freeAt - t) / 1000)) }, flag, refusedCount: nextRefused.length }
      }
      const sid = mine || newId()
      active = [...active, { sid, device: label, since: t, lastSeen: t }].slice(-(max > 0 ? max : MAX_SESSIONS))
      if (mode === 'claim') history.push(t)
      save({ history: history.slice(-50) })
      return { code: 200, data: { sid, maxSessions: max } }
    })
    if (out.limited !== undefined) await log(uid, ['rate-limit'], { reason: 'Trop de connexions en une minute', switches24h: out.limited })
    if (out.copied) await log(uid, ['sessions'], { reason: 'Identifiant de session réutilisé sur un autre appareil (partage de compte probable)', lastDevice: label })
    if (out.flag) await log(uid, ['sessions'], { reason: 'Tentatives d’ouvrir les cours sur un autre appareil pendant qu’un appareil est déjà actif (partage de compte possible)', refused24h: out.refusedCount, lastDevice: label })
    return [out.code, out.data]
  }

  async function lessons(uid, body, req) {
    const formationId = String(body.formationId ?? ''), sid = String(body.sid ?? '')
    if (!ID_RE.test(formationId)) return [400, { error: 'bad-request' }]
    const t = now()
    const recent = (hits.get(uid) ?? []).filter(x => x > t - 60_000)
    if (recent.length >= LESSONS_PER_MIN) { if (recent.length === LESSONS_PER_MIN) await log(uid, ['rate-limit'], { reason: 'Trop de demandes de leçons en une minute' }); hits.set(uid, [...recent, t]); return [429, { error: 'too-many' }] }
    hits.set(uid, [...recent, t])
    if (hits.size > 5000) hits.clear()
    const admin = (await db.doc(`admins/${uid}`).get()).exists
    if (!admin) {
      const enr = await db.doc(`enrollments/${uid}_${formationId}`).get()
      if (!enr.exists) return [403, { error: 'not-enrolled' }]
      if ((enr.get('status') ?? 'active') !== 'active') return [403, { error: 'suspended' }]
      const max = await maxSessions()
      if (max > 0) {
        const ses = await db.doc(`userSessions/${uid}`).get()
        const active = ses.exists ? activeOf(ses.data(), t) : []
        const label = device(req.get?.('user-agent') ?? req.headers?.['user-agent'])
        if (!SID_RE.test(sid) || !active.some(a => a.sid === sid && a.device === label)) return [409, { error: sid ? 'session-ended' : 'no-session', maxSessions: max }]
      }
    }
    const snap = await db.collection(`formationContent/${formationId}/lessons`).get()
    const list = snap.docs.map(d => publicLesson(d.id, d.data())).sort((a, b) => a.order - b.order)
    return [200, { lessons: list }]
  }

  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' })
    const path = String(req.path || req.url || '')
    const body0 = req.body && typeof req.body === 'object' ? req.body : {}
    // Public certificate verification: no account, limited per address.
    if (exams && /\/api\/academy\/verify\/?$/.test(path)) {
      const ip = String(req.ip ?? req.headers?.['x-forwarded-for'] ?? '').split(',')[0]
      const t = now(), recent = (verifyHits.get(ip) ?? []).filter(x => x > t - 60_000)
      if (recent.length >= 30) return res.status(429).json({ error: 'too-many' })
      verifyHits.set(ip, [...recent, t]); if (verifyHits.size > 5000) verifyHits.clear()
      try { const [code, data] = await exams.verify(body0); return res.status(code).json(data) } catch (e) { console.error('verify', e?.message); return res.status(500).json({ error: 'server' }) }
    }
    const ex = path.match(/\/api\/academy\/(exam\/list|exam\/start|exam\/submit|certificate\/claim|certificate\/request|admin\/grade|admin\/issue|admin\/revoke)\/?$/)
    const m = ex ? null : path.match(/\/api\/academy\/(session|ping|release|lessons)\/?$/)
    if (!m && !(ex && exams)) return res.status(404).json({ error: 'unknown-action' })
    let uid, decoded
    try {
      const token = String(req.get?.('authorization') ?? req.headers?.authorization ?? '').replace(/^Bearer\s+/i, '')
      decoded = await verifyIdToken(token) // also refuses revoked sessions (password changed, account disabled…)
      uid = decoded.uid
    } catch { return res.status(401).json({ error: 'auth' }) }
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    try {
      // PIN account whose session is locked: no lessons, exams or certificates until the quick unlock.
      if (await pinLocked(db, decoded, now())) return res.status(423).json({ error: 'locked' })
      if (ex) {
        const fn = { 'exam/list': exams.list, 'exam/start': exams.start, 'exam/submit': exams.submit, 'certificate/claim': exams.claim, 'certificate/request': exams.request,'admin/grade': exams.grade, 'admin/issue': exams.adminIssue, 'admin/revoke': exams.revoke }[ex[1]]
        const [code, data] = await fn(uid, body)
        return res.status(code).json(data)
      }
      const [code, data] = m[1] === 'lessons' ? await lessons(uid, body, req) : await session(uid, req, body, m[1] === 'session' ? 'claim' : m[1])
      return res.status(code).json(data)
    } catch (e) {
      console.error('academy', path, e?.message)
      return res.status(500).json({ error: 'server' })
    }
  }
}
