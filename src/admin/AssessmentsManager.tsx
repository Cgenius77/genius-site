import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Award, Ban, ClipboardCheck, Eye, EyeOff, Pencil, Plus, Save, Trash2 } from 'lucide-react'
import { collection, deleteDoc, doc, getDoc, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import { academyApi, codeOf, DEFAULT_DESIGN, useSignatory } from '../lib/exams'
import type { CertDesign, QuestionType } from '../lib/exams'
import { dateFr, useAdminFormations, useStudents } from './academyAdmin'
import type { Student } from './academyAdmin'
import type { Formation } from '../lib/formations'

// Quizzes, exams and certificates (phase 09), shown as tabs of Admin → Academy. Exams (with their answers) are edited here and stored in
// exams/{id}, readable only by the admin. Grading, issuing and revoking go through the server
// (functions/exams.js), which also writes the administration log.
type Choice = { id: string; text: string }
type Question = { id: string; type: QuestionType; prompt: string; choices: Choice[]; correct: string[]; points: number }
type ExamDoc = { id: string; formationId: string; title: string; description: string; durationMinutes: number; passingScore: number; maxAttempts: number; questionCount: number; shuffle: boolean; published: boolean; questions: Question[] }
type Attempt = { id: string; userId: string; examId: string; formationId: string; examTitle: string; status: string; percent: number; passed: boolean; answers: Record<string, string[] | string>; questionIds: string[]; submittedAt: number; preview: boolean }
type Cert = { code: string; userId: string; formationId: string; studentName: string; formationTitle: string; issuedAt: number; status: string; source: string; revokedReason: string }

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
const rid = () => Math.random().toString(36).slice(2, 10)
const TYPE_LABEL: Record<QuestionType, string> = { single: 'Choix unique', multiple: 'Choix multiples', truefalse: 'Vrai ou faux', text: 'Réponse libre' }
const toExam = (id: string, d: Record<string, unknown>): ExamDoc => ({
  id, formationId: String(d.formationId ?? ''), title: String(d.title ?? ''), description: String(d.description ?? ''), durationMinutes: Number(d.durationMinutes ?? 0),
  passingScore: Number(d.passingScore ?? 60), maxAttempts: Number(d.maxAttempts ?? 0), questionCount: Number(d.questionCount ?? 0), shuffle: d.shuffle === true, published: d.published === true,
  questions: (Array.isArray(d.questions) ? d.questions : []) as Question[],
})
function useLive<T>(build: () => ReturnType<typeof query> | null, map: (id: string, d: Record<string, unknown>) => T, deps: unknown[]) {
  const [items, setItems] = useState<T[] | null>(null)
  useEffect(() => {
    const q = db ? build() : null
    if (!q) return
    return onSnapshot(q, s => setItems(s.docs.map(d => map(d.id, d.data() as Record<string, unknown>))), () => setItems([]))
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  return items
}
const useExams = () => useLive(() => query(collection(fs(), 'exams')), toExam, [])

export type AssessmentView = 'examens' | 'corrections' | 'certificats'
// Shown inside Admin → Academy (tabs Examens / Corrections / Certificats), to keep the admin menu short.
export function AssessmentsView({ view, adminUid }: { view: AssessmentView; adminUid: string }) {
  const formations = useAdminFormations()
  const exams = useExams()
  if (formations === null || exams === null) return <p className="optional">Chargement…</p>
  return <>
    {view === 'examens' && <p className="field-hint">Les bonnes réponses ne sont jamais envoyées aux élèves : la correction est faite par le serveur.</p>}
    {view === 'examens' ? <Exams exams={exams} formations={formations} />
      : view === 'corrections' ? <Corrections exams={exams} />
      : <Certificates exams={exams} formations={formations} adminUid={adminUid} />}
  </>
}

// ---------- Exams ----------
function Exams({ exams, formations }: { exams: ExamDoc[]; formations: Formation[] }) {
  const [editing, setEditing] = useState<ExamDoc | null>(null)
  const title = (fid: string) => formations.find(f => f.id === fid)?.title ?? '(formation supprimée)'
  if (editing) return <ExamEditor exam={editing} formations={formations} onClose={() => setEditing(null)} />
  const blank = (): ExamDoc => ({ id: '', formationId: formations[0]?.id ?? '', title: '', description: '', durationMinutes: 30, passingScore: 60, maxAttempts: 3, questionCount: 0, shuffle: true, published: false, questions: [] })
  return <>
    <button type="button" className="button button-primary" onClick={() => setEditing(blank())}><Plus size={18} aria-hidden="true" /> Nouvel examen</button>
    {exams.length === 0 ? <GlassCard><p className="optional">Aucun examen pour le moment.</p></GlassCard> :
      <ul className="fm-list">{[...exams].sort((a, b) => title(a.formationId).localeCompare(title(b.formationId), 'fr')).map(e => <li key={e.id}>
        <GlassCard className="fm-row">
          <span className="fm-noimg"><ClipboardCheck size={20} aria-hidden="true" /></span>
          <div className="fm-info"><strong>{e.title || '(sans titre)'}</strong><small>{title(e.formationId)} · {e.questions.length} question{e.questions.length > 1 ? 's' : ''} · {e.durationMinutes ? `${e.durationMinutes} min` : 'sans limite'} · réussite {e.passingScore} % · {e.maxAttempts ? `${e.maxAttempts} tentatives` : 'tentatives illimitées'}</small></div>
          <span className={`status ${e.published ? 'status-paid' : 'status-pending'}`}>{e.published ? 'Publié' : 'Brouillon'}</span>
          <div className="fm-actions">
            <button type="button" className="chip" onClick={() => setEditing(e)}><Pencil size={14} aria-hidden="true" /> Modifier</button>
            <button type="button" className="chip" onClick={() => void updateDoc(doc(fs(), 'exams', e.id), { published: !e.published })}>{e.published ? <><EyeOff size={14} aria-hidden="true" /> Dépublier</> : <><Eye size={14} aria-hidden="true" /> Publier</>}</button>
            <button type="button" className="chip chip-danger" onClick={() => { if (window.confirm(`Supprimer l’examen « ${e.title} » ? Les résultats déjà obtenus sont conservés.`)) void deleteDoc(doc(fs(), 'exams', e.id)) }}><Trash2 size={14} aria-hidden="true" /></button>
          </div>
        </GlassCard>
      </li>)}</ul>}
  </>
}

const problems = (e: ExamDoc) => {
  const out: string[] = []
  if (!e.title.trim()) out.push('Donnez un titre à l’examen.')
  if (!e.formationId) out.push('Choisissez la formation.')
  if (e.questions.length === 0) out.push('Ajoutez au moins une question.')
  e.questions.forEach((q, i) => {
    const n = `Question ${i + 1}`
    if (!q.prompt.trim()) out.push(`${n} : énoncé vide.`)
    if (q.type === 'single' || q.type === 'multiple') {
      if (q.choices.filter(c => c.text.trim()).length < 2) out.push(`${n} : au moins deux choix.`)
      if (q.correct.length === 0) out.push(`${n} : indiquez la bonne réponse.`)
      if (q.type === 'single' && q.correct.length > 1) out.push(`${n} : une seule bonne réponse.`)
    }
    if (q.type === 'truefalse' && q.correct.length !== 1) out.push(`${n} : choisissez Vrai ou Faux.`)
  })
  return out
}

function ExamEditor({ exam, formations, onClose }: { exam: ExamDoc; formations: Formation[]; onClose: () => void }) {
  const [d, setD] = useState(exam)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const set = <K extends keyof ExamDoc>(k: K, v: ExamDoc[K]) => setD(x => ({ ...x, [k]: v }))
  const setQ = (i: number, q: Partial<Question>) => setD(x => ({ ...x, questions: x.questions.map((o, j) => j === i ? { ...o, ...q } : o) }))
  const add = (type: QuestionType) => setD(x => ({ ...x, questions: [...x.questions, {
    id: rid(), type, prompt: '', points: 1,
    choices: type === 'single' || type === 'multiple' ? [{ id: rid(), text: '' }, { id: rid(), text: '' }] : type === 'truefalse' ? [{ id: 'true', text: 'Vrai' }, { id: 'false', text: 'Faux' }] : [],
    correct: [],
  }] }))
  const move = (i: number, by: number) => setD(x => { const q = [...x.questions]; const [m] = q.splice(i, 1); q.splice(i + by, 0, m); return { ...x, questions: q } })
  const issues = problems(d)
  const num = (v: string, min: number, max: number) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)))
  const save = async () => {
    if (issues.length) { setMsg(issues[0]); return }
    setBusy(true); setMsg('')
    const { id, ...data } = d
    const clean = { ...data, title: d.title.trim(), questions: d.questions.map(q => ({ ...q, prompt: q.prompt.trim(), choices: q.choices.filter(c => c.text.trim()).map(c => ({ id: c.id, text: c.text.trim() })), correct: q.correct.filter(cid => q.type === 'truefalse' || q.choices.some(c => c.id === cid && c.text.trim())) })), updatedAt: serverTimestamp() }
    try { await setDoc(doc(fs(), 'exams', id || rid() + rid()), clean); onClose() } catch { setMsg('Échec de l’enregistrement.') }
    setBusy(false)
  }
  return <GlassCard className="auth-card exam-editor">
    <button type="button" className="back-link fm-back" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" /> Tous les examens</button>
    <h3>{exam.id ? 'Modifier l’examen' : 'Nouvel examen'}</h3>
    <div className="fm-row2">
      <div className="field"><label htmlFor="ex-f">Formation</label><div className="field-control"><select id="ex-f" className="fm-select" value={d.formationId} onChange={e => set('formationId', e.currentTarget.value)}>{formations.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></div></div>
      <div className="field"><label htmlFor="ex-t">Titre</label><div className="field-control"><input id="ex-t" maxLength={200} value={d.title} onChange={e => set('title', e.currentTarget.value)} placeholder="Ex. Examen final" /></div></div>
    </div>
    <div className="field"><label htmlFor="ex-d">Consignes <span className="optional">(facultatif)</span></label><textarea id="ex-d" className="fm-textarea" rows={2} maxLength={2000} value={d.description} onChange={e => set('description', e.currentTarget.value)} /></div>
    <div className="exam-settings">
      <label>Durée (minutes, 0 = sans limite)<input type="number" min={0} max={600} value={d.durationMinutes} onChange={e => set('durationMinutes', num(e.currentTarget.value, 0, 600))} /></label>
      <label>Note minimale (%)<input type="number" min={0} max={100} value={d.passingScore} onChange={e => set('passingScore', num(e.currentTarget.value, 0, 100))} /></label>
      <label>Tentatives (0 = illimité)<input type="number" min={0} max={20} value={d.maxAttempts} onChange={e => set('maxAttempts', num(e.currentTarget.value, 0, 20))} /></label>
      <label>Questions posées (0 = toutes)<input type="number" min={0} max={200} value={d.questionCount} onChange={e => set('questionCount', num(e.currentTarget.value, 0, 200))} /></label>
    </div>
    <label className="check"><input type="checkbox" checked={d.shuffle} onChange={e => set('shuffle', e.currentTarget.checked)} /><span>Ordre aléatoire des questions et des choix</span></label>
    <label className="check"><input type="checkbox" checked={d.published} onChange={e => set('published', e.currentTarget.checked)} /><span>Publié (visible par les élèves inscrits)</span></label>
    {d.questionCount > 0 && d.questionCount < d.questions.length && <p className="field-hint">Chaque élève reçoit {d.questionCount} questions tirées parmi {d.questions.length}.</p>}

    <ol className="exam-edit-list">{d.questions.map((q, i) => <li key={q.id}><div className="exam-edit-q">
      <div className="exam-edit-head"><strong>Question {i + 1} · {TYPE_LABEL[q.type]}</strong>
        <label className="exam-points">Points <input type="number" min={1} max={100} value={q.points} onChange={e => setQ(i, { points: num(e.currentTarget.value, 1, 100) })} /></label>
        <div className="gallery-admin-actions">
          <button type="button" className="chip" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter"><ArrowUp size={14} /></button>
          <button type="button" className="chip" disabled={i === d.questions.length - 1} onClick={() => move(i, 1)} aria-label="Descendre"><ArrowDown size={14} /></button>
          <button type="button" className="chip chip-danger" onClick={() => setD(x => ({ ...x, questions: x.questions.filter((_, j) => j !== i) }))} aria-label="Supprimer la question"><Trash2 size={14} /></button>
        </div></div>
      <textarea className="fm-textarea" rows={2} maxLength={2000} value={q.prompt} placeholder="Énoncé de la question" onChange={e => setQ(i, { prompt: e.currentTarget.value })} aria-label={`Énoncé de la question ${i + 1}`} />
      {q.type === 'text' ? <p className="field-hint">Réponse libre : corrigée par vous dans « Corrections et résultats ».</p>
        : <ul className="exam-edit-choices">{q.choices.map((c, k) => <li key={c.id}>
            <input type={q.type === 'multiple' ? 'checkbox' : 'radio'} name={`ok-${q.id}`} checked={q.correct.includes(c.id)} aria-label="Bonne réponse"
              onChange={e => setQ(i, { correct: q.type === 'multiple' ? (e.currentTarget.checked ? [...q.correct, c.id] : q.correct.filter(x => x !== c.id)) : [c.id] })} />
            {q.type === 'truefalse' ? <span>{c.text}</span> : <input className="exam-choice-input" maxLength={500} value={c.text} placeholder={`Choix ${k + 1}`} onChange={e => { const v = e.currentTarget.value; setQ(i, { choices: q.choices.map(o => o.id === c.id ? { ...o, text: v } : o) }) }} />}
            {q.type !== 'truefalse' && q.choices.length > 2 && <button type="button" className="chip" aria-label="Retirer ce choix" onClick={() => setQ(i, { choices: q.choices.filter(o => o.id !== c.id), correct: q.correct.filter(x => x !== c.id) })}><Trash2 size={13} /></button>}
          </li>)}
          {q.type !== 'truefalse' && q.choices.length < 12 && <li><button type="button" className="chip" onClick={() => setQ(i, { choices: [...q.choices, { id: rid(), text: '' }] })}><Plus size={13} aria-hidden="true" /> Ajouter un choix</button></li>}
          <li className="field-hint">{q.type === 'multiple' ? 'Cochez toutes les bonnes réponses (il faut toutes les trouver).' : 'Sélectionnez la bonne réponse.'}</li>
        </ul>}
    </div></li>)}</ol>
    <div className="exam-add">{(Object.keys(TYPE_LABEL) as QuestionType[]).map(t => <button key={t} type="button" className="chip" onClick={() => add(t)}><Plus size={14} aria-hidden="true" /> {TYPE_LABEL[t]}</button>)}</div>
    {issues.length > 0 && <p className="field-hint">À compléter : {issues.slice(0, 3).join(' ')}{issues.length > 3 ? '…' : ''}</p>}
    {msg && <p className="form-error" role="alert">{msg}</p>}
    <div className="form-actions"><button type="button" className="button button-ghost" onClick={onClose} disabled={busy}>Annuler</button>
      <button type="button" className="button button-primary" disabled={busy} onClick={() => void save()}><Save size={16} aria-hidden="true" /> Enregistrer</button></div>
  </GlassCard>
}

// ---------- Corrections and results ----------
const toAttempt = (id: string, d: Record<string, unknown>): Attempt => ({
  id, userId: String(d.userId ?? ''), examId: String(d.examId ?? ''), formationId: String(d.formationId ?? ''), examTitle: String(d.examTitle ?? ''), status: String(d.status ?? ''),
  percent: Number(d.percent ?? 0), passed: d.passed === true, answers: (d.answers ?? {}) as Attempt['answers'], questionIds: (d.questionIds ?? []) as string[], submittedAt: Number(d.submittedAt ?? d.startedAt ?? 0), preview: d.preview === true,
})
function Corrections({ exams }: { exams: ExamDoc[] }) {
  const pending = useLive(() => query(collection(fs(), 'examAttempts'), where('status', '==', 'pending-review')), toAttempt, [])
  const recent = useLive(() => query(collection(fs(), 'examAttempts'), orderBy('startedAt', 'desc'), limit(100)), toAttempt, [])
  const students = useStudents()
  const name = (uid: string) => { const s = students?.find(x => x.id === uid); return s ? (s.fullName || s.email) : uid.slice(0, 8) }
  return <>
    <GlassCard className="auth-card">
      <h3>À corriger</h3>
      {pending === null ? <p className="optional">Chargement…</p> : pending.length === 0 ? <p className="optional">Aucune réponse libre en attente.</p>
        : pending.map(a => <GradeCard key={a.id} attempt={a} exam={exams.find(e => e.id === a.examId)} who={name(a.userId)} />)}
    </GlassCard>
    <GlassCard className="auth-card">
      <h3>Derniers résultats</h3>
      {recent === null ? <p className="optional">Chargement…</p> : recent.length === 0 ? <p className="optional">Aucune tentative.</p> :
        <div className="academy-table-wrap"><table className="academy-table"><thead><tr><th>Date</th><th>Élève</th><th>Examen</th><th>Note</th><th>Statut</th></tr></thead>
          <tbody>{recent.map(a => <tr key={a.id}><td>{dateFr(a.submittedAt)}</td><td>{name(a.userId)}{a.preview ? ' (aperçu admin)' : ''}</td><td>{a.examTitle}</td><td>{a.status === 'in-progress' ? '—' : `${a.percent} %`}</td>
            <td><span className={`status ${a.status === 'graded' ? (a.passed ? 'status-paid' : 'status-rejected') : 'status-pending'}`}>{a.status === 'graded' ? (a.passed ? 'Réussi' : 'Échoué') : a.status === 'pending-review' ? 'À corriger' : 'En cours'}</span></td></tr>)}</tbody></table></div>}
    </GlassCard>
  </>
}
function GradeCard({ attempt, exam, who }: { attempt: Attempt; exam?: ExamDoc; who: string }) {
  const texts = (exam?.questions ?? []).filter(q => q.type === 'text' && attempt.questionIds.includes(q.id))
  const [points, setPoints] = useState<Record<string, number>>({})
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const send = async () => {
    setBusy(true); setMsg('')
    try { const r = await academyApi<{ percent: number; passed: boolean; certificate: string }>('admin/grade', { attemptId: attempt.id, points }); setMsg(`Corrigé : ${r.percent} % · ${r.passed ? 'réussi' : 'échoué'}${r.certificate ? ' · certificat délivré' : ''}.`) }
    catch (e) { setMsg(codeOf(e) === 'bad-points' ? 'Note hors barème.' : 'Correction refusée ou connexion perdue.') }
    setBusy(false)
  }
  return <div className="grade-card">
    <p><strong>{who}</strong> · {attempt.examTitle} · partie automatique : {attempt.percent} %</p>
    {!exam ? <p className="form-error">Examen supprimé : correction impossible.</p> : texts.map(q => <div key={q.id} className="grade-q">
      <p className="exam-q-prompt">{q.prompt}</p>
      <blockquote>{String(attempt.answers[q.id] ?? '') || <em>(pas de réponse)</em>}</blockquote>
      <label>Points (sur {q.points}) <input type="number" min={0} max={q.points} value={points[q.id] ?? ''} onChange={e => { const v = Math.max(0, Math.min(q.points, Number(e.currentTarget.value) || 0)); setPoints(p => ({ ...p, [q.id]: v })) }} /></label>
    </div>)}
    {exam && <button type="button" className="button button-primary" disabled={busy || texts.some(q => points[q.id] === undefined)} onClick={() => void send()}>Valider la correction</button>}
    {msg && <p className="field-hint" role="status">{msg}</p>}
  </div>
}

// ---------- Certificates ----------
const toCert = (id: string, d: Record<string, unknown>): Cert => ({ code: id, userId: String(d.userId ?? ''), formationId: String(d.formationId ?? ''), studentName: String(d.studentName ?? ''), formationTitle: String(d.formationTitle ?? ''), issuedAt: Number(d.issuedAtMs ?? 0), status: String(d.status ?? ''), source: String(d.source ?? ''), revokedReason: String(d.revokedReason ?? '') })
function Certificates({ exams, formations, adminUid }: { exams: ExamDoc[]; formations: Formation[]; adminUid: string }) {
  const certs = useLive(() => query(collection(fs(), 'certificates'), orderBy('issuedAtMs', 'desc'), limit(300)), toCert, [])
  const students = useStudents()
  const [msg, setMsg] = useState('')
  const revoke = async (c: Cert) => {
    const why = window.prompt(`Révoquer le certificat ${c.code} (${c.studentName}) ? Raison :`)
    if (why === null) return
    try { await academyApi('admin/revoke', { code: c.code, reason: why }); setMsg(`Certificat ${c.code} révoqué.`) } catch { setMsg('Révocation refusée ou connexion perdue.') }
  }
  return <>
    <CertRequests certs={certs ?? []} adminUid={adminUid} />
    <DeliverySettings adminUid={adminUid} />
    <Conditions exams={exams} formations={formations} />
    <ManualIssue students={students ?? []} formations={formations} />
    <DesignSettings adminUid={adminUid} sampleTitle={formations[0]?.title ?? ''} />
    <SignatureSettings adminUid={adminUid} />
    <GlassCard className="auth-card">
      <h3><Award size={18} aria-hidden="true" /> Certificats délivrés</h3>
      {msg && <p className="field-hint" role="status">{msg}</p>}
      {certs === null ? <p className="optional">Chargement…</p> : certs.length === 0 ? <p className="optional">Aucun certificat pour le moment.</p> :
        <div className="academy-table-wrap"><table className="academy-table"><thead><tr><th>N°</th><th>Élève</th><th>Formation</th><th>Date</th><th>Origine</th><th>Statut</th><th /></tr></thead>
          <tbody>{certs.map(c => <tr key={c.code}><td><a className="text-link" href={`https://geniusagency.net/certificat/${c.code}`} target="_blank" rel="noopener noreferrer">{c.code}</a></td><td>{c.studentName || '—'}</td><td>{c.formationTitle}</td><td>{dateFr(c.issuedAt)}</td><td>{c.source === 'manual' ? 'Manuel' : 'Automatique'}</td>
            <td><span className={`status ${c.status === 'valid' ? 'status-paid' : 'status-rejected'}`}>{c.status === 'valid' ? 'Valide' : 'Révoqué'}</span>{c.revokedReason && <small>{c.revokedReason}</small>}</td>
            <td>{c.status === 'valid' && <button type="button" className="chip chip-danger" onClick={() => void revoke(c)}><Ban size={14} aria-hidden="true" /> Révoquer</button>}</td></tr>)}</tbody></table></div>}
    </GlassCard>
  </>
}

// ---------- Manual delivery: requests (full name + WhatsApp) ----------
type CertReq = { id: string; userId: string; formationId: string; formationTitle: string; fullName: string; whatsapp: string; status: 'pending' | 'issued' | 'sent'; code: string; createdAt: number }
const toReq = (id: string, d: Record<string, unknown>): CertReq => ({
  id, userId: String(d.userId ?? ''), formationId: String(d.formationId ?? ''), formationTitle: String(d.formationTitle ?? ''), fullName: String(d.fullName ?? ''),
  whatsapp: String(d.whatsapp ?? ''), status: d.status === 'sent' ? 'sent' : d.status === 'issued' ? 'issued' : 'pending', code: String(d.code ?? ''), createdAt: Number(d.createdAt ?? 0),
})
const REQ_LABEL = { pending: 'À délivrer', issued: 'À envoyer', sent: 'Envoyé' } as const
const waLink = (r: CertReq) => `https://wa.me/${r.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
  `Bonjour ${r.fullName}, félicitations ! Voici votre certificat « ${r.formationTitle} » de Genius Agency Academy (N° ${r.code}). Vous pouvez le vérifier ici : https://geniusagency.net/certificat/${r.code}`)}`

function CertRequests({ certs, adminUid }: { certs: Cert[]; adminUid: string }) {
  const reqs = useLive(() => query(collection(fs(), 'certificateRequests'), limit(500)), toReq, [])
  const settings = useSignatory()
  const [filter, setFilter] = useState<'open' | 'sent' | 'all'>('open')
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState('')
  const list = (reqs ?? []).filter(r => filter === 'all' || (filter === 'sent' ? r.status === 'sent' : r.status !== 'sent')).sort((a, b) => b.createdAt - a.createdAt)
  const issue = async (r: CertReq) => {
    if (!window.confirm(`Délivrer le certificat « ${r.formationTitle} » au nom de ${r.fullName} ?`)) return
    setBusy(r.id); setMsg('')
    try { const x = await academyApi<{ code: string }>('admin/issue', { userId: r.userId, formationId: r.formationId }); setMsg(`Certificat ${x.code} délivré. Téléchargez le PDF puis envoyez-le sur WhatsApp.`) }
    catch { setMsg('Délivrance refusée ou connexion perdue.') }
    setBusy('')
  }
  const pdf = async (r: CertReq) => {
    const c = certs.find(x => x.code === r.code)
    if (!c || !settings) { setMsg('Certificat introuvable : réessayez dans un instant.'); return }
    setBusy(r.id)
    try { const { certificatePdf } = await import('../lib/certificate-pdf'); await certificatePdf({ ...c, status: c.status === 'revoked' ? 'revoked' : 'valid' }, settings) }
    catch { setMsg('Impossible de créer le PDF.') }
    setBusy('')
  }
  const markSent = (r: CertReq) => updateDoc(doc(fs(), 'certificateRequests', r.id), { status: 'sent', sentAt: serverTimestamp(), sentBy: adminUid }).catch(() => setMsg('Action refusée.'))
  const open = (reqs ?? []).filter(r => r.status !== 'sent').length
  return <GlassCard className="auth-card">
    <h3><Award size={18} aria-hidden="true" /> Demandes de certificat{open ? ` (${open})` : ''}</h3>
    <p className="field-hint">L’élève qui a rempli les conditions laisse son nom complet et son numéro WhatsApp. 1. Délivrer · 2. Télécharger le PDF · 3. Ouvrir WhatsApp et joindre le PDF · 4. Marquer comme envoyé.</p>
    <div className="academy-tools">{([['open', 'À traiter'], ['sent', 'Envoyés'], ['all', 'Tous']] as const).map(([k, l]) => <button key={k} type="button" className={`chip${filter === k ? ' chip-active' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
    {msg && <p className="field-hint" role="status">{msg}</p>}
    {reqs === null ? <p className="optional">Chargement…</p> : list.length === 0 ? <p className="optional">Aucune demande.</p> :
      <ul className="cert-req-list">{list.map(r => <li key={r.id}>
        <div className="cert-req-info"><strong>{r.fullName}</strong><span>{r.formationTitle}</span><small>WhatsApp : {r.whatsapp} · {dateFr(r.createdAt)}{r.code ? ` · N° ${r.code}` : ''}</small></div>
        <span className={`status ${r.status === 'sent' ? 'status-paid' : 'status-pending'}`}>{REQ_LABEL[r.status]}</span>
        <div className="cert-req-actions">
          {r.status === 'pending' && <button type="button" className="button button-primary" disabled={busy === r.id} onClick={() => void issue(r)}>Délivrer</button>}
          {r.status !== 'pending' && <>
            <button type="button" className="button button-ghost" disabled={busy === r.id} onClick={() => void pdf(r)}>Télécharger le PDF</button>
            <a className="button button-primary" href={waLink(r)} target="_blank" rel="noopener noreferrer">Ouvrir WhatsApp</a>
            {r.status === 'issued' && <button type="button" className="button button-ghost" onClick={() => void markSent(r)}>Marquer envoyé</button>}
          </>}
        </div>
      </li>)}</ul>}
  </GlassCard>
}

function DeliverySettings({ adminUid }: { adminUid: string }) {
  const s = useSignatory()
  const [msg, setMsg] = useState('')
  const save = (delivery: 'manual' | 'auto') => setDoc(doc(fs(), 'settings', 'certificates'), { delivery, updatedAt: serverTimestamp(), updatedBy: adminUid }, { merge: true }).then(() => setMsg('Enregistré.')).catch(() => setMsg('Échec de l’enregistrement.'))
  return <GlassCard className="auth-card">
    <h3>Mode de délivrance</h3>
    <p className="field-hint">Manuelle : l’élève demande son certificat avec son nom complet et son WhatsApp, vous l’envoyez. Automatique : le serveur le délivre dès que les conditions sont remplies, l’élève le télécharge dans son compte.</p>
    {s === null ? <p className="optional">Chargement…</p> : <div className="academy-tools">
      {([['manual', 'Manuelle (WhatsApp)'], ['auto', 'Automatique']] as const).map(([k, l]) => <button key={k} type="button" className={`chip${s.delivery === k ? ' chip-active' : ''}`} aria-pressed={s.delivery === k} onClick={() => s.delivery !== k && void save(k)}>{l}</button>)}
    </div>}
    {msg && <p className="field-hint" role="status">{msg}</p>}
  </GlassCard>
}

// Certificate design: model, colours and texts, with a PDF preview before saving.
function DesignSettings({ adminUid, sampleTitle }: { adminUid: string; sampleTitle: string }) {
  const s = useSignatory()
  const [d, setD] = useState<CertDesign>(DEFAULT_DESIGN)
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => { if (s) setD(s.design) }, [s])
  const set = <K extends keyof CertDesign>(k: K, v: CertDesign[K]) => setD(x => ({ ...x, [k]: v }))
  const preview = async () => {
    if (!s) return
    const win = window.open('', '_blank') // opened now, before the wait, so the browser does not block it
    setBusy(true)
    try {
      const { certificatePdf } = await import('../lib/certificate-pdf')
      const url = await certificatePdf({ code: 'GA-2026-EXEMPLE', userId: '', formationId: '', studentName: 'Prénom Nom', formationTitle: sampleTitle || 'Nom de la formation', issuedAt: Date.now(), status: 'valid', revokedReason: '' }, { ...s, design: d }, 'url')
      if (win) win.location.href = url; else window.location.assign(url)
    } catch { win?.close(); setMsg('Impossible de créer l’aperçu.') }
    setBusy(false)
  }
  const save = () => setDoc(doc(fs(), 'settings', 'certificates'), { design: { ...d, header: d.header.trim(), title: d.title.trim(), intro: d.intro.trim(), body: d.body.trim() }, updatedAt: serverTimestamp(), updatedBy: adminUid }, { merge: true })
    .then(() => setMsg('Design enregistré : il s’applique à tous les certificats téléchargés à partir de maintenant.')).catch(() => setMsg('Échec de l’enregistrement.'))
  const text = (k: 'header' | 'title' | 'intro' | 'body', label: string, max: number) => <div className="field"><label htmlFor={`cd-${k}`}>{label}</label><div className="field-control"><input id={`cd-${k}`} maxLength={max} value={d[k]} onChange={e => set(k, e.currentTarget.value)} /></div></div>
  return <GlassCard className="auth-card">
    <h3>Design des certificats</h3>
    <p className="field-hint">Choisissez un modèle, les couleurs et les textes. « Aperçu » ouvre un certificat d’exemple sans rien enregistrer.</p>
    <div className="academy-tools">{([['classique', 'Classique'], ['moderne', 'Moderne'], ['elegant', 'Élégant']] as const).map(([k, l]) => <button key={k} type="button" className={`chip${d.template === k ? ' chip-active' : ''}`} aria-pressed={d.template === k} onClick={() => set('template', k)}>{l}</button>)}</div>
    <div className="cert-colors">
      <label><input type="color" value={d.primary} onChange={e => set('primary', e.currentTarget.value)} /> Couleur principale</label>
      <label><input type="color" value={d.accent} onChange={e => set('accent', e.currentTarget.value)} /> Couleur du texte</label>
    </div>
    <div className="fm-row2">{text('header', 'En-tête', 60)}{text('title', 'Titre', 60)}</div>
    <div className="fm-row2">{text('intro', 'Phrase avant le nom', 120)}{text('body', 'Phrase avant la formation', 120)}</div>
    <div className="academy-tools">
      <label className="check"><input type="checkbox" checked={d.showLogo} onChange={e => set('showLogo', e.currentTarget.checked)} /><span>Logo</span></label>
      <label className="check"><input type="checkbox" checked={d.showQr} onChange={e => set('showQr', e.currentTarget.checked)} /><span>QR code de vérification</span></label>
    </div>
    <div className="academy-tools">
      <button type="button" className="button button-ghost" disabled={busy || !s} onClick={() => void preview()}><Eye size={16} aria-hidden="true" /> Aperçu</button>
      <button type="button" className="button button-primary" disabled={!s} onClick={() => void save()}><Save size={16} aria-hidden="true" /> Enregistrer</button>
      <button type="button" className="button button-ghost" onClick={() => setD(DEFAULT_DESIGN)}>Revenir au design d’origine</button>
    </div>
    {msg && <p className="field-hint" role="status">{msg}</p>}
  </GlassCard>
}

// Conditions of each formation: certificate on/off, all lessons required, exam to pass.
function Conditions({ exams, formations }: { exams: ExamDoc[]; formations: Formation[] }) {
  const [raw, setRaw] = useState<Record<string, { req: boolean; exam: string }>>({})
  useEffect(() => {
    let live = true
    Promise.all(formations.map(async f => { const s = await getDoc(doc(fs(), 'formations', f.id)); return [f.id, { req: s.get('certRequireLessons') !== false, exam: String(s.get('certExamId') ?? '') }] as const }))
      .then(r => { if (live) setRaw(Object.fromEntries(r)) }).catch(() => undefined)
    return () => { live = false }
  }, [formations])
  const save = (fid: string, data: Record<string, unknown>) => updateDoc(doc(fs(), 'formations', fid), data).then(() => setRaw(r => ({ ...r, [fid]: { req: data.certRequireLessons as boolean ?? r[fid]?.req ?? true, exam: (data.certExamId as string) ?? r[fid]?.exam ?? '' } }))).catch(() => window.alert('Échec de l’enregistrement.'))
  return <GlassCard className="auth-card">
    <h3>Conditions d’obtention</h3>
    <p className="field-hint">Le certificat ne peut être demandé (ou délivré automatiquement) que lorsque toutes les conditions cochées sont remplies.</p>
    <div className="academy-table-wrap"><table className="academy-table"><thead><tr><th>Formation</th><th>Certificat</th><th>Toutes les leçons</th><th>Examen à réussir</th></tr></thead>
      <tbody>{formations.map(f => { const c = raw[f.id] ?? { req: true, exam: '' }; const own = exams.filter(e => e.formationId === f.id); return <tr key={f.id}>
        <td><strong>{f.title}</strong></td>
        <td><label className="check"><input type="checkbox" checked={f.certificate} onChange={e => void save(f.id, { certificate: e.currentTarget.checked })} /><span>{f.certificate ? 'Activé' : 'Désactivé'}</span></label></td>
        <td><label className="check"><input type="checkbox" disabled={!f.certificate} checked={c.req} onChange={e => void save(f.id, { certRequireLessons: e.currentTarget.checked })} /><span>Obligatoire</span></label></td>
        <td><select className="fm-select" disabled={!f.certificate} value={c.exam} onChange={e => void save(f.id, { certExamId: e.currentTarget.value })}><option value="">Aucun</option>{own.map(e => <option key={e.id} value={e.id}>{e.title}{e.published ? '' : ' (brouillon)'}</option>)}</select></td>
      </tr> })}</tbody></table></div>
  </GlassCard>
}

function ManualIssue({ students, formations }: { students: Student[]; formations: Formation[] }) {
  const [q, setQ] = useState(''), [uid, setUid] = useState(''), [fid, setFid] = useState('')
  const [msg, setMsg] = useState('')
  const found = useMemo(() => q.trim().length < 2 ? [] : students.filter(s => `${s.fullName} ${s.email}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8), [q, students])
  const issue = async () => {
    const s = students.find(x => x.id === uid), f = formations.find(x => x.id === fid)
    if (!s || !f || !window.confirm(`Délivrer manuellement un certificat « ${f.title} » à ${s.fullName || s.email} ? (sans vérifier les conditions)`)) return
    try { const r = await academyApi<{ code: string; created: boolean }>('admin/issue', { userId: uid, formationId: fid }); setMsg(r.created ? `Certificat ${r.code} délivré.` : `Cet élève a déjà le certificat ${r.code}.`) } catch { setMsg('Délivrance refusée ou connexion perdue.') }
  }
  return <GlassCard className="auth-card">
    <h3>Délivrance manuelle</h3>
    <div className="fm-row2">
      <div className="field"><label htmlFor="mi-s">Élève</label><div className="field-control"><input id="mi-s" value={q} onChange={e => { setQ(e.currentTarget.value); setUid('') }} placeholder="Nom ou e-mail" /></div>
        {found.length > 0 && !uid && <ul className="bv-pick">{found.map(s => <li key={s.id}><button type="button" className="chip" onClick={() => { setUid(s.id); setQ(s.fullName || s.email) }}>{s.fullName || s.email}</button></li>)}</ul>}</div>
      <div className="field"><label htmlFor="mi-f">Formation</label><div className="field-control"><select id="mi-f" className="fm-select" value={fid} onChange={e => setFid(e.currentTarget.value)}><option value="">Choisir…</option>{formations.map(f => <option key={f.id} value={f.id}>{f.title}</option>)}</select></div></div>
    </div>
    <button type="button" className="button button-primary" disabled={!uid || !fid} onClick={() => void issue()}>Délivrer le certificat</button>
    {msg && <p className="field-hint" role="status">{msg}</p>}
  </GlassCard>
}

// Signatory printed on the PDF (name, title, optional signature image resized to a small PNG).
function SignatureSettings({ adminUid }: { adminUid: string }) {
  const current = useSignatory()
  const [d, setD] = useState({ signatoryName: '', signatoryTitle: '', signature: '' })
  const [msg, setMsg] = useState('')
  useEffect(() => { if (current) setD({ signatoryName: current.signatoryName, signatoryTitle: current.signatoryTitle, signature: current.signature }) }, [current])
  const pick = (file: File) => {
    const img = new Image(), url = URL.createObjectURL(file)
    img.onload = () => {
      const scale = Math.min(1, 600 / img.width, 220 / img.height)
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      const data = c.toDataURL('image/png'); URL.revokeObjectURL(url)
      if (data.length > 300000) setMsg('Image trop lourde : utilisez une signature sur fond blanc ou transparent, plus petite.')
      else setD(x => ({ ...x, signature: data }))
    }
    img.src = url
  }
  const save = () => setDoc(doc(fs(), 'settings', 'certificates'), { ...d, signatoryName: d.signatoryName.trim().slice(0, 80), signatoryTitle: d.signatoryTitle.trim().slice(0, 80), updatedAt: serverTimestamp(), updatedBy: adminUid }, { merge: true }).then(() => setMsg('Enregistré.')).catch(() => setMsg('Échec de l’enregistrement.'))
  return <GlassCard className="auth-card">
    <h3>Signature des certificats</h3>
    <div className="fm-row2">
      <div className="field"><label htmlFor="sg-n">Nom du signataire</label><div className="field-control"><input id="sg-n" maxLength={80} value={d.signatoryName} onChange={e => { const v = e.currentTarget.value; setD(x => ({ ...x, signatoryName: v })) }} placeholder="Ex. Prénom Nom" /></div></div>
      <div className="field"><label htmlFor="sg-t">Fonction</label><div className="field-control"><input id="sg-t" maxLength={80} value={d.signatoryTitle} onChange={e => { const v = e.currentTarget.value; setD(x => ({ ...x, signatoryTitle: v })) }} placeholder="Ex. Directeur, Genius Agency HT" /></div></div>
    </div>
    <div className="field"><label htmlFor="sg-i">Image de la signature <span className="optional">(facultatif · PNG sur fond transparent conseillé)</span></label>
      <input id="sg-i" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const f = e.currentTarget.files?.[0]; if (f) pick(f) }} />
      {d.signature && <div className="sig-preview"><img src={d.signature} alt="Signature" /><button type="button" className="chip" onClick={() => setD(x => ({ ...x, signature: '' }))}><Trash2 size={14} aria-hidden="true" /> Retirer</button></div>}</div>
    <button type="button" className="button button-primary" onClick={() => void save()}><Save size={16} aria-hidden="true" /> Enregistrer</button>
    {msg && <p className="field-hint" role="status">{msg}</p>}
  </GlassCard>
}
