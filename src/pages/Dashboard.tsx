import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowRight, BadgeCheck, CalendarDays, CheckCircle2, Copy, DollarSign, GraduationCap, KeyRound, LayoutDashboard, Lock, LogOut, Mail, MailWarning, MessageSquareQuote, Pencil, Phone, PlayCircle, PlusCircle, Receipt, Send, ShieldCheck, Star, UserRound, Wallet, X } from 'lucide-react'
import { AuthLayout, Field, PasswordField, StrengthMeter } from '../components/forms'
import { StatusBadge } from '../components/status'
import { whatsapp } from '../components/ui'
import { firebaseReady } from '../lib/firebase'
import { authErrorMessage, signOutUser, useAuth } from '../lib/auth'
import { changePassword, formatMoney, saveProfile, sendVerification, useWallet } from '../lib/account'
import { formatAmount, useMyEnrollments, useMyOrders } from '../lib/store'
import { useMyDeposits } from '../lib/payments'
import { submitReview, useMyReview } from '../lib/site'
import { formatUsd, fulfillmentLabel } from '../lib/meru'
import { href, routeParam } from '../router'

const roleLabel = { client: 'Client', agent: 'Agent affilié' }

// Client space sections: /compte (overview), /compte/formations, /compte/depots…
const dashTabs = [
  { id: 'apercu', label: 'Aperçu', icon: LayoutDashboard },
  { id: 'formations', label: 'Mes formations', icon: GraduationCap },
  { id: 'depots', label: 'Mes dépôts', icon: Wallet },
  { id: 'demandes', label: 'Mes demandes', icon: Receipt },
  { id: 'avis', label: 'Mon avis', icon: MessageSquareQuote },
  { id: 'profil', label: 'Profil et sécurité', icon: UserRound },
] as const
type DashTab = typeof dashTabs[number]['id']
const currentTab = (): DashTab => dashTabs.find(t => t.id === routeParam())?.id ?? 'apercu'

export function Dashboard() {
  const { user, profile, loading } = useAuth()
  const wallet = useWallet(user?.uid)
  const { orders } = useMyOrders(user?.uid)
  const enrollments = useMyEnrollments(user?.uid)
  const deposits = useMyDeposits(user?.uid)
  const tabId = currentTab()
  // Mobile: keep the active section visible in the horizontally scrolling menu.
  useEffect(() => {
    const link = document.querySelector<HTMLElement>('.dash-nav a[aria-current="page"]')
    const nav = link?.parentElement
    if (link && nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2
  }, [tabId, user])

  if (!firebaseReady) return <AuthLayout title="Mon compte" subtitle="Les comptes ne sont pas encore activés."><a className="button button-primary button-block" href={whatsapp()}>Écrire sur WhatsApp</a></AuthLayout>
  if (loading) return <section className="shell section dash"><p className="optional">Chargement…</p></section>
  if (!user) return <AuthLayout title="Mon compte" subtitle="Connectez-vous pour accéder à votre tableau de bord.">
    <div className="auth-card-body"><a className="button button-primary button-block" href={href('connexion')}>Se connecter</a><a className="button button-ghost button-block" href={href('inscription')}>Créer un compte</a></div>
  </AuthLayout>

  const name = profile?.fullName || user.displayName || ''
  const firstName = name.split(' ')[0]
  const pending = orders?.filter(o => o.status === 'pending').length ?? 0
  const tab = tabId

  return <section className="shell section dash" aria-labelledby="dash-title">
    <header className="dash-head">
      <div className="dash-avatar" aria-hidden="true">{(firstName[0] ?? '?').toUpperCase()}</div>
      <div className="dash-hello">
        <p className="eyebrow">MON ESPACE</p>
        <h1 id="dash-title">{firstName ? `Bonjour ${firstName}` : 'Mon compte'}</h1>
        <p className="dash-sub">{profile ? roleLabel[profile.role] : 'Client'}{profile?.role === 'agent' && <BadgeCheck size={16} className="dash-badge" aria-label="Agent vérifié" />}</p>
      </div>
    </header>

    <div className="dash-layout">
    <nav className="dash-nav" aria-label="Espace client">
      {dashTabs.map(({ id, label, icon: Icon }) => <a key={id} href={id === 'apercu' ? '/compte' : `/compte/${id}`} aria-current={tab === id ? 'page' : undefined}>
        <Icon size={18} aria-hidden="true" /><span>{label}</span>
        {id === 'demandes' && pending > 0 && <span className="dash-nav-count">{pending}</span>}
      </a>)}
      <button type="button" className="dash-nav-logout" onClick={() => signOutUser()}><LogOut size={18} aria-hidden="true" /><span>Se déconnecter</span></button>
    </nav>

    <div className="dash-content">
    {tab === 'apercu' && <>
    {/* Deposit button, then balances */}
    <div className="dash-deposit">
      <a className="button button-primary" href="/depot"><PlusCircle size={18} aria-hidden="true" /> Déposer de l’argent</a>
      <p className="dash-note">MonCash, NatCash ou USDT : votre solde est crédité après vérification de la preuve de paiement. Pour un retrait, <a className="inline-link" href={whatsapp(`Bonjour Genius Agency, je souhaite un retrait sur mon solde. Compte : ${user.email}`)}>contactez-nous sur WhatsApp</a>.</p>
    </div>
    <div className="dash-balances">
      <BalanceCard icon={<Wallet aria-hidden="true" />} label="Solde en gourdes" value={wallet ? formatMoney(wallet.htg, 'HTG') : '—'} accent="orange" />
      <BalanceCard icon={<DollarSign aria-hidden="true" />} label="Solde en dollars" value={wallet ? formatMoney(wallet.usd, 'USD') : '—'} accent="blue" />
    </div>

    {/* Quick stats */}
    <div className="dash-stats">
      <Stat icon={<GraduationCap size={18} aria-hidden="true" />} value={enrollments.length} label="Formations actives" />
      <Stat icon={<Receipt size={18} aria-hidden="true" />} value={orders?.length ?? 0} label="Demandes" />
      <Stat icon={<ShieldCheck size={18} aria-hidden="true" />} value={pending} label="En vérification" />
    </div>
    </>}

    {tab === 'avis' && <ReviewCard uid={user.uid} defaultName={name} />}

    {tab === 'profil' && <div className="dash-grid">
      <ProfileCard name={name} phone={profile?.phone ?? ''} email={user.email ?? ''} memberSince={profile?.createdAt?.toDate()} referralCode={profile?.referralCode ?? null} />
      <SecurityCard emailVerified={user.emailVerified} />
    </div>}

    <div className="dash-grid">
      {(tab === 'apercu' || tab === 'formations') && <DashCard title="Mes formations" icon={<GraduationCap size={18} aria-hidden="true" />} wide={tab === 'formations'}>
        {enrollments.length
          ? <ul className="course-links">{enrollments.map(e => <li key={e.id}><a href={`/cours/${e.formationId}`}><PlayCircle size={18} aria-hidden="true" /><span>{e.formationName}</span><small>Accéder</small></a></li>)}</ul>
          : <p className="dash-empty">Aucune formation active pour le moment.</p>}
        <a className="text-link" href={href('formations')}>Voir les formations <ArrowRight size={15} aria-hidden="true" /></a>
      </DashCard>}

      {tab === 'depots' && <DashCard wide title="Mes dépôts" icon={<Wallet size={18} aria-hidden="true" />} action={<a className="chip" href="/depot"><PlusCircle size={14} aria-hidden="true" /> Déposer</a>}>
        {deposits === null ? <p className="dash-empty">Chargement…</p> : deposits.length === 0 ? <p className="dash-empty">Aucun dépôt pour le moment.</p> :
          <ul className="order-list">{deposits.map(d => <li key={d.id}>
            <div><strong>{formatMoney(d.amount, d.currency)}</strong><small>{d.methodName} · ID {d.reference}{d.createdAt ? ` · ${d.createdAt.toDate().toLocaleDateString('fr-FR')}` : ''}</small>
              {d.status === 'rejected' && d.rejectReason && <small className="reject-reason">{d.rejectReason}</small>}</div>
            <span className={`status status-${d.status === 'approved' ? 'paid' : d.status}`}>{d.status === 'approved' ? 'Crédité' : d.status === 'rejected' ? 'Refusé' : 'En vérification'}</span>
          </li>)}</ul>}
      </DashCard>}

      {(tab === 'apercu' || tab === 'demandes') && <DashCard title={tab === 'apercu' ? 'Dernières demandes' : 'Mes demandes'} wide={tab === 'demandes'} icon={<Receipt size={18} aria-hidden="true" />}
        action={tab === 'apercu' && (orders?.length ?? 0) > 3 ? <a className="chip" href="/compte/demandes">Tout voir</a> : undefined}>
        {orders === null ? <p className="dash-empty">Chargement…</p> : orders.length === 0 ? <p className="dash-empty">Aucune demande pour le moment.</p> :
          <ul className="order-list">{(tab === 'apercu' ? orders.slice(0, 3) : orders).map(order => <li key={order.id}>
            <div><strong>{order.itemName}</strong><small>N° {order.id.slice(0, 8).toUpperCase()} · {formatAmount(order.amount, order.currency)} · {order.method}{order.createdAt ? ` · ${order.createdAt.toDate().toLocaleDateString('fr-FR')}` : ''}</small>
              {order.kind === 'meru' && <small>Vous recevez {formatUsd(order.meruUsd ?? 0)} sur {order.meruTag}</small>}
              {order.kind === 'meru' && order.fulfillment === 'issue' && order.fulfillmentNote && <small className="reject-reason">{order.fulfillmentNote}</small>}
              {order.status === 'rejected' && order.rejectReason && <small className="reject-reason">{order.rejectReason}</small>}</div>
            {order.kind === 'meru'
              ? <span className={`status status-${order.fulfillment === 'done' ? 'paid' : order.fulfillment === 'issue' ? 'rejected' : 'pending'}`}>{fulfillmentLabel[order.fulfillment ?? 'pending']}</span>
              : <StatusBadge status={order.status} />}
          </li>)}</ul>}
      </DashCard>}
    </div>
    </div>
    </div>
  </section>
}

function BalanceCard({ icon, label, value, accent }: { icon: ReactNode; label: string; value: string; accent: 'orange' | 'blue' }) {
  return <div className={`balance-card is-${accent}`}>
    <span className="balance-icon">{icon}</span>
    <div><p className="balance-label">{label}</p><p className="balance-value">{value}</p></div>
  </div>
}

function Stat({ icon, value, label }: { icon: ReactNode; value: number; label: string }) {
  return <div className="dash-stat"><span className="dash-stat-icon">{icon}</span><strong>{value}</strong><small>{label}</small></div>
}

function DashCard({ title, icon, children, wide, action }: { title: string; icon: ReactNode; children: ReactNode; wide?: boolean; action?: ReactNode }) {
  return <div className={`dash-card ${wide ? 'is-wide' : ''}`}>
    <div className="dash-card-head"><h2>{icon}{title}</h2>{action}</div>
    {children}
  </div>
}

function ProfileCard({ name, phone, email, memberSince, referralCode }: { name: string; phone: string; email: string; memberSince?: Date; referralCode: string | null }) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name, phone })
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => { if (!editing) setForm({ name, phone }) }, [name, phone, editing])

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (form.name.trim().split(/\s+/).length < 2) { setMessage({ ok: false, text: 'Indiquez votre prénom et votre nom.' }); return }
    if (form.phone.replace(/\D/g, '').length < 8) { setMessage({ ok: false, text: 'Numéro de téléphone invalide.' }); return }
    setBusy(true); setMessage(null)
    try { await saveProfile(form.name.trim(), form.phone.trim()); setEditing(false); setMessage({ ok: true, text: 'Informations enregistrées.' }) }
    catch (e) { setMessage({ ok: false, text: authErrorMessage(e) }) }
    finally { setBusy(false) }
  }

  return <DashCard title="Informations personnelles" icon={<UserRound size={18} aria-hidden="true" />}
    action={!editing && <button type="button" className="chip" onClick={() => { setEditing(true); setMessage(null) }}><Pencil size={14} aria-hidden="true" /> Modifier</button>}>
    {editing
      ? <form className="auth-form dash-form" onSubmit={save} noValidate>
          <Field label="Nom complet" name="fullName" icon={UserRound} autoComplete="name" maxLength={100} value={form.name} onChange={e => { const value = e.currentTarget.value; setForm(f => ({ ...f, name: value })) }} />
          <Field label="Téléphone WhatsApp" name="phone" icon={Phone} type="tel" inputMode="tel" autoComplete="tel" maxLength={32} value={form.phone} onChange={e => { const value = e.currentTarget.value; setForm(f => ({ ...f, phone: value })) }} />
          <p className="field-hint">L’adresse e-mail ne peut pas être modifiée ici. Contactez-nous si nécessaire.</p>
          {message && !message.ok && <p className="form-error" role="alert">{message.text}</p>}
          <div className="form-actions">
            <button type="button" className="button button-ghost" onClick={() => { setEditing(false); setMessage(null) }} disabled={busy}><X size={16} aria-hidden="true" /> Annuler</button>
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </form>
      : <>
          <dl className="info-list">
            <div><dt><UserRound size={15} aria-hidden="true" /> Nom</dt><dd>{name || '—'}</dd></div>
            <div><dt><Mail size={15} aria-hidden="true" /> E-mail</dt><dd>{email}</dd></div>
            <div><dt><Phone size={15} aria-hidden="true" /> Téléphone</dt><dd>{phone || '—'}</dd></div>
            <div><dt><CalendarDays size={15} aria-hidden="true" /> Membre depuis</dt><dd>{memberSince ? memberSince.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</dd></div>
            {referralCode && <div><dt><BadgeCheck size={15} aria-hidden="true" /> Code agent</dt><dd><span className="pay-account"><code>{referralCode}</code>
              <button type="button" className="chip" onClick={() => { void navigator.clipboard?.writeText(referralCode); setCopied(true) }}><Copy size={13} aria-hidden="true" />{copied ? 'Copié' : 'Copier'}</button></span></dd></div>}
          </dl>
          {message?.ok && <p className="form-success" role="status"><CheckCircle2 size={16} aria-hidden="true" /> {message.text}</p>}
        </>}
  </DashCard>
}

function SecurityCard({ emailVerified }: { emailVerified: boolean }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [verifySent, setVerifySent] = useState(false)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!current) { setMessage({ ok: false, text: 'Saisissez votre mot de passe actuel.' }); return }
    if (next.length < 8) { setMessage({ ok: false, text: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' }); return }
    if (next !== confirm) { setMessage({ ok: false, text: 'Les deux mots de passe ne correspondent pas.' }); return }
    setBusy(true); setMessage(null)
    try {
      await changePassword(current, next)
      setOpen(false); setCurrent(''); setNext(''); setConfirm('')
      setMessage({ ok: true, text: 'Mot de passe modifié.' })
    } catch (e) {
      const code = (e as { code?: string }).code
      setMessage({ ok: false, text: code === 'auth/invalid-credential' || code === 'auth/wrong-password' ? 'Mot de passe actuel incorrect.' : authErrorMessage(e) })
    } finally { setBusy(false) }
  }

  const verify = async () => {
    try { await sendVerification(); setVerifySent(true) } catch (e) { setMessage({ ok: false, text: authErrorMessage(e) }) }
  }

  return <DashCard title="Sécurité" icon={<ShieldCheck size={18} aria-hidden="true" />}>
    <div className={`verify-line ${emailVerified ? 'is-ok' : ''}`}>
      {emailVerified ? <BadgeCheck size={18} aria-hidden="true" /> : <MailWarning size={18} aria-hidden="true" />}
      <span>{emailVerified ? 'Adresse e-mail vérifiée' : 'Adresse e-mail non vérifiée'}</span>
      {!emailVerified && (verifySent
        ? <small>E-mail envoyé. Ouvrez le lien, puis reconnectez-vous.</small>
        : <button type="button" className="chip" onClick={verify}>Vérifier</button>)}
    </div>
    {open
      ? <form className="auth-form dash-form" onSubmit={submit} noValidate>
          <PasswordField label="Mot de passe actuel" name="current" icon={Lock} autoComplete="current-password" value={current} onChange={e => setCurrent(e.currentTarget.value)} />
          <div>
            <PasswordField label="Nouveau mot de passe" name="next" icon={KeyRound} autoComplete="new-password" value={next} onChange={e => setNext(e.currentTarget.value)} />
            <StrengthMeter value={next} />
          </div>
          <PasswordField label="Confirmer le nouveau mot de passe" name="confirm" icon={KeyRound} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.currentTarget.value)} />
          {message && !message.ok && <p className="form-error" role="alert">{message.text}</p>}
          <div className="form-actions">
            <button type="button" className="button button-ghost" onClick={() => { setOpen(false); setMessage(null) }} disabled={busy}><X size={16} aria-hidden="true" /> Annuler</button>
            <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Changer'}</button>
          </div>
        </form>
      : <>
          <button type="button" className="button button-ghost button-block" onClick={() => { setOpen(true); setMessage(null) }}><KeyRound size={16} aria-hidden="true" /> Changer mon mot de passe</button>
          {message && <p className={message.ok ? 'form-success' : 'form-error'} role="status">{message.ok && <CheckCircle2 size={16} aria-hidden="true" />} {message.text}</p>}
          <p className="field-hint">Mot de passe oublié ? Déconnectez-vous puis utilisez « Mot de passe oublié » sur la page de connexion.</p>
        </>}
  </DashCard>
}

// Customer review: one per account, published on the site only after the admin approves it.
function ReviewCard({ uid, defaultName }: { uid: string; defaultName: string }) {
  const review = useMyReview(uid)
  const [form, setForm] = useState({ name: defaultName, role: '', text: '', rating: 5 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setForm(f => f.name ? f : { ...f, name: defaultName }) }, [defaultName])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (form.name.trim().length < 2) { setError('Indiquez le nom à afficher.'); return }
    if (form.text.trim().length < 10) { setError('Votre avis doit contenir au moins 10 caractères.'); return }
    setBusy(true); setError('')
    try { await submitReview(uid, form) }
    catch (e) { setError(authErrorMessage(e)) }
    finally { setBusy(false) }
  }

  return <DashCard wide title="Mon avis" icon={<MessageSquareQuote size={18} aria-hidden="true" />}>
    {review === undefined ? <p className="dash-empty">Chargement…</p>
      : review ? <div className="my-review">
          <span className={'status ' + (review.published ? 'status-paid' : 'status-pending')}>{review.published ? 'Publié sur le site' : 'En attente de validation'}</span>
          <p className="review-stars" role="img" aria-label={review.rating + ' sur 5'}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</p>
          <blockquote><p>{review.text}</p></blockquote>
          <p className="field-hint">{review.name}{review.role ? ' · ' + review.role : ''}</p>
          <p className="field-hint">{review.published ? 'Merci ! Votre avis est visible sur la page d’accueil.' : 'Merci ! Notre équipe va relire votre avis avant de le publier sur le site.'}</p>
        </div>
      : <form className="auth-form dash-form" onSubmit={submit} noValidate>
          <p className="field-hint">Partagez votre expérience avec Genius Agency. Votre avis sera publié sur le site après validation par notre équipe.</p>
          <Field label="Nom affiché" name="review-name" icon={UserRound} maxLength={80} value={form.name} onChange={e => { const v = e.currentTarget.value; setForm(f => ({ ...f, name: v })) }} />
          <Field label="Activité ou ville (facultatif)" name="review-role" icon={BadgeCheck} maxLength={80} value={form.role} onChange={e => { const v = e.currentTarget.value; setForm(f => ({ ...f, role: v })) }} />
          <fieldset className="rating-field">
            <legend>Votre note</legend>
            <div className="rating-stars">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" className={n <= form.rating ? 'is-on' : ''} aria-label={n + ' sur 5'} aria-pressed={form.rating === n} onClick={() => setForm(f => ({ ...f, rating: n }))}><Star size={26} aria-hidden="true" /></button>)}</div>
          </fieldset>
          <div className="field"><label htmlFor="review-text">Votre avis</label>
            <textarea id="review-text" className="fm-textarea" rows={5} maxLength={600} value={form.text} onChange={e => { const v = e.currentTarget.value; setForm(f => ({ ...f, text: v })) }} placeholder="Ce que vous avez apprécié, le service utilisé…" />
            <p className="field-hint">{form.text.trim().length}/600</p></div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary" disabled={busy}><Send size={18} aria-hidden="true" /> {busy ? 'Envoi…' : 'Envoyer mon avis'}</button>
        </form>}
  </DashCard>
}
