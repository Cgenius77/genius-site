import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Award, CheckCircle2, ChevronDown, Circle, ExternalLink, FileText, ListVideo, Lock, MonitorSmartphone, NotebookPen, PartyPopper, PlayCircle } from 'lucide-react'
import { GlassCard, whatsapp } from '../components/ui'
import { LessonPlayer } from '../components/lesson-player'
import { CourseAssessments } from '../components/course-assessments'
import { rememberReturn, useAuth } from '../lib/auth'
import { useEnrollmentStatus, useFormation } from '../lib/formations'
import type { Lesson } from '../lib/formations'
import { NOTE_MAX, percentOf, saveProgress, useProgress } from '../lib/progress'
import type { Progress } from '../lib/progress'
import { href, navigate, routeParam } from '../router'
import { courseErrorMessage, useCourseLessons } from '../lib/device-session'

const lessonParam = () => new URLSearchParams(window.location.search).get('lecon') ?? ''

// Learning space: available only to enrolled students (Firestore rules enforce it too: lessons and
// progress are readable/writable only with a valid enrollment).
export function Course() {
  const id = routeParam()
  const { user, loading: authLoading } = useAuth()
  const { formation, loading } = useFormation(id)
  const status = useEnrollmentStatus(user?.uid, id)
  const enrolled = status === null ? null : status === 'active'
  const course = useCourseLessons(user?.uid, id, Boolean(enrolled))
  const lessons = course.lessons
  const { progress, loading: progressLoading, error: progressError } = useProgress(user?.uid, id, Boolean(enrolled))

  if (authLoading || loading || (user && enrolled === null)) return <section className="shell section"><p className="optional">Chargement…</p></section>
  if (!formation) return <section className="shell section"><GlassCard><h1 className="checkout-title">Formation introuvable</h1><p>Cette formation n’existe pas ou n’est plus disponible.</p></GlassCard></section>
  if (user && status === 'suspended') return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><Lock size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">Accès suspendu</h1>
      <p className="auth-subtitle">Votre accès à « {formation.title} » est suspendu pour le moment. Votre progression est conservée. Contactez notre équipe pour en savoir plus.</p>
      <a className="button button-primary" href={whatsapp(`Bonjour Genius Agency, mon accès à la formation « ${formation.title} » est suspendu. Pouvez-vous m’aider ?`)}>Écrire sur WhatsApp</a>
    </GlassCard>
  </section>
  if (!user || !enrolled) return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><Lock size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">Contenu réservé aux inscrits</h1>
      <p className="auth-subtitle">{user ? `Inscrivez-vous à « ${formation.title} » pour accéder aux cours.` : 'Connectez-vous avec le compte utilisé pour votre inscription.'}</p>
      {user
        ? <a className="button button-primary" href={`/formation/${formation.id}`}>Voir la formation</a>
        : <button type="button" className="button button-primary" onClick={() => { rememberReturn(window.location.pathname); navigate(href('connexion')) }}>Se connecter</button>}
    </GlassCard>
  </section>

  if (course.state === 'blocked' || course.state === 'ended' || course.state === 'error') return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><MonitorSmartphone size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">{course.state === 'blocked' ? 'Formation déjà ouverte sur un autre appareil' : course.state === 'ended' ? 'Session terminée' : 'Leçons indisponibles'}</h1>
      <p className="auth-subtitle">{course.state === 'blocked'
        ? `Votre compte suit déjà les cours sur ${course.devices.length ? course.devices.join(', ') : 'un autre appareil'}. ${course.max <= 1 ? 'Un seul appareil peut' : `${course.max} appareils peuvent`} suivre les cours en même temps. Fermez le cours sur l’autre appareil puis réessayez (s’il est éteint ou hors connexion, la place se libère après 5 minutes). Si ce n’est pas vous, changez votre mot de passe.`
        : course.state === 'ended' ? 'Votre place sur cet appareil a été libérée (inactivité prolongée ou autre appareil connecté). Réessayez pour reprendre si aucun autre appareil n’est en train de suivre les cours.'
        : courseErrorMessage(course.error)}</p>
      <button type="button" className="button button-primary" onClick={() => void course.retry()}>Réessayer</button>
    </GlassCard>
  </section>
  if (course.state === 'loading' || progressLoading) return <section className="shell section"><p className="optional">Chargement des leçons…</p></section>
  return <CourseSpace uid={user.uid} viewer={`${user.email ?? ''} · ${user.uid.slice(0, 6)}`} formationId={formation.id} title={formation.title} certificate={formation.certificate} lessons={lessons} progress={progress} progressError={progressError} />
}

function CourseSpace({ uid, viewer, formationId, title, certificate, lessons, progress, progressError }: {
  uid: string; viewer: string; formationId: string; title: string; certificate: boolean; lessons: Lesson[]; progress: Progress; progressError: boolean
}) {
  // Resume: lesson in the address (?lecon=), else the last one opened, else the first not finished.
  const [currentId, setCurrentId] = useState(() => {
    const wanted = [lessonParam(), progress.lastLessonId].find(x => x && lessons.some(l => l.id === x))
    return wanted ?? lessons.find(l => !progress.completed.includes(l.id))?.id ?? lessons[0]?.id ?? ''
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const [saveError, setSaveError] = useState('')
  const index = Math.max(0, lessons.findIndex(l => l.id === currentId))
  const lesson = lessons[index]
  const ids = useMemo(() => lessons.map(l => l.id), [lessons])
  const percent = percentOf(progress.completed, ids)
  const doneCount = ids.filter(x => progress.completed.includes(x)).length
  const isDone = lesson ? progress.completed.includes(lesson.id) : false

  // Always built from the latest saved state, so a delayed note save never undoes a checkmark (and vice versa).
  const latest = useRef(progress); latest.current = progress
  const update = (change: (p: Progress) => Progress) => {
    const next = change(latest.current); latest.current = next
    return saveProgress(uid, formationId, next).then(() => setSaveError('')).catch(() => setSaveError('La progression n’a pas pu être enregistrée. Vérifiez votre connexion.'))
  }

  // Remember the lesson being viewed (resume next time) and keep it in the address bar.
  useEffect(() => {
    if (!lesson) return
    const url = new URL(window.location.href); url.searchParams.set('lecon', lesson.id)
    window.history.replaceState(null, '', url.pathname + url.search)
    if (latest.current.lastLessonId !== lesson.id) void update(p => ({ ...p, lastLessonId: lesson.id }))
  }, [lesson?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const open = (lessonId: string) => { setCurrentId(lessonId); setMenuOpen(false); window.scrollTo({ top: 0 }) }
  const toggleDone = () => {
    if (!lesson) return
    void update(p => ({ ...p, lastLessonId: lesson.id, completed: isDone ? p.completed.filter(x => x !== lesson.id) : [...p.completed, lesson.id] }))
  }

  const sections = useMemo(() => {
    const groups: { title: string; items: { lesson: Lesson; index: number }[] }[] = []
    lessons.forEach((l, i) => {
      const t = l.section || 'Contenu de la formation'
      const last = groups[groups.length - 1]
      if (last && last.title === t) last.items.push({ lesson: l, index: i }); else groups.push({ title: t, items: [{ lesson: l, index: i }] })
    })
    return groups
  }, [lessons])

  const outline = <nav className="course-outline" aria-label="Leçons de la formation">
    {sections.map(section => <div key={section.title + section.items[0].index} className="outline-section">
      <p className="outline-title">{section.title}</p>
      <ol>{section.items.map(({ lesson: l, index: i }) => <li key={l.id}>
        <button type="button" className={i === index ? 'is-current' : ''} aria-current={i === index ? 'true' : undefined} onClick={() => open(l.id)}>
          {progress.completed.includes(l.id) ? <CheckCircle2 size={16} className="is-done" aria-label="Terminée" /> : i === index ? <PlayCircle size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
          <span>{l.title}</span>
        </button>
      </li>)}</ol>
    </div>)}
    {certificate && <div className="outline-cert"><Award size={18} aria-hidden="true" /><p>Certificat disponible lorsque les conditions de la formation sont remplies (voir « Évaluations et certificat »).</p></div>}
  </nav>

  return <section className="shell section course" aria-labelledby="course-title">
    <a className="back-link" href="/compte/formations"><ArrowLeft size={16} aria-hidden="true" /> Mes formations</a>
    <div className="course-head">
      <h1 id="course-title" className="checkout-title">{title}</h1>
      {lessons.length > 0 && <div className="course-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Progression de la formation">
        <div><span style={{ width: `${percent}%` }} /></div><small>{percent} % terminé · {doneCount}/{lessons.length} leçons</small></div>}
    </div>
    {(progressError || saveError) && <p className="form-error" role="alert">{saveError || 'Impossible de charger votre progression. Vérifiez votre connexion.'}</p>}

    {lessons.length === 0 ? <GlassCard><p>Les leçons de cette formation seront bientôt disponibles. Vous recevrez une notification de notre équipe.</p></GlassCard>
      : <div className="course-grid">
          <div className="course-player">
            <button type="button" className="course-menu-toggle" aria-expanded={menuOpen} onClick={() => setMenuOpen(o => !o)}>
              <ListVideo size={18} aria-hidden="true" /><span>Leçon {index + 1} / {lessons.length}</span><small>{doneCount} terminée{doneCount > 1 ? 's' : ''}</small><ChevronDown size={18} aria-hidden="true" />
            </button>
            {menuOpen && <div className="course-menu-panel">{outline}</div>}

            {percent === 100 && <div className="course-done"><PartyPopper size={20} aria-hidden="true" /><p><strong>Bravo !</strong> Vous avez terminé toutes les leçons de cette formation.</p></div>}

            <LessonPlayer lesson={lesson} formationId={formationId} viewer={viewer} />
            <div className="lesson-body">
              <p className="eyebrow">{lesson.section ? `${lesson.section} · ` : ''}LEÇON {index + 1} / {lessons.length}</p>
              <h2>{lesson.title}</h2>
              {lesson.text && lesson.text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
              {(lesson.resources?.length ?? 0) > 0 && <div className="lesson-resources">
                <p className="outline-title">Documents et ressources</p>
                <ul>{lesson.resources!.map(r => <li key={r.url}><a href={r.url} target="_blank" rel="noopener noreferrer"><FileText size={16} aria-hidden="true" /><span>{r.label}</span><ExternalLink size={14} aria-hidden="true" /></a></li>)}</ul>
              </div>}
              <div className="lesson-actions">
                <button type="button" className={`button ${isDone ? 'button-ghost is-done' : 'button-glass'}`} aria-pressed={isDone} onClick={toggleDone}>
                  <CheckCircle2 size={16} aria-hidden="true" /> {isDone ? 'Leçon terminée' : 'Marquer comme terminée'}</button>
                <div className="lesson-nav">
                  <button type="button" className="button button-ghost" disabled={index === 0} onClick={() => open(lessons[index - 1].id)}><ArrowLeft size={16} aria-hidden="true" /> Précédente</button>
                  <button type="button" className="button button-primary" disabled={index >= lessons.length - 1} onClick={() => open(lessons[index + 1].id)}>Suivante <ArrowRight size={16} aria-hidden="true" /></button>
                </div>
              </div>
            </div>
            <LessonNotes key={lesson.id} lessonId={lesson.id} value={progress.notes[lesson.id] ?? ''} onSave={text => update(p => ({ ...p, notes: { ...p.notes, [lesson.id]: text } }))} />
            <CourseAssessments uid={uid} formationId={formationId} certificate={certificate} percent={percent} />
          </div>
          <div className="course-side">{outline}</div>
        </div>}
  </section>
}

// Personal notes of the lesson, saved automatically (1.2 s after typing stops). Visible only to the student.
function LessonNotes({ lessonId, value, onSave }: { lessonId: string; value: string; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState(value)
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved'>('idle')
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const change = (t: string) => {
    setText(t); setStatus('saving')
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { void onSave(t).then(() => setStatus('saved')) }, 1200)
  }
  return <div className="lesson-notes">
    <label htmlFor={`notes-${lessonId}`}><NotebookPen size={16} aria-hidden="true" /> Mes notes sur cette leçon</label>
    <textarea id={`notes-${lessonId}`} rows={4} maxLength={NOTE_MAX} value={text} placeholder="Écrivez ici ce que vous voulez retenir. Vos notes sont privées." onChange={e => change(e.currentTarget.value)} />
    <small role="status">{status === 'saving' ? 'Enregistrement…' : status === 'saved' ? 'Notes enregistrées' : 'Enregistrement automatique'}</small>
  </div>
}
