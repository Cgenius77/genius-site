import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Circle, ExternalLink, FileText, Lock, PlayCircle } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { rememberReturn, useAuth } from '../lib/auth'
import { toEmbedUrl, useEnrollment, useFormation, useLessons } from '../lib/formations'
import { href, navigate, routeParam } from '../router'

const doneKey = (fid: string) => `genius-done-${fid}`
function readDone(fid: string): string[] { try { return JSON.parse(localStorage.getItem(doneKey(fid)) ?? '[]') } catch { return [] } }

// Course player: available only to enrolled students (Firestore rules enforce it too).
export function Course() {
  const id = routeParam()
  const { user, loading: authLoading } = useAuth()
  const { formation, loading } = useFormation(id)
  const enrolled = useEnrollment(user?.uid, id)
  const { lessons, loading: lessonsLoading } = useLessons(id, Boolean(enrolled))
  const [current, setCurrent] = useState(0)
  const [done, setDone] = useState<string[]>(() => readDone(id))
  useEffect(() => { try { localStorage.setItem(doneKey(id), JSON.stringify(done)) } catch { /* ignore */ } }, [done, id])

  const sections = useMemo(() => {
    const groups: { title: string; items: { lesson: typeof lessons[number]; index: number }[] }[] = []
    lessons.forEach((lesson, index) => {
      const title = lesson.section || 'Contenu de la formation'
      const last = groups[groups.length - 1]
      if (last && last.title === title) last.items.push({ lesson, index }); else groups.push({ title, items: [{ lesson, index }] })
    })
    return groups
  }, [lessons])

  if (authLoading || loading || (user && enrolled === null)) return <section className="shell section"><p className="optional">Chargement…</p></section>
  if (!formation) return <section className="shell section"><GlassCard><h1 className="checkout-title">Formation introuvable</h1><p>Cette formation n’existe pas ou n’est plus disponible.</p></GlassCard></section>
  if (!user || !enrolled) return <section className="shell section checkout">
    <GlassCard className="checkout-card done-box"><Lock size={40} className="lock-icon" aria-hidden="true" />
      <h1 className="checkout-title">Contenu réservé aux inscrits</h1>
      <p className="auth-subtitle">{user ? `Inscrivez-vous à « ${formation.title} » pour accéder aux cours.` : 'Connectez-vous avec le compte utilisé pour votre inscription.'}</p>
      {user
        ? <a className="button button-primary" href={`/formation/${formation.id}`}>Voir la formation</a>
        : <button type="button" className="button button-primary" onClick={() => { rememberReturn(window.location.pathname); navigate(href('connexion')) }}>Se connecter</button>}
    </GlassCard>
  </section>

  const lesson = lessons[current]
  const embed = lesson ? toEmbedUrl(lesson.videoUrl) : ''
  const progress = lessons.length ? Math.round(lessons.filter(l => done.includes(l.id)).length / lessons.length * 100) : 0
  const toggleDone = (lid: string) => setDone(d => d.includes(lid) ? d.filter(x => x !== lid) : [...d, lid])

  return <section className="shell section course" aria-labelledby="course-title">
    <a className="back-link" href={href('compte')}><ArrowLeft size={16} aria-hidden="true" /> Mon compte</a>
    <div className="course-head">
      <h1 id="course-title" className="checkout-title">{formation.title}</h1>
      {lessons.length > 0 && <div className="course-progress" aria-label={`Progression : ${progress} %`}><div><span style={{ width: `${progress}%` }} /></div><small>{progress} % terminé</small></div>}
    </div>

    {lessonsLoading ? <p className="optional">Chargement des leçons…</p>
      : lessons.length === 0 ? <GlassCard><p>Les leçons de cette formation seront bientôt disponibles. Vous recevrez une notification de notre équipe.</p></GlassCard>
      : <div className="course-grid">
          <div className="course-player">
            {embed
              ? <div className="video-frame"><iframe src={embed} title={lesson.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /></div>
              : lesson.videoUrl && <a className="button button-ghost" href={lesson.videoUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> Ouvrir la vidéo</a>}
            <div className="lesson-body">
              <p className="eyebrow">LEÇON {current + 1} / {lessons.length}</p>
              <h2>{lesson.title}</h2>
              {lesson.text && lesson.text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
              {(lesson.resources?.length ?? 0) > 0 && <div className="lesson-resources">
                <p className="outline-title">Documents et ressources</p>
                <ul>{lesson.resources!.map(r => <li key={r.url}><a href={r.url} target="_blank" rel="noopener noreferrer"><FileText size={16} aria-hidden="true" /><span>{r.label}</span><ExternalLink size={14} aria-hidden="true" /></a></li>)}</ul>
              </div>}
              <div className="lesson-actions">
                <button type="button" className={`button ${done.includes(lesson.id) ? 'button-ghost' : 'button-glass'}`} onClick={() => toggleDone(lesson.id)}>
                  <CheckCircle2 size={16} aria-hidden="true" /> {done.includes(lesson.id) ? 'Terminée' : 'Marquer comme terminée'}</button>
                <div className="lesson-nav">
                  <button type="button" className="button button-ghost" disabled={current === 0} onClick={() => { setCurrent(c => c - 1); window.scrollTo({ top: 0 }) }}><ArrowLeft size={16} aria-hidden="true" /> Précédente</button>
                  <button type="button" className="button button-primary" disabled={current >= lessons.length - 1} onClick={() => { setCurrent(c => c + 1); window.scrollTo({ top: 0 }) }}>Suivante <ArrowRight size={16} aria-hidden="true" /></button>
                </div>
              </div>
            </div>
          </div>
          <nav className="course-outline" aria-label="Leçons">
            {sections.map(section => <div key={section.title + section.items[0].index} className="outline-section">
              <p className="outline-title">{section.title}</p>
              <ol>{section.items.map(({ lesson: l, index }) => <li key={l.id}>
                <button type="button" className={index === current ? 'is-current' : ''} aria-current={index === current ? 'true' : undefined} onClick={() => { setCurrent(index); window.scrollTo({ top: 0 }) }}>
                  {done.includes(l.id) ? <CheckCircle2 size={16} className="is-done" aria-hidden="true" /> : index === current ? <PlayCircle size={16} aria-hidden="true" /> : <Circle size={16} aria-hidden="true" />}
                  <span>{l.title}</span>
                </button>
              </li>)}</ol>
            </div>)}
          </nav>
        </div>}
  </section>
}
