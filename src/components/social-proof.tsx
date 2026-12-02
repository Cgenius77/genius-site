import { Quote, Star } from 'lucide-react'
import { Section } from './ui'
import { useStats, useTestimonials } from '../lib/site'

// Key figures and testimonials come only from the admin. While a list is empty (or loading)
// its section is not rendered at all: nothing is invented.
export function KeyFigures() {
  const stats = useStats()
  if (!stats?.length) return null
  return <section className="shell section stats-band" aria-label="Genius Agency en chiffres">
    <dl className="stats-grid">{stats.map(s => <div key={s.id} className="stat-item"><dt>{s.label}</dt><dd>{s.value}</dd></div>)}</dl>
  </section>
}

export function Testimonials() {
  const items = useTestimonials()
  if (!items?.length) return null
  return <Section id="temoignages" tone="alt" label="ILS NOUS FONT CONFIANCE" title="Ce que disent nos clients">
    <ul className="testimonial-grid">{items.map(t => <li key={t.id} className="glass card testimonial">
      <Quote size={22} className="testimonial-mark" aria-hidden="true" />
      {t.rating > 0 && <p className="testimonial-rating" role="img" aria-label={`Note : ${t.rating} sur 5`}>
        {Array.from({ length: 5 }, (_, i) => <Star key={i} size={15} aria-hidden="true" className={i < t.rating ? 'is-on' : ''} />)}</p>}
      <blockquote><p>{t.text}</p></blockquote>
      <p className="testimonial-author"><strong>{t.name}</strong>{t.role && <span>{t.role}</span>}</p>
    </li>)}</ul>
    <p className="section-more"><a className="text-link" href="/compte/avis">Vous êtes client ? Laissez votre avis</a></p>
  </Section>
}
