import { onRequest } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'

// ---------- Bunny Stream videos (phase 07) ----------
// Stored in Google Secret Manager by the owner (never in the code, never on GitHub):
//   firebase functions:secrets:set BUNNY_LIBRARY_ID     (Stream > library > API: "Video Library ID")
//   firebase functions:secrets:set BUNNY_API_KEY        (Stream > library > API: "API Key")
//   firebase functions:secrets:set BUNNY_TOKEN_KEY      (Stream > library > Security: token authentication key)
import { makeBunnyHandler, bunnyClient } from './bunny.js'
const BUNNY_LIBRARY_ID = defineSecret('BUNNY_LIBRARY_ID')
const BUNNY_API_KEY = defineSecret('BUNNY_API_KEY')
const BUNNY_TOKEN_KEY = defineSecret('BUNNY_TOKEN_KEY')
let bunnyHandler = null
// Reached through Firebase Hosting: https://geniusagency.net/api/bunny/… and the admin site /api/bunny/admin/…
export const bunny = onRequest(
  { region: 'us-central1', secrets: [BUNNY_LIBRARY_ID, BUNNY_API_KEY, BUNNY_TOKEN_KEY], invoker: 'public', memory: '256MiB', timeoutSeconds: 30, maxInstances: 5 },
  (req, res) => {
    if (!bunnyHandler) {
      const config = { libraryId: BUNNY_LIBRARY_ID.value().trim(), apiKey: BUNNY_API_KEY.value().trim(), tokenKey: BUNNY_TOKEN_KEY.value().trim() }
      bunnyHandler = makeBunnyHandler({
        db: getFirestore(), FieldValue, config,
        verifyIdToken: token => getAuth().verifyIdToken(token, true),
        client: bunnyClient({ libraryId: config.libraryId, apiKey: config.apiKey }),
      })
    }
    return bunnyHandler(req, res)
  },
)
