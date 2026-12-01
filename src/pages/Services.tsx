import { useServiceCategories } from '../lib/services'
import { Section, ServiceCard } from '../components/ui'
import { BoostPlans } from '../components/boost'
import { DesignAccordion } from '../components/design'
import { scrollToId } from '../router'
import { CompactServices } from '../components/compact-services'
import { FinalCta } from '../components/final-cta'

export function Services() {
  const categories = useServiceCategories()
  return <>
    <Section id="services" heading="h1" title="Nos services" description="Choisissez une catégorie, puis commandez directement sur WhatsApp. Les prix et taux sont confirmés avant chaque opération.">
      <div className="chip-row">{categories.map(({ id, short, icon: Icon }) => <button key={id} type="button" className="chip" onClick={() => scrollToId(id)}><Icon size={16} aria-hidden="true" />{short}</button>)}</div>
    </Section>
    <div className="service-zone">{categories.map(category => <Section key={category.id} id={category.id} label={category.short.toUpperCase()} title={category.title} description={category.description}>
      {category.id === 'design'
        ? <DesignAccordion services={category.services} />
        : category.id === 'paiements' || category.id === 'marketing'
        ? <CompactServices services={category.services} category={category.short} />
        : <div className="service-grid">{category.services.map(service => <ServiceCard key={service.name} service={service} category={category.short} />)}</div>}
      {category.id === 'marketing' && <BoostPlans />}
    </Section>)}</div>
    <FinalCta id="services-cta" title="Vous ne trouvez pas votre service ?" text="Décrivez votre besoin : nous vous indiquons ce que nous pouvons faire, le prix et le délai." message="Bonjour Genius Agency, je cherche un service qui n’est pas dans la liste." />
  </>
}
