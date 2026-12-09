import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Award, BarChart3, BookOpen, CheckCircle2, ChevronDown, Clock, FileText, GraduationCap, Headset, Infinity as InfinityIcon, ListVideo, Lock, MessageCircle, MonitorPlay, PlayCircle, Sparkles, Star, Users } from 'lucide-react'
import { GlassCard, whatsapp } from '../components/ui'
import { Lightbox } from '../components/lightbox'
import { useAuth } from '../lib/auth'
import { effectivePrice, formatPrice, toEmbedUrl, useCover, useEnrollment, useFormation } from '../lib/formations'
import type { Formation } from '../lib/formations'
import { usePaymentMethods } from '../lib/payments'
import { PriceDisplay } from '../components/price'
import { href, routeParam } from '../router'

// The site's real enrolment process (same as the steps on the Formations page).
const howSteps = [
  { title: 'Inscrivez-vous', text: 'Cliquez sur « S’inscrire » et connectez-vous à votre compte.' },
  { title: 'Payez', text: 'Avec votre solde ou l’un des moyens de paiement proposés.' },
  { title: 'Accédez à vos cours', text: 'La formation apparaît dans votre compte après validation du paiement.' },
  { title: 'Apprenez à votre rythme', text: 'Suivez les leçons quand vous voulez, depuis votre téléphone ou votre ordinateur.' },
]
const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`
const paragraphs = (text: string) => text.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)

// Presentation page of a formation. Every optional section is hidden when the admin left it empty.
// Only public data is shown: the programme lists module/lesson TITLES; videos stay reserved to enrolled students.
export function FormationDetail() {
  const id = routeParam()
  const { formation, loading } = useFormation(id)
  const { user } = useAuth()
  const enrolled = useEnrollment(user?.uid, id)
  const cover = useCover(id, Boolean(formation?.hasCover))
  const { methods } = usePaymentMethods()
  const [zoom, setZoom] = useState(false)
  useCourseSchema(formation)

  if (loading) return <section className="shell section"><p className="optional">Chargement…</p></section>
  if (!formation) return <section className="shell section checkout">
    <GlassCard className="checkout-card"><h1 className="checkout-title">Formation introuvable</h1><p className="auth-subtitle">Cette formation n’existe pas ou n’est plus disponible.</p>
      <a className="button button-primary" href={href('formations')}>Voir les formations</a></GlassCard>
  </section>

  const f = formation
  const image = cover || f.thumb
  const video = f.previewVideoUrl ? toEmbedUrl(f.previewVideoUrl) : ''
  const payable = effectivePrice(f) !== null
  // Only what the admin ticked for this formation is listed (nothing promised by default).
  const included = [
    f.lifetimeAccess && { icon: InfinityIcon, label: 'Accès à vie au contenu' },
    f.certificate && { icon: Award, label: 'Certificat de fin de formation' },
    f.mentoring && { icon: Headset, label: 'Suivi personnalisé' },
    ...f.perks.map(p => ({ icon: Sparkles, label: p })),
  ].filter(Boolean) as { icon: typeof Award; label: string }[]
  const meta = [
    f.level && { icon: BarChart3, label: 'Niveau', value: f.level },
    f.duration && { icon: Clock, label: 'Durée', value: f.duration },
    f.format && { icon: MonitorPlay, label: 'Format', value: f.format },
    f.lessonCount > 0 && { icon: ListVideo, label: 'Programme', value: f.moduleCount > 0 ? `${plural(f.moduleCount, 'module')} · ${plural(f.lessonCount, 'leçon')}` : plural(f.lessonCount, 'leçon') },
    f.studentsCount !== null && f.studentsCount > 0 && { icon: Users, label: 'Étudiants', value: f.studentsCount.toLocaleString('fr-FR') },
  ].filter(Boolean) as { icon: typeof Clock; label: string; value: string }[]
  const payNames = ['Solde Genius Agency', ...methods.map(m => m.name)]
  const cta = enrolled
    ? <a className="button button-primary button-block" href={`/cours/${f.id}`}><PlayCircle size={18} aria-hidden="true" /> Accéder à la formation</a>
    : <a className="button button-primary button-block" href={`/paiement/${f.id}`}>S’inscrire <ArrowRight size={18} aria-hidden="true" /></a>

  return <section className="shell section fdetail" aria-labelledby="fdetail-title">
    <a className="back-link" href={href('formations')}><ArrowLeft size={16} aria-hidden="true" /> Toutes les formations</a>
    <div className="fdetail-grid">
      <div className="fdetail-main">
        <div className="fdetail-tags"><span>{f.category || 'Formation'}</span>{f.certificate && <span className="is-orange">Certificat inclus</span>}</div>
        <h1 id="fdetail-title" className="fdetail-title">{f.title}</h1>
        {f.short && <p className="fdetail-short">{f.short}</p>}
        {meta.length > 0 && <ul className="fdetail-meta">{meta.map(m => <li key={m.label}><m.icon size={16} aria-hidden="true" /><span>{m.label}</span><strong>{m.value}</strong></li>)}</ul>}

        {video && <div className="video-frame fdetail-video"><iframe src={video} title={`Présentation de la formation ${f.title}`} allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen loading="lazy" referrerPolicy="strict-origin-when-cross-origin" /></div>}

        {f.description && f.description !== f.short && <div className="fdetail-block"><h2>Présentation</h2>{paragraphs(f.description)}</div>}

        {f.learn.length > 0 && <div className="fdetail-block">
          <h2>Objectifs pédagogiques</h2>
          <ul className="learn-list">{f.learn.map(item => <li key={item}><CheckCircle2 size={18} aria-hidden="true" />{item}</li>)}</ul>
        </div>}

        {f.skills.length > 0 && <div className="fdetail-block">
          <h2>Compétences acquises</h2>
          <ul className="skill-chips">{f.skills.map(s => <li key={s}>{s}</li>)}</ul>
        </div>}

        {(f.audience || f.prerequisites) && <div className="fdetail-pair">
          {f.audience && <div className="fdetail-block"><h2>Pour qui ?</h2>{paragraphs(f.audience)}</div>}
          {f.prerequisites && <div className="fdetail-block"><h2>Prérequis</h2>{paragraphs(f.prerequisites)}</div>}
        </div>}

        {f.syllabus.length > 0 && <div className="fdetail-block">
          <h2>Programme</h2>
          <p className="fdetail-note"><Lock size={14} aria-hidden="true" /> {f.moduleCount > 0 ? `${plural(f.moduleCount, 'module')} · ` : ''}{plural(f.lessonCount, 'leçon')}. Les vidéos sont réservées aux étudiants inscrits.</p>
          <div className="syllabus">{f.syllabus.map((m, i) => <details key={m.title + i} open={i === 0}>
            <summary><span>{m.title}</span><small>{plural(m.lessons.length, 'leçon')}</small><ChevronDown size={18} aria-hidden="true" /></summary>
            <ol>{m.lessons.map((l, j) => <li key={j}><Lock size={14} aria-hidden="true" />{l}</li>)}</ol>
          </details>)}</div>
        </div>}

        {f.instructor.name && <div className="fdetail-block">
          <h2>Votre formateur</h2>
          <div className="instructor"><span className="instructor-avatar" aria-hidden="true">{f.instructor.name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()}</span>
            <div><strong>{f.instructor.name}</strong>{f.instructor.title && <small>{f.instructor.title}</small>}{f.instructor.bio && paragraphs(f.instructor.bio)}</div></div>
        </div>}

        {(f.resources.length > 0 || (f.certificate && f.certificateInfo)) && <div className="fdetail-pair">
          {f.resources.length > 0 && <div className="fdetail-block"><h2>Ressources incluses</h2>
            <ul className="included-list">{f.resources.map(r => <li key={r}><FileText size={16} aria-hidden="true" />{r}</li>)}</ul></div>}
          {f.certificate && f.certificateInfo && <div className="fdetail-block"><h2>Certificat</h2>{paragraphs(f.certificateInfo)}</div>}
        </div>}

        {f.reviews.length > 0 && <div className="fdetail-block">
          <h2>Avis des étudiants</h2>
          <div className="review-grid">{f.reviews.map((r, i) => <figure key={i} className="review-card">
            <span className="review-stars" role="img" aria-label={`Note : ${r.rating} sur 5`}>{[1, 2, 3, 4, 5].map(n => <Star key={n} size={16} aria-hidden="true" className={n <= r.rating ? 'is-on' : ''} />)}</span>
            <blockquote>{r.text}</blockquote><figcaption>{r.name}</figcaption>
          </figure>)}</div>
        </div>}

        {f.faq.length > 0 && <div className="fdetail-block">
          <h2>Questions fréquentes</h2>
          <div className="syllabus faq-acc">{f.faq.map((q, i) => <details key={i}><summary><span>{q.q}</span><ChevronDown size={18} aria-hidden="true" /></summary>{paragraphs(q.a)}</details>)}</div>
        </div>}

        <div className="fdetail-block">
          <h2>Comment ça se passe</h2>
          <ol className="fdetail-steps">{howSteps.map((s, i) => <li key={s.title}><span>{i + 1}</span><div><strong>{s.title}</strong><p>{s.text}</p></div></li>)}</ol>
        </div>

        <div className="fdetail-help">
          <p>Une question sur cette formation ?</p>
          <a className="button button-ghost" href={whatsapp(`Bonjour Genius Agency, j’ai une question sur la formation « ${f.title} ».`)}><MessageCircle size={18} aria-hidden="true" /> Écrire sur WhatsApp</a>
        </div>
      </div>

      <aside className="fdetail-side">
        <div className="fdetail-card">
          {image
            ? <button type="button" className="fdetail-cover" onClick={() => setZoom(true)} aria-label="Agrandir la fiche de la formation"><img src={image} alt={`Fiche de la formation ${f.title}`} /></button>
            : <div className="fdetail-cover is-empty"><GraduationCap size={40} aria-hidden="true" /></div>}
          <div className="fdetail-card-body">
            <PriceDisplay formation={f} size="lg" showDetails />
            {included.length > 0 && <ul className="included-list" aria-label="Inclus dans la formation">
              {included.map(({ icon: Icon, label }) => <li key={label}><Icon size={16} aria-hidden="true" />{label}</li>)}
            </ul>}
            {cta}
            {enrolled ? <p className="field-hint">Vous êtes inscrit à cette formation.</p>
              : <div className="fdetail-pay"><strong><BookOpen size={14} aria-hidden="true" /> Moyens de paiement</strong><ul>{payNames.map(n => <li key={n}>{n}</li>)}</ul></div>}
          </div>
        </div>
      </aside>
    </div>

    {/* Phone and tablet: enrolment always within reach (above the bottom navigation). */}
    <div className="fdetail-bar">
      <div><strong>{payable ? formatPrice(effectivePrice(f), f.currency) : 'Prix à confirmer'}</strong>{f.title && <small>{f.title}</small>}</div>
      {enrolled
        ? <a className="button button-primary" href={`/cours/${f.id}`}>Accéder</a>
        : <a className="button button-primary" href={`/paiement/${f.id}`}>S’inscrire</a>}
    </div>
    {zoom && image && <Lightbox items={[{ id: `cover-${f.id}`, category: '', caption: f.title, thumb: image, order: 0 }]} index={0} onIndex={() => {}} onClose={() => setZoom(false)} />}
  </section>
}


// Structured data (schema.org Course) for search engines, built only from the formation's real fields.
function useCourseSchema(formation: Formation | null) {
  useEffect(() => {
    if (!formation) return
    const price = effectivePrice(formation)
    const data = {
      '@context': 'https://schema.org', '@type': 'Course', name: formation.title,
      description: formation.short || formation.description.slice(0, 300),
      provider: { '@type': 'Organization', name: 'Genius Agency HT', sameAs: 'https://geniusagency.net/' },
      ...(price !== null ? { offers: { '@type': 'Offer', category: 'Paid', price, priceCurrency: formation.currency, url: `https://geniusagency.net/formation/${formation.id}` } } : {}),
    }
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.textContent = JSON.stringify(data)
    document.head.appendChild(script)
    return () => script.remove()
  }, [formation])
}
