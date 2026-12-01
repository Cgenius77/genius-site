import { lazy, StrictMode, Suspense, useEffect } from 'react'
import type { ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { ArrowUp } from 'lucide-react'
import '@fontsource-variable/plus-jakarta-sans/wght.css'
import '@fontsource-variable/inter/wght.css'
import './styles.css'
import './design-system.css'
import { BottomNav, Footer, Navbar } from './components/layout'
import { Contact, FAQ } from './components/content'
import { WhatsAppButton } from './components/ui'
import { Home } from './pages/Home'
import { captureResetLink } from './lib/account'
import { AuthProvider, captureReferral } from './lib/auth'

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
const Checkout = page(() => import('./pages/Checkout'), 'Checkout')
const FormationDetail = page(() => import('./pages/FormationDetail'), 'FormationDetail')
const Course = page(() => import('./pages/Course'), 'Course')
const Deposit = page(() => import('./pages/Deposit'), 'Deposit')
const Legal = page(() => import('./pages/Legal'), 'Legal')
import { scrollToId, useRoute } from './router'

const titles = { accueil: 'Accueil', services: 'Services', formations: 'Formations', affiliation: 'Affiliation', contact: 'Contact', inscription: 'Créer un compte', connexion: 'Connexion', compte: 'Mon compte', paiement: 'Inscription à une formation', 'mot-de-passe-oublie': 'Mot de passe oublié', reinitialiser: 'Nouveau mot de passe', formation: 'Formation', cours: 'Mes cours', verification: 'Vérification de l’e-mail', depot: 'Déposer de l’argent', confidentialite: 'Politique de confidentialité', conditions: 'Conditions générales', 'mentions-legales': 'Mentions légales' }

captureReferral()
captureResetLink()

function App() {
  const route = useRoute()
  useEffect(() => { document.title = `${titles[route]} | Genius Agency HT` }, [route])
  return <MotionConfig reducedMotion="user">
    <button type="button" className="skip-link" onClick={() => scrollToId('contenu')}>Aller au contenu</button><Navbar route={route} />
    <main id="contenu" tabIndex={-1} key={route}><Suspense fallback={<div className="page-loading" role="status" aria-label="Chargement de la page" />}>
      {route === 'accueil' && <Home />}
      {route === 'services' && <Services />}
      {route === 'formations' && <Formations />}
      {route === 'affiliation' && <Affiliation />}
      {route === 'contact' && <><Contact /><FAQ /></>}
      {route === 'inscription' && <SignUp />}
      {route === 'connexion' && <SignIn />}
      {route === 'compte' && <Dashboard />}
      {route === 'mot-de-passe-oublie' && <ForgotPassword />}
      {route === 'reinitialiser' && <ResetPassword />}
      {route === 'verification' && <VerifyEmail />}
      {route === 'depot' && <Deposit />}
      {route === 'paiement' && <Checkout />}
      {route === 'formation' && <FormationDetail />}
      {route === 'cours' && <Course />}
      {(route === 'confidentialite' || route === 'conditions' || route === 'mentions-legales') && <Legal />}
    </Suspense></main>
    <Footer /><BottomNav route={route} /><div className={`floating-actions ${['inscription', 'connexion', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'depot'].includes(route) ? 'is-form-page' : ''}`}><button type="button" className="glass icon-button to-top" aria-label="Retour en haut" onClick={() => window.scrollTo({ top: 0 })}><ArrowUp size={19} aria-hidden="true" /></button><WhatsAppButton floating /></div>
  </MotionConfig>
}

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><App /></AuthProvider></StrictMode>)
