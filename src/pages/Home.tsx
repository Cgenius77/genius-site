import { useState } from 'react'
import { ArrowRight, ArrowUpRight, BadgeCheck, CreditCard, GraduationCap, HandCoins, LayoutDashboard, LogIn, Maximize2, Megaphone, MessageCircle, PackageSearch, Palette, PenTool, Smartphone, UserPlus, Wallet, Zap } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { About, FAQ } from '../components/content'
import { GlassCard, Section, whatsapp, WhatsAppButton } from '../components/ui'
import { KeyFigures, Testimonials } from '../components/social-proof'
import { PriceDisplay } from '../components/price'
import { Lightbox } from '../components/lightbox'
import { href, scrollToId } from '../router'
import { firebaseReady } from '../lib/firebase'
import { useFormations } from '../lib/formations'
import { useRecentWork } from '../lib/gallery'
import { boostPlatforms, formatHTG } from '../data/boost'
import { categories } from '../data/services'

// Lowest real prices from src/data/boost.ts (no invented figure).
const facebook = boostPlatforms.find(p => p.id === 'facebook')
const tiktok = boostPlatforms.find(p => p.id === 'tiktok')
const facebookFrom = facebook?.mode === 'plans' ? Math.min(...facebook.plans.flatMap(p => p.options.map(o => o.price))) : null
const tiktokFrom = tiktok?.mode === 'daily' ? Math.min(...tiktok.daily.map(o => o.price)) : null

const advantages = [
  { icon: MessageCircle, title: 'Commande sur WhatsApp', text: 'Un échange direct avec notre équipe, sans détour.' },
  { icon: CreditCard, title: 'Paiements locaux', text: 'MonCash, NatCash, USDT et PayPal.' },
  { icon: Wallet, title: 'Solde HTG et USD', text: 'Rechargez votre compte et payez en un clic.' },
  { icon: Zap, title: 'Accès immédiat', text: 'Une formation payée par solde s’ouvre tout de suite.' },
]

const domainIcons: Record<string, typeof Wallet> = { paiements: Wallet, marketing: Megaphone, design: Palette }
const domains = [
  ...categories.map(c => ({ key: c.id, icon: domainIcons[c.id] ?? Wallet, title: c.title, text: c.description, items: c.services.slice(0, 3).map(s => s.name), link: href('services'), cta: 'Voir les services' })),
  { key: 'formations', icon: GraduationCap, title: 'Formations', text: 'Des formations pratiques à suivre depuis votre compte, à votre rythme.', items: ['Cours vidéo et ressources', 'Paiement par solde ou mobile', 'Accès depuis votre espace'], link: href('formations'), cta: 'Voir les formations' },
]

const featured = [
  { icon: Megaphone, name: 'Boostage Facebook', price: facebookFrom ? `Dès ${formatHTG(facebookFrom)} / 24 h` : 'Prix sur demande', link: href('services') },
  { icon: Megaphone, name: 'Boostage TikTok', price: tiktokFrom ? `Dès ${formatHTG(tiktokFrom)} / jour` : 'Prix sur demande', link: href('services') },
  { icon: Smartphone, name: 'Recharge Meru', price: 'Taux confirmé sur WhatsApp', link: whatsapp('Bonjour Genius Agency, je souhaite une recharge Meru.') },
  { icon: PenTool, name: 'Création de logo', price: 'Sur devis', link: whatsapp('Bonjour Genius Agency, je souhaite un devis pour la création de mon logo.') },
]

const accountPerks = [
  { icon: PackageSearch, text: 'Suivez vos commandes et vos paiements' },
  { icon: GraduationCap, text: 'Accédez à vos formations' },
  { icon: LayoutDashboard, text: 'Votre tableau de bord d’agent et vos commissions' },
  { icon: BadgeCheck, text: 'Des offres réservées aux membres' },
]

export function Home() {
  const { user, profile, loading } = useAuth()
  const firstName = (profile?.fullName || user?.displayName || '').split(' ')[0]
  return <>
    <section className="hero shell" aria-labelledby="titre-principal">
      <div className="hero-copy">
        <h1 id="titre-principal">Propulsez votre business <em>dans le digital</em></h1>
        <p>Recharges et paiements, marketing, design et formations : Genius Agency réunit tout ce qu’il faut pour faire avancer votre projet.</p>
        <div className="hero-actions">
          {!firebaseReady
            ? <><button type="button" className="button button-primary" onClick={() => scrollToId('compte')}>Créer mon compte <UserPlus size={18} aria-hidden="true" /></button><WhatsAppButton>Écrire sur WhatsApp</WhatsAppButton></>
            : loading ? <span className="hero-actions-placeholder" aria-hidden="true" />
            : user
              ? <><a className="button button-primary" href={href('compte')}><LayoutDashboard size={18} aria-hidden="true" /> Mon compte</a><a className="button button-glass" href={href('services')}>Voir les services <ArrowRight size={18} aria-hidden="true" /></a></>
              : <><a className="button button-primary" href={href('inscription')}>Créer mon compte <UserPlus size={18} aria-hidden="true" /></a>
                  <a className="button button-glass" href={href('services')}>Voir les services <ArrowRight size={18} aria-hidden="true" /></a></>}
        </div>
        {!loading && !user && firebaseReady && <p className="hero-login">Déjà client ? <a href={href('connexion')}><LogIn size={15} aria-hidden="true" /> Se connecter</a></p>}
      </div>
      <HeroVisual />
    </section>

    <section className="shell advantages" aria-label="Nos engagements">
      <ul className="advantage-grid">{advantages.map(({ icon: Icon, title, text }) => <li key={title}><span className="tile-icon"><Icon aria-hidden="true" /></span><div><strong>{title}</strong><p>{text}</p></div></li>)}</ul>
    </section>

    <KeyFigures />

    <Section id="domaines" label="NOS DOMAINES" title="Tout pour avancer, au même endroit" description="Quatre domaines complémentaires pour lancer, faire connaître et développer votre activité.">
      <div className="domain-grid">{domains.map(({ key, icon: Icon, title, text, items, link, cta }) => <GlassCard key={key} className="domain-card">
        <span className="tile-icon"><Icon aria-hidden="true" /></span>
        <h3>{title}</h3><p>{text}</p>
        <ul className="domain-items">{items.map(i => <li key={i}>{i}</li>)}</ul>
        <a className="text-link" href={link}>{cta} <ArrowRight size={16} aria-hidden="true" /></a>
      </GlassCard>)}</div>
    </Section>

    <Section id="a-la-une" label="À LA UNE" title="Services les plus demandés" description="Les prix indiqués sont nos tarifs de départ ; le détail est confirmé avant chaque commande.">
      <ul className="featured-list">{featured.map(({ icon: Icon, name, price, link }) => <li key={name}>
        <a href={link} className="featured-item"><span className="acc-service-icon"><Icon size={18} aria-hidden="true" /></span>
          <span className="featured-text"><strong>{name}</strong><small>{price}</small></span><ArrowUpRight size={18} aria-hidden="true" className="featured-arrow" /></a>
      </li>)}</ul>
    </Section>

    <FeaturedFormations />
    <RecentWork />
    <About />
    <Testimonials />

    <Section id="affiliation-home" label="AFFILIATION" title="Recommandez-nous, touchez des commissions" description="Devenez agent Genius Agency : partagez votre lien, vos clients commandent, vous êtes récompensé.">
      <GlassCard className="cta-card">
        <ul className="domain-items cta-points">
          <li>Commission sur les services</li><li>Commission sur les formations</li><li>Commission sur les nouveaux agents</li>
        </ul>
        <a className="button button-primary" href={href('affiliation')}><HandCoins size={18} aria-hidden="true" /> Découvrir le programme</a>
      </GlassCard>
    </Section>

    {user ? <Section id="compte" label="VOTRE ESPACE" title={firstName ? `Bon retour, ${firstName}` : 'Bon retour'} description="Retrouvez votre solde, vos formations et vos demandes dans votre espace.">
      <GlassCard className="account-card">
        <ul className="perk-list">{accountPerks.slice(0, 3).map(({ icon: Icon, text }) => <li key={text}><span className="tile-icon"><Icon aria-hidden="true" /></span>{text}</li>)}</ul>
        <div className="account-actions">
          <p>Vous êtes connecté{user.email ? ` avec ${user.email}` : ''}.</p>
          <a className="button button-primary" href={href('compte')}><LayoutDashboard size={18} aria-hidden="true" /> Accéder à mon compte</a>
        </div>
      </GlassCard>
    </Section> : <Section id="compte" label="VOTRE ESPACE" title="Créez votre compte Genius Agency" description="Un seul compte pour commander, suivre vos formations et gérer vos commissions d’agent.">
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
              <a className="button button-primary" href={whatsapp('Bonjour Genius Agency, je souhaite créer mon compte et être informé(e) de l’ouverture.')}>Être prévenu sur WhatsApp <ArrowUpRight size={18} aria-hidden="true" /></a>
            </div>}
      </GlassCard>
    </Section>}

    <FAQ />

    <section className="shell section final-cta" aria-labelledby="final-cta-titre">
      <div className="final-cta-box">
        <div><h2 id="final-cta-titre">Un projet en tête ? Parlons-en.</h2><p>Décrivez votre besoin sur WhatsApp : nous vous répondons avec une proposition claire.</p></div>
        <div className="final-cta-actions">
          <a className="button button-primary" href={whatsapp()}><MessageCircle size={18} aria-hidden="true" /> Écrire sur WhatsApp</a>
          <a className="button button-glass" href={href('contact')}>Nous contacter</a>
        </div>
      </div>
    </section>
  </>
}

// Digital visual of the client space (decorative): real services, real starting prices, real payment methods.
function HeroVisual() {
  const rows = [
    { icon: Smartphone, label: 'Recharge Meru', meta: 'Sur WhatsApp' },
    { icon: Megaphone, label: 'Boostage Facebook · TikTok', meta: facebookFrom ? `Dès ${formatHTG(facebookFrom)}` : 'Sur devis' },
    { icon: PenTool, label: 'Logo et branding', meta: 'Sur devis' },
    { icon: GraduationCap, label: 'Formations en ligne', meta: 'Accès depuis votre compte' },
  ]
  return <div className="hero-visual" aria-hidden="true">
    <div className="hv-card hv-main">
      <div className="hv-head"><span className="hv-dots"><i /><i /><i /></span><span>Espace client · Genius Agency</span></div>
      <div className="hv-balance"><small>Solde du compte</small><div><span>HTG</span><span>USD</span></div></div>
      <ul className="hv-list">{rows.map(({ icon: Icon, label, meta }) => <li key={label}><span className="hv-icon"><Icon size={16} /></span><span className="hv-label">{label}</span><span className="hv-meta">{meta}</span></li>)}</ul>
    </div>
    <div className="hv-card hv-pay"><small>Paiements acceptés</small><div className="hv-chips"><span>MonCash</span><span>NatCash</span><span>USDT</span><span>PayPal</span></div></div>
  </div>
}

function FeaturedFormations() {
  const { items, loading } = useFormations()
  if (loading || items.length === 0) return null
  return <Section id="formations-home" label="FORMATIONS" title="Apprenez avec Genius Agency" description="Des formations pratiques, accessibles depuis votre compte.">
    <div className="service-grid">{items.slice(0, 3).map(f => <GlassCard className="service-card formation-card" key={f.id}>
      {f.thumb ? <img className="formation-thumb" src={f.thumb} alt="" loading="lazy" decoding="async" /> : <span className="tile-icon"><GraduationCap aria-hidden="true" /></span>}
      <h3>{f.title}</h3><p>{f.short}</p>
      <PriceDisplay formation={f} />
      <a className="button button-glass" href={`#/formation/${f.id}`}>Voir la formation <ArrowRight size={18} aria-hidden="true" /></a>
    </GlassCard>)}</div>
    {items.length > 3 && <p className="section-more"><a className="text-link" href={href('formations')}>Toutes les formations <ArrowRight size={16} aria-hidden="true" /></a></p>}
  </Section>
}

function RecentWork() {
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
