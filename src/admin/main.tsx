// Entry point of the separate admin site (admin.html). The public site (index.html / src/main.tsx)
// never imports anything from src/admin, so no admin code ships to customers.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/montserrat'
import '@fontsource-variable/nunito-sans'
import '../styles.css'
import './admin.css'
import { AuthProvider } from '../lib/auth'
import { Admin } from './AdminApp'

createRoot(document.getElementById('root')!).render(<StrictMode><AuthProvider createMissingProfile={false}><Admin /></AuthProvider></StrictMode>)
