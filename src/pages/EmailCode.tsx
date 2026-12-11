import { useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react'
import { CheckCircle2, LogOut, MailCheck, RefreshCw } from 'lucide-react'
import { AuthLayout } from '../components/forms'
import { signOutUser, takeReturn, useAuth } from '../lib/auth'
import { otpCall, otpMessage } from '../lib/otp'
import { href, navigate } from '../router'

const LEN = 6
// Opened directly (after sign-up) -> saved return target or Mon compte; shown in place of a protected page -> that page.
const afterVerify = () => window.location.pathname.startsWith('/verifier-email') ? takeReturn(href('compte')) : window.location.pathname + window.location.search

// Enter the 6-digit code received by e-mail (sent by functions/otp.js through Resend).
export function EmailCode() {
  const { user, loading } = useAuth()
  const [digits, setDigits] = useState<string[]>(Array(LEN).fill(''))
  const [status, setStatus] = useState<'sending' | 'ready' | 'checking' | 'done'>('sending')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [wait, setWait] = useState(0)
  const boxes = useRef<(HTMLInputElement | null)[]>([])
  const started = useRef(false)
  const target = useRef('')
  const goTo = () => (target.current ||= afterVerify())

  useEffect(() => { if (!loading && !user) navigate(href('connexion'), { replace: true }) }, [loading, user])
  useEffect(() => { if (user?.emailVerified) setStatus('done') }, [user])

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const send = async (first = false) => {
    if (!user) return
    setStatus(s => (s === 'done' ? s : 'sending')); setError(''); setInfo('')
    const r = await otpCall(user, 'send')
    if (r.verified) { setStatus('done'); return }
    setStatus('ready')
    if (r.sent) { setInfo(`Code envoyé à ${user.email}.`); setWait(60); setDigits(Array(LEN).fill('')); boxes.current[0]?.focus(); return }
    // On the first automatic send, "wait" only means a code was already sent a moment ago.
    if (r.error === 'wait') { setWait(r.retryIn ?? 60); if (first) { setInfo(`Un code a déjà été envoyé à ${user.email}.`); return } }
    setError(otpMessage(r))
  }

  useEffect(() => {
    if (!user || user.emailVerified || started.current) return
    started.current = true
    void send(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const check = async (code: string) => {
    if (!user || code.length !== LEN) return
    setStatus('checking'); setError('')
    const r = await otpCall(user, 'verify', { code })
    if (r.verified) {
      setStatus('done')
      try { await user.reload(); await user.getIdToken(true) } catch { /* the full reload below refreshes anyway */ }
      setTimeout(() => window.location.assign(goTo()), 900)
      return
    }
    setStatus('ready'); setError(otpMessage(r))
    if (r.error !== 'wrong') return
    setDigits(Array(LEN).fill('')); boxes.current[0]?.focus()
  }

  const setAt = (i: number, value: string) => {
    const clean = value.replace(/\D/g, '')
    if (clean.length > 1) { fill(clean, i); return }
    const next = [...digits]; next[i] = clean
    setDigits(next); setError('')
    if (clean && i < LEN - 1) boxes.current[i + 1]?.focus()
    if (next.every(Boolean)) void check(next.join(''))
  }
  const fill = (text: string, from = 0) => {
    const next = [...digits]
    text.replace(/\D/g, '').slice(0, LEN - from).split('').forEach((d, k) => { next[from + k] = d })
    setDigits(next); setError('')
    boxes.current[Math.min(LEN - 1, next.findIndex(d => !d) === -1 ? LEN - 1 : next.findIndex(d => !d))]?.focus()
    if (next.every(Boolean)) void check(next.join(''))
  }
  const onKey = (i: number) => (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[i] && i > 0) boxes.current[i - 1]?.focus()
    if (e.key === 'ArrowLeft' && i > 0) boxes.current[i - 1]?.focus()
    if (e.key === 'ArrowRight' && i < LEN - 1) boxes.current[i + 1]?.focus()
  }
  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => { e.preventDefault(); fill(e.clipboardData.getData('text')) }
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); void check(digits.join('')) }

  if (!user) return <AuthLayout title="Vérification de l’e-mail" subtitle="Chargement…"><div className="page-loading" role="status" aria-label="Chargement" /></AuthLayout>

  if (status === 'done') return <AuthLayout title="E-mail vérifié" subtitle="Votre compte est activé.">
    <div className="auth-card-body">
      <p className="form-success" role="status"><CheckCircle2 size={16} aria-hidden="true" /> Adresse e-mail vérifiée</p>
      <a className="button button-primary button-block" href={goTo()}>Accéder à mon compte</a>
    </div>
  </AuthLayout>

  const busy = status === 'sending' || status === 'checking'
  return <AuthLayout title="Vérifiez votre e-mail" subtitle="Entrez le code à 6 chiffres que nous venons de vous envoyer.">
    <form className="auth-form otp-form" onSubmit={submit} noValidate>
      <p className="otp-email"><MailCheck size={18} aria-hidden="true" /><span>{user.email}</span></p>
      <div className="otp-boxes" role="group" aria-label="Code de vérification à 6 chiffres">
        {digits.map((d, i) => <input key={i} ref={el => { boxes.current[i] = el }} className="otp-box" type="text" inputMode="numeric" pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={i === 0 ? LEN : 1} value={d} aria-label={`Chiffre ${i + 1}`}
          onChange={e => setAt(i, e.currentTarget.value)} onKeyDown={onKey(i)} onPaste={onPaste} onFocus={e => e.currentTarget.select()}
          disabled={status === 'checking'} autoFocus={i === 0} />)}
      </div>
      {info && !error && <p className="otp-info" role="status">{info} Pensez à regarder dans les spams.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary button-block" type="submit" disabled={busy || digits.some(d => !d)}>
        {status === 'checking' ? 'Vérification…' : 'Vérifier mon e-mail'}
      </button>
      <div className="otp-actions">
        <button type="button" className="otp-link" onClick={() => void send()} disabled={busy || wait > 0}>
          <RefreshCw size={14} aria-hidden="true" /> {wait > 0 ? `Renvoyer le code (${wait} s)` : status === 'sending' ? 'Envoi…' : 'Renvoyer le code'}
        </button>
        <button type="button" className="otp-link is-muted" onClick={() => { void signOutUser().then(() => navigate(href('connexion'))) }}>
          <LogOut size={14} aria-hidden="true" /> Changer de compte
        </button>
      </div>
      <p className="form-note">Le code est valable 15 minutes. Ne le partagez avec personne.</p>
      <p className="anti-phishing">Site officiel : <strong>geniusagency.net</strong>. Genius Agency HT ne vous demandera jamais votre mot de passe, votre code de vérification ou votre code PIN par WhatsApp.</p>
    </form>
  </AuthLayout>
}
