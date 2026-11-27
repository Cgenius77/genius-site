import { initializeApp } from 'firebase/app'
import type { FirebaseApp } from 'firebase/app'
import { browserLocalPersistence, initializeAuth } from 'firebase/auth'
import type { Auth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import type { Firestore } from 'firebase/firestore'

// Values come from .env.local (see .env.example). The web config is public by design;
// data is protected by the Firestore security rules in firestore.rules.
const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const firebaseReady = Boolean(config.apiKey && config.projectId && config.appId)

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null

if (firebaseReady) {
  app = initializeApp(config)
  // initializeAuth instead of getAuth(): no popup/redirect resolver (no hidden firebaseapp.com
  // iframe to wait for; we only use e-mail/password) and localStorage persistence only, because
  // auth state never resolves where IndexedDB hangs (seen in headless/locked-down browsers),
  // which left pages stuck on "Chargement…".
  auth = initializeAuth(app, { persistence: browserLocalPersistence })
  auth.languageCode = 'fr'
  db = getFirestore(app)
}

export { app, auth, db }
