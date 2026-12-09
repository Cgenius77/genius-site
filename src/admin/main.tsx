// Entry point of the separate admin site (admin.html). The public site (index.html / src/main.tsx)
// never imports anything from src/admin, so no admin code ships to customers.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/plus-jakarta-sans/wght.css'
import '@fontsource-variable/inter/wght.css'
import '../styles.css'
import '../design-system.css'
import './admin.css'
import '../polish.css'
import { startReveal } from '../lib/reveal'
import { AuthProvider } from '../lib/auth'
import { Admin } from './AdminApp'
import { registerAdminServiceWorker } from './pwa'

registerAdminServiceWorker()

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider createMissingProfile={false}><Admin /></AuthProvider></StrictMode>)
startReveal()
