import { useEffect, useState } from 'react'
import { Award, ClipboardCheck, Clock, HelpCircle } from 'lucide-react'
import { GlassCard } from './ui'
import { claimCertificate, codeOf, listExams, missingLabel, useMyCertificates } from '../lib/exams'
import type { ExamSummary } from '../lib/exams'

// "Évaluations et certificat" block under the lessons: published exams of the formation (from the
// server, without answers) and the certificate, issued by the server only when its conditions are met.
export function CourseAssessments({ uid, formationId, certificate, percent }: { uid: string; formationId: string; certificate: boolean; percent: number }) {
  const [exams, setExams] = useState<ExamSummary[] | null>(null)
  const certs = useMyCertificates(uid)
  const mine = certs?.find(c => c.formationId === formationId && c.status === 'valid')
  const [missing, setMissing] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { listExams(formationId).then(r => setExams(r.exams)).catch(() => setExams([])) }, [formationId])

  const claim = async () => {
    setBusy(true); setError(''); setMissing([])
    try { const r = await claimCertificate(formationId); window.location.assign(`/certificat/${r.code}`) }
    catch (e) {
      if (codeOf(e) === 'not-eligible') setMissing(((e as { data?: { missing?: string[] } }).data?.missing) ?? [])
      else setError('Impossible de vérifier pour le moment. Réessayez.')
    }
    setBusy(false)
  }

  if ((exams === null || exams.length === 0) && !certificate) return null
  return <GlassCard className="course-assess">
    <h3><ClipboardCheck size={20} aria-hidden="true" /> Évaluations et certificat</h3>
    {exams && exams.length > 0 && <ul className="assess-list">{exams.map(e => {
      const left = e.maxAttempts > 0 ? Math.max(0, e.maxAttempts - e.used) : null
      return <li key={e.id}>
        <div><strong>{e.title}</strong>
          <small><HelpCircle size={12} aria-hidden="true" /> {e.questionCount} question{e.questionCount > 1 ? 's' : ''}{e.durationMinutes ? <> · <Clock size={12} aria-hidden="true" /> {e.durationMinutes} min</> : ''} · réussite à {e.passingScore} %{left !== null ? ` · ${left} tentative${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''}` : ''}</small>
          {e.best !== null && <small>Meilleur résultat : {e.best} %{e.passed ? ' · réussi ✓' : ''}</small>}
          {e.pending && <small>Réponses en cours de correction.</small>}
        </div>
        <a className={`button ${e.passed ? 'button-ghost' : 'button-primary'}`} href={`/examen/${encodeURIComponent(e.id)}?formation=${encodeURIComponent(formationId)}`}>{e.inProgress ? 'Reprendre' : e.passed ? 'Voir' : left === 0 ? 'Détails' : 'Passer l’examen'}</a>
      </li>
    })}</ul>}
    {certificate && <div className="assess-cert">
      <Award size={22} aria-hidden="true" />
      {mine ? <><p>Votre certificat est disponible.</p><a className="button button-primary" href={`/certificat/${mine.code}`}>Voir mon certificat</a></>
        : <><p>{percent === 100 ? 'Vous avez terminé les leçons : vérifiez si votre certificat est disponible.' : 'Le certificat est délivré lorsque toutes les conditions de la formation sont remplies.'}</p>
          <button type="button" className="button button-glass" disabled={busy} onClick={() => void claim()}>Obtenir mon certificat</button></>}
    </div>}
    {missing.length > 0 && <ul className="assess-missing" role="status">{missing.map(m => <li key={m}>{missingLabel[m] ?? m}</li>)}</ul>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </GlassCard>
}
