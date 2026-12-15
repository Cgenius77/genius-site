// Admin deletion of a customer account (functions/users.js), on an in-memory database. No real account.
//   node tests/users/handler.mjs
import { makeUsersHandler } from '../../functions/users.js'

let pass = 0, fail = 0
const eq = (name, got, want) => { if (JSON.stringify(got) === JSON.stringify(want)) pass++; else { fail++; console.log('FAIL', name, 'got', JSON.stringify(got), 'want', JSON.stringify(want)) } }
const store = new Map(), accounts = new Map()
let auto = 0
const snap = (path) => ({ exists: store.has(path), data: () => structuredClone(store.get(path)) })
const db = {
  doc: path => ({ path, get: async () => snap(path) }),
  collection: c => ({
    doc: () => ({ path: `${c}/auto${++auto}` }),
    where: (f, _op, v) => ({ get: async () => ({ docs: [...store].filter(([k, d]) => k.startsWith(`${c}/`) && k.split('/').length === 2 && d[f] === v).map(([, d]) => ({ data: () => d })) }) }),
  }),
  batch: () => { const ops = []; return { delete: r => ops.push(() => store.delete(r.path)), set: (r, d) => ops.push(() => store.set(r.path, d)), commit: async () => ops.forEach(o => o()) } },
}
const tokens = { boss: { uid: 'bossAdmin0001', email: 'admin@example.com' }, alice: { uid: 'aliceClient01', email: 'a@example.com' } }
const auth = {
  verifyIdToken: async (t, revoked) => { if (!revoked) throw new Error('must check revocation'); if (!tokens[t]) throw new Error('bad'); return tokens[t] },
  getUser: async uid => { if (!accounts.has(uid)) throw Object.assign(new Error('nf'), { code: 'auth/user-not-found' }); return accounts.get(uid) },
  deleteUser: async uid => { accounts.delete(uid) },
}
const { handle } = makeUsersHandler({ db, auth, FieldValue: { serverTimestamp: () => 'TS' } })
const del = (token, body, method = 'POST', path = '/api/users/delete') => handle({ method, path, headers: token ? { authorization: `Bearer ${token}` } : {}, body })

const B = 'bobCustomer01', C = 'carolClient01', A = 'otherAdmin001'
store.set('admins/bossAdmin0001', { role: 'admin' }); store.set(`admins/${A}`, { role: 'admin' }); store.set(`users/${A}`, { email: 'o@example.com' })
store.set(`users/${B}`, { fullName: 'Bob Test', email: 'Bob@Example.com', phone: '+509', role: 'agent', referralCode: 'BOB1' })
store.set(`wallets/${B}`, { htg: 250, usd: 0 }); store.set(`pins/${B}`, { hash: 'x' }); store.set(`pinUnlocks/${B}`, {}); store.set(`emailOtp/${B}`, {}); store.set(`userSessions/${B}`, {}); store.set(`notificationPrefs/${B}`, {})
store.set('referralCodes/BOB1', { uid: B })
store.set('orders/o1', { userId: B, status: 'paid', fulfillment: 'done', amount: 3000 }); store.set('deposits/d1', { userId: B, status: 'approved' }); store.set('withdrawals/w1', { userId: B, status: 'pending' })
store.set(`users/${C}`, { fullName: 'Carol', email: 'c@example.com' })
accounts.set(B, { email: 'bob@example.com' }); accounts.set(C, { email: 'c@example.com' }); accounts.set(A, { email: 'o@example.com' })

eq('GET refusé', (await del('boss', { uid: B }, 'GET'))[0], 405)
eq('autre action', (await del('boss', { uid: B }, 'POST', '/api/users/wipe'))[0], 404)
eq('sans connexion', (await del(null, { uid: B }))[0], 401)
eq('un client ne peut pas supprimer', (await del('alice', { uid: B, confirmEmail: 'bob@example.com' }))[0], 403)
eq('identifiant invalide', (await del('boss', { uid: '../users' }))[0], 400)
eq('se supprimer soi-même', (await del('boss', { uid: 'bossAdmin0001', confirmEmail: 'admin@example.com' }))[1].error, 'self')
eq('un administrateur jamais supprimé', (await del('boss', { uid: A, confirmEmail: 'o@example.com' }))[0], 403)
eq('compte inexistant', (await del('boss', { uid: 'ghostAccount1', confirmEmail: 'x@y.z' }))[0], 404)
eq('e-mail de confirmation faux', (await del('boss', { uid: B, confirmEmail: 'bob@exemple.com' }))[1].error, 'confirm')
let r = await del('boss', { uid: B, confirmEmail: 'bob@example.com' })
eq('solde + retrait en cours : refusé', [r[0], r[1].blockers], [409, ['balance', 'withdrawal']])
eq('rien n’a été supprimé', [accounts.has(B), store.has(`users/${B}`), store.get(`wallets/${B}`).htg], [true, true, 250])
store.set(`wallets/${B}`, { htg: 0, usd: 0 }); store.set('withdrawals/w1', { userId: B, status: 'paid' }); store.set('orders/o2', { userId: B, status: 'paid', fulfillment: 'issue' })
eq('recharge « à régler » : refusé', (await del('boss', { uid: B, confirmEmail: 'bob@example.com' }))[1].blockers, ['order'])
store.set('orders/o2', { userId: B, status: 'rejected' }); store.set('deposits/d2', { userId: B, status: 'pending' })
eq('dépôt en attente : refusé', (await del('boss', { uid: B, confirmEmail: 'bob@example.com' }))[1].blockers, ['deposit'])
store.set('deposits/d2', { userId: B, status: 'rejected' })
r = await del('boss', { uid: B, confirmEmail: 'BOB@example.com ' })
eq('supprimé (e-mail sans tenir compte des majuscules)', r, [200, { ok: true }])
eq('compte de connexion supprimé', accounts.has(B), false)
eq('documents personnels supprimés', ['users', 'wallets', 'pins', 'pinUnlocks', 'emailOtp', 'userSessions', 'notificationPrefs'].filter(c => store.has(`${c}/${B}`)), [])
eq('code de parrainage retiré', store.has('referralCodes/BOB1'), false)
eq('historique gardé (commandes, dépôts, retraits)', ['orders/o1', 'orders/o2', 'deposits/d1', 'deposits/d2', 'withdrawals/w1'].every(k => store.has(k)), true)
const log = [...store].find(([k, d]) => k.startsWith('adminLogs/') && d.docId === B)?.[1]
eq('journal admin', [log?.collection, log?.action, log?.before?.email, log?.actorId, log?.after], ['users', 'delete', 'Bob@Example.com', 'bossAdmin0001', null])
eq('autres comptes intacts', [accounts.has(C), store.has(`users/${C}`), accounts.has(A)], [true, true, true])
eq('déjà supprimé', (await del('boss', { uid: B, confirmEmail: 'bob@example.com' }))[0], 404)
accounts.delete(C)
eq('profil sans compte de connexion : supprimé quand même', (await del('boss', { uid: C, confirmEmail: 'c@example.com' }))[0], 200)
console.log(`${pass}/${pass + fail} OK`)
process.exit(fail ? 1 : 0)
