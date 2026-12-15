// Admin: delete a customer account (/api/users/delete, admin site only). Server side only, because the
// sign-in account (Firebase Auth) can only be removed with the Admin SDK.
//
// Refused while the customer still has money or a request in progress (balance, pending deposit, pending
// withdrawal, order not finished): the admin settles it first. Admin accounts are never deleted here.
// Deleted: the sign-in account and the personal documents (profile, balance at 0, PIN, sessions, codes…).
// KEPT: orders, deposits, withdrawals, enrollments and certificates (financial and academic history).
// Every deletion is written to adminLogs (never erased).
const PERSONAL = ['users', 'wallets', 'pins', 'pinUnlocks', 'emailOtp', 'userSessions', 'notificationPrefs']
const UID_RE = /^[A-Za-z0-9]{10,128}$/
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function makeUsersHandler({ db, auth, FieldValue }) {
  async function caller(req) {
    const token = String(req.headers?.authorization || '').match(/^Bearer (.+)$/)?.[1]
    if (!token) return null
    try { return await auth.verifyIdToken(token, true) } catch { return null }
  }
  const isAdmin = async uid => (await db.doc(`admins/${uid}`).get()).exists
  // What still links the customer to money or work in progress.
  async function blockers(uid) {
    const found = []
    const wallet = await db.doc(`wallets/${uid}`).get()
    const htg = Number(wallet.exists ? wallet.data().htg ?? 0 : 0), usd = Number(wallet.exists ? wallet.data().usd ?? 0 : 0)
    if (htg > 0 || usd > 0) found.push('balance')
    const mine = async c => (await db.collection(c).where('userId', '==', uid).get()).docs.map(d => d.data())
    const [deposits, withdrawals, orders] = await Promise.all([mine('deposits'), mine('withdrawals'), mine('orders')])
    if (deposits.some(d => d.status === 'pending')) found.push('deposit')
    if (withdrawals.some(w => w.status === 'pending')) found.push('withdrawal')
    if (orders.some(o => o.status === 'pending' || (o.status === 'paid' && ['pending', 'issue'].includes(o.fulfillment)))) found.push('order')
    return { found, htg, usd }
  }

  async function remove(admin, body) {
    const uid = typeof body.uid === 'string' && UID_RE.test(body.uid) ? body.uid : ''
    if (!uid) return [400, { error: 'uid' }]
    if (uid === admin.uid) return [400, { error: 'self' }]
    if (await isAdmin(uid)) return [403, { error: 'target-admin' }]
    const profileSnap = await db.doc(`users/${uid}`).get()
    const profile = profileSnap.exists ? profileSnap.data() : null
    let account = null
    try { account = await auth.getUser(uid) } catch (e) { if (e?.code !== 'auth/user-not-found') throw e }
    if (!profile && !account) return [404, { error: 'not-found' }]
    // The admin types the customer's e-mail: no deletion by a wrong click.
    const email = text(profile?.email, 200) || text(account?.email, 200)
    if (!email || text(body.confirmEmail, 200).toLowerCase() !== email.toLowerCase()) return [400, { error: 'confirm' }]
    const { found } = await blockers(uid)
    if (found.length) return [409, { error: 'blocked', blockers: found }]

    if (account) await auth.deleteUser(uid) // first: the person can no longer sign in, even if the rest fails
    const batch = db.batch()
    for (const c of PERSONAL) batch.delete(db.doc(`${c}/${uid}`))
    const code = text(profile?.referralCode, 40)
    if (code) {
      const ref = await db.doc(`referralCodes/${code}`).get()
      if (ref.exists && ref.data().uid === uid) batch.delete(db.doc(`referralCodes/${code}`))
    }
    batch.set(db.collection('adminLogs').doc(), {
      collection: 'users', docId: uid, action: 'delete', fields: ['account', ...PERSONAL],
      before: { fullName: text(profile?.fullName, 100), email, phone: text(profile?.phone, 40), role: text(profile?.role, 20) || 'client', createdAt: profile?.createdAt ?? null },
      after: null, actorType: 'user', actorId: admin.uid, actorRole: 'admin', actorEmail: text(admin.email, 200), userId: uid, at: FieldValue.serverTimestamp(),
    })
    await batch.commit()
    return [200, { ok: true }]
  }

  // Returns [status, body].
  async function handle(req) {
    if (req.method !== 'POST') return [405, { error: 'method' }]
    const action = String(req.path || '').split('/').filter(Boolean).pop()
    if (action !== 'delete') return [404, { error: 'not-found' }]
    const admin = await caller(req)
    if (!admin) return [401, { error: 'auth' }]
    if (!(await isAdmin(admin.uid))) return [403, { error: 'not-admin' }]
    return remove(admin, typeof req.body === 'object' && req.body ? req.body : {})
  }
  return { handle }
}
