import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { ArrowUp } from 'lucide-react'
import '@fontsource-variable/montserrat'
import '@fontsource-variable/nunito-sans'
import './styles.css'
import { BottomNav, Footer, Navbar } from './components/layout'
import { Contact, FAQ } from './components/content'
import { WhatsAppButton } from './components/ui'
import { FontPicker } from './components/font-picker'
import { Home } from './pages/Home'
import { Services } from './pages/Services'
import { Formations } from './pages/Formations'
import { Affiliation } from './pages/Affiliation'
import { SignIn, SignUp } from './pages/Account'
import { Dashboard } from './pages/Dashboard'
import { ForgotPassword, ResetPassword, VerifyEmail } from './pages/Password'
import { captureResetLink } from './lib/account'
import { Checkout } from './pages/Checkout'
import { FormationDetail } from './pages/FormationDetail'
import { Course } from './pages/Course'
import { Deposit } from './pages/Deposit'
import { AuthProvider, captureReferral } from './lib/auth'
import { scrollToId, useRoute } from './router'

const titles = { accueil: 'Accueil', services: 'Services', formations: 'Formations', affiliation: 'Affiliation', contact: 'Contact', inscription: 'Créer un compte', connexion: 'Connexion', compte: 'Mon compte', paiement: 'Inscription à une formation', 'mot-de-passe-oublie': 'Mot de passe oublié', reinitialiser: 'Nouveau mot de passe', formation: 'Formation', cours: 'Mes cours', verification: 'Vérification de l’e-mail', depot: 'Déposer de l’argent' }

captureReferral()
captureResetLink()

function App() {
  const route = useRoute()
  useEffect(() => { document.title = `${titles[route]} | Genius Agency` }, [route])
  return <MotionConfig reducedMotion="user">
    <button type="button" className="skip-link" onClick={() => scrollToId('contenu')}>Aller au contenu</button><Navbar route={route} />
    <main id="contenu" tabIndex={-1} key={route}>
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
    </main>
    <Footer /><BottomNav route={route} /><div className={`floating-actions ${['inscription', 'connexion', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'depot'].includes(route) ? 'is-form-page' : ''}`}><FontPicker /><button type="button" className="glass icon-button to-top" aria-label="Retour en haut" onClick={() => window.scrollTo({ top: 0 })}><ArrowUp size={19} aria-hidden="true" /></button><WhatsAppButton floating /></div>
  </MotionConfig>
}

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><App /></AuthProvider></StrictMode>)
