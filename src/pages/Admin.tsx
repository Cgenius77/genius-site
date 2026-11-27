import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, MessageCircle, Save, X } from 'lucide-react'
import { formations } from '../data/formations'
import { paymentMethods } from '../data/payments'
import { GlassCard, Section, whatsapp } from '../components/ui'
import { useAuth } from '../lib/auth'
import { formatAmount, rejectOrder, saveCatalog, useAllOrders, useCatalog, validateOrder } from '../lib/store'
import type { Catalog, Order, OrderStatus } from '../lib/store'
import { StatusBadge } from './Account'
import { href } from '../router'

type Tab = 'orders' | 'settings'
const filters: { id: OrderStatus | 'all'; label: string }[] = [
  { id: 'pending', label: 'À vérifier' }, { id: 'paid', label: 'Validées' }, { id: 'rejected', label: 'Refusées' }, { id: 'all', label: 'Toutes' },
]

export function Admin() {
  const { user, profile, loading } = useAuth()
  const [tab, setTab] = useState<Tab>('orders')
  if (loading) return <Section id="admin" heading="h1" label="ADMINISTRATION" title="Espace administrateur"><p className="optional">Chargement…</p></Section>
  if (!user || profile?.role !== 'admin') return <Section id="admin" heading="h1" label="ADMINISTRATION" title="Accès réservé" description="Cette page est réservée à l’administrateur de Genius Agency.">
    <a className="button button-primary" href={href(user ? 'compte' : 'connexion')}>{user ? 'Retour à mon compte' : 'Se connecter'}</a>
  </Section>
  return <Section id="admin" heading="h1" label="ADMINISTRATION" title="Espace administrateur">
    <div className="tabs" role="tablist">
      <button role="tab" aria-selected={tab === 'orders'} className="tab" onClick={() => setTab('orders')}>Demandes</button>
      <button role="tab" aria-selected={tab === 'settings'} className="tab" onClick={() => setTab('settings')}>Prix et paiements</button>
    </div>
    {tab === 'orders' ? <Orders adminUid={user.uid} /> : <Settings />}
  </Section>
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
