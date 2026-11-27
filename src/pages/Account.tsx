import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, ArrowRight, AtSign, CheckCircle2, LayoutDashboard, Lock, LogOut, MailCheck, Phone, ShieldCheck, UserRound } from 'lucide-react'
import { GlassCard, Section, whatsapp } from '../components/ui'
import { AuthLayout, Field, PasswordField, Stepper, StrengthMeter } from '../components/forms'
import { firebaseReady } from '../lib/firebase'
import { authErrorMessage, resetPassword, signIn, signOutUser, signUp, storedReferral, takeReturn, useAuth } from '../lib/auth'
import { useMyEnrollments, useMyOrders } from '../lib/store'
import type { OrderStatus } from '../lib/store'
import { href } from '../router'

const roleLabel = { client: 'Client', agent: 'Agent affilié', admin: 'Administrateur' }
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
      window.location.hash = takeReturn(href('compte'))
    } catch (error) {
      const message = authErrorMessage(error)
      setFormError(message)
      if ((error as { code?: string }).code === 'auth/email-already-in-use') { setStep(1); setErrors({ email: message }) }
    } finally { setBusy(false) }
  }

  return <AuthLayout title="Créer mon compte" subtitle="Inscription gratuite en moins d’une minute.">
    {!firebaseReady ? <NotConfigured /> : user ? <AlreadySignedIn /> : <>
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
            <span>J’accepte les conditions d’utilisation et la politique de confidentialité de Genius Agency.</span>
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
      <p className="auth-switch">Déjà inscrit ? <a href={href('connexion')}>Se connecter</a></p>
    </>}
  </AuthLayout>
}

// ---------- Sign in ----------
export function SignIn() {
  const { user } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [resetSent, setResetSent] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!emailPattern.test(email.trim()) || !password) { setError('Saisissez votre e-mail et votre mot de passe.'); return }
    setBusy(true); setError('')
    try { await signIn(email.trim(), password); window.location.hash = takeReturn(href('compte')) }
    catch (e) { setError(authErrorMessage(e)) }
    finally { setBusy(false) }
  }

  const forgot = async () => {
    if (!emailPattern.test(email.trim())) { setError('Saisissez d’abord votre adresse e-mail.'); return }
    setBusy(true); setError('')
    try { await resetPassword(email.trim()); setResetSent(true) }
    catch (e) { setError(authErrorMessage(e)) }
    finally { setBusy(false) }
  }

  return <AuthLayout title="Bon retour" subtitle="Connectez-vous à votre espace Genius Agency.">
    {!firebaseReady ? <NotConfigured /> : user ? <AlreadySignedIn /> : <>
      <form className="auth-form" onSubmit={submit} noValidate>
        <Field label="Adresse e-mail" name="email" icon={AtSign} type="email" inputMode="email" autoComplete="email" value={email} onChange={e => setEmail(e.currentTarget.value)} autoFocus />
        <div>
          <PasswordField label="Mot de passe" name="password" icon={Lock} autoComplete="current-password" value={password} onChange={e => setPassword(e.currentTarget.value)} />
          <button type="button" className="forgot-link" onClick={forgot} disabled={busy}>Mot de passe oublié ?</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {resetSent && <p className="form-success" role="status"><MailCheck size={16} aria-hidden="true" /> Lien de réinitialisation envoyé. Pensez à vérifier vos spams.</p>}
        <button className="button button-primary button-block" type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
      </form>
      <p className="auth-switch">Pas encore de compte ? <a href={href('inscription')}>Créer un compte</a></p>
    </>}
  </AuthLayout>
}

// ---------- My account ----------
const statusLabel: Record<OrderStatus, string> = { pending: 'En vérification', paid: 'Validée', rejected: 'Refusée' }
export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`status status-${status}`}>{statusLabel[status]}</span>
}

export function MyAccount() {
  const { user, profile, loading } = useAuth()
  const { orders } = useMyOrders(user?.uid)
  const enrollments = useMyEnrollments(user?.uid)
  if (!firebaseReady) return <AuthLayout title="Mon compte" subtitle=""><NotConfigured /></AuthLayout>
  if (loading) return <Section id="compte" heading="h1" label="VOTRE ESPACE" title="Mon compte"><p className="optional">Chargement…</p></Section>
  if (!user) return <AuthLayout title="Mon compte" subtitle="Connectez-vous pour accéder à votre espace.">
    <div className="auth-card-body"><a className="button button-primary button-block" href={href('connexion')}>Se connecter</a><a className="button button-ghost button-block" href={href('inscription')}>Créer un compte</a></div>
  </AuthLayout>
  const firstName = (profile?.fullName ?? user.displayName ?? '').split(' ')[0]
  return <Section id="compte" heading="h1" label="VOTRE ESPACE" title={firstName ? `Bonjour ${firstName}` : 'Mon compte'} description="Retrouvez ici vos informations, vos commandes et vos formations.">
    <div className="account-grid">
      <GlassCard className="auth-card">
        <span className="tile-icon"><UserRound aria-hidden="true" /></span>
        <dl className="profile-list">
          <div><dt>Nom</dt><dd>{profile?.fullName ?? user.displayName ?? '—'}</dd></div>
          <div><dt>E-mail</dt><dd>{user.email}</dd></div>
          <div><dt>Téléphone</dt><dd>{profile?.phone || '—'}</dd></div>
          <div><dt>Statut</dt><dd>{profile ? roleLabel[profile.role] : '—'}</dd></div>
          {profile?.referralCode && <div><dt>Code agent</dt><dd><code>{profile.referralCode}</code></dd></div>}
        </dl>
        {profile?.role === 'admin' && <a className="button button-primary" href={href('admin')}><LayoutDashboard size={18} aria-hidden="true" /> Espace administrateur</a>}
        <button type="button" className="button button-glass" onClick={() => signOutUser()}><LogOut size={18} aria-hidden="true" /> Se déconnecter</button>
      </GlassCard>
      <GlassCard className="auth-card">
        <span className="tile-icon"><ShieldCheck aria-hidden="true" /></span>
        <h3>Mes formations</h3>
        {enrollments.length
          ? <ul className="mini-list">{enrollments.map(e => <li key={e.id}><CheckCircle2 size={16} aria-hidden="true" />{e.formationName}</li>)}</ul>
          : <p>Aucune formation active pour le moment.</p>}
        <a className="text-link" href={href('formations')}>Voir les formations <ArrowRight size={15} aria-hidden="true" /></a>
      </GlassCard>
      <GlassCard className="auth-card orders-card">
        <h3>Mes demandes</h3>
        {orders === null ? <p>Chargement…</p> : orders.length === 0 ? <p>Aucune demande pour le moment.</p> :
          <ul className="order-list">{orders.map(order => <li key={order.id}>
            <div><strong>{order.itemName}</strong><small>N° {order.id.slice(0, 8).toUpperCase()} · {order.method}{order.createdAt ? ` · ${order.createdAt.toDate().toLocaleDateString('fr-FR')}` : ''}</small>
              {order.status === 'rejected' && order.rejectReason && <small className="reject-reason">{order.rejectReason}</small>}</div>
            <StatusBadge status={order.status} />
          </li>)}</ul>}
      </GlassCard>
    </div>
  </Section>
}
