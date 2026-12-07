import { onRequest } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { getAuth } from 'firebase-admin/auth'
import { MONCASH_MODE } from './config.js'
import { makeHandler, moncashClient } from './moncash.js'

initializeApp()

// Stored in Google Secret Manager by the owner (never in the code, never on GitHub):
//   firebase functions:secrets:set MONCASH_CLIENT_ID
//   firebase functions:secrets:set MONCASH_CLIENT_SECRET
const CLIENT_ID = defineSecret('MONCASH_CLIENT_ID')
const CLIENT_SECRET = defineSecret('MONCASH_CLIENT_SECRET')

let handler = null

// Reached through Firebase Hosting: https://geniusagency.net/api/moncash/{create|verify|alert}
export const moncash = onRequest(
  { region: 'us-central1', secrets: [CLIENT_ID, CLIENT_SECRET], invoker: 'public', memory: '256MiB', timeoutSeconds: 30, maxInstances: 5 },
  (req, res) => {
    if (!handler) {
      handler = makeHandler({
        db: getFirestore(), FieldValue,
        verifyIdToken: token => getAuth().verifyIdToken(token),
        client: moncashClient({ mode: MONCASH_MODE, clientId: CLIENT_ID.value(), secret: CLIENT_SECRET.value() }),
        mode: MONCASH_MODE,
      })
    }
    return handler(req, res)
  },
)
