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

// ---------- Administration log (phase 06) ----------
// One trigger per sensitive collection; each change is written to adminLogs by the server.
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore'
import { AUDITED, logEntry } from './audit.js'

const auditOptions = { region: 'us-central1', memory: '256MiB', timeoutSeconds: 30, maxInstances: 3, retry: false }
const audit = collection => onDocumentWrittenWithAuthContext({ ...auditOptions, document: `${collection}/{docId}` }, async event => {
  const before = event.data?.before?.exists ? event.data.before.data() : null
  const after = event.data?.after?.exists ? event.data.after.data() : null
  const entry = logEntry({ collection, docId: event.params.docId, before, after, authType: event.authType, authId: event.authId })
  if (!entry) return
  const db = getFirestore()
  // Who: an admin (listed in admins/), another signed-in user, or the server / system.
  let actorRole = entry.actorType === 'service_account' || entry.actorType === 'system' ? 'serveur' : 'inconnu'
  if (entry.actorId && entry.actorType !== 'service_account') {
    actorRole = (await db.doc(`admins/${entry.actorId}`).get()).exists ? 'admin' : 'utilisateur'
  }
  await db.collection('adminLogs').add({ ...entry, actorRole, at: FieldValue.serverTimestamp() })
})
export const auditEnrollments = audit('enrollments')
export const auditOrders = audit('orders')
export const auditWallets = audit('wallets')
export const auditFormations = audit('formations')
if (AUDITED.length !== 4) console.warn('audit: collections list changed, declare the matching triggers')


// ---------- Bunny Stream videos (phase 07, NOT active yet) ----------
// Ready in bunny-function.js. Activate only after the 3 BUNNY_* secrets exist in Secret Manager
// (otherwise every functions deploy would fail), by uncommenting:
// export { bunny } from './bunny-function.js'

// ---------- Lessons through the server + device sessions (phase 08) ----------
// Reached through Firebase Hosting: https://geniusagency.net/api/academy/{session|lessons}
import { makeAcademyHandler } from './academy.js'
import { makeExams } from './exams.js'
let academyHandler = null
export const academy = onRequest(
  { region: 'us-central1', invoker: 'public', memory: '256MiB', timeoutSeconds: 20, maxInstances: 5 },
  (req, res) => {
    if (!academyHandler) {
      const db = getFirestore()
      academyHandler = makeAcademyHandler({ db, FieldValue, verifyIdToken: token => getAuth().verifyIdToken(token, true), exams: makeExams({ db, FieldValue }) })
    }
    return academyHandler(req, res)
  },
)

// ---------- Automatic notifications (phase 10) ----------
// In-app notifications (notifications/{id}), one fixed id per event so nothing is sent twice.
// Switches in settings/notifications (admin), opt-outs in notificationPrefs/{uid} (student).
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { makeNotifier } from './notify.js'
const notifyOptions = { region: 'us-central1', memory: '256MiB', timeoutSeconds: 60, maxInstances: 3, retry: false }
let notifier = null
const notify = () => (notifier ??= makeNotifier({ db: getFirestore(), FieldValue }))
const data = snap => (snap?.exists ? snap.data() : null)

export const notifyEnrollment = onDocumentCreated({ ...notifyOptions, document: 'enrollments/{id}' },
  e => notify().enrollmentCreated(e.params.id, data(e.data)))
export const notifyOrder = onDocumentWritten({ ...notifyOptions, document: 'orders/{id}' },
  e => notify().orderWritten(e.params.id, data(e.data?.before), data(e.data?.after)))
export const notifyLesson = onDocumentCreated({ ...notifyOptions, timeoutSeconds: 300, document: 'formationContent/{fid}/lessons/{lid}' },
  e => notify().lessonCreated(e.params.fid))
export const notifyProgress = onDocumentWritten({ ...notifyOptions, document: 'progress/{id}' },
  e => notify().progressWritten(data(e.data?.after), data(e.data?.before)))
export const notifyExam = onDocumentWritten({ ...notifyOptions, document: 'examAttempts/{id}' },
  e => notify().attemptWritten(e.params.id, data(e.data?.before), data(e.data?.after)))
export const notifyCertificate = onDocumentCreated({ ...notifyOptions, document: 'certificates/{code}' },
  e => notify().certificateCreated(e.params.code, data(e.data)))
// Learning reminders, once a day at 10:00 (Haiti). One Cloud Scheduler job (3 free per account).
export const notifyReminders = onSchedule({ region: 'us-central1', schedule: 'every day 10:00', timeZone: 'America/Port-au-Prince', memory: '256MiB', timeoutSeconds: 540, retryCount: 0 },
  () => notify().reminders().then(n => console.log(`reminders sent: ${n}`)))

// ---------- E-mail verification by 6-digit code (OTP) ----------
// Stored in Google Secret Manager by the owner (never in the code, never on GitHub):
//   firebase functions:secrets:set RESEND_API_KEY
import { makeOtpHandler, resendMailer } from './otp.js'
const RESEND_API_KEY = defineSecret('RESEND_API_KEY')
let otpHandler = null
// Reached through Firebase Hosting: https://geniusagency.net/api/otp/{send|verify}
export const otp = onRequest(
  { region: 'us-central1', secrets: [RESEND_API_KEY], invoker: 'public', memory: '256MiB', timeoutSeconds: 30, maxInstances: 5 },
  (req, res) => {
    if (!otpHandler) {
      otpHandler = makeOtpHandler({
        db: getFirestore(),
        verifyIdToken: token => getAuth().verifyIdToken(token),
        setVerified: uid => getAuth().updateUser(uid, { emailVerified: true }),
        mailer: resendMailer({ apiKey: RESEND_API_KEY.value() }),
      })
    }
    return otpHandler(req, res)
  },
)

// ---------- Push notifications to the admins (new requests to handle) ----------
// Stored in Google Secret Manager by the owner (never in the code, never on GitHub):
//   firebase functions:secrets:set VAPID_PRIVATE_KEY
import webpush from 'web-push'
import { makeAdminPush, VAPID_PUBLIC_KEY, VAPID_SUBJECT } from './admin-push.js'
const VAPID_PRIVATE_KEY = defineSecret('VAPID_PRIVATE_KEY')
let adminPush = null
const pusher = () => {
  if (!adminPush) {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.value())
    adminPush = makeAdminPush({
      db: getFirestore(), auth: getAuth(), FieldValue,
      send: (subscription, payload) => webpush.sendNotification(subscription, payload, { TTL: 86400, urgency: 'high' }),
    })
  }
  return adminPush
}
const pushOptions = { region: 'us-central1', memory: '256MiB', timeoutSeconds: 60, maxInstances: 2, retry: false, secrets: [VAPID_PRIVATE_KEY] }
const pushOn = (kind, created) => (created ? onDocumentCreated : onDocumentWritten)({ ...pushOptions, document: `${kind}/{id}` },
  e => pusher().onChange(kind, e.params.id, created ? null : data(e.data?.before), created ? data(e.data) : data(e.data?.after)))
export const pushDeposit = pushOn('deposits', true)
export const pushWithdrawal = pushOn('withdrawals', true)
export const pushOrder = pushOn('orders', false)
export const pushReview = pushOn('testimonials', false)
export const pushExam = pushOn('examAttempts', false)
export const pushCertificate = pushOn('certificateRequests', false)
// Reached through the admin site: https://genius-agency-admin.web.app/api/adminpush/{subscribe|unsubscribe|test}
export const adminpush = onRequest(
  { region: 'us-central1', secrets: [VAPID_PRIVATE_KEY], invoker: 'public', memory: '256MiB', timeoutSeconds: 30, maxInstances: 2 },
  async (req, res) => {
    try {
      const [status, body] = await pusher().handle(req)
      res.set('Cache-Control', 'no-store').status(status).json(body)
    } catch (e) {
      console.error('[adminpush]', e)
      res.status(500).json({ error: 'server' })
    }
  },
)

// ---------- Recharges (Meru, Wise, USDT…): tariffs per service (3 modes) and wallet payment through the server ----------
// Reached through Firebase Hosting: /api/meru/pay and /api/recharge/pay (customer site),
// /api/recharge/{save|activate} (admin site). The function keeps its name "meru" (no new deployment name).
import { makeMeruHandler } from './meru.js'
let meruHandler = null
export const meru = onRequest(
  { region: 'us-central1', invoker: 'public', memory: '256MiB', timeoutSeconds: 30, maxInstances: 5 },
  async (req, res) => {
    try {
      meruHandler ??= makeMeruHandler({ db: getFirestore(), auth: getAuth(), FieldValue })
      const [status, body] = await meruHandler.handle(req)
      res.set('Cache-Control', 'no-store').status(status).json(body)
    } catch (e) {
      console.error('[meru]', e)
      res.status(500).json({ error: 'server' })
    }
  },
)

// ---------- 4-digit security PIN (quick unlock of the session on this device) ----------
// Stored in Google Secret Manager by the owner (never in the code, never on GitHub):
//   firebase functions:secrets:set PIN_PEPPER
// Reached through Firebase Hosting: /api/pin/{session|verify|set|touch|lock}
import { Timestamp } from 'firebase-admin/firestore'
import { makePinHandler } from './pin.js'
const PIN_PEPPER = defineSecret('PIN_PEPPER')
let pinHandler = null
export const pin = onRequest(
  { region: 'us-central1', secrets: [PIN_PEPPER], invoker: 'public', memory: '256MiB', timeoutSeconds: 20, maxInstances: 10 },
  async (req, res) => {
    try {
      pinHandler ??= makePinHandler({ db: getFirestore(), auth: getAuth(), FieldValue, Timestamp, pepper: PIN_PEPPER.value() })
      const [status, body] = await pinHandler.handle(req)
      res.set('Cache-Control', 'no-store').status(status).json(body)
    } catch (e) {
      console.error('[pin]', e)
      res.status(500).json({ error: 'server' })
    }
  },
)

// ---------- Admin: delete a customer account ----------
// Reached through the admin site: https://genius-agency-admin.web.app/api/users/delete
import { makeUsersHandler } from './users.js'
let usersHandler = null
export const users = onRequest(
  { region: 'us-central1', invoker: 'public', memory: '256MiB', timeoutSeconds: 60, maxInstances: 2 },
  async (req, res) => {
    try {
      usersHandler ??= makeUsersHandler({ db: getFirestore(), auth: getAuth(), FieldValue })
      const [status, body] = await usersHandler.handle(req)
      res.set('Cache-Control', 'no-store').status(status).json(body)
    } catch (e) {
      console.error('[users]', e)
      res.status(500).json({ error: 'server' })
    }
  },
)
