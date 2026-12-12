import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, AtSign, Lock, Phone, UserRound } from 'lucide-react'
import { whatsapp } from '../components/ui'
import { AuthLayout, Field, PasswordField, Stepper, StrengthMeter } from '../components/forms'
import { firebaseReady } from '../lib/firebase'
import { authErrorMessage, googleRedirectResult, pendingGoogleEmail, signIn, signInWithGoogle, signUp, storedReferral, takeReturn, useAuth } from '../lib/auth'
import { takeAuthNotice } from '../lib/pin'
import { href, navigate } from '../router'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function NotConfigured() {
  return <div className="auth-card-body">
    <span className="soon-badge">Ouverture très bientôt</span>
    <p className="auth-subtitle">Les comptes ne sont pas encore activés. Notre équipe vous accompagne sur WhatsApp en attendant.</p>
    <a className="button button-primary button-block" href={whatsapp('Bonjour Genius Agency, je souhaite créer mon compte.')}>Écrire sur WhatsApp</a>
  </div>
}

function AlreadySignedIn() {
  return <div className="auth-card-body"><p className="auth-subtitle">Vous êtes déjà connecté.</p><a className="button button-primary button-block" href={href('compte')}>Accéder à mon compte</a></div>
}

// ---------- Google ----------
// Official multicolour "G" mark.
const GoogleMark = () => <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
</svg>

// "Continuer avec Google": same button on sign-in and sign-up. An existing account (same e-mail with a
// password) is never duplicated: onLinkNeeded asks for the password, then Google is attached to it.
function GoogleButton({ onError, onLinkNeeded }: { onError: (text: string) => void; onLinkNeeded: (email: string) => void }) {
  const [busy, setBusy] = useState(false)
  const done = () => navigate(takeReturn(href('compte')))
  const handle = (e: unknown) => {
    if ((e as { code?: string }).code === 'auth/account-exists-with-different-credential' && pendingGoogleEmail()) { onLinkNeeded(pendingGoogleEmail()); return }
    const text = authErrorMessage(e)
    if (text) onError(text)
  }
  useEffect(() => { googleRedirectResult().then(r => { if (r) done() }, handle) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => {
    setBusy(true); onError('')
    try { if (await signInWithGoogle()) done() } catch (e) { handle(e) } finally { setBusy(false) }
  }
  return <>
    <button type="button" className="google-button" onClick={go} disabled={busy}><GoogleMark /> {busy ? 'Connexion…' : 'Continuer avec Google'}</button>
    <div className="auth-sep" role="separator"><span>ou</span></div>
  </>
}

// ---------- Sign up (3 steps) ----------
type SignUpData = { fullName: string; phone: string; email: string; password: string; confirm: string; terms: boolean }
type Errors = Partial<Record<keyof SignUpData, string>>
const signUpSteps = ['Vos informations', 'Identifiants', 'Confirmation']

function validateStep(step: number, data: SignUpData): Errors {
  const errors: Errors = {}
  if (step === 0) {
    if (data.fullName.trim().split(/\s+/).length < 2) errors.fullName = 'Indiquez votre prénom et votre nom.'
    if (data.phone.replace(/\D/g, '').length < 8) errors.phone = 'Numéro de téléphone invalide.'
  }
  if (step === 1) {
    if (!emailPattern.test(data.email.trim())) errors.email = 'Adresse e-mail invalide.'
    if (data.password.length < 8) errors.password = 'Au moins 8 caractères.'
    if (data.confirm !== data.password) errors.confirm = 'Les mots de passe ne correspondent pas.'
  }
  if (step === 2 && !data.terms) errors.terms = 'Veuillez accepter les conditions pour continuer.'
  return errors
}

export function SignUp() {
  const { user } = useAuth()
  const referral = storedReferral()
  const [step, setStep] = useState(0)
  const [data, setData] = useState<SignUpData>({ fullName: '', phone: '', email: '', password: '', confirm: '', terms: false })
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')

  const set = (key: keyof SignUpData) => (event: { currentTarget: HTMLInputElement }) => {
    const value = key === 'terms' ? event.currentTarget.checked : event.currentTarget.value
    setData(previous => ({ ...previous, [key]: value }))
    if (errors[key]) setErrors(previous => ({ ...previous, [key]: undefined }))
  }

  const next = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const found = validateStep(step, data)
    setErrors(found)
    if (Object.keys(found).length) return
    if (step < 2) { setStep(step + 1); return }
    setBusy(true); setFormError('')
    try {
      await signUp({ fullName: data.fullName.trim(), phone: data.phone.trim(), email: data.email.trim(), password: data.password })
      // The return target (if any) is kept for after the e-mail code is confirmed.
      navigate(href('verifier-email'))
    } catch (error) {
      const message = authErrorMessage(error)
      setFormError(message)
      if ((error as { code?: string }).code === 'auth/email-already-in-use') { setStep(1); setErrors({ email: message }) }
    } finally { setBusy(false) }
  }

  return <AuthLayout title="Créer mon compte" subtitle="Inscription gratuite en moins d’une minute.">
    {!firebaseReady ? <NotConfigured /> : user ? <AlreadySignedIn /> : <>
      {step === 0 && <><GoogleButton onError={setFormError} onLinkNeeded={() => navigate(href('connexion'))} />
        <p className="google-terms">En continuant avec Google, vous acceptez les <a href={href('conditions')} target="_blank" rel="noopener">conditions générales</a> de Genius Agency HT.</p></>}
      <Stepper steps={signUpSteps} current={step} />
      <form className="auth-form" onSubmit={next} noValidate>
        {referral && step === 0 && <p className="ref-note">Invité par l’agent <strong>{referral}</strong></p>}

        {step === 0 && <>
          <Field label="Nom complet" name="fullName" icon={UserRound} autoComplete="name" maxLength={100} value={data.fullName} onChange={set('fullName')} error={errors.fullName} autoFocus />
          <Field label="Téléphone WhatsApp" name="phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" maxLength={32} placeholder="+509 0000 0000" value={data.phone} onChange={set('phone')} error={errors.phone} hint="Nous l’utilisons pour vous contacter au sujet de vos commandes." />
        </>}

        {step === 1 && <>
          <Field label="Adresse e-mail" name="email" icon={AtSign} type="email" inputMode="email" autoComplete="email" value={data.email} onChange={set('email')} error={errors.email} autoFocus />
          <div>
            <PasswordField label="Mot de passe" name="password" icon={Lock} autoComplete="new-password" value={data.password} onChange={set('password')} error={errors.password} />
            <StrengthMeter value={data.password} />
          </div>
          <PasswordField label="Confirmer le mot de passe" name="confirm" icon={Lock} autoComplete="new-password" value={data.confirm} onChange={set('confirm')} error={errors.confirm} />
        </>}

        {step === 2 && <>
          <dl className="summary-list">
            <div><dt>Nom</dt><dd>{data.fullName}</dd></div>
            <div><dt>Téléphone</dt><dd>{data.phone}</dd></div>
            <div><dt>E-mail</dt><dd>{data.email}</dd></div>
            {referral && <div><dt>Agent</dt><dd>{referral}</dd></div>}
          </dl>
          <label className={`check ${errors.terms ? 'has-error' : ''}`}>
            <input type="checkbox" checked={data.terms} onChange={set('terms')} />
            <span>J’accepte les <a href={href('conditions')} target="_blank" rel="noopener">conditions générales</a> et la <a href={href('confidentialite')} target="_blank" rel="noopener">politique de confidentialité</a> de Genius Agency HT.</span>
          </label>
          {errors.terms && <p className="field-error">{errors.terms}</p>}
        </>}

        {formError && <p className="form-error" role="alert">{formError}</p>}

        <div className="form-actions">
          {step > 0 && <button type="button" className="button button-ghost" onClick={() => { setStep(step - 1); setFormError('') }} disabled={busy} aria-label="Étape précédente"><ArrowLeft size={16} aria-hidden="true" /> Retour</button>}
          <button className="button button-primary" type="submit" disabled={busy}>
            {step < 2 ? <>Continuer <ArrowRight size={18} aria-hidden="true" /></> : busy ? 'Création…' : 'Créer mon compte'}
          </button>
        </div>
      </form>
      <p className="auth-switch">Déjà inscrit ? <a href={href('connexion')}>Se connecter</a><span className="auth-switch-sep">·</span><a href={href('mot-de-passe-oublie')}>Mot de passe oublié ?</a></p>
    </>}
  </AuthLayout>
}

// ---------- Sign in ----------
const linkNotice = (email: string) => `Un compte existe déjà avec ${email}. Saisissez votre mot de passe : Google sera associé à ce compte (même solde, mêmes commandes et formations).`
export function SignIn() {
  const { user } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // Message left by the lock screen ("PIN oublié ?", too many attempts) or by a Google sign-in to attach.
  const [notice, setNotice] = useState(() => takeAuthNotice() || (pendingGoogleEmail() ? linkNotice(pendingGoogleEmail()) : ''))
  useEffect(() => { if (pendingGoogleEmail()) setEmail(pendingGoogleEmail()) }, [])
  const onLinkNeeded = (address: string) => { setEmail(address); setPassword(''); setNotice(linkNotice(address)); setError('') }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!emailPattern.test(email.trim()) || !password) { setError('Saisissez votre e-mail et votre mot de passe.'); return }
    setBusy(true); setError('')
    try { await signIn(email.trim(), password); navigate(takeReturn(href('compte'))) }
    catch (e) { setError(authErrorMessage(e)) }
    finally { setBusy(false) }
  }

  return <AuthLayout title="Bon retour" subtitle="Connectez-vous à votre espace Genius Agency.">
    {!firebaseReady ? <NotConfigured /> : user ? <AlreadySignedIn /> : <>
      {notice && <p className="auth-notice" role="status">{notice}</p>}
      <GoogleButton onError={setError} onLinkNeeded={onLinkNeeded} />
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label="Adresse e-mail" name="email" icon={AtSign} type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.currentTarget.value)} autoFocus />
        <div>
          <PasswordField label="Mot de passe" name="password" icon={Lock} autoComplete="current-password" value={password} onChange={e => setPassword(e.currentTarget.value)} />
          <a className="forgot-link" href={href('mot-de-passe-oublie')}>Mot de passe oublié ?</a>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary button-block" type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <p className="auth-switch">Pas encore de compte ? <a href={href('inscription')}>Créer un compte</a></p>
      <p className="anti-phishing">Site officiel : <strong>geniusagency.net</strong>. Genius Agency HT ne vous demandera jamais votre mot de passe, votre code de vérification ou votre code PIN par WhatsApp.</p>
    </>}
  </AuthLayout>
}
