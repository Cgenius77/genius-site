import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, AtSign, CheckCircle2, KeyRound, Lock, MailCheck } from 'lucide-react'
import { AuthLayout, Field, PasswordField, StrengthMeter } from '../components/forms'
import { authErrorMessage, resetPassword } from '../lib/auth'
import { applyResetCode, applyVerifyCode, checkResetCode, storedResetCode, storedVerifyCode } from '../lib/account'
import { href } from '../router'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// Step 1: the user enters their e-mail and receives a reset e-mail containing a one-time code.
export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!emailPattern.test(email.trim())) { setError('Saisissez une adresse e-mail valide.'); return }
    setBusy(true); setError('')
    try { await resetPassword(email.trim()); setSent(true) }
    catch (e) {
      // Never reveal whether an account exists for this address.
      if ((e as { code?: string }).code === 'auth/user-not-found') setSent(true)
      else setError(authErrorMessage(e))
    }
    finally { setBusy(false) }
  }

  return <AuthLayout title="Mot de passe oublié" subtitle="Recevez par e-mail un code sécurisé pour choisir un nouveau mot de passe.">
    {sent
      ? <div className="auth-card-body">
          <p className="form-success" role="status"><MailCheck size={16} aria-hidden="true" /> E-mail envoyé</p>
          <p className="auth-subtitle">Si un compte existe pour <strong>{email.trim()}</strong>, vous allez recevoir un e-mail. Ouvrez le lien qu’il contient pour définir votre nouveau mot de passe. Le code est valable 1 heure et ne peut servir qu’une fois.</p>
          <p className="field-hint">Rien reçu après quelques minutes ? Vérifiez vos spams, puis réessayez.</p>
          <button type="button" className="button button-ghost button-block" onClick={() => setSent(false)}>Renvoyer l’e-mail</button>
          <a className="button button-primary button-block" href={href('connexion')}>Retour à la connexion</a>
        </div>
      : <>
          <form className="auth-form" onSubmit={submit} noValidate>
            <Field label="Adresse e-mail du compte" name="email" icon={AtSign} type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.currentTarget.value)} autoFocus />
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button-primary button-block" type="submit" disabled={busy}>{busy ? 'Envoi…' : 'Recevoir le code par e-mail'}</button>
          </form>
          <p className="auth-switch"><a href={href('connexion')}><ArrowLeft size={14} aria-hidden="true" /> Retour à la connexion</a></p>
        </>}
  </AuthLayout>
}

// Opened from the "verify your e-mail" link.
export function VerifyEmail() {
  const [code] = useState(() => storedVerifyCode() ?? '')
  const [status, setStatus] = useState<'checking' | 'done' | 'invalid'>(code ? 'checking' : 'invalid')
  const [error, setError] = useState('')
  useEffect(() => {
    if (!code) return
    applyVerifyCode(code).then(() => setStatus('done')).catch(e => { setError(authErrorMessage(e)); setStatus('invalid') })
  }, [code])
  return <AuthLayout title="Vérification de l’e-mail" subtitle="Confirmation de votre adresse e-mail.">
    {status === 'checking' && <p className="auth-subtitle">Vérification en cours…</p>}
    {status === 'done' && <div className="auth-card-body">
      <p className="form-success" role="status"><CheckCircle2 size={16} aria-hidden="true" /> Adresse e-mail vérifiée</p>
      <a className="button button-primary button-block" href={href('compte')}>Accéder à mon compte</a>
    </div>}
    {status === 'invalid' && <div className="auth-card-body">
      <p className="form-error" role="alert">{error || 'Lien de vérification absent ou incomplet. Ouvrez le lien reçu par e-mail.'}</p>
      <a className="button button-primary button-block" href={href('compte')}>Mon compte</a>
    </div>}
  </AuthLayout>
}

// Step 2: opened from the e-mail link. Checks the code, then sets the new password.
export function ResetPassword() {
  const [code] = useState(() => storedResetCode() ?? '')
  const [status, setStatus] = useState<'checking' | 'ready' | 'invalid' | 'done'>(code ? 'checking' : 'invalid')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!code) return
    checkResetCode(code).then(address => { setEmail(address); setStatus('ready') }).catch(e => { setError(authErrorMessage(e)); setStatus('invalid') })
  }, [code])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (password.length < 8) { setError('Le mot de passe doit contenir au moins 8 caractères.'); return }
    if (password !== confirm) { setError('Les deux mots de passe ne correspondent pas.'); return }
    setBusy(true); setError('')
    try { await applyResetCode(code, password); setStatus('done') }
    catch (e) { setError(authErrorMessage(e)) }
    finally { setBusy(false) }
  }

  return <AuthLayout title="Nouveau mot de passe" subtitle={email ? `Compte : ${email}` : 'Choisissez un nouveau mot de passe pour votre compte.'}>
    {status === 'checking' && <p className="auth-subtitle">Vérification du code…</p>}
    {status === 'invalid' && <div className="auth-card-body">
      <p className="form-error" role="alert">{error || 'Lien de réinitialisation absent ou incomplet. Ouvrez le lien reçu par e-mail.'}</p>
      <a className="button button-primary button-block" href={href('mot-de-passe-oublie')}>Recevoir un nouveau code</a>
    </div>}
    {status === 'done' && <div className="auth-card-body">
      <p className="form-success" role="status"><CheckCircle2 size={16} aria-hidden="true" /> Mot de passe modifié</p>
      <p className="auth-subtitle">Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.</p>
      <a className="button button-primary button-block" href={href('connexion')}>Se connecter</a>
    </div>}
    {status === 'ready' && <form className="auth-form" onSubmit={submit} noValidate>
      <div>
        <PasswordField label="Nouveau mot de passe" name="password" icon={KeyRound} autoComplete="new-password" value={password} onChange={e => setPassword(e.currentTarget.value)} autoFocus />
        <StrengthMeter value={password} />
      </div>
      <PasswordField label="Confirmer le mot de passe" name="confirm" icon={Lock} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.currentTarget.value)} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary button-block" type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer le nouveau mot de passe'}</button>
    </form>}
  </AuthLayout>
}
