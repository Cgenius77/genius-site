import { useState } from 'react'
import type { FormEvent, MouseEvent, ReactNode } from 'react'
import { ArrowRight, LogOut, MailCheck, ShieldCheck, UserRound } from 'lucide-react'
import { GlassCard, Section, whatsapp } from '../components/ui'
import { firebaseReady } from '../lib/firebase'
import { authErrorMessage, resetPassword, signIn, signOutUser, signUp, storedReferral, useAuth } from '../lib/auth'
import { href } from '../router'

const roleLabel = { client: 'Client', agent: 'Agent affilié', admin: 'Administrateur' }

function NotConfigured() {
  return <GlassCard className="auth-card"><span className="soon-badge">Ouverture très bientôt</span>
    <p>Les comptes Genius Agency ne sont pas encore activés. En attendant, notre équipe vous accompagne sur WhatsApp.</p>
    <a className="button button-primary" href={whatsapp('Bonjour Genius Agency, je souhaite créer mon compte.')}>Écrire sur WhatsApp</a>
  </GlassCard>
}

function AuthShell({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return <Section id={id} heading="h1" label="VOTRE ESPACE" title={title} description={description}>
    {firebaseReady ? children : <NotConfigured />}
  </Section>
}

function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await action(); return true } catch (e) { setError(authErrorMessage(e)); return false } finally { setBusy(false) }
  }
  return { busy, error, setError, run }
}

const read = (form: HTMLFormElement, key: string) => String(new FormData(form).get(key) ?? '').trim()
const raw = (form: HTMLFormElement, key: string) => String(new FormData(form).get(key) ?? '')

function AlreadySignedIn() {
  return <GlassCard className="auth-card"><p>Vous êtes déjà connecté.</p><a className="button button-primary" href={href('compte')}>Mon compte</a></GlassCard>
}

export function SignUp() {
  const { user } = useAuth()
  const { busy, error, setError, run } = useSubmit()
  const referral = storedReferral()
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (raw(form, 'password') !== raw(form, 'confirm')) { setError('Les deux mots de passe ne correspondent pas.'); return }
    const ok = await run(() => signUp({ fullName: read(form, 'name'), phone: read(form, 'phone'), email: read(form, 'email'), password: raw(form, 'password') }))
    if (ok) window.location.hash = href('compte')
  }
  return <AuthShell id="inscription" title="Créer mon compte" description="Un seul compte pour commander, suivre vos formations et gérer vos commissions d’agent.">
    {user ? <AlreadySignedIn /> : <GlassCard className="auth-card"><form onSubmit={submit}>
      {referral && <p className="ref-note">Parrainé par l’agent <strong>{referral}</strong></p>}
      <label>Nom complet <input name="name" autoComplete="name" maxLength={100} required /></label>
      <label>Téléphone (WhatsApp) <input name="phone" type="tel" autoComplete="tel" maxLength={32} required /></label>
      <label>E-mail <input name="email" type="email" autoComplete="email" required /></label>
      <div className="form-row">
        <label>Mot de passe <input name="password" type="password" autoComplete="new-password" minLength={6} required /></label>
        <label>Confirmer <input name="confirm" type="password" autoComplete="new-password" minLength={6} required /></label>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte'} <ArrowRight size={18} aria-hidden="true" /></button>
      <p className="form-note">Déjà inscrit ? <a className="inline-link" href={href('connexion')}>Se connecter</a></p>
    </form></GlassCard>}
  </AuthShell>
}

export function SignIn() {
  const { user } = useAuth()
  const { busy, error, setError, run } = useSubmit()
  const [resetSent, setResetSent] = useState(false)
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (await run(() => signIn(read(form, 'email'), raw(form, 'password')))) window.location.hash = href('compte')
  }
  const forgot = async (event: MouseEvent<HTMLButtonElement>) => {
    const form = event.currentTarget.form
    const email = form ? read(form, 'email') : ''
    if (!email) { setError('Saisissez votre e-mail, puis cliquez sur « Mot de passe oublié ».'); return }
    if (await run(() => resetPassword(email))) setResetSent(true)
  }
  return <AuthShell id="connexion" title="Se connecter" description="Accédez à vos commandes, vos formations et votre tableau de bord.">
    {user ? <AlreadySignedIn /> : <GlassCard className="auth-card"><form onSubmit={submit}>
      <label>E-mail <input name="email" type="email" autoComplete="email" required /></label>
      <label>Mot de passe <input name="password" type="password" autoComplete="current-password" required /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      {resetSent && <p className="form-success" role="status"><MailCheck size={16} aria-hidden="true" /> E-mail de réinitialisation envoyé. Vérifiez aussi vos spams.</p>}
      <button className="button button-primary" type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'} <ArrowRight size={18} aria-hidden="true" /></button>
      <div className="auth-links"><button type="button" className="inline-link" onClick={forgot} disabled={busy}>Mot de passe oublié ?</button><a className="inline-link" href={href('inscription')}>Créer un compte</a></div>
    </form></GlassCard>}
  </AuthShell>
}

export function MyAccount() {
  const { user, profile, loading } = useAuth()
  if (!firebaseReady) return <AuthShell id="compte" title="Mon compte" description="">{null}</AuthShell>
  if (loading) return <Section id="compte" heading="h1" label="VOTRE ESPACE" title="Mon compte"><p className="optional">Chargement…</p></Section>
  if (!user) return <Section id="compte" heading="h1" label="VOTRE ESPACE" title="Mon compte" description="Connectez-vous pour accéder à votre espace.">
    <div className="hero-actions"><a className="button button-primary" href={href('connexion')}>Se connecter</a><a className="button button-glass" href={href('inscription')}>Créer un compte</a></div>
  </Section>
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
        <button type="button" className="button button-glass" onClick={() => signOutUser()}><LogOut size={18} aria-hidden="true" /> Se déconnecter</button>
      </GlassCard>
      <GlassCard className="auth-card">
        <span className="tile-icon"><ShieldCheck aria-hidden="true" /></span>
        <h3>Mes commandes et formations</h3>
        <p>Le suivi de vos commandes et l’accès à vos formations arrivent très bientôt dans cet espace.</p>
        <a className="text-link" href={href('formations')}>Voir les formations <ArrowRight size={15} aria-hidden="true" /></a>
      </GlassCard>
    </div>
  </Section>
}
