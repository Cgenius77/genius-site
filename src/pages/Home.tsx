import { lazy, Suspense } from 'react'
import { ArrowRight, ArrowLeftRight, BadgeCheck, Check, CreditCard, Gift, GraduationCap, HandCoins, Headset, LayoutDashboard, Lightbulb, LogIn, Megaphone, MessageCircle, PackageSearch, Palette, PenTool, ShieldCheck, Smartphone, UserPlus, Wallet, Zap } from 'lucide-react'
import { useAuth } from '../lib/session'
import { FAQ, processSteps } from '../components/content'
import { GlassCard, Section, whatsapp } from '../components/ui'
import { FinalCta } from '../components/final-cta'
import { HeroCards } from '../components/hero-cards'
import { HeroCollage } from '../components/hero-collage'
import { DomainCards, PopularVisual } from '../components/domain-cards'
import { boostImageIds } from '../lib/service-images'
import type { DomainCard } from '../components/domain-cards'
import { href } from '../router'
import { firebaseReady } from '../lib/firebase-config'
import { formatHTG } from '../data/boost'
import { boostFrom, useBoostPlatforms } from '../lib/boost'
import { builtInCategoryIds, useServiceCategories } from '../lib/services'

// Sections that need Firestore, loaded after first paint.
const dynamic = () => import('./home-dynamic')
const KeyFigures = lazy(() => dynamic().then(m => ({ default: m.KeyFigures })))
const Testimonials = lazy(() => dynamic().then(m => ({ default: m.Testimonials })))
const FeaturedFormations = lazy(() => dynamic().then(m => ({ default: m.FeaturedFormations })))
const RecentWork = lazy(() => dynamic().then(m => ({ default: m.RecentWork })))

const advantages = [
  { icon: MessageCircle, title: 'Commande sur WhatsApp', text: 'Un échange direct avec notre équipe, sans détour.' },
  { icon: CreditCard, title: 'Paiements locaux', text: 'MonCash, NatCash, USDT et PayPal.' },
  { icon: Wallet, title: 'Solde HTG et USD', text: 'Rechargez votre compte et payez en un clic.' },
  { icon: Zap, title: 'Accès immédiat', text: 'Une formation payée par solde s’ouvre tout de suite.' },
]

type Categories = ReturnType<typeof useServiceCategories>
// Short texts for the home page cards (the Services page keeps the full descriptions).
const domainTexts: Record<string, string> = {
  paiements: 'Rechargez vos comptes, échangez de l’USDT, obtenez vos cartes cadeaux. Taux confirmés avant chaque opération.',
  marketing: 'Touchez les bonnes personnes avec des campagnes aux objectifs clairs.',
  design: 'Une identité reconnaissable, à l’écran comme sur vos supports imprimés.',
}
const domainsOf = (categories: Categories): DomainCard[] => [
  // The 3 built-in categories, then the categories created in the admin with « Afficher sur la page d'accueil », then Formations.
  ...categories.filter(c => builtInCategoryIds.includes(c.id) || c.home).map(c => ({ key: c.id, slot: `home-${c.id}` as DomainCard['slot'], title: c.title, text: domainTexts[c.id] ?? c.description, items: c.services.slice(0, 3).map(s => s.name), link: href('services', c.id), cta: 'Voir les services', icon: c.icon })),
  { key: 'formations', slot: 'home-formations', title: 'Formations', text: 'Des formations pratiques à suivre depuis votre compte, à votre rythme.', items: ['Cours vidéo et ressources', 'Paiement par solde ou mobile', 'Accès depuis votre espace'], link: href('formations'), cta: 'Voir les formations' },
]

const poleCount = (n: number) => ['Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf', 'Dix'][n - 2] ?? String(n)

// Popular services. Boost prices come from the boost grid and the other prices from the services
// catalogue (admin or built-in); a service removed from the catalogue disappears here too.
const order = (name: string) => whatsapp(`Bonjour Genius Agency, je souhaite commander « ${name} ». Pouvez-vous me préciser le prix et les modalités ?`)
const popularOf = (categories: Categories, facebook: number | null, tiktok: number | null) => {
  const catalogue = new Map(categories.flatMap(c => c.services).map(s => [s.name, s]))
  const boosts = [
    { icon: Megaphone, imageId: boostImageIds.facebook, name: 'Boostage Facebook', text: 'Des plans de 24 heures, 7 jours ou 30 jours selon votre objectif.', price: facebook ? `Dès ${formatHTG(facebook)} / 24 h` : 'Prix sur demande', link: href('services', 'marketing'), cta: 'Voir les plans', custom: false },
    { icon: Megaphone, imageId: boostImageIds.tiktok, name: 'Boostage TikTok', text: 'Choisissez le nombre de jours, le prix est calculé automatiquement.', price: tiktok ? `Dès ${formatHTG(tiktok)} / jour` : 'Prix sur demande', link: href('services', 'marketing'), cta: 'Voir les plans', custom: false },
  ]
  const named = [
    { icon: Smartphone, name: 'Recharge Meru', fallback: 'Taux confirmé sur WhatsApp', custom: false },
    { icon: ArrowLeftRight, name: 'Achat et vente d’USDT', fallback: 'Taux du jour sur WhatsApp', custom: false },
    { icon: PenTool, name: 'Création de logo', fallback: 'Sur devis', custom: true },
    { icon: Gift, name: 'Cartes cadeaux (gift cards)', fallback: 'Prix sur demande', custom: false },
  ].flatMap(({ icon, name, fallback, custom }) => {
    const service = catalogue.get(name)
    // Meru has its own calculator page (rate and fees shown live).
    if (service && name === 'Recharge Meru') return [{ icon, imageId: service.id ?? '', name, text: service.description, price: 'Calcul automatique en HTG', custom, link: href('recharge-meru'), cta: 'Recharger' }]
    return service ? [{ icon, imageId: service.id ?? '', name, text: service.description, price: service.price || fallback, custom, link: custom ? href('devis') : order(name), cta: custom ? 'Obtenir un devis' : 'Commander' }] : []
  })
  return [...boosts, ...named]
}

const accountPerks = [
  { icon: PackageSearch, text: 'Suivez vos commandes et vos paiements' },
  { icon: GraduationCap, text: 'Accédez à vos formations' },
  { icon: LayoutDashboard, text: 'Votre tableau de bord d’agent et vos commissions' },
  { icon: BadgeCheck, text: 'Des offres réservées aux membres' },
]

export function Home() {
  const from = boostFrom(useBoostPlatforms())
  const categories = useServiceCategories()
  const { user, profile, loading } = useAuth()
  const firstName = (profile?.fullName || user?.displayName || '').split(' ')[0]
  return <>
    <section className="hero on-dark" aria-labelledby="titre-principal">
      <div className="shell hero-grid">
        <div className="hero-copy">
          <h1 id="titre-principal">Propulsez votre business <em>dans le digital</em></h1>
          <p className="hero-lead">Genius Agency HT accompagne les entrepreneurs, les entreprises et les particuliers en Haïti : sites internet, marketing digital, conception graphique, formations et solutions de paiement.</p>
          <ul className="hero-points">
            {from.facebook && <li><Check size={18} aria-hidden="true" /><span>Boostage Facebook dès <strong>{formatHTG(from.facebook)}</strong> / 24 h</span></li>}
            <li><Check size={18} aria-hidden="true" />Logo, branding et supports imprimés</li>
            <li><Check size={18} aria-hidden="true" />Recharges Meru, USDT et cartes cadeaux</li>
            <li><Check size={18} aria-hidden="true" />Formations en ligne depuis votre compte</li>
          </ul>
          <div className="hero-actions">
            <a className="button button-primary" href={href('services')}>Découvrir nos services <ArrowRight size={18} aria-hidden="true" /></a>
            <a className="button button-glass" href={href('formations')}>Nos formations</a>
          </div>
          {firebaseReady && <a className={`button hero-account ${loading ? 'is-pending' : ''}`} href={href(user ? 'compte' : 'inscription')}>{user ? <><LayoutDashboard size={19} aria-hidden="true" />Accéder à mon compte</> : <><UserPlus size={19} aria-hidden="true" />Créer mon compte gratuitement</>}</a>}
          <ul className="hero-trust"><li><ShieldCheck size={20} aria-hidden="true" />Services fiables</li><li><Headset size={20} aria-hidden="true" />Accompagnement</li><li><Lightbulb size={20} aria-hidden="true" />Expertise digitale</li></ul>
        </div>
        <div className="hero-right"><HeroCollage /><HeroCards /></div>
      </div>
    </section>

    <section className="trust-strip" aria-label="Moyens de paiement et commande">
      <div className="shell">
        <p>Paiements acceptés</p>
        <ul><li>MonCash</li><li>NatCash</li><li>USDT (TRC20)</li><li>PayPal</li><li>Solde HTG / USD</li></ul>
        <p className="trust-wa"><MessageCircle size={17} aria-hidden="true" /> Commande et suivi sur WhatsApp</p>
      </div>
    </section>

    <Suspense fallback={null}><KeyFigures /></Suspense>

    <Section id="domaines" label="Domaines d’expertise" title="Tout pour lancer, faire connaître et développer votre activité" description={`${poleCount(domainsOf(categories).length)} pôles complémentaires, une seule équipe pour vous accompagner.`}>
      <DomainCards cards={domainsOf(categories)} />
    </Section>

    <Section id="a-la-une" tone="alt" label="Services populaires" title="Commandez en quelques minutes" description="Les prix indiqués sont nos tarifs de départ ; le détail est confirmé avant chaque commande.">
      <div className="popular-grid">{popularOf(categories, from.facebook, from.tiktok).map(({ icon, imageId, name, text, price, link, cta, custom }) => <GlassCard key={name} className="popular-card">
        <PopularVisual id={imageId} icon={icon} />
        <h3>{name}</h3><p>{text}</p>
        <div className="popular-foot"><strong>{price}</strong><a className={`button ${custom ? 'button-glass' : 'button-primary'}`} href={link} aria-label={`${cta} : ${name}`}>{cta}</a></div>
      </GlassCard>)}</div>
      <p className="section-more"><a className="text-link" href={href('services')}>Tous les services <ArrowRight size={16} aria-hidden="true" /></a></p>
    </Section>

    <Suspense fallback={null}><FeaturedFormations /></Suspense>

    <section id="pourquoi" className="shell section is-alt" aria-labelledby="pourquoi-titre">
      <div className="why-grid">
        <div>
          <span className="eyebrow">Pourquoi choisir Genius Agency HT ?</span>
          <h2 id="pourquoi-titre">Simple à commander, clair à payer, suivi de bout en bout</h2>
          <ul className="why-list">{advantages.map(({ icon: Icon, title, text }) => <li key={title}><span className="tile-icon"><Icon aria-hidden="true" /></span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ul>
        </div>
        <div className="glass process-card">
          <h3>Notre processus</h3>
          <ol>{processSteps.map(({ title, text }, i) => <li key={title}><span aria-hidden="true">0{i + 1}</span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ol>
        </div>
      </div>
    </section>

    <Section id="portfolio" label="Portfolio" title="Réalisations">
      <article className="case">
        <div className="case-visual" aria-hidden="true">
          <img className="case-desktop" src="/visuels/site-desktop.webp" alt="" width={960} height={600} loading="lazy" decoding="async" />
          <img className="case-mobile" src="/visuels/site-mobile.webp" alt="" width={300} height={633} loading="lazy" decoding="async" />
        </div>
        <div>
          <span className="eyebrow">Site web et espace client</span>
          <h3>Genius Agency HT</h3>
          <p>Notre propre plateforme : catalogue de services, formations en ligne, espace client et administration, conçue d’abord pour le mobile.</p>
          <a className="text-link" href={href('devis')}>Demander un projet similaire <ArrowRight size={16} aria-hidden="true" /></a>
        </div>
      </article>
    </Section>
    <Suspense fallback={null}><RecentWork /><Testimonials /></Suspense>

    <section id="affiliation-home" className="shell section is-deep on-dark" aria-labelledby="affiliation-home-titre">
      <div className="aff-grid">
        <div>
          <span className="eyebrow">Programme d’affiliation</span>
          <h2 id="affiliation-home-titre">Recommandez-nous, touchez des commissions</h2>
          <p>Partagez votre lien d’agent, vos clients commandent, vous êtes récompensé.</p>
          <a className="button button-primary" href={href('affiliation')}><HandCoins size={18} aria-hidden="true" /> Découvrir le programme</a>
        </div>
        <ul><li>Commission sur les services</li><li>Commission sur les formations</li><li>Commission sur les nouveaux agents</li></ul>
      </div>
    </section>

    {user ? <Section id="compte" label="Votre espace" title={firstName ? `Bon retour, ${firstName}` : 'Bon retour'} description="Retrouvez votre solde, vos formations et vos demandes dans votre espace.">
      <GlassCard className="account-card">
        <ul className="perk-list">{accountPerks.slice(0, 3).map(({ icon: Icon, text }) => <li key={text}><span className="tile-icon"><Icon aria-hidden="true" /></span>{text}</li>)}</ul>
        <div className="account-actions">
          <p>Vous êtes connecté{user.email ? ` avec ${user.email}` : ''}.</p>
          <a className="button button-primary" href={href('compte')}><LayoutDashboard size={18} aria-hidden="true" /> Accéder à mon compte</a>
          <a className="text-link" href="/compte/avis">Donner mon avis sur Genius Agency</a>
        </div>
      </GlassCard>
    </Section> : <Section id="compte" label="Votre espace" title="Créez votre compte Genius Agency" description="Un seul compte pour commander, suivre vos formations et gérer vos commissions d’agent.">
      <GlassCard className="account-card">
        <ul className="perk-list">{accountPerks.map(({ icon: Icon, text }) => <li key={text}><span className="tile-icon"><Icon aria-hidden="true" /></span>{text}</li>)}</ul>
        {firebaseReady
          ? <div className="account-actions">
              <p>Inscription gratuite en moins d’une minute.</p>
              <a className="button button-primary" href={href('inscription')}>Créer mon compte <UserPlus size={18} aria-hidden="true" /></a>
              <a className="button button-glass" href={href('connexion')}><LogIn size={18} aria-hidden="true" /> J’ai déjà un compte</a>
            </div>
          : <div className="account-actions">
              <span className="soon-badge">Ouverture des comptes très bientôt</span>
              <p>En attendant, notre équipe vous accompagne directement sur WhatsApp.</p>
              <a className="button button-primary" href={whatsapp('Bonjour Genius Agency, je souhaite créer mon compte et être informé(e) de l’ouverture.')}>Être prévenu sur WhatsApp</a>
            </div>}
      </GlassCard>
    </Section>}

    <FAQ />
    <FinalCta />
  </>
}
