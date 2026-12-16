import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import type { ComponentType } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { ArrowUpFromLine, AtSign, WifiOff, Check, Copy, CreditCard, DatabaseBackup, Download, ExternalLink, Film, GraduationCap, Images, LayoutDashboard, Lock, LogOut, Menu, MessageCircle, PlayCircle, Receipt, RefreshCw, School, Settings2, Share, ShieldCheck, Smartphone, Tag, Users, Wallet, X } from 'lucide-react'
import { GlassCard, Logo, whatsapp } from '../components/ui'
import { Field, PasswordField } from '../components/forms'
import { authErrorMessage, signIn, signOutUser, useAuth } from '../lib/auth'
import { db, firebaseReady } from '../lib/firebase'
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore'
import { formatAmount, rejectOrder, useAllOrders, validateOrder } from '../lib/store'
import type { Order, OrderStatus } from '../lib/store'
import { StatusBadge } from '../components/status'
import { BUNNY_ENABLED } from '../lib/bunny'
import { applyUpdate, isAndroid, isIos, isStandalone, promptInstall, supportsPrompt, useOnline, usePwa } from './pwa'
// Each section is downloaded only when it is opened (lighter admin start).
type SectionProps = { adminUid: string; pendingReviews?: number }
const section = <K extends string>(load: () => Promise<Record<K, ComponentType<SectionProps>>>, name: K) => lazy(() => load().then(m => ({ default: m[name] })))
const Overview = section(() => import('./Overview'), 'Overview')
const DepositsManager = section(() => import('./DepositsManager'), 'DepositsManager')
const ClientsManager = section(() => import('./ClientsManager'), 'ClientsManager')
const FormationsManager = section(() => import('./FormationsManager'), 'FormationsManager')
const ServicesManager = section(() => import('./ServicesManager'), 'ServicesManager')
const SiteContentManager = section(() => import('./SiteContentManager'), 'SiteContentManager')
const ImagesManager = section(() => import('./ImagesManager'), 'ImagesManager')
const PaymentMethodsManager = section(() => import('./PaymentMethodsManager'), 'PaymentMethodsManager')
const BackupManager = section(() => import('./BackupManager'), 'BackupManager')
const AcademyManager = section(() => import('./AcademyManager'), 'AcademyManager')
const VideosManager = section(() => import('./VideoManager'), 'VideosManager')
const MeruManager = section(() => import('./MeruManager'), 'MeruManager')
const GuideManager = section(() => import('./GuideManager'), 'GuideManager')
const WithdrawalsManager = section(() => import('./WithdrawalsManager'), 'WithdrawalsManager')

// Public customer site, opened from the admin bar.
const PUBLIC_SITE_URL = import.meta.env.DEV ? 'http://localhost:5173/' : 'https://geniusagency.net/'

// Sidebar sections. The current one is kept in the address (#depots…) so a refresh stays on it.
const sections = [
  { id: 'tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard, badge: null },
  { id: 'demandes', label: 'Demandes', icon: Receipt, badge: 'orders' },
  { id: 'recharges', label: 'Recharges', icon: Smartphone, badge: 'meru' },
  { id: 'retraits', label: 'Gestion des retraits', icon: ArrowUpFromLine, badge: 'withdrawals' },
  { id: 'depots', label: 'Dépôts', icon: Wallet, badge: 'deposits' },
  { id: 'clients', label: 'Clients et soldes', icon: Users, badge: null },
  { id: 'formations', label: 'Formations', icon: GraduationCap, badge: null },
  { id: 'academy', label: 'Academy (étudiants)', icon: School, badge: null },
  ...(BUNNY_ENABLED ? [{ id: 'videos', label: 'Vidéos (Bunny)', icon: Film, badge: null }] as const : []),
  { id: 'services', label: 'Services et prix', icon: Tag, badge: null },
  { id: 'contenu', label: 'Contenu du site', icon: Settings2, badge: 'reviews' },
  { id: 'images', label: 'Gestion des images', icon: Images, badge: null },
  { id: 'guide', label: 'Guide vidéo', icon: PlayCircle, badge: null },
  { id: 'paiements', label: 'Moyens de paiement', icon: CreditCard, badge: null },
  { id: 'sauvegarde', label: 'Sauvegarde', icon: DatabaseBackup, badge: null },
] as const
type Tab = typeof sections[number]['id']
type CountKey = 'orders' | 'deposits' | 'reviews' | 'meru' | 'withdrawals'
// Avis clients now live inside « Contenu du site », Meru inside « Recharges »: old #avis / #meru links still work.
const tabFromHash = (): Tab => { const h = window.location.hash.slice(1); return h === 'avis' ? 'contenu' : h === 'meru' ? 'recharges' : sections.find(x => x.id === h)?.id ?? 'tableau-de-bord' }

// Items waiting for the admin, shown as badges in the menu.
function usePendingCounts() {
  const [counts, setCounts] = useState<Record<CountKey, number>>({ orders: 0, deposits: 0, reviews: 0, meru: 0, withdrawals: 0 })
  useEffect(() => {
    const firestore = db
    if (!firestore) return
    const watch = (col: string, field: string, value: unknown, key: CountKey) =>
      onSnapshot(query(collection(firestore, col), where(field, '==', value)), snap => setCounts(c => ({ ...c, [key]: snap.size })), () => {})
    const stops = [watch('orders', 'status', 'pending', 'orders'), watch('deposits', 'status', 'pending', 'deposits'), watch('testimonials', 'published', false, 'reviews'), watch('orders', 'fulfillment', 'pending', 'meru'), watch('withdrawals', 'status', 'pending', 'withdrawals')]
    return () => stops.forEach(stop => stop())
  }, [])
  return counts
}
const filters: { id: OrderStatus | 'all'; label: string }[] = [
  { id: 'pending', label: 'À vérifier' }, { id: 'paid', label: 'Validées' }, { id: 'rejected', label: 'Refusées' }, { id: 'all', label: 'Toutes' },
]

// Admin access = a document admins/{uid} exists. That collection cannot be written from any
// website (see firestore.rules); entries are added by the owner in the Firebase console.
type AdminStatus = 'loading' | 'yes' | 'no' | 'error'
function useAdminStatus(uid: string | undefined, attempt: number): AdminStatus {
  const [state, setState] = useState<{ uid?: string; status: AdminStatus }>({ status: 'loading' })
  useEffect(() => {
    if (!db || !uid) return
    let active = true
    setState({ uid, status: 'loading' })
    getDoc(doc(db, 'admins', uid))
      .then(snap => { if (active) setState({ uid, status: snap.exists() ? 'yes' : 'no' }) })
      // permission-denied means "not an admin"; anything else (offline, timeout) must not look like a refusal.
      .catch((e: { code?: string }) => { if (active) setState({ uid, status: e.code === 'permission-denied' ? 'no' : 'error' }) })
    return () => { active = false }
  }, [uid, attempt])
  if (!uid) return 'no'
  return state.uid === uid ? state.status : 'loading'
}

export function Admin() {
  const { user, loading } = useAuth()
  const [attempt, setAttempt] = useState(0)
  const adminStatus = useAdminStatus(user?.uid, attempt)
  const [tab, setTabState] = useState<Tab>(tabFromHash)
  const [menuOpen, setMenuOpen] = useState(false)
  const setTab = (t: Tab) => { setTabState(t); setMenuOpen(false); window.history.replaceState(null, '', '#' + t); window.scrollTo({ top: 0 }) }

  if (!firebaseReady) return <AdminGate><p className="auth-subtitle">Firebase n’est pas configuré.</p></AdminGate>
  if (loading || (user && adminStatus === 'loading')) return <AdminGate><p className="auth-subtitle">Vérification…</p></AdminGate>
  if (user && adminStatus === 'error') return <AdminGate>
    <p className="form-error" role="alert">Impossible de vérifier votre accès. Vérifiez votre connexion internet.</p>
    <button type="button" className="button button-primary button-block" onClick={() => setAttempt(a => a + 1)}>Réessayer</button>
    <button type="button" className="button button-ghost button-block" onClick={() => signOutUser()}>Se déconnecter</button>
  </AdminGate>
  if (!user || adminStatus !== 'yes') return <AdminLogin denied={Boolean(user)} />

  return <AdminShell email={user.email ?? ''} adminUid={user.uid} tab={tab} setTab={setTab} menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
}

export function AdminShell({ email, adminUid, tab, setTab, menuOpen, setMenuOpen }: { email: string; adminUid: string; tab: Tab; setTab: (t: Tab) => void; menuOpen: boolean; setMenuOpen: (open: boolean) => void }) {
  const online = useOnline()
  const counts = usePendingCounts()
  const current = sections.find(x => x.id === tab) ?? sections[0]
  const CurrentIcon = current.icon
  return <div className={'admin-app' + (menuOpen ? ' is-menu-open' : '')}>
    <header className="admin-bar on-dark">
      <button type="button" className="icon-button admin-menu-toggle" aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'} aria-expanded={menuOpen} aria-controls="admin-nav" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
      <div className="admin-bar-brand"><Logo /><span>Administration</span></div>
      <div className="admin-bar-actions">
        <span className="admin-user">{email}</span>
        <a className="button button-ghost admin-small" href={PUBLIC_SITE_URL} target="_blank" rel="noopener"><ExternalLink size={15} aria-hidden="true" /> <span>Voir le site</span></a>
      </div>
    </header>
    <div className="admin-layout">
      <nav id="admin-nav" className="admin-nav on-dark" aria-label="Menu de l’administration">
        {sections.map(({ id, label, icon: Icon, badge }) => { const count = badge ? counts[badge] : 0; return <button key={id} type="button" className="admin-nav-item" aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
          <Icon size={18} aria-hidden="true" /><span>{label}</span>{count > 0 && <span className="admin-nav-badge" aria-label={count + ' en attente'}>{count}</span>}
        </button> })}
        <InstallAppItem />
        <button type="button" className="admin-nav-item admin-nav-logout" onClick={() => signOutUser()}><LogOut size={18} aria-hidden="true" /><span>Déconnexion</span></button>
      </nav>
      {!online && <div className="admin-offline" role="alert"><WifiOff size={18} aria-hidden="true" /><span>Hors ligne : connexion Internet requise. Les actions d’administration sont suspendues jusqu’au retour du réseau.</span></div>}
      {menuOpen && <button type="button" className="admin-nav-backdrop" aria-label="Fermer le menu" onClick={() => setMenuOpen(false)} />}
      <main className="admin-main" id="contenu" inert={!online} aria-busy={!online}>
        <UpdateBanner />
        <h1 className="admin-title"><CurrentIcon size={22} aria-hidden="true" /> {current.label}</h1>
        <Suspense fallback={<p className="optional">Chargement…</p>}>
          {tab === 'tableau-de-bord' ? <Overview adminUid={adminUid} />
            : tab === 'demandes' ? <Orders adminUid={adminUid} />
            : tab === 'recharges' ? <MeruManager adminUid={adminUid} />
            : tab === 'retraits' ? <WithdrawalsManager adminUid={adminUid} />
            : tab === 'depots' ? <DepositsManager adminUid={adminUid} />
            : tab === 'clients' ? <ClientsManager adminUid={adminUid} />
            : tab === 'formations' ? <FormationsManager adminUid={adminUid} />
            : tab === 'academy' ? <AcademyManager adminUid={adminUid} />
            : tab === 'videos' ? <VideosManager adminUid={adminUid} />
            : tab === 'services' ? <ServicesManager adminUid={adminUid} />
            : tab === 'contenu' ? <SiteContentManager adminUid={adminUid} pendingReviews={counts.reviews} />
            : tab === 'images' ? <ImagesManager adminUid={adminUid} />
            : tab === 'guide' ? <GuideManager adminUid={adminUid} />
            : tab === 'sauvegarde' ? <BackupManager adminUid={adminUid} />
            : <PaymentMethodsManager adminUid={adminUid} />}
        </Suspense>
      </main>
    </div>
  </div>
}

// "Installer l'application": automatic prompt (Chrome, Edge, Samsung…), otherwise instructions.
// Hidden when the app is open as installed. In Chromium browsers, no prompt means already installed
// (or not installable here), so nothing is shown. Installing gives no access by itself: the admin
// check (admins/ collection + Firestore rules) runs on every start.
function InstallAppItem() {
  const { canInstall } = usePwa()
  const [help, setHelp] = useState(false)
  if (isStandalone()) return null
  if (canInstall) return <button type="button" className="admin-nav-item admin-nav-install" onClick={() => void promptInstall()}><Download size={18} aria-hidden="true" /><span>Installer l’application</span></button>
  const text = isIos()
    ? <>Dans Safari, touchez <Share size={14} aria-label="Partager" /> puis « Sur l’écran d’accueil ».</>
    : supportsPrompt() ? null
    : isAndroid() ? <>Ouvrez le menu du navigateur (⋮) puis « Installer » ou « Ajouter à l’écran d’accueil ». Si l’option manque, ouvrez cette page dans Chrome.</>
    : <>Sur ordinateur, ouvrez cette page dans Chrome ou Edge, puis cliquez sur l’icône d’installation dans la barre d’adresse. Sur Mac avec Safari : menu Fichier, puis « Ajouter au Dock ».</>
  if (!text) return null
  return <>
    <button type="button" className="admin-nav-item admin-nav-install" aria-expanded={help} onClick={() => setHelp(!help)}><Download size={18} aria-hidden="true" /><span>Installer l’application</span></button>
    {help && <p className="admin-install-help">{text}</p>}
  </>
}

function UpdateBanner() {
  const { hasUpdate } = usePwa()
  if (!hasUpdate) return null
  return <div className="admin-update" role="status">
    <RefreshCw size={16} aria-hidden="true" /><span>Une nouvelle version de l’administration est prête.</span>
    <button type="button" className="button button-primary admin-small" onClick={applyUpdate}>Mettre à jour</button>
  </div>
}

function AdminGate({ children }: { children: ReactNode }) {
  return <div className="admin-login">
    <div className="admin-login-card">
      <div className="admin-login-badge"><ShieldCheck size={26} aria-hidden="true" /></div>
      <p className="admin-login-kicker">GENIUS AGENCY</p>
      <h1>Administration</h1>
      {children}
    </div>
  </div>
}

function AdminLogin({ denied }: { denied: boolean }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  // Signed in, but this account is not in the admin list: refuse and sign out.
  useEffect(() => {
    if (!denied) return
    setError('Ce compte n’a pas accès à l’administration.')
    void signOutUser()
  }, [denied])

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!email.trim() || !password) { setError('Saisissez votre e-mail et votre mot de passe.'); return }
    setBusy(true); setError('')
    try { await signIn(email.trim(), password) }
    catch (e) { setError(authErrorMessage(e)) }
    finally { setBusy(false) }
  }

  return <AdminGate>
    <p className="auth-subtitle">Accès réservé à l’équipe Genius Agency.</p>
    <form className="auth-form" onSubmit={submit} noValidate>
      <Field label="E-mail" name="admin-email" icon={AtSign} type="email" autoComplete="username" value={email} onChange={e => setEmail(e.currentTarget.value)} autoFocus />
      <PasswordField label="Mot de passe" name="admin-password" icon={Lock} autoComplete="current-password" value={password} onChange={e => setPassword(e.currentTarget.value)} />
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary button-block" type="submit" disabled={busy}>{busy ? 'Connexion…' : 'Accéder au tableau de bord'}</button>
    </form>
  </AdminGate>
}

function Orders({ adminUid }: { adminUid: string }) {
  const { orders: all, error } = useAllOrders(true)
  // Recharges (Meru, Wise…) have their own section (they are paid already and only need to be sent).
  const orders = useMemo(() => all?.filter(o => o.kind !== 'meru' && o.kind !== 'recharge') ?? null, [all])
  const [filter, setFilter] = useState<OrderStatus | 'all'>('pending')
  const [busyId, setBusyId] = useState('')
  const [actionError, setActionError] = useState('')
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders?.length ?? 0, pending: 0, paid: 0, rejected: 0 }
    orders?.forEach(o => { c[o.status]++ })
    return c
  }, [orders])
  const visible = (orders ?? []).filter(o => filter === 'all' || o.status === filter)

  const act = async (order: Order, action: 'validate' | 'reject') => {
    let reason = ''
    if (action === 'reject') {
      reason = window.prompt('Raison du refus (visible par le client) :', 'Paiement introuvable') ?? ''
      if (!reason) return
    } else if (!window.confirm(`Valider le paiement de ${order.userName} pour « ${order.itemName} » ?`)) return
    setBusyId(order.id); setActionError('')
    try { action === 'validate' ? await validateOrder(order, adminUid) : await rejectOrder(order, reason, adminUid) }
    catch { setActionError('Action impossible. Vérifiez votre connexion et les règles Firestore.') }
    finally { setBusyId('') }
  }

  return <>
    <div className="chip-row filter-row">{filters.map(f => <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => setFilter(f.id)}>
      {f.label} <span className="chip-count">{counts[f.id]}</span></button>)}</div>
    {error && <p className="form-error">Impossible de charger les demandes : {error}</p>}
    {actionError && <p className="form-error">{actionError}</p>}
    {orders === null ? <p className="optional">Chargement…</p> : visible.length === 0 ? <GlassCard><p>Aucune demande dans cette catégorie.</p></GlassCard> :
      <div className="admin-orders">{visible.map(order => <GlassCard key={order.id} className="admin-order">
        <div className="admin-order-head">
          <div><strong>{order.itemName}</strong><small>N° {order.id.slice(0, 8).toUpperCase()}{order.createdAt ? ` · ${order.createdAt.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</small></div>
          <StatusBadge status={order.status} />
        </div>
        <dl className="summary-list">
          <div><dt>Client</dt><dd>{order.userName}</dd></div>
          <div><dt>Téléphone</dt><dd><a className="inline-link" href={whatsapp(`Bonjour ${order.userName}, concernant votre demande N° ${order.id.slice(0, 8).toUpperCase()} (${order.itemName}) :`, order.userPhone.replace(/\D/g, ''))}><MessageCircle size={14} aria-hidden="true" /> {order.userPhone}</a></dd></div>
          <div><dt>Montant</dt><dd>{formatAmount(order.amount, order.currency)}</dd></div>
          <div><dt>Moyen</dt><dd>{order.method}</dd></div>
          <div><dt>Référence</dt><dd>{order.reference ? <span className="pay-account"><code>{order.reference}</code><button type="button" className="chip" onClick={() => navigator.clipboard?.writeText(order.reference)}><Copy size={13} aria-hidden="true" /></button></span> : <span className="optional">Non fournie</span>}</dd></div>
          {order.referredBy && <div><dt>Agent</dt><dd>Parrainé</dd></div>}
          {order.rejectReason && <div><dt>Raison</dt><dd>{order.rejectReason}</dd></div>}
        </dl>
        {order.status === 'pending' && <div className="form-actions">
          <button type="button" className="button button-ghost" disabled={busyId === order.id} onClick={() => act(order, 'reject')}><X size={16} aria-hidden="true" /> Refuser</button>
          <button type="button" className="button button-primary" disabled={busyId === order.id} onClick={() => act(order, 'validate')}><Check size={18} aria-hidden="true" /> {busyId === order.id ? 'Validation…' : 'Valider le paiement'}</button>
        </div>}
      </GlassCard>)}</div>}
  </>
}
