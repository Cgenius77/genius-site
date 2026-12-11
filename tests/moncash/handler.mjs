// Offline test of the MonCash server logic (functions/moncash.js): in-memory Firestore and a fake
// MonCash API. No network, no real money, no real data.  Run: node tests/moncash/handler.mjs
import { makeHandler, moncashClient, HOSTS } from '../../functions/moncash.js'

// ---------- in-memory Firestore (only what the handler uses) ----------
const store = new Map()
const TS = { __ts: true }
const FieldValue = { serverTimestamp: () => TS }
const clone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const snap = (path, v) => ({ id: path.split('/').pop(), exists: v !== undefined, data: () => clone(v) })
function ref(path) {
  return {
    path,
    get: async () => snap(path, store.get(path)),
    set: async (d, o) => { store.set(path, o?.merge ? { ...(store.get(path) ?? {}), ...clone(d) } : clone(d)) },
    update: async d => { if (!store.has(path)) throw new Error('not-found'); store.set(path, { ...store.get(path), ...clone(d) }) },
    create: async d => { if (store.has(path)) throw new Error('already-exists'); store.set(path, clone(d)) },
  }
}
const db = {
  doc: ref,
  collection: name => {
    const filters = []
    const q = {
      where: (f, op, v) => { filters.push([f, v]); return q },
      get: async () => ({ docs: [...store.entries()].filter(([p, d]) => p.startsWith(name + '/') && p.split('/').length === 2 && filters.every(([f, v]) => d[f] === v)).map(([p, d]) => snap(p, d)) }),
    }
    return q
  },
  runTransaction: async fn => {
    const writes = []
    const tx = {
      get: async r => { if (writes.length) throw new Error('read-after-write'); return snap(r.path, store.get(r.path)) },
      set: (r, d, o) => writes.push(() => r.set(d, o)),
      update: (r, d) => writes.push(() => r.update(d)),
      create: (r, d) => writes.push(() => { if (store.has(r.path)) throw new Error('already-exists') ; store.set(r.path, clone(d)) }),
    }
    const out = await fn(tx)
    const backup = new Map(store)
    try { for (const w of writes) await w() } catch (e) { store.clear(); backup.forEach((v, k) => store.set(k, v)); throw e }
    return out
  },
}

// ---------- fake MonCash API ----------
const H = HOSTS.sandbox.api
const paid = new Map() // orderId -> { transaction_id, cost, message }
const calls = []
let tokenCalls = 0
async function fakeFetch(url, init) {
  calls.push(url)
  const json = (status, body) => ({ ok: status < 400, status, json: async () => body })
  if (url === `${H}/oauth/token`) {
    tokenCalls++
    const ok = init.headers.Authorization === 'Basic ' + Buffer.from('test-id:test-secret').toString('base64') && init.body === 'scope=read,write&grant_type=client_credentials'
    return ok ? json(200, { access_token: 'tok', expires_in: 59 }) : json(401, {})
  }
  if (init.headers.Authorization !== 'Bearer tok') return json(401, {})
  const body = JSON.parse(init.body)
  if (url === `${H}/v1/CreatePayment`) return json(202, { payment_token: { token: 'pt-' + body.orderId } })
  const find = body.transactionId ? [...paid.entries()].find(([, p]) => p.transaction_id === body.transactionId) : paid.has(body.orderId) ? [body.orderId, paid.get(body.orderId)] : null
  if (url === `${H}/v1/RetrieveTransactionPayment` || url === `${H}/v1/RetrieveOrderPayment`) {
    if (!find) return json(404, { message: 'not found' })
    const [orderId, p] = find
    return json(200, { payment: { reference: orderId, transaction_id: p.transaction_id, cost: p.cost, message: p.message, payer: '50937000000' } })
  }
  return json(404, {})
}

const client = moncashClient({ mode: 'sandbox', clientId: 'test-id', secret: 'test-secret', fetchImpl: fakeFetch })
const users = { 'tok-alice': { uid: 'alice', email: 'a@example.com', email_verified: true }, 'tok-bob': { uid: 'bob', email: 'b@example.com', email_verified: true },
  // New account (created after the e-mail code went live) that has not confirmed its e-mail, and an older one.
  'tok-new': { uid: 'newbie', email: 'n@example.com', email_verified: false }, 'tok-old': { uid: 'oldie', email: 'o@example.com', email_verified: false } }
const handler = makeHandler({ db, FieldValue, client, mode: 'sandbox', verifyIdToken: async t => { if (!users[t]) throw new Error('bad'); return users[t] }, log: { info() {}, error() {} } })

async function call(path, { method = 'POST', token, body = {}, query = {} } = {}) {
  const req = { path, method, body, query, get: h => (h.toLowerCase() === 'authorization' && token ? `Bearer ${token}` : '') }
  const res = { code: 0, body: null, status(c) { this.code = c; return this }, set() { return this }, json(b) { this.body = b; return this } }
  await handler(req, res)
  return res
}

const results = []
const t = (label, ok) => { results.push([label, ok]); console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`) }
const wallet = uid => store.get(`wallets/${uid}`) ?? {}

store.set('users/alice', { fullName: 'Alice Test' })
store.set('wallets/alice', { htg: 100, usd: 5 })

let r = await call('/api/moncash/create', { body: { amount: 500 } })
t('Sans connexion : refusé (401)', r.code === 401)
store.set('settings/moncash', { enabled: true, min: 50, max: 10000 })
store.set('users/newbie', { fullName: 'New', createdAt: { _seconds: Date.parse('2026-12-12T10:00:00Z') / 1000 } })
store.set('users/oldie', { fullName: 'Old', createdAt: { _seconds: Date.parse('2026-11-01T10:00:00Z') / 1000 } })
r = await call('/api/moncash/create', { token: 'tok-new', body: { amount: 500 } })
t('Nouveau compte sans e-mail vérifié : refusé (403)', r.code === 403 && r.body.error === 'email-not-verified')
t('… et aucun paiement créé pour lui', ![...store.keys()].some(k => k.startsWith('moncashPayments/') && store.get(k).userId === 'newbie'))
r = await call('/api/moncash/create', { token: 'tok-old', body: { amount: 500 } })
t('Ancien compte non vérifié : accepté (non touché)', r.code === 200 && typeof r.body.url === 'string')
for (const k of [...store.keys()]) if (k.startsWith('moncashPayments/') && store.get(k).userId === 'oldie') store.delete(k)
store.delete('settings/moncash')
r = await call('/api/moncash/create', { token: 'tok-alice', body: { amount: 500 } })
t('MonCash désactivé dans l’admin : refusé (403)', r.code === 403)

store.set('settings/moncash', { enabled: true, min: 50, max: 10000 })
for (const amount of [10, 20000, 100.5, '500x', -5]) {
  r = await call('/api/moncash/create', { token: 'tok-alice', body: { amount } })
  t(`Montant invalide ${JSON.stringify(amount)} : refusé (400)`, r.code === 400)
}
r = await call('/api/moncash/create', { method: 'GET', token: 'tok-alice' })
t('GET sur create : refusé (405)', r.code === 405)

r = await call('/api/moncash/create', { token: 'tok-alice', body: { amount: 500 } })
const order = r.body?.orderId
t('Création : URL de paiement MonCash sandbox', r.code === 200 && r.body.url === `${HOSTS.sandbox.gateway}/Payment/Redirect?token=pt-${order}`)
t('Création : paiement enregistré « created », 500 HTG, propriétaire alice', store.get(`moncashPayments/${order}`)?.status === 'created' && store.get(`moncashPayments/${order}`)?.amount === 500 && store.get(`moncashPayments/${order}`)?.userId === 'alice')
t('Création : aucun crédit avant paiement', wallet('alice').htg === 100)

r = await call('/api/moncash/verify', { token: 'tok-alice', body: { orderId: order } })
t('Vérif. avant paiement : « pending », rien crédité', r.body?.status === 'pending' && wallet('alice').htg === 100)

paid.set(order, { transaction_id: '1000001', cost: 500, message: 'failed' })
r = await call('/api/moncash/verify', { token: 'tok-alice', body: { transactionId: '1000001' } })
t('Paiement échoué côté MonCash : rien crédité', r.body?.status === 'pending' && wallet('alice').htg === 100)

paid.set(order, { transaction_id: '1000001', cost: 500, message: 'successful' })
r = await call('/api/moncash/verify', { token: 'tok-bob', body: { transactionId: '1000001' } })
t('Bob vérifie le paiement d’Alice : 404 pour lui…', r.code === 404)
t('… mais Alice est créditée (et pas Bob)', wallet('alice').htg === 600 && wallet('alice').usd === 5 && !store.has('wallets/bob'))
r = await call('/api/moncash/verify', { token: 'tok-alice', body: { transactionId: '1000001' } })
t('Alice revient sur la page de retour : « paid », pas de double crédit', r.body?.status === 'paid' && r.body.amount === 500 && wallet('alice').htg === 600)
r = await call('/api/moncash/alert', { method: 'POST', body: { transactionId: '1000001' } })
t('Alerte MonCash du même paiement : 200, pas de double crédit', r.code === 200 && wallet('alice').htg === 600)
const dep = store.get(`deposits/${order}`)
t('Historique : dépôt « approved » MonCash (automatique) créé', dep?.status === 'approved' && dep.amount === 500 && dep.reference === '1000001' && dep.userId === 'alice' && dep.methodName === 'MonCash (automatique)')
t('Paiement marqué « paid »', store.get(`moncashPayments/${order}`)?.status === 'paid')

// Paid through the alert only (customer closed the page).
r = await call('/api/moncash/create', { token: 'tok-alice', body: { amount: 1000 } })
const order2 = r.body.orderId
paid.set(order2, { transaction_id: '1000002', cost: 1000, message: 'successful' })
r = await call('/api/moncash/alert', { method: 'GET', query: { transactionId: '1000002' } })
t('Alerte seule (client parti) : crédité 1000', r.code === 200 && wallet('alice').htg === 1600)
r = await call('/api/moncash/alert', { method: 'POST', body: { orderId: order2 } })
t('Alerte répétée par orderId : pas de double crédit', wallet('alice').htg === 1600)

// Amount mismatch.
r = await call('/api/moncash/create', { token: 'tok-alice', body: { amount: 2000 } })
const order3 = r.body.orderId
paid.set(order3, { transaction_id: '1000003', cost: 20, message: 'successful' })
r = await call('/api/moncash/verify', { token: 'tok-alice', body: { transactionId: '1000003' } })
t('Montant payé différent : « mismatch », rien crédité', r.body?.status === 'mismatch' && wallet('alice').htg === 1600 && store.get(`moncashPayments/${order3}`)?.status === 'mismatch')

// Forged alert / unknown payments.
r = await call('/api/moncash/alert', { method: 'POST', body: { transactionId: '9999999', reference: order3, cost: 2000, message: 'successful' } })
t('Fausse alerte (inconnue de MonCash) : rien crédité', r.code === 200 && wallet('alice').htg === 1600)
paid.set('mc' + 'f'.repeat(20), { transaction_id: '1000004', cost: 5000, message: 'successful' })
r = await call('/api/moncash/verify', { token: 'tok-alice', body: { transactionId: '1000004' } })
t('Paiement MonCash d’une commande jamais créée ici : rien crédité', r.body?.status === 'unknown' && wallet('alice').htg === 1600)
r = await call('/api/moncash/verify', { token: 'tok-bob', body: { orderId: order2 } })
t('Bob interroge la commande d’Alice par orderId : 404', r.code === 404)
r = await call('/api/moncash/verify', { token: 'tok-alice', body: { transactionId: '../../x' } })
t('ID de transaction malformé : 400', r.code === 400)

// Anti-abuse: unfinished payments.
store.set('wallets/bob', { htg: 0, usd: 0 })
for (let i = 0; i < 5; i++) await call('/api/moncash/create', { token: 'tok-bob', body: { amount: 100 } })
r = await call('/api/moncash/create', { token: 'tok-bob', body: { amount: 100 } })
t('6e paiement non terminé en 15 min : refusé (429)', r.code === 429)

t('Jeton MonCash réutilisé (pas un appel oauth par requête)', tokenCalls === 1)
t('Seulement des appels vers le sandbox MonCash', calls.every(u => u.startsWith('https://sandbox.moncashbutton.digicelgroup.com/')))

const failed = results.filter(([, ok]) => !ok).length
console.log(`\n${results.length - failed}/${results.length} OK`)
process.exit(failed ? 1 : 0)
