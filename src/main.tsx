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
import { MyAccount, SignIn, SignUp } from './pages/Account'
import { Checkout } from './pages/Checkout'
import { Admin } from './pages/Admin'
import { AuthProvider, captureReferral } from './lib/auth'
import { scrollToId, useRoute } from './router'

const titles = { accueil: 'Accueil', services: 'Services', formations: 'Formations', affiliation: 'Affiliation', contact: 'Contact', inscription: 'Créer un compte', connexion: 'Connexion', compte: 'Mon compte', paiement: 'Inscription à une formation', admin: 'Administration' }

captureReferral()

function App() {
  const route = useRoute()
  useEffect(() => { document.title = `${titles[route]} | Genius Agency` }, [route])
  // The admin area has its own layout, without the public navigation.
  if (route === 'admin') return <Admin />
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
      {route === 'compte' && <MyAccount />}
      {route === 'paiement' && <Checkout />}
    </main>
    <Footer /><BottomNav route={route} /><div className={`floating-actions ${['inscription', 'connexion', 'paiement'].includes(route) ? 'is-form-page' : ''}`}><FontPicker /><button type="button" className="glass icon-button to-top" aria-label="Retour en haut" onClick={() => window.scrollTo({ top: 0 })}><ArrowUp size={19} aria-hidden="true" /></button><WhatsAppButton floating /></div>
  </MotionConfig>
}

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider><App /></AuthProvider></StrictMode>)
