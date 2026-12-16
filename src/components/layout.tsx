import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { ChevronDown, Instagram, Facebook, Home, Wallet, GraduationCap, HandCoins, LogIn, Megaphone, MessageCircle, Palette } from 'lucide-react'
import { useAuth } from '../lib/session'
import { href, navLinks, scrollToId } from '../router'
import type { CurrentRoute, Route } from '../router'
import { Logo, phones, whatsapp } from './ui'

// Downloaded only when a visitor asks for a quote.
const QuoteDialog = lazy(() => import('./quote-dialog').then(m => ({ default: m.QuoteDialog })))

// Compact sticky header: logo · navigation (desktop) · account · one primary action.
// On phones the navigation lives in the bottom tab bar and WhatsApp in the floating button,
// so the header only keeps the logo and the account button (no duplicated actions).
export function Navbar({ route }: { route: CurrentRoute }) {
  // Home: the bar is transparent over the hero, then solid once the page is scrolled.
  const [scrolled, setScrolled] = useState(false)
  const [quote, setQuote] = useState(false)
  useEffect(() => setQuote(false), [route])
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  return <header className={`nav-wrap on-dark ${route === 'accueil' && !scrolled ? 'is-over-hero' : ''}`}><nav className="shell navbar" aria-label="Navigation principale">
    <a href={href('accueil')} className="brand" aria-label="Genius Agency HT — accueil"><Logo /><span aria-hidden="true">GENIUS <small>AGENCY</small></span></a>
    <div className="desktop-nav">{topLinks.map(([label, target]) => target === 'services'
      ? <ServicesMenu key={target} current={route === target} />
      : <a key={target} href={href(target)} aria-current={route === target ? 'page' : undefined}>{label}</a>)}</div>
    <div className="nav-actions">
      <AccountButton />
      <a className="button nav-quote" href={href('devis')} aria-label="Demander un devis"
        onClick={e => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); if (route === 'devis') scrollToId('devis-form'); else setQuote(true) }}><span className="nav-quote-long">Demander un devis</span><span className="nav-quote-short">Devis</span></a>
    </div>
  </nav>{quote && <Suspense fallback={null}><QuoteDialog onClose={() => setQuote(false)} /></Suspense>}</header>
}

// Top menu (computer): the main links plus the video guide, before Contact. Phone bottom bar unchanged.
const topLinks: typeof navLinks = [...navLinks.slice(0, -1), ['Guide', 'guide'], ...navLinks.slice(-1)]

const serviceMenu: { icon: typeof Home; title: string; text: string; link: string }[] = [
  { icon: Wallet, title: 'Recharges et paiements', text: 'Meru, USDT, cartes cadeaux', link: href('services', 'paiements') },
  { icon: Megaphone, title: 'Boostage marketing', text: 'Facebook, TikTok, campagnes', link: href('services', 'marketing') },
  { icon: Palette, title: 'Design et création', text: 'Logo, branding, supports', link: href('services', 'design') },
  { icon: GraduationCap, title: 'Formations', text: 'Cours en ligne, à votre rythme', link: href('formations') },
]

// "Services" link with a small panel of categories (button for keyboard and touch).
function ServicesMenu({ current }: { current: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('click', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', close) }
  }, [open])
  return <div className="nav-services" ref={box}>
    <a href={href('services')} aria-current={current ? 'page' : undefined}>Services</a>
    <button type="button" aria-label="Catégories de services" aria-expanded={open} aria-controls="menu-services" onClick={() => setOpen(o => !o)}><ChevronDown size={16} aria-hidden="true" /></button>
    {open && <div className="services-menu on-light" id="menu-services">{serviceMenu.map(({ icon: Icon, title, text, link }) => <a key={title} href={link} onClick={() => setOpen(false)}>
      <span className="tile-icon"><Icon size={20} aria-hidden="true" /></span><span><strong>{title}</strong><small>{text}</small></span></a>)}</div>}
  </div>
}

// Signed out: "Se connecter". Signed in: avatar initial + "Mon compte" (opens the dashboard).
function AccountButton() {
  const { user, profile, loading } = useAuth()
  if (loading) return <span className="account-button is-loading" aria-hidden="true" />
  if (!user) return <a className="account-button is-login" href={href('connexion')}><LogIn size={18} aria-hidden="true" /><span className="login-long">Se connecter</span><span className="login-short">Connexion</span></a>
  const initial = (profile?.fullName || user.displayName || user.email || '?').trim()[0]?.toUpperCase() ?? '?'
  return <a className="account-button is-signed-in" href={href('compte')} title="Mon compte"><span className="account-avatar" aria-hidden="true">{initial}</span><span className="account-label">Mon compte</span></a>
}

const tabIcons: Partial<Record<Route, typeof Home>> = { accueil: Home, services: Wallet, formations: GraduationCap, affiliation: HandCoins, contact: MessageCircle }

// App-style bottom navigation for phones and tablets (hidden on desktop, where the top nav is shown).
export function BottomNav({ route }: { route: CurrentRoute }) {
  return <nav className="bottom-nav" aria-label="Navigation mobile">
    {navLinks.map(([label, target]) => {
      const Icon = tabIcons[target] ?? Home
      return <a key={target} href={href(target)} aria-current={route === target ? 'page' : undefined}><Icon size={21} aria-hidden="true" /><span>{label}</span></a>
    })}
  </nav>
}

// lucide-react has no TikTok icon: small inline glyph with the same size/stroke conventions.
export function TikTokIcon({ size = 18 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" /><path d="M14 3c.4 2.6 2.2 4.4 5 4.6" />
  </svg>
}

// Tracking parameters from the share links were removed; these open the profiles directly.
export const socialLinks: { label: string; href: string; icon: ComponentType<{ size?: number }> }[] = [
  { label: 'Facebook', href: 'https://www.facebook.com/share/1Ds1YwaB2Y/', icon: Facebook },
  { label: 'Instagram', href: 'https://www.instagram.com/geniusagency_ht/', icon: Instagram },
  { label: 'TikTok', href: 'https://www.tiktok.com/@geniusagency_ht', icon: TikTokIcon },
]

const footerServices: [string, string][] = [
  ['Marketing digital et boostage', href('services', 'marketing')], ['Design et création digitale', href('services', 'design')],
  ['Recharges, USDT et paiements', href('services', 'paiements')], ['Formations professionnelles', href('formations')],
]
const legalLinks: [string, Route][] = [['Politique de confidentialité', 'confidentialite'], ['Conditions générales', 'conditions'], ['Mentions légales', 'mentions-legales']]

export function Footer() {
  const year = new Date().getFullYear()
  return <footer className="footer on-dark">
    <div className="shell footer-grid">
      <div className="footer-brand">
        <a href={href('accueil')} className="brand" aria-label="Genius Agency HT — accueil"><Logo dark={false} /><span aria-hidden="true">GENIUS <small>AGENCY</small></span></a>
        <p>Marketing digital, design, solutions de paiement et formations professionnelles pour faire avancer votre projet.</p>
        <div className="socials">{socialLinks.map(({ label, href: link, icon: Icon }) => <a className="icon-button" key={label} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Genius Agency sur ${label}`} title={label}><Icon size={18} /></a>)}</div>
      </div>
      <nav aria-label="Navigation du pied de page"><h2>Navigation</h2>{navLinks.map(([label, target]) => <a key={target} href={href(target)}>{label}</a>)}<a href={href('guide')}>Guides vidéo</a><a href={href('devis')}>Demander un devis</a><a href={href('compte')}>Mon compte</a></nav>
      <nav aria-label="Nos services"><h2>Services</h2>{footerServices.map(([label, link]) => <a key={label} href={link}>{label}</a>)}<a href={href('affiliation')}>Programme d’affiliation</a></nav>
      <div><h2>Contact</h2>
        {phones.map(([number, label]) => <a key={number} className="footer-contact" href={whatsapp(undefined, number)}><MessageCircle size={15} aria-hidden="true" />{label}</a>)}
        <p className="footer-note">Écrivez-nous sur WhatsApp</p>
      </div>
    </div>
    <div className="footer-bottom"><div className="shell">
      <span>© {year} Genius Agency HT. Tous droits réservés.</span>
      <nav aria-label="Informations légales">{legalLinks.map(([label, target]) => <a key={target} href={href(target)}>{label}</a>)}</nav>
    </div></div>
  </footer>
}
