import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Award, BarChart3, CheckCircle2, Clock, GraduationCap, Headset, Infinity as InfinityIcon, MonitorPlay, PlayCircle, Sparkles } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { Lightbox } from '../components/lightbox'
import { useAuth } from '../lib/auth'
import { effectivePrice, useCover, useEnrollment, useFormation } from '../lib/formations'
import type { Formation } from '../lib/formations'
import { PriceDisplay } from '../components/price'
import { href, routeParam } from '../router'

// Step before checkout: the formation sheet (fiche), presentation and what you will learn.
export function FormationDetail() {
  const id = routeParam()
  const { formation, loading } = useFormation(id)
  const { user } = useAuth()
  const enrolled = useEnrollment(user?.uid, id)
  const cover = useCover(id, Boolean(formation?.hasCover))
  const [zoom, setZoom] = useState(false)
  useCourseSchema(formation)

  if (loading) return <section className="shell section"><p className="optional">Chargement…</p></section>
  if (!formation) return <section className="shell section checkout">
    <GlassCard className="checkout-card"><h1 className="checkout-title">Formation introuvable</h1><p className="auth-subtitle">Cette formation n’existe pas ou n’est plus disponible.</p>
      <a className="button button-primary" href={href('formations')}>Voir les formations</a></GlassCard>
  </section>

  const image = cover || formation.thumb
  // Only what the admin ticked for this formation is listed (nothing promised by default).
  const included = [
    formation.lifetimeAccess && { icon: InfinityIcon, label: 'Accès à vie au contenu' },
    formation.certificate && { icon: Award, label: 'Certificat de fin de formation' },
    formation.mentoring && { icon: Headset, label: 'Suivi personnalisé' },
    ...formation.perks.map(p => ({ icon: Sparkles, label: p })),
  ].filter(Boolean) as { icon: typeof Award; label: string }[]
  const meta = [
    formation.duration && { icon: Clock, label: 'Durée', value: formation.duration },
    formation.level && { icon: BarChart3, label: 'Niveau', value: formation.level },
    formation.format && { icon: MonitorPlay, label: 'Format', value: formation.format },
  ].filter(Boolean) as { icon: typeof Clock; label: string; value: string }[]

  return <section className="shell section fdetail" aria-labelledby="fdetail-title">
    <a className="back-link" href={href('formations')}><ArrowLeft size={16} aria-hidden="true" /> Toutes les formations</a>
    <div className="fdetail-grid">
      <div className="fdetail-main">
        <p className="eyebrow">FORMATION</p>
        <h1 id="fdetail-title" className="fdetail-title">{formation.title}</h1>
        <p className="fdetail-short">{formation.short}</p>
        {meta.length > 0 && <ul className="fdetail-meta">{meta.map(m => <li key={m.label}><m.icon size={16} aria-hidden="true" /><span>{m.label}</span><strong>{m.value}</strong></li>)}</ul>}

        {formation.description && formation.description !== formation.short && <div className="fdetail-block">
          <h2>Présentation</h2>
          {formation.description.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
        </div>}

        {formation.learn.length > 0 && <div className="fdetail-block">
          <h2>Ce que vous allez apprendre</h2>
          <ul className="learn-list">{formation.learn.map(item => <li key={item}><CheckCircle2 size={18} aria-hidden="true" />{item}</li>)}</ul>
        </div>}
      </div>

      <aside className="fdetail-side">
        <div className="fdetail-card">
          {image
            ? <button type="button" className="fdetail-cover" onClick={() => setZoom(true)} aria-label="Agrandir la fiche de la formation"><img src={image} alt={`Fiche de la formation ${formation.title}`} /></button>
            : <div className="fdetail-cover is-empty"><GraduationCap size={40} aria-hidden="true" /></div>}
          <div className="fdetail-card-body">
            <PriceDisplay formation={formation} size="lg" showDetails />
            {included.length > 0 && <ul className="included-list" aria-label="Inclus dans la formation">
              {included.map(({ icon: Icon, label }) => <li key={label}><Icon size={16} aria-hidden="true" />{label}</li>)}
            </ul>}
            {enrolled
              ? <a className="button button-primary button-block" href={`/cours/${formation.id}`}><PlayCircle size={18} aria-hidden="true" /> Accéder à la formation</a>
              : <a className="button button-primary button-block" href={`/paiement/${formation.id}`}>S’inscrire <ArrowRight size={18} aria-hidden="true" /></a>}
            <p className="field-hint">{enrolled ? 'Vous êtes inscrit à cette formation.' : 'Paiement par solde du compte, MonCash, NatCash, USDT ou PayPal.'}</p>
          </div>
        </div>
      </aside>
    </div>
    {zoom && image && <Lightbox items={[{ id: `cover-${formation.id}`, category: '', caption: formation.title, thumb: image, order: 0 }]} index={0} onIndex={() => {}} onClose={() => setZoom(false)} />}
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
      provider: { '@type': 'Organization', name: 'Genius Agency HT', sameAs: 'https://genius-agency-dd98a.web.app/' },
      ...(price !== null ? { offers: { '@type': 'Offer', category: 'Paid', price, priceCurrency: formation.currency, url: `https://genius-agency-dd98a.web.app/formation/${formation.id}` } } : {}),
    }
    const script = document.createElement('script')
    script.type = 'application/ld+json'
    script.textContent = JSON.stringify(data)
    document.head.appendChild(script)
    return () => script.remove()
  }, [formation])
}
