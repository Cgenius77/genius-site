// Automatic notifications (Genius Agency Academy, phase 10). In-app notifications (notifications/{id}),
// shown in the student's account. Written ONLY by the server, each with a fixed id so the same event
// never notifies twice.
//
// settings/notifications (admin): one switch per kind + reminderDays.
// notificationPrefs/{uid} (student): may turn off the optional kinds (lecon, rappel, termine).
// The other kinds (inscription, paiement, examen, certificat) are confirmations about the student's own
// account: they follow the admin switch only.
export const KINDS = ['inscription', 'paiement', 'lecon', 'rappel', 'termine', 'examen', 'certificat']
export const OPTIONAL = ['lecon', 'rappel', 'termine']
const DAY = 86_400_000
const ms = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : 0)
const safe = s => String(s ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 120)
export const dayKey = t => new Date(t).toISOString().slice(0, 10).replace(/-/g, '')

export function makeNotifier({ db, FieldValue, now = () => Date.now() }) {
  const settings = async () => {
    const s = await db.doc('settings/notifications').get()
    const d = s.exists ? s.data() : {}
    return { on: k => d[k] !== false, reminderDays: Number.isInteger(d.reminderDays) && d.reminderDays >= 3 && d.reminderDays <= 30 ? d.reminderDays : 7 }
  }
  const wants = async (uid, kind) => {
    if (!OPTIONAL.includes(kind)) return true
    const p = await db.doc(`notificationPrefs/${uid}`).get()
    return !(p.exists && p.get(kind) === false)
  }
  // Creates the notification once (fixed id); returns true if created.
  async function send(id, uid, kind, title, body, link, cfg) {
    if (!uid || !(cfg ?? await settings()).on(kind) || !(await wants(uid, kind))) return false
    try {
      await db.doc(`notifications/${safe(id)}`).create({ userId: uid, title: title.slice(0, 120), body: body.slice(0, 1000), link, kind, read: false, createdAt: FieldValue.serverTimestamp(), createdBy: 'system' })
      return true
    } catch (e) {
      if (e?.code === 6 || /already exists/i.test(String(e?.message))) return false // already notified
      throw e
    }
  }
  const title = async fid => { const f = await db.doc(`formations/${fid}`).get(); return String(f.exists ? f.get('title') ?? '' : '') || 'votre formation' }
  const course = fid => `/cours/${encodeURIComponent(fid)}`

  return {
    async enrollmentCreated(id, e) {
      if (!e?.userId || !e?.formationId) return false
      const t = await title(e.formationId)
      return send(`inscription_${id}`, e.userId, 'inscription', 'Inscription confirmée', `Bienvenue dans « ${t} » ! Vous pouvez commencer les cours dès maintenant.`, course(e.formationId))
    },
    async orderWritten(id, before, after) {
      if (!after || after.kind !== 'formation' || after.status !== 'paid' || before?.status === 'paid') return false
      const amount = typeof after.amount === 'number' ? `${after.amount.toLocaleString('fr-FR')} ${after.currency ?? ''}`.trim() : ''
      return send(`paiement_${id}`, after.userId, 'paiement', 'Paiement confirmé', `Votre paiement${amount ? ` de ${amount}` : ''} pour « ${after.itemName ?? 'votre formation'} » est confirmé.`, course(after.itemId ?? ''))
    },
    // New lessons: at most one notification per student, per formation, per day (lessons are often added in a row).
    async lessonCreated(fid) {
      const f = await db.doc(`formations/${fid}`).get()
      if (!f.exists) return 0
      const cfg = await settings()
      if (!cfg.on('lecon')) return 0
      const day = dayKey(now()), t = String(f.get('title') ?? '')
      const enr = await db.collection('enrollments').where('formationId', '==', fid).get()
      let n = 0
      for (const d of enr.docs) {
        if ((d.get('status') ?? 'active') !== 'active') continue
        if (await send(`lecon_${d.get('userId')}_${fid}_${day}`, d.get('userId'), 'lecon', 'Nouvelle leçon disponible', `De nouvelles leçons ont été ajoutées à « ${t} ».`, course(fid), cfg)) n++
      }
      return n
    },
    async progressWritten(after, before) {
      if (!after?.userId || !after?.formationId || !Array.isArray(after.completed) || !after.completed.length) return false
      if (Array.isArray(before?.completed) && before.completed.length >= after.completed.length) return false
      const lessons = (await db.collection(`formationContent/${after.formationId}/lessons`).get()).docs.map(d => d.id)
      const done = new Set(after.completed)
      if (!lessons.length || lessons.some(l => !done.has(l))) return false
      const t = await title(after.formationId)
      return send(`termine_${after.userId}_${after.formationId}`, after.userId, 'termine', 'Formation terminée', `Bravo, vous avez terminé toutes les leçons de « ${t} » !`, course(after.formationId))
    },
    async attemptWritten(id, before, after) {
      if (!after || after.preview || after.status !== 'graded' || before?.status === 'graded') return false
      const body = after.expired ? `Votre tentative à « ${after.examTitle} » est arrivée après la fin du temps (0 %).`
        : `Résultat de « ${after.examTitle} » : ${after.percent ?? 0} % — ${after.passed ? 'réussi' : 'non réussi'}.`
      return send(`examen_${id}`, after.userId, 'examen', 'Résultat d’examen', body, `/examen/${encodeURIComponent(after.examId ?? '')}?formation=${encodeURIComponent(after.formationId ?? '')}`)
    },
    async certificateCreated(code, c) {
      if (!c?.userId || c.status !== 'valid') return false
      return send(`certificat_${code}`, c.userId, 'certificat', 'Certificat disponible', `Votre certificat « ${c.formationTitle ?? ''} » est prêt. Vous pouvez aussi le télécharger depuis votre compte.`, `/certificat/${encodeURIComponent(code)}`)
    },
    // Daily: students with an active enrollment, lessons not all finished and no activity for N days.
    // At most one reminder per formation every N days.
    async reminders() {
      const cfg = await settings()
      if (!cfg.on('rappel')) return 0
      const t = now(), limit = cfg.reminderDays * DAY, slot = Math.floor(t / limit)
      const enr = await db.collection('enrollments').get()
      const lessonCount = new Map()
      let n = 0
      for (const d of enr.docs) {
        const uid = d.get('userId'), fid = d.get('formationId')
        if (!uid || !fid || (d.get('status') ?? 'active') !== 'active') continue
        if (!lessonCount.has(fid)) lessonCount.set(fid, (await db.collection(`formationContent/${fid}/lessons`).get()).size)
        const total = lessonCount.get(fid)
        if (!total) continue
        const p = await db.doc(`progress/${uid}_${fid}`).get()
        const completed = p.exists && Array.isArray(p.get('completed')) ? p.get('completed').length : 0
        if (completed >= total) continue
        const last = Math.max(p.exists ? ms(p.get('updatedAt')) : 0, ms(d.get('createdAt')))
        if (!last || t - last < limit) continue
        const ft = await title(fid)
        if (await send(`rappel_${uid}_${fid}_${slot}`, uid, 'rappel', 'On continue ?', `Vous n’avez pas suivi « ${ft} » depuis quelques jours. Reprenez là où vous vous êtes arrêté (${completed}/${total} leçons).`, course(fid), cfg)) n++
      }
      return n
    },
  }
}
