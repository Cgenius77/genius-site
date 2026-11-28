import type { ComponentType } from 'react'
import { ArrowUpRight, Instagram, Facebook, Home, Wallet, GraduationCap, HandCoins, LogIn, MessageCircle } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { categories } from '../data/services'
import { href, navLinks } from '../router'
import type { Route } from '../router'
import { Logo, phones, whatsapp } from './ui'

export function Navbar({ route }: { route: Route }) {
  return <header className="nav-wrap"><nav className="shell glass navbar" aria-label="Navigation principale">
    <a href={href('accueil')} className="brand"><Logo /><span>GENIUS <small>AGENCY</small></span></a>
    <div className="desktop-nav">{navLinks.map(([label, target]) => <a key={target} href={href(target)} aria-current={route === target ? 'page' : undefined}>{label}</a>)}</div>
    <a className="button button-primary nav-cta" href={whatsapp()}>Réservez maintenant <ArrowUpRight size={16} aria-hidden="true" /></a>
    <AccountButton />
    <a className="button button-primary nav-wa" href={whatsapp()} aria-label="Contacter Genius Agency sur WhatsApp"><MessageCircle size={18} aria-hidden="true" />WhatsApp</a>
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
export function BottomNav({ route }: { route: Route }) {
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
const socialLinks: { label: string; href: string; icon: ComponentType<{ size?: number }> }[] = [
  { label: 'Facebook', href: 'https://www.facebook.com/share/1Ds1YwaB2Y/', icon: Facebook },
  { label: 'Instagram', href: 'https://www.instagram.com/geniusagency_ht/', icon: Instagram },
  { label: 'TikTok', href: 'https://www.tiktok.com/@geniusagency_ht', icon: TikTokIcon },
]

export function Footer() {
  return <footer className="footer"><div className="shell footer-grid">
    <div><a href={href('accueil')} className="brand"><Logo dark={false} /><span>GENIUS <small>AGENCY</small></span></a><p>Agence digitale en Haïti : de la stratégie à la réalisation, avec une équipe à votre écoute.</p></div>
    <div><h2>Navigation</h2>{navLinks.map(([label, target]) => <a key={target} href={href(target)}>{label}</a>)}</div>
    <div><h2>Nos services</h2>{categories.map(category => <a key={category.id} href={href('services')}>{category.short}</a>)}<a href={href('formations')}>Formations</a></div>
    <div><h2>WhatsApp</h2>{phones.map(([number, label]) => <a key={number} href={whatsapp(undefined, number)}>{label}</a>)}<div className="socials">{socialLinks.map(({label, href: link, icon: Icon}) => <a className="icon-button" key={label} href={link} target="_blank" rel="noopener noreferrer" aria-label={`Genius Agency sur ${label}`} title={label}><Icon size={18} /></a>)}</div></div>
  </div><div className="footer-band bg-brand-band"><div className="shell">© 2026 Genius Agency</div></div></footer>
}
