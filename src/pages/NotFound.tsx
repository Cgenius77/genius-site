import { ArrowRight, Compass } from 'lucide-react'
import { href } from '../router'

// Shown for any path that matches no page.
export function NotFound() {
  return <section className="shell section not-found" aria-labelledby="nf-title">
    <span className="tile-icon"><Compass aria-hidden="true" /></span>
    <h1 id="nf-title">Page introuvable</h1>
    <p>Cette page n’existe pas ou a été déplacée.</p>
    <div className="final-cta-actions">
      <a className="button button-primary" href={href('accueil')}>Retour à l’accueil <ArrowRight size={18} aria-hidden="true" /></a>
      <a className="button button-glass" href={href('services')}>Voir les services</a>
    </div>
  </section>
}
