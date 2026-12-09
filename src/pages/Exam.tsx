import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Award, CheckCircle2, Clock, HelpCircle, Lock, Send, XCircle } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { codeOf, examErrorMessage, listExams, startExam, submitExam } from '../lib/exams'
import type { ExamQuestion, ExamResult, ExamStart, ExamSummary } from '../lib/exams'
import { href, navigate, routeParam } from '../router'

// /examen/{examId}?formation={formationId}. The questions come from the server WITHOUT the answers;
// grading, time limit and number of attempts are enforced by the server (functions/exams.js).
type Answers = Record<string, string[] | string>
const saved = (id: string) => { try { return JSON.parse(localStorage.getItem(`genius-exam-${id}`) ?? '{}') as Answers } catch { return {} } }
const store = (id: string, a: Answers) => { try { localStorage.setItem(`genius-exam-${id}`, JSON.stringify(a)) } catch { /* private mode */ } }
const forget = (id: string) => { try { localStorage.removeItem(`genius-exam-${id}`) } catch { /* private mode */ } }

export function Exam() {
  const examId = routeParam()
  const formationId = new URLSearchParams(window.location.search).get('formation') ?? ''
  const { user, loading } = useAuth()
  const [summary, setSummary] = useState<ExamSummary | null | undefined>(undefined)
  const [run, setRun] = useState<ExamStart | null>(null)
  const [result, setResult] = useState<ExamResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const back = formationId ? `/cours/${encodeURIComponent(formationId)}` : href('compte')

  useEffect(() => {
    if (!user || !formationId) { setSummary(null); return }
    listExams(formationId).then(r => setSummary(r.exams.find(e => e.id === examId) ?? null)).catch(e => { setError(examErrorMessage(codeOf(e))); setSummary(null) })
  }, [user, formationId, examId])

  const begin = async () => {
    setBusy(true); setError('')
    try { setRun(await startExam(examId)) } catch (e) { setError(examErrorMessage(codeOf(e))) }
    setBusy(false)
  }

  if (loading) return <section className="shell section"><p className="optional">Chargement…</p></section>
  if (!user) return <section className="shell section checkout"><GlassCard className="checkout-card done-box"><Lock size={40} className="lock-icon" aria-hidden="true" />
    <h1 className="checkout-title">Connexion requise</h1><p className="auth-subtitle">Connectez-vous avec le compte utilisé pour votre inscription.</p>
    <button type="button" className="button button-primary" onClick={() => { rememberReturn(window.location.pathname + window.location.search); navigate(href('connexion')) }}>Se connecter</button></GlassCard></section>
  if (result) return <ResultView result={result} questions={run?.questions ?? []} back={back} />
  if (run) return <ExamRun run={run} back={back} onDone={setResult} />
  if (summary === undefined) return <section className="shell section"><p className="optional">Chargement…</p></section>
  const left = summary && summary.maxAttempts > 0 ? Math.max(0, summary.maxAttempts - summary.used) : null
  return <section className="shell section checkout">
    <a className="back-link" href={back}><ArrowLeft size={16} aria-hidden="true" /> Retour au cours</a>
    <GlassCard className="checkout-card exam-intro">
      {!summary ? <><h1 className="checkout-title">Examen indisponible</h1><p className="auth-subtitle">{error || 'Cet examen n’existe pas ou n’est pas encore publié.'}</p></> : <>
        <h1 className="checkout-title">{summary.title}</h1>
        {summary.description && <p className="auth-subtitle">{summary.description}</p>}
        <ul className="exam-facts">
          <li><HelpCircle size={16} aria-hidden="true" /> {summary.questionCount} question{summary.questionCount > 1 ? 's' : ''}</li>
          <li><Clock size={16} aria-hidden="true" /> {summary.durationMinutes ? `${summary.durationMinutes} minutes` : 'Sans limite de temps'}</li>
          <li><Award size={16} aria-hidden="true" /> Note minimale : {summary.passingScore} %</li>
          <li><Send size={16} aria-hidden="true" /> {left === null ? 'Tentatives illimitées' : `${left} tentative${left > 1 ? 's' : ''} restante${left > 1 ? 's' : ''} sur ${summary.maxAttempts}`}</li>
        </ul>
        {summary.best !== null && <p className="field-hint">Meilleur résultat : {summary.best} % {summary.passed ? '· réussi' : ''}</p>}
        {summary.pending && <p className="field-hint">Une tentative est en cours de correction par notre équipe.</p>}
        {summary.durationMinutes > 0 && <p className="field-hint">Le chronomètre démarre dès que vous commencez ; à la fin du temps, vos réponses sont envoyées automatiquement.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="button" className="button button-primary" disabled={busy || left === 0} onClick={begin}>{summary.inProgress ? 'Reprendre l’examen' : 'Commencer l’examen'}</button>
      </>}
    </GlassCard>
  </section>
}

function ExamRun({ run, back, onDone }: { run: ExamStart; back: string; onDone: (r: ExamResult) => void }) {
  const [answers, setAnswers] = useState<Answers>(() => saved(run.attemptId))
  const [left, setLeft] = useState<number | null>(run.deadline ? Math.max(0, run.deadline - Date.now()) : null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const sent = useRef(false)
  const latest = useRef(answers)
  latest.current = answers
  const answered = useMemo(() => run.questions.filter(q => { const a = answers[q.id]; return Array.isArray(a) ? a.length > 0 : Boolean(a && String(a).trim()) }).length, [answers, run.questions])

  const send = async (auto: boolean) => {
    if (sent.current) return
    if (!auto && answered < run.questions.length && !window.confirm(`Vous n’avez répondu qu’à ${answered} question${answered > 1 ? 's' : ''} sur ${run.questions.length}. Envoyer quand même ?`)) return
    if (!auto && answered === run.questions.length && !window.confirm('Envoyer vos réponses ? Vous ne pourrez plus les modifier.')) return
    sent.current = true; setBusy(true); setError('')
    try { const r = await submitExam(run.attemptId, latest.current); forget(run.attemptId); onDone(r) }
    catch (e) { sent.current = false; setError(examErrorMessage(codeOf(e))) }
    setBusy(false)
  }
  useEffect(() => {
    if (!run.deadline) return
    const t = window.setInterval(() => {
      const ms = Math.max(0, run.deadline! - Date.now())
      setLeft(ms)
      if (ms === 0) void send(true)
    }, 1000)
    return () => window.clearInterval(t)
  }, [run.deadline]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (q: ExamQuestion, value: string, checked?: boolean) => setAnswers(prev => {
    const next = { ...prev }
    if (q.type === 'text') next[q.id] = value
    else if (q.type === 'multiple') { const cur = new Set(Array.isArray(prev[q.id]) ? prev[q.id] as string[] : []); if (checked) cur.add(value); else cur.delete(value); next[q.id] = [...cur] }
    else next[q.id] = [value]
    store(run.attemptId, next)
    return next
  })
  const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

  return <section className="shell section exam">
    <div className="exam-bar">
      <a className="back-link" href={back} onClick={e => { if (!window.confirm('Quitter l’examen ? Vos réponses restent sur cet appareil, mais le chronomètre continue.')) e.preventDefault() }}><ArrowLeft size={16} aria-hidden="true" /> Quitter</a>
      <strong>{run.title}</strong>
      <span className="exam-progress">{answered}/{run.questions.length}</span>
      {left !== null && <span className={`exam-timer${left < 60_000 ? ' exam-timer-low' : ''}`} role="timer" aria-live={left < 60_000 ? 'polite' : 'off'}><Clock size={16} aria-hidden="true" /> {mmss(left)}</span>}
    </div>
    {run.resumed && <p className="field-hint">Tentative reprise : le temps écoulé est compté depuis le premier démarrage.</p>}
    <ol className="exam-questions">{run.questions.map((q, i) => <li key={q.id}>
      <GlassCard className="exam-q">
        <p className="exam-q-head"><span>Question {i + 1}</span><small>{q.points} pt{q.points > 1 ? 's' : ''} · {q.type === 'multiple' ? 'plusieurs réponses possibles' : q.type === 'text' ? 'réponse libre' : 'une seule réponse'}</small></p>
        <p className="exam-q-prompt">{q.prompt}</p>
        {q.type === 'text'
          ? <textarea className="fm-textarea" rows={5} maxLength={5000} value={String(answers[q.id] ?? '')} onChange={e => set(q, e.currentTarget.value)} aria-label={`Réponse à la question ${i + 1}`} />
          : <div className="exam-choices" role={q.type === 'multiple' ? 'group' : 'radiogroup'} aria-label={`Question ${i + 1}`}>{q.choices.map(c => {
              const checked = Array.isArray(answers[q.id]) && (answers[q.id] as string[]).includes(c.id)
              return <label key={c.id} className={`exam-choice${checked ? ' is-checked' : ''}`}>
                <input type={q.type === 'multiple' ? 'checkbox' : 'radio'} name={q.id} checked={checked} onChange={e => set(q, c.id, e.currentTarget.checked)} />
                <span>{c.text}</span>
              </label>
            })}</div>}
      </GlassCard>
    </li>)}</ol>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button type="button" className="button button-primary exam-send" disabled={busy} onClick={() => void send(false)}><Send size={16} aria-hidden="true" /> Envoyer mes réponses</button>
  </section>
}

function ResultView({ result, questions, back }: { result: ExamResult; questions: ExamQuestion[]; back: string }) {
  const pending = result.status === 'pending-review'
  return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box">
      {pending ? <HelpCircle size={44} className="lock-icon" aria-hidden="true" /> : result.passed ? <CheckCircle2 size={44} className="done-icon" aria-hidden="true" /> : <XCircle size={44} className="lock-icon" aria-hidden="true" />}
      <h1 className="checkout-title">{result.expired ? 'Temps dépassé' : pending ? 'Réponses envoyées' : result.passed ? 'Examen réussi !' : 'Examen non réussi'}</h1>
      <p className="auth-subtitle">{result.expired ? 'Vos réponses sont arrivées après la fin du temps imparti : la tentative compte pour 0 %.'
        : pending ? `Partie corrigée automatiquement : ${result.percent} %. Vos réponses libres seront corrigées par notre équipe ; vous verrez la note finale dans votre cours.`
        : `Votre note : ${result.percent} % (minimum requis : ${result.passingScore ?? 0} %).`}</p>
      {result.detail && questions.length > 0 && <ul className="exam-detail">{questions.map((q, i) => <li key={q.id} className={`is-${result.detail?.[q.id] ?? 'review'}`}>
        Question {i + 1} : {result.detail?.[q.id] === 'correct' ? 'juste' : result.detail?.[q.id] === 'wrong' ? 'fausse' : 'à corriger'}
      </li>)}</ul>}
      {result.certificate && <a className="button button-primary" href={`/certificat/${result.certificate}`}><Award size={16} aria-hidden="true" /> Voir mon certificat</a>}
      <a className={`button ${result.certificate ? 'button-ghost' : 'button-primary'}`} href={back}>Retour au cours</a>
    </GlassCard>
  </section>
}
