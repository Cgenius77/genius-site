import { useEffect } from 'react'
import { useServiceCategories } from '../lib/services'
import { Section, ServiceCard } from '../components/ui'
import { BoostPlans } from '../components/boost'
import { DesignAccordion } from '../components/design'
import { href, routeParam, scrollToId } from '../router'
import { CompactServices } from '../components/compact-services'
import { FinalCta } from '../components/final-cta'

export function Services() {
  const categories = useServiceCategories()
  // /services/marketing opens the page directly on that category.
  const target = routeParam()
  useEffect(() => { if (target) requestAnimationFrame(() => scrollToId(target)) }, [target])
  return <>
    <Section id="services" heading="h1" title="Nos services" description="Choisissez une catégorie, puis commandez directement sur WhatsApp. Les prix et taux sont confirmés avant chaque opération.">
      <div className="chip-row">{categories.map(({ id, short, icon: Icon }) => <button key={id} type="button" className="chip" onClick={() => scrollToId(id)}><Icon size={16} aria-hidden="true" />{short}</button>)}</div>
    </Section>
    <div className="service-zone">{categories.map(category => <Section key={category.id} id={category.id} label={category.short.toUpperCase()} title={category.title} description={category.description}>
      {(category.id === 'design' || category.id === 'marketing') && <p className="custom-note"><span>Projet sur mesure ? Recevez une proposition adaptée à vos objectifs et à votre budget.</span><a className="button button-glass" href={href('devis')} aria-label={`Demander un devis : ${category.title}`}>Demander un devis</a></p>}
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
