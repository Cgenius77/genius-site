// Offline test of the security PIN server (functions/pin.js): in-memory Firestore, fake tokens and clock.
// No network, no real account.  Run: node tests/pin/handler.mjs
import { MAX_FAILS, UNLOCK_MS, makePinHandler, pinLocked } from '../../functions/pin.js'

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra) } }
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)

const store = new Map()
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v), get: f => clone(v)?.[f] })
const ref = path => ({ path, get: async () => snap(path, store.get(path)), update: async d => store.set(path, { ...store.get(path), ...clone(d) }) })
const db = {
  doc: ref,
  runTransaction: async fn => {
    const writes = []
    const tx = { get: async r => snap(r.path, store.get(r.path)), set: (r, d) => writes.push(() => store.set(r.path, clone(d))), update: (r, d) => writes.push(() => store.set(r.path, { ...store.get(r.path), ...clone(d) })) }
    const out = await fn(tx)
    writes.forEach(w => w())
    return out
  },
}
let clock = Date.parse('2026-12-20T12:00:00Z')
const sec = ms => Math.floor(ms / 1000)
const claims = {}
// Tokens: auth_time = moment of the full sign-in on that device.
const tokens = {}
const token = (name, uid, { verified = true, signedInAgoMs = 60 * 60_000, pin } = {}) => {
  const authTime = sec(clock - signedInAgoMs) // fixed for the life of the session, like a real token
  tokens[name] = () => ({ uid, email_verified: verified, auth_time: authTime, ...(pin ?? claims[uid] ?? {}) })
  return name
}
const auth = {
  verifyIdToken: async (t, checkRevoked) => { if (!tokens[t] || checkRevoked !== true) throw new Error('bad'); return tokens[t]() },
  getUser: async uid => ({ customClaims: claims[uid] ?? null }),
  setCustomUserClaims: async (uid, c) => { claims[uid] = c },
}
const FieldValue = { serverTimestamp: () => 'TS' }
const Timestamp = { fromMillis: ms => ms }
const { handle } = makePinHandler({ db, auth, FieldValue, Timestamp, pepper: 'test-pepper', now: () => clock })
const call = async (action, tok, body = {}, method = 'POST') => handle({ method, path: `/api/pin/${action}`, headers: tok ? { authorization: `Bearer ${tok}` } : {}, body })

store.set('users/alice', { fullName: 'Alice', createdAt: { _seconds: 2_000_000_000 } })
store.set('users/newbie', { fullName: 'New', createdAt: { _seconds: 2_000_000_000 } })
store.set('admins/boss', { role: 'admin' })

eq('sans jeton : 401', (await call('session', null))[0], 401)
eq('GET refusé', (await call('session', token('a1', 'alice'), {}, 'GET'))[0], 405)
eq('action inconnue', (await call('hack', 'a1'))[0], 404)
eq('sans PIN : session libre', (await call('session', 'a1'))[1], { hasPin: false, unlocked: true, blocked: false })
eq('e-mail non vérifié (nouveau compte) : création refusée', (await call('set', token('n1', 'newbie', { verified: false }), { pin: '1234' }))[1].error, 'email-not-verified')
eq('format refusé (3 chiffres)', (await call('set', 'a1', { pin: '123' }))[0], 400)
eq('format refusé (lettres)', (await call('set', 'a1', { pin: '12a4' }))[0], 400)
let r = await call('set', 'a1', { pin: '2580' })
eq('création du PIN', [r[0], r[1].mode], [200, 'create'])
eq('marque PIN sur le compte (claim)', claims.alice, { pin: true })
const rec = store.get('pins/alice')
ok('PIN jamais en clair', !JSON.stringify(rec).includes('2580') && rec.hash.length > 30 && rec.salt.length > 10)
eq('session courante déverrouillée après création', (await call('session', 'a1'))[1].unlocked, true)
eq('PIN existant : pas d’écrasement sans PIN actuel ni connexion récente', (await call('set', 'a1', { pin: '1111' }))[1].error, 'reauth')
ok('hash inchangé', store.get('pins/alice').hash === rec.hash)

// Another device, session opened an hour ago (not fresh): locked.
token('a2', 'alice')
store.delete('pinUnlocks/alice')
eq('réouverture : verrouillé', (await call('session', 'a2'))[1], { hasPin: true, unlocked: false, blocked: false })
ok('pinLocked (fonctions argent) = verrouillé', await pinLocked(db, tokens.a2(), clock))
eq('mauvais PIN 1', (await call('verify', 'a2', { pin: '0000' }))[1], { error: 'wrong', left: 4 })
r = await call('verify', 'a2', { pin: '2580' })
eq('bon PIN : déverrouillé', r[1], { unlocked: true })
ok('pinLocked = libre après PIN', !(await pinLocked(db, tokens.a2(), clock)))
eq('compteur remis à zéro après succès', store.get('pins/alice').fails, {})
// Inactivity
clock += UNLOCK_MS + 1000
eq('après 5 min sans activité : verrouillé', (await call('session', 'a2'))[1].unlocked, false)
eq('touch refusé une fois expiré', (await call('touch', 'a2'))[0], 423)
await call('verify', 'a2', { pin: '2580' })
clock += 4 * 60_000
eq('activité : touch prolonge', (await call('touch', 'a2'))[0], 200)
clock += 4 * 60_000
eq('toujours déverrouillé grâce à l’activité', (await call('session', 'a2'))[1].unlocked, true)
await call('lock', 'a2')
eq('verrouillage volontaire / déconnexion', (await call('session', 'a2'))[1].unlocked, false)

// 5 wrong PINs -> quick unlock blocked for this session
for (let i = 1; i < MAX_FAILS; i++) r = await call('verify', 'a2', { pin: '9999' })
eq('4e erreur : 1 essai restant', r[1], { error: 'wrong', left: 1 })
r = await call('verify', 'a2', { pin: '9999' })
eq('5e erreur : bloqué', [r[0], r[1].error], [423, 'blocked'])
eq('même le bon PIN est refusé ensuite', (await call('verify', 'a2', { pin: '2580' }))[0], 423)
eq('session signalée bloquée', (await call('session', 'a2'))[1].blocked, true)
// A NEW full sign-in (password / Google) on this device: new auth_time, fresh -> unlocked
token('a3', 'alice', { signedInAgoMs: 30_000 })
eq('nouvelle connexion complète : déverrouillé sans PIN', (await call('session', 'a3'))[1], { hasPin: true, unlocked: true, blocked: false })
ok('autre appareil non déverrouillé pour autant', await pinLocked(db, tokens.a2(), clock))

// PIN oublié: new PIN allowed after a recent full sign-in (a3)
r = await call('set', 'a3', { pin: '4321' })
eq('PIN oublié : nouveau PIN après connexion complète', [r[0], r[1].mode], [200, 'reset'])
eq('ancien PIN invalidé', (await call('verify', token('a4', 'alice'), { pin: '2580' }))[1].error, 'wrong')
eq('nouveau PIN accepté', (await call('verify', 'a4', { pin: '4321' }))[1], { unlocked: true })
eq('blocages oubliés avec le nouveau PIN', store.get('pins/alice').blocked, {})

// Modifier mon PIN (old session, with the current PIN)
eq('modifier : PIN actuel faux', (await call('set', 'a4', { pin: '1357', current: '0000' }))[1], { error: 'wrong', left: 4 })
r = await call('set', 'a4', { pin: '1357', current: '4321' })
eq('modifier : PIN actuel correct', [r[0], r[1].mode], [200, 'change'])
eq('nouveau PIN après modification', (await call('verify', 'a4', { pin: '1357' }))[1], { unlocked: true })
const s1 = store.get('pins/alice').salt
await call('set', 'a3', { pin: '1357' })
ok('sel différent à chaque enregistrement', store.get('pins/alice').salt !== s1)

// Admins and accounts without PIN are not affected
ok('compte sans PIN : jamais verrouillé', !(await pinLocked(db, { uid: 'newbie', auth_time: 1 }, clock)))
ok('admin avec marque PIN : jamais verrouillé', !(await pinLocked(db, { uid: 'boss', pin: true, auth_time: 1 }, clock)))
eq('jeton sans auth_time refusé', (await (async () => { tokens.bad = () => ({ uid: 'alice' }); return call('session', 'bad') })())[0], 401)

console.log(`${pass}/${pass + fail} OK`)
process.exit(fail ? 1 : 0)
