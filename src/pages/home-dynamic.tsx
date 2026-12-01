import { useState } from 'react'
import { ArrowRight, GraduationCap, Maximize2 } from 'lucide-react'
import { GlassCard, Section } from '../components/ui'
import { PriceDisplay } from '../components/price'
import { Lightbox } from '../components/lightbox'
import { href } from '../router'
import { useFormations } from '../lib/formations'
import { useRecentWork } from '../lib/gallery'
export { KeyFigures, Testimonials } from '../components/social-proof'

// Home sections that read Firestore. Loaded after the first paint (see Home.tsx), so the
// Firebase SDK is not on the critical path of the home page.
export function FeaturedFormations() {
  const { items, loading } = useFormations()
  if (loading || items.length === 0) return null
  return <Section id="formations-home" label="FORMATIONS" title="Apprenez avec Genius Agency" description="Des formations pratiques, accessibles depuis votre compte.">
    <div className="service-grid">{items.slice(0, 3).map(f => <GlassCard className="service-card formation-card" key={f.id}>
      {f.thumb ? <img className="formation-thumb" src={f.thumb} alt="" loading="lazy" decoding="async" /> : <span className="tile-icon"><GraduationCap aria-hidden="true" /></span>}
      <h3>{f.title}</h3><p>{f.short}</p>
      <PriceDisplay formation={f} />
      <a className="button button-glass" href={`/formation/${f.id}`}>Voir la formation <ArrowRight size={18} aria-hidden="true" /></a>
    </GlassCard>)}</div>
    {items.length > 3 && <p className="section-more"><a className="text-link" href={href('formations')}>Toutes les formations <ArrowRight size={16} aria-hidden="true" /></a></p>}
  </Section>
}

export function RecentWork() {
  const items = useRecentWork(8)
  const [viewing, setViewing] = useState<number | null>(null)
  if (!items?.length) return null
  return <Section id="realisations" label="RÉALISATIONS" title="Quelques travaux récents" description="Logos, supports imprimés, visuels publicitaires et créations digitales.">
    <div className="gallery-grid work-grid">{items.map((item, i) => <button key={item.id} type="button" className="gallery-thumb" onClick={() => setViewing(i)} aria-label={`Agrandir : ${item.caption || `réalisation ${i + 1}`}`}>
      <img src={item.thumb} alt={item.caption || 'Réalisation Genius Agency'} loading="lazy" decoding="async" />
      <span className="gallery-zoom" aria-hidden="true"><Maximize2 size={16} /></span>
    </button>)}</div>
    {viewing !== null && <Lightbox items={items} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} />}
  </Section>
}
