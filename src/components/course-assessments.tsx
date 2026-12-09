import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Award, ClipboardCheck, Clock, HelpCircle } from 'lucide-react'
import { GlassCard } from './ui'
import { claimCertificate, codeOf, listExams, missingLabel, requestCertificate, useMyCertificates, useMyCertRequest, useSignatory } from '../lib/exams'
import type { ExamSummary } from '../lib/exams'

// "Évaluations" block under the lessons: published exams of the formation (from the server, without
// answers) and the certificate. Delivery chosen in the admin:
// - manual (default): the eligible student leaves their full name and WhatsApp number; the admin sends it;
// - automatic: issued by the server as soon as the conditions are met.
export function CourseAssessments({ uid, formationId, certificate, percent }: { uid: string; formationId: string; certificate: boolean; percent: number }) {
  const [exams, setExams] = useState<ExamSummary[] | null>(null)
  const certs = useMyCertificates(uid)
  const settings = useSignatory()
  const req = useMyCertRequest(uid, formationId)
  const mine = certs?.find(c => c.formationId === formationId && c.status === 'valid')
  const manual = settings?.delivery !== 'auto'
  const [missing, setMissing] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState<{ fullName: string; whatsapp: string } | null>(null)

  useEffect(() => { listExams(formationId).then(r => setExams(r.exams)).catch(() => setExams([])) }, [formationId])

  const failed = (e: unknown) => {
    const code = codeOf(e)
    if (code === 'not-eligible') { setMissing(((e as { data?: { missing?: string[] } }).data?.missing) ?? []); setForm(null) }
    else if (code === 'bad-name') setError('Écrivez votre nom complet (prénom et nom), tel qu’il doit apparaître sur le certificat.')
    else if (code === 'bad-whatsapp') setError('Numéro WhatsApp invalide. Exemple : +509 3700 0000.')
    else setError('Impossible de vérifier pour le moment. Réessayez.')
  }
  const claim = async () => {
    setBusy(true); setError(''); setMissing([])
    try { const r = await claimCertificate(formationId); window.location.assign(`/certificat/${r.code}`) }
    catch (e) { if (codeOf(e) === 'manual') setForm({ fullName: '', whatsapp: '' }); else failed(e) }
    setBusy(false)
  }
  const send = async (ev: FormEvent) => {
    ev.preventDefault()
    if (!form) return
    setBusy(true); setError(''); setMissing([])
    try { await requestCertificate(formationId, form.fullName, form.whatsapp); setForm(null) } catch (e) { failed(e) }
    setBusy(false)
  }

  if ((exams === null || exams.length === 0) && !certificate) return null
  return <GlassCard className="course-assess">
    <h3><ClipboardCheck size={20} aria-hidden="true" /> Évaluations</h3>
    {exams && exams.length > 0 && <ul className="assess-list">{exams.map(e => {
      const left = e.maxAttempts > 0 ? Math.max(0, e.maxAttempts - e.used) : null
      return <li key={e.id}>
        <div><strong>{e.title}</strong>
          <small><HelpCircle size={12} aria-hidden="true" /> {e.questionCount} question{e.questionCount > 1 ? 's' : ''}{e.durationMinutes ? <> · <Clock size={12} aria-hidden="true" /> {e.durationMinutes} min</> : ''} · réussite à {e.passingScore} %{left !== null ? ` · ${left} tentative${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''}` : ''}</small>
          {e.best !== null && <small>Meilleur résultat : {e.best} %{e.passed ? ' · réussi' : ''}</small>}
          {e.pending && <small>Réponses en cours de correction.</small>}
        </div>
        <a className={`button ${e.passed ? 'button-ghost' : 'button-primary'}`} href={`/examen/${encodeURIComponent(e.id)}?formation=${encodeURIComponent(formationId)}`}>{e.inProgress ? 'Reprendre' : e.passed ? 'Voir' : left === 0 ? 'Détails' : 'Passer l’examen'}</a>
      </li>
    })}</ul>}
    {certificate && <div className="assess-cert">
      <Award size={22} aria-hidden="true" />
      {mine ? <><p>Votre certificat est disponible{req?.status === 'sent' ? ' et vous a été envoyé sur WhatsApp' : ''}.</p><a className="button button-primary" href={`/certificat/${mine.code}`}>Voir mon certificat</a></>
        : req?.status === 'pending' ? <p>Demande reçue au nom de <strong>{req.fullName}</strong>. Votre certificat vous sera envoyé sur WhatsApp au <strong>{req.whatsapp}</strong>.</p>
        : form ? null
        : <><p>{percent === 100 ? 'Vous avez terminé les leçons : demandez votre certificat.' : 'Le certificat est délivré lorsque toutes les conditions de la formation sont remplies.'}</p>
          <button type="button" className="button button-glass" disabled={busy} onClick={() => manual ? (setError(''), setMissing([]), setForm({ fullName: '', whatsapp: '' })) : void claim()}>{manual ? 'Demander mon certificat' : 'Obtenir mon certificat'}</button></>}
    </div>}
    {certificate && !mine && form && <form className="cert-request" onSubmit={e => void send(e)}>
      <p className="field-hint">Indiquez le nom à imprimer sur le certificat et votre numéro WhatsApp : l’équipe Genius Agency vous l’enverra.</p>
      <div className="field"><label htmlFor="cr-name">Nom complet</label><div className="field-control"><input id="cr-name" required maxLength={120} autoComplete="name" value={form.fullName} onChange={e => { const v = e.currentTarget.value; setForm(f => f && { ...f, fullName: v }) }} placeholder="Prénom et nom" /></div></div>
      <div className="field"><label htmlFor="cr-wa">Numéro WhatsApp</label><div className="field-control"><input id="cr-wa" required type="tel" inputMode="tel" maxLength={25} autoComplete="tel" value={form.whatsapp} onChange={e => { const v = e.currentTarget.value; setForm(f => f && { ...f, whatsapp: v }) }} placeholder="+509 3700 0000" /></div></div>
      <div className="cert-request-actions">
        <button type="submit" className="button button-primary" disabled={busy}>Envoyer la demande</button>
        <button type="button" className="button button-ghost" disabled={busy} onClick={() => { setForm(null); setError('') }}>Annuler</button>
      </div>
    </form>}
    {missing.length > 0 && <ul className="assess-missing" role="status">{missing.map(m => <li key={m}>{missingLabel[m] ?? m}</li>)}</ul>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </GlassCard>
}
