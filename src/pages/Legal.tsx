import { FileText } from 'lucide-react'
import { useRoute } from '../router'

// Legal pages: structure only. The official content (company name, address, data controller…)
// will be provided by Genius Agency HT; nothing legal is invented here.
const pages = {
  confidentialite: { title: 'Politique de confidentialité', sections: [
    'Responsable du traitement', 'Données collectées', 'Finalités du traitement', 'Base légale',
    'Durée de conservation', 'Destinataires des données', 'Sécurité des données', 'Vos droits', 'Contact',
  ] },
  conditions: { title: 'Conditions générales', sections: [
    'Objet', 'Création de compte', 'Commandes de services', 'Formations et accès aux contenus',
    'Prix et paiements', 'Solde du compte et dépôts', 'Délais de livraison', 'Remboursements et annulations',
    'Programme d’affiliation', 'Responsabilité', 'Modification des conditions', 'Contact',
  ] },
  'mentions-legales': { title: 'Mentions légales', sections: [
    'Éditeur du site', 'Responsable de la publication', 'Hébergement', 'Propriété intellectuelle', 'Contact',
  ] },
} as const

export function Legal() {
  const route = useRoute() as keyof typeof pages
  const page = pages[route] ?? pages['mentions-legales']
  return <section className="shell section legal" aria-labelledby="legal-title">
    <p className="eyebrow"><FileText size={14} aria-hidden="true" /> Informations légales</p>
    <h1 id="legal-title">{page.title}</h1>
    <p className="legal-notice" role="note">Le contenu officiel de cette page est en cours de rédaction et sera publié prochainement.</p>
    <nav className="legal-toc" aria-label="Sommaire"><ol>{page.sections.map((s, i) => <li key={s}><a href={`#/${route}`} onClick={e => { e.preventDefault(); document.getElementById(`legal-${i}`)?.scrollIntoView() }}>{s}</a></li>)}</ol></nav>
    {page.sections.map((s, i) => <section key={s} id={`legal-${i}`} className="legal-section"><h2>{i + 1}. {s}</h2><p className="optional">À compléter.</p></section>)}
  </section>
}
