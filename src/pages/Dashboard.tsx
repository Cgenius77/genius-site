import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownToLine, ArrowRight, Bell, ArrowUpFromLine, BadgeCheck, CalendarDays, CheckCircle2, Copy, GraduationCap, History, KeyRound, ShoppingBag, Smartphone, LayoutDashboard, Lock, LogOut, Mail, MailWarning, MessageSquareQuote, Pencil, Phone, PlayCircle, PlusCircle, Receipt, Send, ShieldCheck, Star, UserRound, X } from 'lucide-react'
import { AuthLayout, Field, PasswordField, StrengthMeter } from '../components/forms'
import { StatusBadge } from '../components/status'
import { WalletCard } from '../components/wallet-card'
import { whatsapp } from '../components/ui'
import { firebaseReady } from '../lib/firebase'
import { authErrorMessage, signOutUser, useAuth } from '../lib/auth'
import { changePassword, formatMoney, saveProfile, sendVerification, useWallet } from '../lib/account'
import { formatAmount, useMyEnrollments, useMyOrders } from '../lib/store'
import type { Order } from '../lib/store'
import { useMyDeposits } from '../lib/payments'
import { submitReview, useMyReview } from '../lib/site'
import { formatUsd, fulfillmentLabel } from '../lib/meru'
import { useMyWithdrawals, withdrawalLabel } from '../lib/withdrawals'
import { href, routeParam } from '../router'
import { useFormation } from '../lib/formations'
import { useMyProgress } from '../lib/progress'
import { markRead, saveNotifPref, useMyNotifications, useNotifPrefs, useNotifSettings, NOTIF_KINDS } from '../lib/notifications'
import { useMyCertificates } from '../lib/exams'

// Messages from the Genius Agency team. Opening one marks it as read.
function NotificationsCard({ uid }: { uid: string }) {
  const items = useMyNotifications(uid)
  const [open, setOpen] = useState<string | null>(null)
  if (items.length === 0) return null
  const unread = items.filter(n => !n.read).length
  return <DashCard title={unread ? `Notifications (${unread} nouvelle${unread > 1 ? 's' : ''})` : 'Notifications'} icon={<Bell size={18} aria-hidden="true" />} wide>
    <ul className="notif-list">{items.slice(0, 10).map(n => <li key={n.id} className={n.read ? '' : 'is-unread'}>
      <button type="button" aria-expanded={open === n.id} onClick={() => { setOpen(open === n.id ? null : n.id); if (!n.read) void markRead(n.id).catch(() => {}) }}>
        <strong>{n.title}</strong><small>{new Date(n.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</small>
      </button>
      {open === n.id && <div className="notif-body">{n.body && <p>{n.body}</p>}{n.link && n.link.startsWith('/') && <a className="text-link" href={n.link}>Ouvrir <ArrowRight size={15} aria-hidden="true" /></a>}</div>}
    </li>)}</ul>
  </DashCard>
}
import type { Enrollment } from '../lib/store'

// The student's formations with their real progress (lessons marked as finished / lessons of the formation).
// Each formation is read by id, so a formation hidden from the catalogue still shows for its students.
function MyCourses({ uid, enrollments }: { uid: string; enrollments: Enrollment[] }) {
  const progress = useMyProgress(uid)
  const sorted = [...enrollments].sort((a, b) => (progress[b.formationId]?.updatedAt ?? 0) - (progress[a.formationId]?.updatedAt ?? 0))
  return <><ul className="my-courses">{sorted.map(e => <MyCourse key={e.id} enrollment={e} progress={progress[e.formationId]} />)}</ul><MyCertificates uid={uid} /><NotifPrefs uid={uid} /></>
}

// Optional automatic notifications the student can turn off (the others confirm actions on their account).
function NotifPrefs({ uid }: { uid: string }) {
  const settings = useNotifSettings()
  const prefs = useNotifPrefs(uid)
  const [err, setErr] = useState('')
  const kinds = NOTIF_KINDS.filter(k => k.optional && settings?.[k.key] !== false)
  if (!settings || kinds.length === 0) return null
  return <div className="my-certs"><p className="outline-title">Notifications</p><ul>{kinds.map(k => { const key = k.key as 'lecon' | 'rappel' | 'termine'; return <li key={key}>
    <Bell size={18} aria-hidden="true" /><div><strong>{k.label}</strong><small>{prefs[key] ? 'Activée' : 'Désactivée'}</small></div>
    <button type="button" className={`chip${prefs[key] ? ' chip-active' : ''}`} aria-pressed={prefs[key]} onClick={() => { setErr(''); saveNotifPref(uid, key, !prefs[key]).catch(() => setErr('Impossible d’enregistrer, réessayez.')) }}>{prefs[key] ? 'Désactiver' : 'Activer'}</button>
  </li> })}</ul>{err && <p className="form-error" role="status">{err}</p>}</div>
}

// Certificates issued by the server (phase 09). Each opens its public verification page, where the holder downloads the PDF.
function MyCertificates({ uid }: { uid: string }) {
  const certs = useMyCertificates(uid)
  if (!certs || certs.length === 0) return null
  return <div className="my-certs"><p className="outline-title">Mes certificats</p><ul>{certs.map(c => <li key={c.code}>
    <BadgeCheck size={18} aria-hidden="true" /><div><strong>{c.formationTitle}</strong><small>{c.status === 'revoked' ? 'Révoqué' : `N° ${c.code} · ${new Date(c.issuedAt).toLocaleDateString('fr-FR')}`}</small></div>
    {c.status === 'valid' && <a className="text-link" href={`/certificat/${c.code}`}>Voir / télécharger <ArrowRight size={15} aria-hidden="true" /></a>}
  </li>)}</ul></div>
}

function MyCourse({ enrollment: e, progress: p }: { enrollment: Enrollment; progress?: { completed: string[]; lastLessonId: string } }) {
  const suspended = e.status === 'suspended'
  const { formation: f } = useFormation(e.formationId)
  const total = f?.lessonCount ?? 0
  const done = p ? Math.min(p.completed.length, total) : 0
  const percent = total ? Math.round(done / total * 100) : 0
  return <li>
    <a className="my-course" href={`/cours/${e.formationId}`}>
      {f?.thumb ? <img src={f.thumb} alt="" loading="lazy" /> : <span className="my-course-ph"><GraduationCap size={22} aria-hidden="true" /></span>}
      <span className="my-course-info"><strong>{f?.title || e.formationName}</strong>
        {total > 0 ? <><span className="my-course-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={`Progression : ${percent} %`}><span style={{ width: `${percent}%` }} /></span>
          <small>{percent === 100 ? 'Terminée' : `${percent} % · ${done}/${total} leçons`}</small></> : <small>Leçons bientôt disponibles</small>}
      </span>
      {suspended ? <span className="chip chip-danger">Accès suspendu</span> : <span className="chip"><PlayCircle size={14} aria-hidden="true" /> {p?.lastLessonId ? 'Continuer' : 'Commencer'}</span>}
    </a>
  </li>
}

const roleLabel = { client: 'Client', agent: 'Agent affilié' }

// Client space sections: /compte (overview), /compte/formations, /compte/historique…
const dashTabs = [
  { id: 'apercu', label: 'Aperçu', icon: LayoutDashboard },
  { id: 'formations', label: 'Mes formations', icon: GraduationCap },
  { id: 'historique', label: 'Historique des transactions', short: 'Historique', icon: History },
  { id: 'demandes', label: 'Mes demandes', icon: Receipt },
  { id: 'avis', label: 'Mon avis', icon: MessageSquareQuote },
  { id: 'profil', label: 'Profil et sécurité', icon: UserRound },
] as const
type DashTab = typeof dashTabs[number]['id']
// /compte/depots (old address of the deposits tab) opens the transaction history.
const currentTab = (): DashTab => { const p = routeParam(); return p === 'depots' ? 'historique' : dashTabs.find(t => t.id === p)?.id ?? 'apercu' }

export function Dashboard() {
  const { user, profile, loading } = useAuth()
  const wallet = useWallet(user?.uid)
  const { orders } = useMyOrders(user?.uid)
  const enrollments = useMyEnrollments(user?.uid)
  const deposits = useMyDeposits(user?.uid)
  const { items: withdrawals } = useMyWithdrawals(user?.uid)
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
        <h1 id="dash-title">Mon compte</h1>
        <p className="dash-sub">{profile ? roleLabel[profile.role] : 'Client'}{profile?.role === 'agent' && <BadgeCheck size={16} className="dash-badge" aria-label="Agent vérifié" />}</p>
      </div>
    </header>

    <div className="dash-layout">
    <nav className="dash-nav" aria-label="Espace client">
      {dashTabs.map(({ id, label, icon: Icon, ...t }) => <a key={id} href={id === 'apercu' ? '/compte' : `/compte/${id}`} aria-current={tab === id ? 'page' : undefined}>
        <Icon size={18} aria-hidden="true" />{'short' in t ? <><span className="dash-label-long">{label}</span><span className="dash-label-short">{t.short}</span></> : <span>{label}</span>}
        {id === 'demandes' && pending > 0 && <span className="dash-nav-count">{pending}</span>}
      </a>)}
      <button type="button" className="dash-nav-logout" onClick={() => signOutUser()}><LogOut size={18} aria-hidden="true" /><span>Se déconnecter</span></button>
    </nav>

    <div className="dash-content">
    {tab === 'apercu' && <>
    <WalletCard wallet={wallet} customer={{ uid: user.uid, firstName, name, email: user.email ?? '', phone: profile?.phone ?? '' }} />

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
      {tab === 'apercu' && <NotificationsCard uid={user.uid} />}
      {(tab === 'apercu' || tab === 'formations') && <DashCard title="Mes formations" icon={<GraduationCap size={18} aria-hidden="true" />} wide={tab === 'formations'}>
        {enrollments.length ? <MyCourses uid={user.uid} enrollments={enrollments} /> : <p className="dash-empty">Aucune formation active pour le moment.</p>}
        <a className="text-link" href={href('formations')}>Voir les formations <ArrowRight size={15} aria-hidden="true" /></a>
      </DashCard>}

      {tab === 'historique' && <TransactionHistory deposits={deposits} withdrawals={withdrawals} orders={orders} />}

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

type Deposits = ReturnType<typeof useMyDeposits>
type Withdrawals = ReturnType<typeof useMyWithdrawals>['items']
const day = (t?: { toDate(): Date }) => t ? t.toDate().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : 'À l’instant'
const shortAccount = (a: string) => a.length > 20 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a

// Deposits and withdrawals in one list, most recent first.
function TransactionHistory({ deposits, withdrawals, orders }: { deposits: Deposits; withdrawals: Withdrawals; orders: Order[] | null }) {
  const [filter, setFilter] = useState<'all' | 'in' | 'out' | 'buy'>('all')
  const loading = deposits === null || withdrawals === null || orders === null
  const show = (f: typeof filter) => filter === 'all' || filter === f
  const rows = [
    ...(!show('buy') ? [] : (orders ?? []).map(o => {
      const meru = o.kind === 'meru', wallet = o.paidWith === 'wallet'
      const Icon = meru ? Smartphone : o.kind === 'formation' ? GraduationCap : ShoppingBag
      const refused = o.status === 'rejected'
      return { key: 'o' + o.id, time: o.createdAt?.toMillis() ?? Date.now(), node: <li key={'o' + o.id} className="tx-row">
        <span className="tx-icon is-buy" aria-hidden="true"><Icon size={18} /></span>
        <div><strong>{meru ? `Recharge Meru · ${o.meruTag ?? ''}` : o.kind === 'formation' ? `Formation · ${o.itemName}` : o.itemName}</strong>
          <small>N° {o.id.slice(0, 8).toUpperCase()} · {wallet ? 'Payé avec le solde' : o.method}{o.reference ? ` · ID ${o.reference}` : ''} · {day(o.createdAt)}</small>
          {meru && <small>Vous recevez {formatUsd(o.meruUsd ?? 0)} sur Meru</small>}
          {meru && o.fulfillment === 'issue' && o.fulfillmentNote && <small className="reject-reason">{o.fulfillmentNote}</small>}
          {o.status === 'rejected' && o.rejectReason && <small className="reject-reason">{o.rejectReason}</small>}</div>
        <div className="tx-side"><strong className={`tx-amount ${refused ? 'is-void' : 'is-out'}`}>{o.amount === null ? '—' : `${wallet ? '− ' : ''}${formatAmount(o.amount, o.currency)}`}</strong>
          {meru ? <span className={`status status-${o.fulfillment === 'done' ? 'paid' : o.fulfillment === 'issue' ? 'rejected' : 'pending'}`}>{fulfillmentLabel[o.fulfillment ?? 'pending']}</span>
            : <StatusBadge status={o.status} />}</div>
      </li> }
    })),
    ...(!show('in') ? [] : (deposits ?? []).map(d => ({ key: 'd' + d.id, time: d.createdAt?.toMillis() ?? Date.now(), node: <li key={'d' + d.id} className="tx-row">
      <span className="tx-icon is-in" aria-hidden="true"><ArrowDownToLine size={18} /></span>
      <div><strong>Dépôt · {d.methodName}</strong><small>ID {d.reference} · {day(d.createdAt)}</small>
        {d.status === 'rejected' && d.rejectReason && <small className="reject-reason">{d.rejectReason}</small>}</div>
      <div className="tx-side"><strong className="tx-amount is-in">+ {formatMoney(d.amount, d.currency)}</strong>
        <span className={`status status-${d.status === 'approved' ? 'paid' : d.status}`}>{d.status === 'approved' ? 'Crédité' : d.status === 'rejected' ? 'Refusé' : 'En vérification'}</span></div>
    </li> }))),
    ...(!show('out') ? [] : (withdrawals ?? []).map(w => ({ key: 'w' + w.id, time: w.createdAt?.toMillis() ?? Date.now(), node: <li key={'w' + w.id} className="tx-row">
      <span className="tx-icon is-out" aria-hidden="true"><ArrowUpFromLine size={18} /></span>
      <div><strong>Retrait · {w.methodName}{w.network ? ` ${w.network}` : ''}</strong><small>N° {w.id.slice(0, 8).toUpperCase()} · {shortAccount(w.account)} · {day(w.createdAt)}</small>
        {w.received !== undefined && w.fee ? <small>Frais {formatMoney(w.fee, w.currency)} · reçu {formatMoney(w.received, w.currency)}</small> : null}
        {w.status === 'refused' && w.refuseReason && <small className="reject-reason">{w.refuseReason}</small>}</div>
      <div className="tx-side"><strong className={`tx-amount ${w.status === 'refused' ? 'is-void' : 'is-out'}`}>− {formatMoney(w.amount, w.currency ?? 'HTG')}</strong>
        <span className={`status status-${w.status === 'paid' ? 'paid' : w.status === 'refused' ? 'rejected' : 'pending'}`}>{withdrawalLabel[w.status]}</span></div>
    </li> }))),
  ].sort((a, b) => b.time - a.time)
  const filters = [{ id: 'all', label: 'Tout' }, { id: 'buy', label: 'Achats' }, { id: 'in', label: 'Dépôts' }, { id: 'out', label: 'Retraits' }] as const

  return <DashCard wide title="Historique des transactions" icon={<History size={18} aria-hidden="true" />} action={<a className="chip" href="/depot"><PlusCircle size={14} aria-hidden="true" /> Déposer</a>}>
    <div className="chip-row tx-filters" role="group" aria-label="Filtrer les transactions">{filters.map(f =>
      <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</button>)}</div>
    {loading ? <p className="dash-empty">Chargement…</p> : rows.length === 0
      ? <p className="dash-empty">{filter === 'in' ? 'Aucun dépôt pour le moment.' : filter === 'out' ? 'Aucun retrait pour le moment.' : filter === 'buy' ? 'Aucun achat pour le moment.' : 'Aucune transaction pour le moment.'}</p>
      : <ul className="order-list tx-list">{rows.map(r => r.node)}</ul>}
  </DashCard>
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
          <p className="review-stars" role="img" aria-label={review.rating + ' sur 5'}>{[1, 2, 3, 4, 5].map(n => <Star key={n} size={16} aria-hidden="true" className={n <= review.rating ? 'is-on' : ''} />)}</p>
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
