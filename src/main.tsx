import { lazy, StrictMode, Suspense, useEffect, useState } from 'react'
import type { ComponentType } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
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
import { PIN_SINCE, pinResetPending } from './lib/pin'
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
const CreatePin = page(() => import('./pages/Pin'), 'CreatePin')
const CompleteProfile = page(() => import('./pages/Pin'), 'CompleteProfile')
const LockScreen = page(() => import('./components/pin'), 'LockScreen')
const GuidePage = page(() => import('./pages/Guide'), 'GuidePage')
const WelcomeVideo = page(() => import('./components/welcome-video'), 'WelcomeVideo')
import { migrateHashUrl, scrollToId, useRoute } from './router'
import type { CurrentRoute } from './router'
// Titles and descriptions are shared with scripts/route-heads.mjs (static <head> per public page).
import seo from './seo-routes.json'

const titles = seo.titles as Record<CurrentRoute, string>

// Per-page description (search results, link previews).
const descriptions = seo.descriptions as Partial<Record<CurrentRoute, string>>
const SITE = 'https://geniusagency.net'
// Pages that must not appear in search results (private or transactional).
const noindex = new Set<CurrentRoute>(['inscription', 'connexion', 'compte', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'cours', 'examen', 'certificat', 'verification', 'verifier-email', 'depot', 'moncash', 'introuvable', 'creer-pin', 'completer-profil'])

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

// Pages always reachable, even before the profile is complete or the PIN created.
const OPEN_ROUTES = new Set<CurrentRoute>(['connexion', 'inscription', 'mot-de-passe-oublie', 'reinitialiser', 'verification', 'verifier-email', 'confidentialite', 'conditions', 'mentions-legales', 'creer-pin', 'completer-profil'])

// Welcome video (admin: Guide vidéo): only on the public pages, a few seconds after the visitor arrives,
// never in the prerendered HTML (effects do not run there).
const WELCOME_ROUTES = new Set<CurrentRoute>(['accueil', 'services', 'formations', 'affiliation', 'contact', 'devis', 'guide', 'formation', 'recharge-meru', 'recharge'])
function WelcomeGate({ show }: { show: boolean }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { const t = window.setTimeout(() => setReady(true), 2500); return () => window.clearTimeout(t) }, [])
  return ready && show ? <Suspense fallback={null}><WelcomeVideo /></Suspense> : null
}

function App() {
  const route = useRoute()
  const { user, profile, lock, hasPin, authTime } = useAuth()
  let page: CurrentRoute = route
  if (user && OTP_GATED.has(route) && needsOtp(user)) page = 'verifier-email'
  else if (user && !needsOtp(user) && !OPEN_ROUTES.has(route)) {
    // New Google account: name and WhatsApp number first. Then the security PIN, for every session
    // opened (full sign-in) since the PIN went live, and after "PIN oublié ?".
    if (profile && !profile.phone) page = 'completer-profil'
    else if (profile && ((!hasPin && (authTime ?? 0) >= PIN_SINCE) || (hasPin && pinResetPending()))) page = 'creer-pin'
  }
  useEffect(() => {
    document.title = route === 'accueil' ? 'Genius Agency HT | Agence digitale en Haïti : marketing, design, formations' : `${titles[route]} | Genius Agency HT`
    const url = SITE + (window.location.pathname === '/' ? '/' : route === 'services' ? '/services' : window.location.pathname.replace(/\/+$/, ''))
    setMeta('link[rel="canonical"]', 'href', url)
    setMeta('meta[property="og:url"]', 'content', url)
    setMeta('meta[property="og:title"]', 'content', document.title)
    // Pages without their own text fall back to the home description (not the previous page's).
    const description = descriptions[route] ?? descriptions.accueil
    if (description) { setMeta('meta[name="description"]', 'content', description); setMeta('meta[property="og:description"]', 'content', description) }
    setRobots(!noindex.has(route))
  })
  // Locked session (security PIN): only the unlock screen, nothing of the account is loaded.
  if (lock === 'checking' || lock === 'locked') return <Suspense fallback={<div className="pin-screen" role="status" aria-label="Chargement" />}><LockScreen /></Suspense>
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
      {page === 'creer-pin' && <CreatePin />}
      {page === 'completer-profil' && <CompleteProfile />}
      {page === 'guide' && <GuidePage />}
    </Suspense></main>
    <Footer /><BottomNav route={route} /><div className={`floating-actions ${['inscription', 'connexion', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'depot'].includes(route) ? 'is-form-page' : ''}`}><button type="button" className="glass icon-button to-top" aria-label="Retour en haut" onClick={() => window.scrollTo({ top: 0 })}><ArrowUp size={19} aria-hidden="true" /></button><WhatsAppButton floating /></div>
    <WelcomeGate show={page === route && WELCOME_ROUTES.has(route)} />
  </>
}

const rootEl = document.getElementById('root')!
const app = <StrictMode><AuthProvider pinLock><App /></AuthProvider></StrictMode>
if ((window as { __PRERENDER__?: boolean }).__PRERENDER__) {
  // Build step (scripts/prerender.mjs): React's static rendering of the home page, with the markers
  // hydrateRoot needs. Run in the build browser; this chunk is never loaded by visitors.
  // prerender (react-dom/static) waits for everything, lazy parts included, and returns complete HTML.
  void import('react-dom/static').then(async ({ prerender }) => {
    // progressiveChunkSize: never split large sections into pieces revealed later by script.
    const { prelude } = await prerender(app, { progressiveChunkSize: Number.POSITIVE_INFINITY })
    ;(window as { __SSR_HTML__?: string }).__SSR_HTML__ = await new Response(prelude).text()
  })
} else if (rootEl.hasAttribute('data-ssr')) {
  // Home page served with its prerendered HTML: React takes over the elements already on screen
  // instead of rebuilding them (the main text is not painted twice). If anything differs, React
  // renders the page itself, as before.
  hydrateRoot(rootEl, app, { onRecoverableError: (error) => console.warn('[hydration]', error) })
} else {
  createRoot(rootEl).render(app)
}
startReveal()
