import { ArrowRight, GraduationCap } from 'lucide-react'
import { GlassCard, Section } from '../components/ui'
import { formatPrice, useFormations } from '../lib/formations'

const steps = ['Choisissez votre formation', 'Payez avec votre solde, MonCash, NatCash, USDT ou PayPal', 'Accédez à vos cours depuis votre compte', 'Apprenez à votre rythme']

export function Formations() {
  const { items, loading, error } = useFormations()
  return <>
    <Section id="formations" heading="h1" label="FORMATIONS" title="Apprenez avec Genius Agency" description="Des formations pratiques pour développer vos compétences numériques. Payez avec le moyen qui vous convient.">
      <ol className="mini-steps">{steps.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
    </Section>
    <section className="shell section" aria-label="Liste des formations">
      {loading ? <div className="service-grid">{[0, 1, 2].map(i => <div key={i} className="formation-skeleton" />)}</div>
        : error || items.length === 0 ? <GlassCard><p>{error ? 'Impossible de charger les formations. Vérifiez votre connexion.' : 'Aucune formation disponible pour le moment.'}</p></GlassCard>
        : <div className="service-grid">{items.map(formation => <GlassCard className="service-card formation-card" key={formation.id}>
            {formation.thumb
              ? <img className="formation-thumb" src={formation.thumb} alt="" loading="lazy" decoding="async" />
              : <span className="tile-icon"><GraduationCap aria-hidden="true" /></span>}
            <h3>{formation.title}</h3><p>{formation.short}</p>
            <span className={`price-tag ${formation.price === null ? '' : 'is-set'}`}>{formatPrice(formation.price, formation.currency)}</span>
            <a className="button button-primary" href={`#/formation/${formation.id}`}>S’inscrire <ArrowRight size={18} aria-hidden="true" /></a>
          </GlassCard>)}</div>}
    </section>
  </>
}
