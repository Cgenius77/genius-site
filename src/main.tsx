import { lazy, StrictMode, Suspense, useEffect } from 'react'
import type { ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { ArrowUp } from 'lucide-react'
import '@fontsource-variable/plus-jakarta-sans/wght.css'
import '@fontsource-variable/inter/wght.css'
import './styles.css'
import './design-system.css'
import './polish.css'
import { startReveal } from './lib/reveal'
import { BottomNav, Footer, Navbar } from './components/layout'
import { WhatsAppButton } from './components/ui'
import { Home } from './pages/Home'
import { AuthProvider, captureReferral, captureResetLink, useAuth } from './lib/session'
import { needsOtp } from './lib/otp'
import { NotFound } from './pages/NotFound'

// Secondary pages are code-split: the home page (first visit, often on mobile data) no longer
// downloads checkout, course player, dashboard, etc. They load on first navigation.
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then(m => ({ default: m[name] })))
const Services = page(() => import('./pages/Services'), 'Services')
const Formations = page(() => import('./pages/Formations'), 'Formations')
const Affiliation = page(() => import('./pages/Affiliation'), 'Affiliation')
const SignIn = page(() => import('./pages/Account'), 'SignIn')
const SignUp = page(() => import('./pages/Account'), 'SignUp')
const Dashboard = page(() => import('./pages/Dashboard'), 'Dashboard')
const ForgotPassword = page(() => import('./pages/Password'), 'ForgotPassword')
const ResetPassword = page(() => import('./pages/Password'), 'ResetPassword')
const VerifyEmail = page(() => import('./pages/Password'), 'VerifyEmail')
const EmailCode = page(() => import('./pages/EmailCode'), 'EmailCode')
const Checkout = page(() => import('./pages/Checkout'), 'Checkout')
const FormationDetail = page(() => import('./pages/FormationDetail'), 'FormationDetail')
const Course = page(() => import('./pages/Course'), 'Course')
const Exam = page(() => import('./pages/Exam'), 'Exam')
const CertificatePage = page(() => import('./pages/CertificatePage'), 'CertificatePage')
const Deposit = page(() => import('./pages/Deposit'), 'Deposit')
const MoncashReturn = page(() => import('./pages/MoncashReturn'), 'MoncashReturn')
const Legal = page(() => import('./pages/Legal'), 'Legal')
const QuotePage = page(() => import('./pages/Quote'), 'QuotePage')
const ContactPage = page(() => import('./pages/Contact'), 'ContactPage')
const MeruPage = page(() => import('./pages/Meru'), 'MeruPage')
const RechargePage = page(() => import('./pages/Meru'), 'RechargePage')
import { migrateHashUrl, scrollToId, useRoute } from './router'
import type { CurrentRoute } from './router'

const titles = { accueil: 'Accueil', services: 'Services', formations: 'Formations', affiliation: 'Affiliation', contact: 'Contact', devis: 'Demande de devis', 'recharge-meru': 'Recharge Meru en gourdes', recharge: 'Recharge en gourdes', inscription: 'Créer un compte', connexion: 'Connexion', compte: 'Mon compte', paiement: 'Inscription à une formation', 'mot-de-passe-oublie': 'Mot de passe oublié', reinitialiser: 'Nouveau mot de passe', formation: 'Formation', cours: 'Mes cours', examen: 'Examen', certificat: 'Vérification de certificat', verification: 'Vérification de l’e-mail', 'verifier-email': 'Vérifier mon e-mail', depot: 'Déposer de l’argent', moncash: 'Paiement MonCash', confidentialite: 'Politique de confidentialité', conditions: 'Conditions générales', 'mentions-legales': 'Mentions légales', introuvable: 'Page introuvable' }

// Per-page description (search results, link previews).
const descriptions: Partial<Record<CurrentRoute, string>> = {
  accueil: 'Genius Agency HT, agence digitale en Haïti : marketing digital, création de sites, design, formations en ligne, recharges et paiements. Commandez sur WhatsApp.',
  services: 'Recharges Meru, USDT, cartes cadeaux, boostage Facebook et TikTok, logo, branding et supports imprimés : nos services et nos tarifs.',
  formations: 'Formations pratiques en ligne : design, création de site, publicité et plus. Paiement par solde, MonCash, NatCash, USDT ou PayPal.',
  affiliation: 'Devenez agent affilié Genius Agency HT et touchez des commissions sur les services, les formations et les nouveaux agents.',
  contact: 'Contactez Genius Agency HT sur WhatsApp : +509 3943 1714 ou +509 4372 2419. Échanges en français et en créole.',
}
descriptions.devis = 'Demandez un devis à Genius Agency HT : site internet, marketing digital, identité visuelle et design. Réponse sur WhatsApp.'
descriptions['recharge-meru'] = 'Rechargez votre compte Meru en gourdes avec Genius Agency HT : calcul automatique du montant reçu en dollars, taux et frais affichés, paiement par solde ou WhatsApp.'
const SITE = 'https://geniusagency.net'
// Pages that must not appear in search results (private or transactional).
const noindex = new Set<CurrentRoute>(['inscription', 'connexion', 'compte', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'cours', 'examen', 'certificat', 'verification', 'verifier-email', 'depot', 'moncash', 'introuvable'])

function setMeta(selector: string, attr: string, value: string) {
  const el = document.head.querySelector(selector)
  if (el) el.setAttribute(attr, value)
}
function setRobots(index: boolean) {
  let el = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]')
  if (index) { el?.remove(); return }
  if (!el) { el = document.createElement('meta'); el.name = 'robots'; document.head.appendChild(el) }
  el.content = 'noindex'
}

migrateHashUrl()
captureReferral()
captureResetLink()

// New accounts must confirm their e-mail (6-digit code) before using these pages.
const OTP_GATED = new Set<CurrentRoute>(['compte', 'depot', 'moncash', 'paiement', 'cours', 'examen'])

function App() {
  const route = useRoute()
  const { user } = useAuth()
  const page: CurrentRoute = user && OTP_GATED.has(route) && needsOtp(user) ? 'verifier-email' : route
  useEffect(() => {
    document.title = route === 'accueil' ? 'Genius Agency HT | Agence digitale en Haïti : marketing, design, formations' : `${titles[route]} | Genius Agency HT`
    const url = SITE + (window.location.pathname === '/' ? '/' : route === 'services' ? '/services' : window.location.pathname.replace(/\/+$/, ''))
    setMeta('link[rel="canonical"]', 'href', url)
    setMeta('meta[property="og:url"]', 'content', url)
    setMeta('meta[property="og:title"]', 'content', document.title)
    const description = descriptions[route]
    if (description) { setMeta('meta[name="description"]', 'content', description); setMeta('meta[property="og:description"]', 'content', description) }
    setRobots(!noindex.has(route))
  })
  return <>
    <button type="button" className="skip-link" onClick={() => scrollToId('contenu')}>Aller au contenu</button><Navbar route={route} />
    <main id="contenu" tabIndex={-1} key={route}><Suspense fallback={<div className="page-loading" role="status" aria-label="Chargement de la page" />}>
      {page === 'accueil' && <Home />}
      {page === 'services' && <Services />}
      {page === 'formations' && <Formations />}
      {page === 'affiliation' && <Affiliation />}
      {page === 'contact' && <ContactPage />}
      {page === 'devis' && <QuotePage />}
      {page === 'recharge-meru' && <MeruPage />}
      {page === 'recharge' && <RechargePage />}
      {page === 'introuvable' && <NotFound />}
      {page === 'inscription' && <SignUp />}
      {page === 'connexion' && <SignIn />}
      {page === 'compte' && <Dashboard />}
      {page === 'mot-de-passe-oublie' && <ForgotPassword />}
      {page === 'reinitialiser' && <ResetPassword />}
      {page === 'verification' && <VerifyEmail />}
      {page === 'verifier-email' && <EmailCode />}
      {page === 'depot' && <Deposit />}
      {page === 'moncash' && <MoncashReturn />}
      {page === 'paiement' && <Checkout />}
      {page === 'formation' && <FormationDetail />}
      {page === 'cours' && <Course />}
      {page === 'examen' && <Exam />}
      {page === 'certificat' && <CertificatePage />}
      {(page === 'confidentialite' || page === 'conditions' || page === 'mentions-legales') && <Legal />}
    </Suspense></main>
    <Footer /><BottomNav route={route} /><div className={`floating-actions ${['inscription', 'connexion', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'depot'].includes(route) ? 'is-form-page' : ''}`}><button type="button" className="glass icon-button to-top" aria-label="Retour en haut" onClick={() => window.scrollTo({ top: 0 })}><ArrowUp size={19} aria-hidden="true" /></button><WhatsAppButton floating /></div>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><App /></AuthProvider></StrictMode>)
startReveal()
