import type { ComponentType } from 'react'
import { ArrowUpRight, Instagram, Facebook, Home, Wallet, GraduationCap, HandCoins, LogIn, MessageCircle } from 'lucide-react'
import { useAuth } from '../lib/session'
import { href, navLinks } from '../router'
import type { CurrentRoute, Route } from '../router'
import { Logo, phones, whatsapp } from './ui'

// Compact sticky header: logo · navigation (desktop) · account · one primary action.
// On phones the navigation lives in the bottom tab bar and WhatsApp in the floating button,
// so the header only keeps the logo and the account button (no duplicated actions).
export function Navbar({ route }: { route: CurrentRoute }) {
  return <header className="nav-wrap"><nav className="shell navbar" aria-label="Navigation principale">
    <a href={href('accueil')} className="brand" aria-label="Genius Agency HT — accueil"><Logo /><span aria-hidden="true">GENIUS <small>AGENCY</small></span></a>
    <div className="desktop-nav">{navLinks.map(([label, target]) => <a key={target} href={href(target)} aria-current={route === target ? 'page' : undefined}>{label}</a>)}</div>
    <div className="nav-actions">
      <AccountButton />
      <a className="button button-primary nav-cta" href={whatsapp()}>Nous contacter <ArrowUpRight size={16} aria-hidden="true" /></a>
    </div>
  </nav></header>
}

// Signed out: "Se connecter". Signed in: avatar initial + "Mon compte" (opens the dashboard).
function AccountButton() {
  const { user, profile, loading } = useAuth()
  if (loading) return <span className="account-button is-loading" aria-hidden="true" />
  if (!user) return <a className="account-button" href={href('connexion')} title="Se connecter"><LogIn size={18} aria-hidden="true" /><span className="account-label">Se connecter</span></a>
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
function TikTokIcon({ size = 18 }: { size?: number }) {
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
  ['Marketing digital et boostage', '/services'], ['Design et création digitale', '/services'],
  ['Recharges, USDT et paiements', '/services'], ['Formations professionnelles', href('formations')],
]
const legalLinks: [string, Route][] = [['Politique de confidentialité', 'confidentialite'], ['Conditions générales', 'conditions'], ['Mentions légales', 'mentions-legales']]

export function Footer() {
  const year = new Date().getFullYear()
  return <footer className="footer">
    <div className="shell footer-grid">
      <div className="footer-brand">
        <a href={href('accueil')} className="brand" aria-label="Genius Agency HT — accueil"><Logo dark={false} /><span aria-hidden="true">GENIUS <small>AGENCY</small></span></a>
        <p>Marketing digital, design, solutions de paiement et formations professionnelles pour faire avancer votre projet.</p>
        <div className="socials">{socialLinks.map(({ label, href: link, icon: Icon }) => <a className="icon-button" key={label} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Genius Agency sur ${label}`} title={label}><Icon size={18} /></a>)}</div>
      </div>
      <nav aria-label="Navigation du pied de page"><h2>Navigation</h2>{navLinks.map(([label, target]) => <a key={target} href={href(target)}>{label}</a>)}<a href={href('compte')}>Mon compte</a></nav>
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
