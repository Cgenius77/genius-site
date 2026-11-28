import { useEffect, useMemo, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { AtSign, Check, Copy, ExternalLink, Lock, LogOut, MessageCircle, Save, ShieldCheck, X } from 'lucide-react'
import { formations } from '../data/formations'
import { paymentMethods } from '../data/payments'
import { GlassCard, Logo, whatsapp } from '../components/ui'
import { Field, PasswordField } from '../components/forms'
import { authErrorMessage, signIn, signOutUser, useAuth } from '../lib/auth'
import { db, firebaseReady } from '../lib/firebase'
import { doc, getDoc } from 'firebase/firestore'
import { formatAmount, rejectOrder, saveCatalog, useAllOrders, useCatalog, validateOrder } from '../lib/store'
import type { Catalog, Order, OrderStatus } from '../lib/store'
import { StatusBadge } from '../components/status'
import { GalleryManager } from './GalleryManager'
import { ClientsManager } from './ClientsManager'

// Public customer site, opened from the admin bar.
const PUBLIC_SITE_URL = import.meta.env.DEV ? 'http://localhost:5173/' : 'https://genius-agency-dd98a.web.app/'

type Tab = 'orders' | 'clients' | 'settings' | 'gallery'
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
  const [tab, setTab] = useState<Tab>('orders')

  if (!firebaseReady) return <AdminGate><p className="auth-subtitle">Firebase n’est pas configuré.</p></AdminGate>
  if (loading || (user && adminStatus === 'loading')) return <AdminGate><p className="auth-subtitle">Vérification…</p></AdminGate>
  if (user && adminStatus === 'error') return <AdminGate>
    <p className="form-error" role="alert">Impossible de vérifier votre accès. Vérifiez votre connexion internet.</p>
    <button type="button" className="button button-primary button-block" onClick={() => setAttempt(a => a + 1)}>Réessayer</button>
    <button type="button" className="button button-ghost button-block" onClick={() => signOutUser()}>Se déconnecter</button>
  </AdminGate>
  if (!user || adminStatus !== 'yes') return <AdminLogin denied={Boolean(user)} />

  return <div className="admin-app">
    <header className="admin-bar">
      <div className="admin-bar-brand"><Logo /><span>Administration</span></div>
      <div className="admin-bar-actions">
        <span className="admin-user">{user.email}</span>
        <a className="button button-ghost admin-small" href={PUBLIC_SITE_URL} target="_blank" rel="noopener"><ExternalLink size={15} aria-hidden="true" /> Voir le site</a>
        <button type="button" className="button button-ghost admin-small" onClick={() => signOutUser()}><LogOut size={15} aria-hidden="true" /> Déconnexion</button>
      </div>
    </header>
    <main className="admin-main shell" id="contenu">
      <h1 className="checkout-title">Tableau de bord</h1>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'orders'} className="tab" onClick={() => setTab('orders')}>Demandes</button>
        <button role="tab" aria-selected={tab === 'clients'} className="tab" onClick={() => setTab('clients')}>Clients et soldes</button>
        <button role="tab" aria-selected={tab === 'settings'} className="tab" onClick={() => setTab('settings')}>Prix et paiements</button>
        <button role="tab" aria-selected={tab === 'gallery'} className="tab" onClick={() => setTab('gallery')}>Galerie</button>
      </div>
      {tab === 'orders' ? <Orders adminUid={user.uid} /> : tab === 'clients' ? <ClientsManager /> : tab === 'settings' ? <Settings /> : <GalleryManager />}
    </main>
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
  const { orders, error } = useAllOrders(true)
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

function Settings() {
  const catalog = useCatalog()
  const [draft, setDraft] = useState<Catalog>(catalog)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  useEffect(() => setDraft(catalog), [catalog])

  const setPrice = (id: string, value: string) => setDraft(d => ({ ...d, prices: { ...d.prices, [id]: value.trim() === '' ? null : Math.max(0, Number(value)) } }))
  const setPayment = (id: string, key: 'account' | 'holder', value: string) => setDraft(d => ({ ...d, payments: { ...d.payments, [id]: { account: d.payments[id]?.account ?? '', holder: d.payments[id]?.holder ?? '', [key]: value } } }))

  const save = async () => {
    setState('saving')
    try { await saveCatalog(draft); setState('saved') } catch { setState('error') }
  }

  return <div className="settings-grid">
    <GlassCard className="auth-card">
      <h3>Prix des formations</h3>
      <p className="field-hint">Laissez vide pour afficher « Prix à confirmer ».</p>
      {formations.map(f => <div className="field" key={f.id}>
        <label htmlFor={`price-${f.id}`}>{f.name} <span className="optional">({f.currency})</span></label>
        <div className="field-control"><input id={`price-${f.id}`} type="number" inputMode="numeric" min={0} step={50} value={draft.prices[f.id] ?? ''} onChange={e => setPrice(f.id, e.currentTarget.value)} /></div>
      </div>)}
    </GlassCard>
    <GlassCard className="auth-card">
      <h3>Moyens de paiement</h3>
      <p className="field-hint">Numéros et adresses affichés aux clients au moment de payer.</p>
      {paymentMethods.map(m => <fieldset className="pay-fieldset" key={m.id}>
        <legend>{m.name}</legend>
        <div className="field"><label htmlFor={`acc-${m.id}`}>{m.id === 'usdt' ? 'Adresse du portefeuille' : m.id === 'paypal' ? 'E-mail PayPal' : 'Numéro'}</label>
          <div className="field-control"><input id={`acc-${m.id}`} value={draft.payments[m.id]?.account ?? ''} onChange={e => setPayment(m.id, 'account', e.currentTarget.value)} /></div></div>
        <div className="field"><label htmlFor={`hold-${m.id}`}>Nom du titulaire</label>
          <div className="field-control"><input id={`hold-${m.id}`} value={draft.payments[m.id]?.holder ?? ''} onChange={e => setPayment(m.id, 'holder', e.currentTarget.value)} /></div></div>
      </fieldset>)}
    </GlassCard>
    <div className="settings-save">
      {state === 'saved' && <p className="form-success" role="status"><Check size={16} aria-hidden="true" /> Modifications enregistrées. Le site est à jour.</p>}
      {state === 'error' && <p className="form-error" role="alert">Échec de l’enregistrement. Vérifiez les règles Firestore.</p>}
      <button type="button" className="button button-primary" onClick={save} disabled={state === 'saving'}><Save size={18} aria-hidden="true" /> {state === 'saving' ? 'Enregistrement…' : 'Enregistrer'}</button>
    </div>
  </div>
}
