// Offline test of the e-mail OTP server logic (functions/otp.js): in-memory Firestore, fake mailer.
// No network, no real e-mail, no real data.  Run: node tests/otp/handler.mjs
import { makeOtpHandler, hashCode, emailHtml, CODE_TTL, MAX_ATTEMPTS, MAX_SENDS_PER_HOUR } from '../../functions/otp.js'

const store = new Map()
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v) })
const ref = path => ({
  path,
  get: async () => snap(path, store.get(path)),
  set: async (d, o) => { store.set(path, o?.merge ? { ...(store.get(path) ?? {}), ...clone(d) } : clone(d)) },
})
const db = {
  doc: ref,
  runTransaction: async fn => {
    const writes = []
    const out = await fn({ get: async r => snap(r.path, store.get(r.path)), set: (r, d) => writes.push(() => r.set(d)) })
    for (const w of writes) await w()
    return out
  },
}

let clock = 1_800_000_000_000
const now = () => clock
const mails = []
let mailFails = false
const mailer = async m => { if (mailFails) throw new Error('down'); mails.push(m) }
const verified = new Set()
const users = {
  'tok-a': { uid: 'A', email: 'a@example.com', email_verified: false },
  'tok-b': { uid: 'B', email: 'b@example.com', email_verified: false },
  'tok-ok': { uid: 'C', email: 'c@example.com', email_verified: true },
}
let nextCode = '123456'
const handler = makeOtpHandler({
  db, now, mailer, makeCode: () => nextCode, log: { error() {}, info() {} },
  verifyIdToken: async t => { if (!users[t]) throw new Error('bad'); return { ...users[t], email_verified: users[t].email_verified || verified.has(users[t].uid) } },
  setVerified: async uid => { verified.add(uid) },
})
store.set('users/A', { fullName: 'Alexis <b>Test</b>' })

async function call(action, token, body = {}, method = 'POST') {
  let status = 0, json = null
  const res = { status(c) { status = c; return res }, set() { return res }, json(b) { json = b; return res } }
  await handler({ method, path: `/api/otp/${action}`, body, get: h => (h === 'authorization' && token ? `Bearer ${token}` : '') }, res)
  return { status, json }
}

let pass = 0, fail = 0
const check = (name, ok) => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`) }

check('sans connexion -> 401', (await call('send', null)).status === 401)
check('jeton invalide -> 401', (await call('send', 'nope')).status === 401)
check('GET refusé -> 405', (await call('send', 'tok-a', {}, 'GET')).status === 405)
check('action inconnue -> 404', (await call('hack', 'tok-a')).status === 404)

let r = await call('send', 'tok-a')
check('envoi du code -> 200', r.status === 200 && r.json.sent === true && mails.length === 1)
check('e-mail au bon destinataire avec le code', mails[0].to === 'a@example.com' && mails[0].subject.includes('123456') && mails[0].text.includes('123456'))
check('nom échappé dans le HTML', mails[0].html.includes('Alexis &lt;b&gt;Test&lt;/b&gt;') && !mails[0].html.includes('<b>Test'))
const saved = store.get('emailOtp/A')
check('code jamais stocké en clair', saved.hash === hashCode('A', '123456') && !JSON.stringify(saved).includes('123456'))
check('réponse sans le code', !JSON.stringify(r.json).includes('123456'))

r = await call('send', 'tok-a')
check('renvoi trop rapide -> 429 wait', r.status === 429 && r.json.error === 'wait' && mails.length === 1)

check('format invalide -> 400', (await call('verify', 'tok-a', { code: '12ab56' })).status === 400)
r = await call('verify', 'tok-a', { code: '000000' })
check('mauvais code -> wrong, essais restants', r.status === 400 && r.json.error === 'wrong' && r.json.left === MAX_ATTEMPTS - 1)
check('code de A refusé pour B', (await call('verify', 'tok-b', { code: '123456' })).json.error === 'no-code')
check('pas encore vérifié', !verified.has('A'))

r = await call('verify', 'tok-a', { code: '123 456' })
check('bon code (avec espace) -> vérifié', r.status === 200 && r.json.verified === true && verified.has('A'))
check('code usé ne resert pas', store.get('emailOtp/A').hash === '')
check('compte vérifié : send ne renvoie pas', (await call('send', 'tok-a')).json.verified === true && mails.length === 1)
check('compte déjà vérifié -> pas d’e-mail', (await call('send', 'tok-ok')).json.verified === true && mails.length === 1)

// Expiration
nextCode = '654321'
await call('send', 'tok-b')
clock += CODE_TTL + 1
check('code expiré -> refusé', (await call('verify', 'tok-b', { code: '654321' })).json.error === 'expired' && !verified.has('B'))

// Brute force: 5 wrong codes burn the code, even the right one is then refused
clock += 61_000; nextCode = '111222'
await call('send', 'tok-b')
for (let i = 0; i < MAX_ATTEMPTS; i++) await call('verify', 'tok-b', { code: String(900000 + i) })
r = await call('verify', 'tok-b', { code: '111222' })
check('5 erreurs -> bloqué même avec le bon code', r.status === 429 && r.json.error === 'locked' && !verified.has('B'))

// Hourly cap
for (let i = 0; i < 10; i++) { clock += 61_000; await call('send', 'tok-b') }
const sentB = mails.filter(m => m.to === 'b@example.com').length
check(`au plus ${MAX_SENDS_PER_HOUR} e-mails par heure`, sentB === MAX_SENDS_PER_HOUR)
r = await call('send', 'tok-b')
check('limite horaire -> 429 too-many', r.status === 429)
clock += 3600_000; nextCode = '333444'
r = await call('send', 'tok-b')
check('après 1 h -> renvoi possible', r.status === 200)
check('nouveau code fonctionne', (await call('verify', 'tok-b', { code: '333444' })).json.verified === true && verified.has('B'))

// Mail failure: no 'sent', and the user can retry at once
users['tok-d'] = { uid: 'D', email: 'd@example.com', email_verified: false }
mailFails = true
r = await call('send', 'tok-d')
check('échec Resend -> 502', r.status === 502 && r.json.error === 'mail')
mailFails = false
check('réessai immédiat possible après échec', (await call('send', 'tok-d')).status === 200)

const tpl = emailHtml('X', '012345')
check('code en un seul élément, zéro initial conservé', />012345</.test(tpl))
check('code sur une ligne (nowrap)', /white-space:nowrap">012345</.test(tpl))
check('aucun emoji', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{231B}\u{23F3}]/u.test(tpl))
check('en-tête en aplat, sans dégradé', !tpl.includes('gradient') && tpl.includes('bgcolor="#0066ff"'))
check('liens WhatsApp', tpl.includes('https://wa.me/50939431714') && tpl.includes('https://wa.me/50943722419'))
check('texte de confidentialité', tpl.includes('Gardez ce code confidentiel'))

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
