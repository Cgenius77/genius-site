// 4-digit security PIN: quick unlock of an EXISTING, valid Firebase session on this device.
//
// The PIN never leaves the server in any form: pins/{uid} holds an scrypt hash of HMAC(pepper, uid:pin)
// with a random salt (pepper = PIN_PEPPER secret, outside the database), and no client can read pins/.
// A short PIN is protected by the attempt limit: 5 wrong PINs on a session = quick unlock refused for that
// session, a full sign-in (password or Google) is required.
//
// Unlocks are bound to the Firebase session: the key is the token's auth_time (moment of the full sign-in
// on that device), so unlocking one device does not unlock another. pinUnlocks/{uid}.s[auth_time] = until.
// firestore.rules refuse private data to a PIN account whose session is not unlocked (see unlocked()), and
// the money functions call pinLocked() below. Inactivity (5 min) ends the unlock: the site calls /touch
// while the customer is active.
//
//   POST /api/pin/session  -> { hasPin, unlocked, blocked }   (a fresh full sign-in unlocks directly)
//   POST /api/pin/verify   { pin }                           -> unlock, or { error: 'wrong', left } / 'blocked'
//   POST /api/pin/set      { pin, current? }                 -> create (verified e-mail), change (current PIN)
//                                                               or reset (full sign-in less than 10 min ago)
//   POST /api/pin/touch    -> extends the unlock (activity)
//   POST /api/pin/lock     -> ends the unlock of this session (inactivity, sign-out)
import { createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto'
import { isVerifiedOrLegacy } from './moncash.js'

export const UNLOCK_MS = 5 * 60_000 + 30_000 // 5 min of inactivity (+30 s so the site locks first)
export const FRESH_MS = 5 * 60_000           // a full sign-in this recent unlocks without the PIN
export const RESET_MS = 10 * 60_000          // "PIN oublié" : new PIN allowed this long after a full sign-in
export const MAX_FAILS = 5
const PIN_RE = /^\d{4}$/
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }

const scrypt = (pw, salt) => new Promise((ok, ko) => scryptCb(pw, salt, 32, SCRYPT, (e, k) => (e ? ko(e) : ok(k))))
export async function hashPin(pepper, uid, pin, salt = randomBytes(16)) {
  const keyed = createHmac('sha256', pepper).update(`${uid}:${pin}`).digest()
  return { hash: (await scrypt(keyed, salt)).toString('base64'), salt: salt.toString('base64') }
}
async function samePin(pepper, uid, pin, rec) {
  if (!rec?.hash || !rec?.salt) return false
  const { hash } = await hashPin(pepper, uid, pin, Buffer.from(rec.salt, 'base64'))
  const a = Buffer.from(hash, 'base64'), b = Buffer.from(rec.hash, 'base64')
  return a.length === b.length && timingSafeEqual(a, b)
}

const ms = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : typeof t === 'number' ? t : NaN)
const sessionKey = user => String(user.auth_time ?? '')

// For the other server functions: true = PIN account whose session is not unlocked (refuse the action).
// Admins keep working as before (the admin site has no PIN).
export async function pinLocked(db, user, now = Date.now()) {
  if (user?.pin !== true) return false
  const doc = await db.doc(`pinUnlocks/${user.uid}`).get()
  const until = doc.exists ? ms(doc.data()?.s?.[sessionKey(user)]) : NaN
  if (until > now) return false
  return !(await db.doc(`admins/${user.uid}`).get()).exists
}

export function makePinHandler({ db, auth, FieldValue, Timestamp, pepper, now = () => Date.now() }) {
  const unlocksRef = uid => db.doc(`pinUnlocks/${uid}`)
  const pinRef = uid => db.doc(`pins/${uid}`)

  // Writes the unlock of this session and drops the expired ones (the map stays small).
  function unlockIn(tx, uid, key, current) {
    const t = now(), s = {}
    for (const [k, v] of Object.entries(current?.s ?? {})) if (ms(v) > t && k !== key) s[k] = v
    s[key] = Timestamp.fromMillis(t + UNLOCK_MS)
    tx.set(unlocksRef(uid), { s, updatedAt: FieldValue.serverTimestamp() })
  }
  const fresh = (user, within) => Number(user.auth_time) * 1000 > now() - within

  async function session(user) {
    const key = sessionKey(user)
    return db.runTransaction(async tx => {
      const [p, u] = [await tx.get(pinRef(user.uid)), await tx.get(unlocksRef(user.uid))]
      if (!p.exists) return [200, { hasPin: false, unlocked: true, blocked: false }]
      const rec = p.data()
      const blocked = rec.blocked?.[key] === true
      if (!blocked && fresh(user, FRESH_MS)) { unlockIn(tx, user.uid, key, u.exists ? u.data() : null); return [200, { hasPin: true, unlocked: true, blocked: false }] }
      const until = u.exists ? ms(u.data()?.s?.[key]) : NaN
      return [200, { hasPin: true, unlocked: !blocked && until > now(), blocked }]
    })
  }

  async function verify(user, body) {
    const pin = String(body.pin ?? '')
    if (!PIN_RE.test(pin)) return [400, { error: 'format' }]
    const key = sessionKey(user)
    const p0 = await pinRef(user.uid).get()
    if (!p0.exists) return [409, { error: 'no-pin' }]
    const good = await samePin(pepper, user.uid, pin, p0.data())
    return db.runTransaction(async tx => {
      const [p, u] = [await tx.get(pinRef(user.uid)), await tx.get(unlocksRef(user.uid))]
      if (!p.exists) return [409, { error: 'no-pin' }]
      const rec = p.data()
      // Checked against the stored record of THIS transaction (a PIN changed meanwhile is not accepted).
      if (rec.hash !== p0.data().hash) return [409, { error: 'retry' }]
      if (rec.blocked?.[key] === true) return [423, { error: 'blocked' }]
      const fails = { ...(rec.fails ?? {}) }
      if (good) {
        delete fails[key]
        tx.update(pinRef(user.uid), { fails })
        unlockIn(tx, user.uid, key, u.exists ? u.data() : null)
        return [200, { unlocked: true }]
      }
      fails[key] = (fails[key] ?? 0) + 1
      if (fails[key] >= MAX_FAILS) {
        tx.update(pinRef(user.uid), { fails, blocked: { ...(rec.blocked ?? {}), [key]: true }, lastBlockedAt: FieldValue.serverTimestamp() })
        return [423, { error: 'blocked' }]
      }
      tx.update(pinRef(user.uid), { fails })
      return [403, { error: 'wrong', left: MAX_FAILS - fails[key] }]
    })
  }

  async function set(user, body) {
    const pin = String(body.pin ?? '')
    if (!PIN_RE.test(pin)) return [400, { error: 'format' }]
    const key = sessionKey(user)
    const existing = await pinRef(user.uid).get()
    let mode = 'create'
    if (!existing.exists) {
      const profile = await db.doc(`users/${user.uid}`).get()
      if (!isVerifiedOrLegacy(user, profile.exists ? profile.data() : null)) return [403, { error: 'email-not-verified' }]
    } else if (body.current !== undefined) {
      // "Modifier mon PIN": the current PIN, with the same attempt limit as the unlock.
      const rec = existing.data()
      if (rec.blocked?.[key] === true) return [423, { error: 'blocked' }]
      if (!(await samePin(pepper, user.uid, String(body.current), rec))) {
        const fails = { ...(rec.fails ?? {}), [key]: (rec.fails?.[key] ?? 0) + 1 }
        const block = fails[key] >= MAX_FAILS
        await pinRef(user.uid).update(block ? { fails, blocked: { ...(rec.blocked ?? {}), [key]: true } } : { fails })
        return block ? [423, { error: 'blocked' }] : [403, { error: 'wrong', left: MAX_FAILS - fails[key] }]
      }
      mode = 'change'
    } else if (fresh(user, RESET_MS)) mode = 'reset'
    // An existing PIN is never replaced without the current PIN or a recent full sign-in.
    else return [403, { error: 'reauth' }]
    const h = await hashPin(pepper, user.uid, pin)
    await db.runTransaction(async tx => {
      const u = await tx.get(unlocksRef(user.uid))
      // A new PIN starts clean: previous attempts and blocks are forgotten, other devices must re-unlock.
      tx.set(pinRef(user.uid), { ...h, v: 1, fails: {}, blocked: {}, createdAt: existing.exists ? existing.get('createdAt') ?? FieldValue.serverTimestamp() : FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(), lastChange: mode })
      unlockIn(tx, user.uid, key, mode === 'create' ? (u.exists ? u.data() : null) : null)
    })
    if (user.pin !== true) {
      const claims = (await auth.getUser(user.uid)).customClaims ?? {}
      await auth.setCustomUserClaims(user.uid, { ...claims, pin: true })
    }
    return [200, { ok: true, mode }]
  }

  async function touch(user) {
    const key = sessionKey(user)
    return db.runTransaction(async tx => {
      const u = await tx.get(unlocksRef(user.uid))
      const until = u.exists ? ms(u.data()?.s?.[key]) : NaN
      if (!(until > now())) return [423, { error: 'locked' }]
      unlockIn(tx, user.uid, key, u.data())
      return [200, { ok: true }]
    })
  }

  async function lock(user) {
    const key = sessionKey(user)
    await db.runTransaction(async tx => {
      const u = await tx.get(unlocksRef(user.uid))
      if (!u.exists || !u.data()?.s?.[key]) return
      const s = { ...u.data().s }; delete s[key]
      tx.set(unlocksRef(user.uid), { s, updatedAt: FieldValue.serverTimestamp() })
    })
    return [200, { ok: true }]
  }

  // Returns [status, body].
  async function handle(req) {
    if (req.method !== 'POST') return [405, { error: 'method' }]
    const action = String(req.path || '').split('/').filter(Boolean).pop()
    const fn = { session, verify, set, touch, lock }[action]
    if (!fn) return [404, { error: 'not-found' }]
    const token = String(req.headers?.authorization || '').match(/^Bearer (.+)$/)?.[1]
    if (!token) return [401, { error: 'auth' }]
    let user
    // checkRevoked: a disabled account or a revoked session must sign in again.
    try { user = await auth.verifyIdToken(token, true) } catch { return [401, { error: 'auth' }] }
    if (!sessionKey(user)) return [401, { error: 'auth' }]
    return fn(user, typeof req.body === 'object' && req.body ? req.body : {})
  }
  return { handle }
}
