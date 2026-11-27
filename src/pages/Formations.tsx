import { ArrowRight } from 'lucide-react'
import { formations } from '../data/formations'
import { formatAmount, priceOf, useCatalog } from '../lib/store'
import { GlassCard, Section } from '../components/ui'

const steps = ['Choisissez votre formation', 'Payez par MonCash, NatCash, USDT ou PayPal', 'Envoyez la référence de paiement', 'Recevez votre accès après vérification']

export function Formations() {
  const catalog = useCatalog()
  return <>
    <Section id="formations" heading="h1" label="FORMATIONS" title="Apprenez avec Genius Agency" description="Des formations pratiques pour développer vos compétences numériques. Payez avec le moyen qui vous convient.">
      <ol className="mini-steps">{steps.map((step, index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
    </Section>
    <section className="shell section" aria-label="Liste des formations">
      <div className="service-grid">{formations.map(formation => <GlassCard className="service-card formation-card" key={formation.id}>
        <span className="tile-icon"><formation.icon aria-hidden="true" /></span>
        <h3>{formation.name}</h3><p>{formation.description}</p>
        <span className={`price-tag ${priceOf(formation, catalog) === null ? '' : 'is-set'}`}>{formatAmount(priceOf(formation, catalog), formation.currency)}</span>
        <a className="button button-primary" href={`#/paiement/${formation.id}`}>S’inscrire <ArrowRight size={18} aria-hidden="true" /></a>
      </GlassCard>)}</div>
    </section>
  </>
}
