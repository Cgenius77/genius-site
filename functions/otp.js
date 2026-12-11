// E-mail verification with a 6-digit code (OTP), sent through Resend.
// Reached through Firebase Hosting: https://geniusagency.net/api/otp/{send|verify}
// The code is never stored in clear: only a salted SHA-256 hash, in emailOtp/{uid}
// (server-only collection, closed to every client by firestore.rules).
import { createHash, randomInt, timingSafeEqual } from 'node:crypto'

export const CODE_TTL = 15 * 60_000        // a code works 15 minutes
export const RESEND_WAIT = 60_000          // at least 1 minute between two e-mails
export const MAX_SENDS_PER_HOUR = 5        // at most 5 e-mails per hour per account
export const MAX_ATTEMPTS = 5              // 5 wrong codes -> the code is burnt, a new one is needed
export const FROM = 'Genius Agency HT <verification@geniusagency.net>'

export const hashCode = (uid, code) => createHash('sha256').update(`genius-otp:${uid}:${code}`).digest('hex')
const sameHash = (a, b) => typeof a === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// WhatsApp numbers shown in the e-mail footer.
export const HELP_PHONES = [['+509 3943 1714', 'https://wa.me/50939431714'], ['+509 4372 2419', 'https://wa.me/50943722419']]

export function emailHtml(name, code) {
  const hello = name ? `Bonjour ${escapeHtml(name)},` : 'Bonjour,'
  // One text node, kept as a string (leading zeros preserved), never wrapped.
  const digits = escapeHtml(String(code))
  const phones = HELP_PHONES.map(([label, url]) => `<a href="${url}" style="color:#0066ff;text-decoration:none;font-weight:bold;white-space:nowrap">${label}</a>`).join(' &middot; ')
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>Vérification de l’e-mail</title></head>
<body style="margin:0;padding:0;background-color:#f1f4fa;font-family:Arial,Helvetica,sans-serif;color:#0b1940;-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f1f4fa" style="background-color:#f1f4fa"><tr><td align="center" style="padding:16px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:460px;background-color:#ffffff;border:1px solid #e3e8f2;border-radius:14px;overflow:hidden">
<tr><td align="center" bgcolor="#0066ff" style="background-color:#0066ff;padding:16px 14px">
<div style="font-size:19px;line-height:24px;font-weight:bold;color:#ffffff;white-space:nowrap">Genius Agency HT</div>
<div style="margin-top:4px;font-size:13px;line-height:18px;font-weight:bold;color:#ffffff">Vérification de l’e-mail</div>
<div style="margin-top:2px;font-size:11px;line-height:16px;color:#dce8ff">Code valable 15 minutes</div>
</td></tr>
<tr><td style="padding:20px 18px 6px">
<p style="margin:0 0 6px;font-size:15px;line-height:21px;font-weight:bold;color:#0b1940">${hello}</p>
<p style="margin:0;font-size:14px;line-height:20px;color:#44506a">Utilisez ce code pour vérifier votre adresse e-mail.</p>
</td></tr>
<tr><td style="padding:12px 18px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f8fd" style="background-color:#f6f8fd;border:1px solid #e3e8f2;border-radius:12px"><tr><td align="center" style="padding:12px 8px">
<div style="font-size:11px;line-height:16px;font-weight:bold;letter-spacing:1px;color:#6b7894;text-transform:uppercase">Votre code de vérification</div>
<div style="margin-top:6px;font-size:28px;line-height:34px;font-weight:bold;letter-spacing:5px;color:#0066ff;font-family:'Courier New',Courier,monospace;white-space:nowrap">${digits}</div>
</td></tr></table>
</td></tr>
<tr><td style="padding:0 18px 16px">
<p style="margin:0;padding:8px 10px;border-left:2px solid #c9d6f5;background-color:#f6f8fd;border-radius:6px;font-size:12px;line-height:17px;color:#5a6680">Gardez ce code confidentiel. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.</p>
</td></tr>
<tr><td align="center" style="padding:12px 18px 16px;border-top:1px solid #e3e8f2;font-size:12px;line-height:19px;color:#6b7894">Besoin d’aide ? WhatsApp<br>${phones}<br>© Genius Agency HT · geniusagency.net</td></tr>
</table></td></tr></table></body></html>`
}

export const emailText = (name, code) =>
  `${name ? `Bonjour ${name},` : 'Bonjour,'}\n\nUtilisez ce code pour vérifier votre adresse e-mail : ${code}\nCode valable 15 minutes.\n\nGardez ce code confidentiel. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail.\n\nBesoin d’aide ? WhatsApp : ${HELP_PHONES.map(([l, u]) => `${l} (${u})`).join(' · ')}`

export function resendMailer({ apiKey, fetchImpl = fetch }) {
  return async ({ to, subject, html, text }) => {
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
    })
    if (!r.ok) throw new Error(`resend ${r.status}`)
  }
}

export function makeOtpHandler({ db, verifyIdToken, setVerified, mailer, now = () => Date.now(), makeCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0'), log = console }) {
  const send = (res, code, body) => res.status(code).set('Cache-Control', 'no-store').json(body)

  async function currentUser(req) {
    const m = /^Bearer (.+)$/.exec(req.get('authorization') || '')
    if (!m) return null
    try { return await verifyIdToken(m[1]) } catch { return null }
  }

  async function sendCode(res, user) {
    if (user.email_verified) return send(res, 200, { verified: true })
    if (!user.email) return send(res, 400, { error: 'no-email' })
    const ref = db.doc(`emailOtp/${user.uid}`)
    const t = now()
    const code = makeCode()
    // Rate limits are checked and the new code stored in one transaction (no double send).
    const verdict = await db.runTransaction(async tx => {
      const cur = (await tx.get(ref)).data() || {}
      const sentAt = Number(cur.sentAt) || 0
      if (t - sentAt < RESEND_WAIT) return { error: 'wait', retryIn: Math.ceil((RESEND_WAIT - (t - sentAt)) / 1000) }
      const fresh = t - (Number(cur.windowStart) || 0) > 3600_000
      const count = fresh ? 0 : Number(cur.sendCount) || 0
      if (count >= MAX_SENDS_PER_HOUR) return { error: 'too-many', retryIn: Math.ceil((3600_000 - (t - cur.windowStart)) / 1000) }
      tx.set(ref, { hash: hashCode(user.uid, code), expiresAt: t + CODE_TTL, attempts: 0, sentAt: t, sendCount: count + 1, windowStart: fresh ? t : cur.windowStart, email: String(user.email).slice(0, 200) })
      return { ok: true }
    })
    if (verdict.error) return send(res, 429, verdict)
    try {
      const profile = (await db.doc(`users/${user.uid}`).get()).data() || {}
      const name = String(profile.fullName || user.name || '').slice(0, 100)
      await mailer({ to: user.email, subject: `${code} est votre code de vérification Genius Agency HT`, html: emailHtml(name, code), text: emailText(name, code) })
    } catch (e) {
      log.error('otp mail failed', user.uid, e && e.message)
      // Let the user retry right away: the e-mail never left.
      await ref.set({ sentAt: 0 }, { merge: true }).catch(() => {})
      return send(res, 502, { error: 'mail' })
    }
    return send(res, 200, { sent: true, expiresIn: CODE_TTL / 1000 })
  }

  async function verifyCode(req, res, user) {
    if (user.email_verified) return send(res, 200, { verified: true })
    const code = String((req.body && req.body.code) || '').replace(/\s/g, '')
    if (!/^\d{6}$/.test(code)) return send(res, 400, { error: 'format' })
    const ref = db.doc(`emailOtp/${user.uid}`)
    const verdict = await db.runTransaction(async tx => {
      const cur = (await tx.get(ref)).data()
      if (!cur || !cur.hash) return { error: 'no-code' }
      if (now() > Number(cur.expiresAt)) return { error: 'expired' }
      if ((Number(cur.attempts) || 0) >= MAX_ATTEMPTS) return { error: 'locked' }
      // The code must belong to the address the account has now.
      if (cur.email && cur.email !== user.email) return { error: 'no-code' }
      if (!sameHash(cur.hash, hashCode(user.uid, code))) {
        const attempts = (Number(cur.attempts) || 0) + 1
        tx.set(ref, { ...cur, attempts })
        return { error: attempts >= MAX_ATTEMPTS ? 'locked' : 'wrong', left: MAX_ATTEMPTS - attempts }
      }
      tx.set(ref, { ...cur, hash: '', attempts: 0, verifiedAt: now() })
      return { ok: true }
    })
    if (verdict.error) return send(res, verdict.error === 'wrong' ? 400 : verdict.error === 'locked' ? 429 : 400, verdict)
    await setVerified(user.uid)
    return send(res, 200, { verified: true })
  }

  return async function handler(req, res) {
    const action = String(req.path || '').replace(/\/+$/, '').split('/').pop()
    try {
      if (req.method !== 'POST') return send(res, 405, { error: 'method' })
      if (action !== 'send' && action !== 'verify') return send(res, 404, { error: 'not-found' })
      const user = await currentUser(req)
      if (!user) return send(res, 401, { error: 'auth' })
      return action === 'send' ? await sendCode(res, user) : await verifyCode(req, res, user)
    } catch (e) {
      log.error('otp handler error', action, e && e.message)
      return send(res, 500, { error: 'server' })
    }
  }
}
