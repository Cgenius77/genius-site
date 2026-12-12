import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Phone, UserRound } from 'lucide-react'
import { AuthLayout, Field } from '../components/forms'
import { PinBoxes, PinSuccess, forgotPin } from '../components/pin'
import { useAuth } from '../lib/auth'
import { saveProfile } from '../lib/account'
import { markPinReset, pinCall, pinMessage, pinResetPending } from '../lib/pin'
import { href, navigate } from '../router'

// /creer-pin            : first PIN (after sign-up and e-mail check, or next full sign-in)
// /creer-pin (reset)    : after "PIN oublié ?" and a new full sign-in
// /creer-pin?modifier   : "Modifier mon PIN" (current PIN first)
export function CreatePin() {
  const { user, hasPin } = useAuth()
  const change = new URLSearchParams(window.location.search).has('modifier') && hasPin
  const reset = !change && hasPin && pinResetPending()
  const [step, setStep] = useState<'current' | 'first' | 'confirm'>(change ? 'current' : 'first')
  const [current, setCurrent] = useState('')
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [error, setError] = useState('')
  const [shake, setShake] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const fail = (text: string) => { setError(text); setShake(true); setTimeout(() => setShake(false), 450) }

  const save = async (pin: string) => {
    if (!user) return
    setBusy(true); setError('')
    const r = await pinCall(user, 'set', change ? { pin, current } : { pin })
    setBusy(false)
    if (r.ok) {
      markPinReset(false)
      // New token: the account now carries the "PIN" mark (custom claim) used by the database rules.
      await user.getIdToken(true).catch(() => {})
      setDone(true)
      return
    }
    setSecond(''); setFirst('')
    if (r.error === 'wrong') { setCurrent(''); setStep('current'); fail(`PIN actuel incorrect. Il vous reste ${r.left ?? 0} essai${(r.left ?? 0) > 1 ? 's' : ''}.`); return }
    setStep(change ? 'current' : 'first'); setCurrent('')
    fail(pinMessage(r))
  }

  const onFirst = (v: string) => { setFirst(v); setTimeout(() => setStep('confirm'), 120) }
  const onConfirm = (v: string) => {
    if (v !== first) { setSecond(''); setFirst(''); setStep('first'); fail('Les deux PIN ne correspondent pas. Recommencez.'); return }
    void save(v)
  }

  if (!user) return <AuthLayout title="Code PIN" subtitle="Connectez-vous pour continuer."><a className="button button-primary button-block" href={href('connexion')}>Se connecter</a></AuthLayout>
  if (done) return <PinSuccess onDone={() => navigate(change ? '/compte/profil' : href('compte'), { replace: true })} />
  if (hasPin && !change && !reset) return <AuthLayout title="Code PIN" subtitle="Votre PIN de sécurité est déjà créé.">
    <div className="auth-card-body"><a className="button button-primary button-block" href={href('compte')}>Accéder à mon compte</a><a className="button button-ghost button-block" href="/creer-pin?modifier">Modifier mon PIN</a></div>
  </AuthLayout>

  const title = change ? 'Modifier mon PIN' : reset ? 'Nouveau PIN de sécurité' : 'Créez votre PIN de sécurité'
  const subtitle = step === 'current' ? 'Saisissez d’abord votre PIN actuel.' : step === 'confirm' ? 'Saisissez à nouveau votre code pour le confirmer.' : 'Choisissez un code à 4 chiffres pour accéder rapidement à votre compte.'
  return <AuthLayout title={title} subtitle={subtitle}>
    <div className="auth-form pin-form">
      <ol className="pin-steps" aria-label="Étapes">
        {change && <li className={step === 'current' ? 'is-active' : 'is-done'}>PIN actuel</li>}
        <li className={step === 'first' ? 'is-active' : step === 'confirm' ? 'is-done' : ''}>Nouveau PIN</li>
        <li className={step === 'confirm' ? 'is-active' : ''}>Confirmation</li>
      </ol>
      {step === 'current' && <PinBoxes key="current" value={current} onChange={v => { setCurrent(v); setError('') }} onComplete={() => setTimeout(() => setStep('first'), 120)} disabled={busy} shake={shake} label="PIN actuel" />}
      {step === 'first' && <PinBoxes key="first" value={first} onChange={v => { setFirst(v); setError('') }} onComplete={onFirst} disabled={busy} shake={shake} label="Nouveau PIN" />}
      {step === 'confirm' && <PinBoxes key="confirm" value={second} onChange={v => { setSecond(v); setError('') }} onComplete={onConfirm} disabled={busy} shake={shake} label="Confirmation du PIN" />}
      <p className={error ? 'form-error pin-msg' : 'pin-msg'} role={error ? 'alert' : undefined}>{busy ? 'Enregistrement…' : error || ' '}</p>
      {error === pinMessage({ error: 'reauth' }) && <button type="button" className="button button-primary button-block" onClick={() => void forgotPin()}>Me reconnecter</button>}
      {error === pinMessage({ error: 'email-not-verified' }) && <a className="button button-primary button-block" href={href('verifier-email')}>Vérifier mon e-mail</a>}
      {step === 'confirm' && !busy && <button type="button" className="pin-link" onClick={() => { setFirst(''); setSecond(''); setStep('first') }}><ArrowLeft size={15} aria-hidden="true" /> Changer de code</button>}
      {change && <a className="pin-link is-muted" href="/compte/profil">Annuler</a>}
      {change && <button type="button" className="pin-link is-muted" onClick={() => void forgotPin()}>PIN actuel oublié ?</button>}
      <p className="form-note">Ne partagez jamais votre PIN. Genius Agency HT ne vous le demandera jamais.</p>
    </div>
  </AuthLayout>
}

// New Google account (or any profile without phone number): the missing required details.
export function CompleteProfile() {
  const { user, profile } = useAuth()
  const [fullName, setFullName] = useState(profile?.fullName || user?.displayName || '')
  const [phone, setPhone] = useState('')
  const [terms, setTerms] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const found: Record<string, string> = {}
    if (fullName.trim().split(/\s+/).length < 2) found.fullName = 'Indiquez votre prénom et votre nom.'
    if (phone.replace(/\D/g, '').length < 8) found.phone = 'Numéro de téléphone invalide.'
    if (!terms) found.terms = 'Veuillez accepter les conditions pour continuer.'
    setErrors(found)
    if (Object.keys(found).length) return
    setBusy(true); setFormError('')
    try { await saveProfile(fullName.trim(), phone.trim()); navigate(window.location.pathname === '/completer-profil' ? href('creer-pin') : window.location.pathname + window.location.search, { replace: true }) }
    catch { setFormError('Enregistrement impossible. Vérifiez votre connexion et réessayez.') }
    finally { setBusy(false) }
  }
  if (!user || profile === undefined) return <AuthLayout title="Votre profil" subtitle="Chargement…"><div className="page-loading" role="status" aria-label="Chargement" /></AuthLayout>
  return <AuthLayout title="Complétez votre profil" subtitle="Encore une étape pour finaliser votre compte.">
    <form className="auth-form" onSubmit={submit} noValidate>
      <p className="otp-email"><UserRound size={18} aria-hidden="true" /><span>{user.email}</span></p>
      <Field label="Nom complet" name="fullName" icon={UserRound} autoComplete="name" maxLength={100} value={fullName} onChange={e => setFullName(e.currentTarget.value)} error={errors.fullName} />
      <Field label="Téléphone WhatsApp" name="phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" maxLength={32} placeholder="+509 0000 0000" value={phone} onChange={e => setPhone(e.currentTarget.value)} error={errors.phone} hint="Nous l’utilisons pour vous contacter au sujet de vos commandes." autoFocus />
      <label className={`check ${errors.terms ? 'has-error' : ''}`}>
        <input type="checkbox" checked={terms} onChange={e => setTerms(e.currentTarget.checked)} />
        <span>J’accepte les <a href={href('conditions')} target="_blank" rel="noopener">conditions générales</a> et la <a href={href('confidentialite')} target="_blank" rel="noopener">politique de confidentialité</a> de Genius Agency HT.</span>
      </label>
      {errors.terms && <p className="field-error">{errors.terms}</p>}
      {formError && <p className="form-error" role="alert">{formError}</p>}
      <button className="button button-primary button-block" type="submit" disabled={busy}>{busy ? 'Enregistrement…' : 'Continuer'}</button>
    </form>
  </AuthLayout>
}
