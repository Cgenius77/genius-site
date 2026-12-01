import { initializeApp } from 'firebase/app'
import type { FirebaseApp } from 'firebase/app'
import { browserLocalPersistence, initializeAuth } from 'firebase/auth'
import type { Auth } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import type { Firestore } from 'firebase/firestore'
import { firebaseConfig, firebaseReady } from './firebase-config'

// Values come from .env.local (see .env.example). The web config is public by design;
// data is protected by the Firestore security rules in firestore.rules.
// This module pulls in the Firebase SDK: the public home page only loads it after first paint
// (see session.tsx and the lazy sections of Home).
export { firebaseReady }

let app: FirebaseApp | null = null
let auth: Auth | null = null
let db: Firestore | null = null

if (firebaseReady) {
  app = initializeApp(firebaseConfig)
  // initializeAuth instead of getAuth(): no popup/redirect resolver (no hidden firebaseapp.com
  // iframe to wait for; we only use e-mail/password) and localStorage persistence only, because
  // auth state never resolves where IndexedDB hangs (seen in headless/locked-down browsers),
  // which left pages stuck on "Chargement…".
  auth = initializeAuth(app, { persistence: browserLocalPersistence })
  auth.languageCode = 'fr'
  db = getFirestore(app)
}

export { app, auth, db }
