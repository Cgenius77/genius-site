import { Check } from 'lucide-react'
import { QuoteForm } from '../components/quote-form'
import { FAQ } from '../components/content'
import { href } from '../router'

// Quote request page for custom projects (linked from the header and the custom services).
export function QuotePage() {
  return <>
    <section id="devis" className="shell section page-head" aria-labelledby="devis-titre">
      <div className="quote-grid">
        <div className="section-head">
          <span className="eyebrow">DEMANDE DE DEVIS</span>
          <h1 id="devis-titre">Parlons de votre projet</h1>
          <p>Site internet, campagne marketing, identité visuelle : décrivez votre besoin et recevez une proposition claire.</p>
          <ul className="hero-points">
            <li><Check size={18} aria-hidden="true" />Réponse directe sur WhatsApp</li>
            <li><Check size={18} aria-hidden="true" />Prix et modalités confirmés avant tout paiement</li>
            <li><Check size={18} aria-hidden="true" /><span>Services à prix fixe et formations : <a className="inline-link" href={href('services')}>commandez directement</a></span></li>
          </ul>
        </div>
        <QuoteForm />
      </div>
    </section>
    <FAQ />
  </>
}
