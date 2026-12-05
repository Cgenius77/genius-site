import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { AlertTriangle, Check, Copy, MessageCircle, Save } from 'lucide-react'
import { GlassCard, whatsapp } from '../components/ui'
import { formatHtg, formatUsd, fulfillmentLabel, meruQuote, saveMeruSettings, setFulfillment, useMeruOrders, useMeruSettings } from '../lib/meru'
import type { Fulfillment, MeruOrder } from '../lib/meru'

const filters: { id: Fulfillment | 'all'; label: string }[] = [
  { id: 'pending', label: 'À effectuer' }, { id: 'issue', label: 'À régler' }, { id: 'done', label: 'Effectuées' }, { id: 'all', label: 'Toutes' },
]

export function MeruManager({ adminUid }: { adminUid: string }) {
  return <>
    <MeruSettingsForm adminUid={adminUid} />
    <MeruOrders adminUid={adminUid} />
  </>
}

function MeruSettingsForm({ adminUid }: { adminUid: string }) {
  const settings = useMeruSettings()
  const [form, setForm] = useState({ rate: '', feePercent: '', min: '', max: '', enabled: false })
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (settings) setForm({ rate: String(settings.rate), feePercent: String(settings.feePercent), min: String(settings.min), max: String(settings.max), enabled: settings.enabled })
  }, [settings])

  const parsed = { rate: Number(form.rate.replace(',', '.')), feePercent: Number(form.feePercent.replace(',', '.')), min: Number(form.min), max: Number(form.max), enabled: form.enabled }
  const valid = parsed.rate > 0 && parsed.rate <= 100000 && parsed.feePercent >= 0 && parsed.feePercent <= 50 && form.feePercent !== ''
    && Number.isInteger(parsed.min) && parsed.min >= 1 && Number.isInteger(parsed.max) && parsed.max >= parsed.min
  const example = valid ? meruQuote(Math.max(parsed.min, 3000), parsed) : null

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!valid) { setStatus('Vérifiez les valeurs : taux > 0, frais entre 0 et 50 %, minimum et maximum en nombres entiers.'); return }
    setBusy(true); setStatus('')
    try { await saveMeruSettings(parsed, adminUid); setStatus('Enregistré. Le site utilise le nouveau taux immédiatement.') }
    catch (e) {
      setStatus((e as { code?: string }).code === 'permission-denied'
        ? 'Enregistrement refusé par les règles de sécurité (règles Meru pas encore publiées, ou valeurs invalides).'
        : 'Enregistrement impossible. Vérifiez votre connexion.')
    }
    finally { setBusy(false) }
  }
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value
    setForm(f => ({ ...f, [key]: value }))
  }

  return <GlassCard className="admin-card">
    <h2>Taux et frais</h2>
    <p className="optional">Le client saisit un montant en gourdes ; le site calcule les dollars reçus : montant ÷ taux, moins les frais.</p>
    {settings === undefined ? <p className="optional">Chargement…</p> : <form className="meru-admin-form" onSubmit={save} noValidate>
      <label>Taux (HTG pour $1)<input inputMode="decimal" value={form.rate} onChange={set('rate')} placeholder="145" /></label>
      <label>Frais de service (%)<input inputMode="decimal" value={form.feePercent} onChange={set('feePercent')} placeholder="7" /></label>
      <label>Minimum (HTG)<input inputMode="numeric" value={form.min} onChange={set('min')} placeholder="500" /></label>
      <label>Maximum (HTG)<input inputMode="numeric" value={form.max} onChange={set('max')} placeholder="150000" /></label>
      <label className="meru-admin-toggle"><input type="checkbox" checked={form.enabled} onChange={set('enabled')} /> Service ouvert aux clients</label>
      {example && <p className="meru-admin-example">Exemple : le client paie {formatHtg(Math.max(parsed.min, 3000))} → conversion {formatUsd(example.conversion)}, frais {formatUsd(example.fee)}, il reçoit <strong>{formatUsd(example.received)}</strong>.</p>}
      {status && <p className={status.startsWith('Enregistré') ? 'form-success' : 'form-error'} role="status">{status}</p>}
      <button type="submit" className="button button-primary" disabled={busy}><Save size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>}
  </GlassCard>
}

function MeruOrders({ adminUid }: { adminUid: string }) {
  const { orders, error } = useMeruOrders(true)
  const [filter, setFilter] = useState<Fulfillment | 'all'>('pending')
  const [busyId, setBusyId] = useState('')
  const [actionError, setActionError] = useState('')
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders?.length ?? 0, pending: 0, issue: 0, done: 0 }
    orders?.forEach(o => { c[o.fulfillment ?? 'pending']++ })
    return c
  }, [orders])
  const visible = (orders ?? []).filter(o => filter === 'all' || (o.fulfillment ?? 'pending') === filter)

  const act = async (order: MeruOrder, next: Fulfillment) => {
    let note = ''
    if (next === 'issue') {
      note = window.prompt('Problème à régler (visible par le client) :', 'Compte Meru introuvable : nous vous contactons sur WhatsApp.') ?? ''
      if (!note) return
    } else if (!window.confirm(`Confirmer que ${formatUsd(order.meruUsd)} ont été envoyés à ${order.meruTag} ?`)) return
    setBusyId(order.id); setActionError('')
    try { await setFulfillment(order.id, next, note, adminUid) }
    catch { setActionError('Action impossible. Vérifiez votre connexion.') }
    finally { setBusyId('') }
  }

  return <>
    <h2 className="admin-subtitle">Demandes de recharge</h2>
    <div className="chip-row filter-row">{filters.map(f => <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => setFilter(f.id)}>
      {f.label} <span className="chip-count">{counts[f.id]}</span></button>)}</div>
    {error && <p className="form-error">Impossible de charger les demandes : {error}</p>}
    {actionError && <p className="form-error">{actionError}</p>}
    {orders === null ? <p className="optional">Chargement…</p> : visible.length === 0 ? <GlassCard><p>Aucune demande dans cette catégorie.</p></GlassCard> :
      <div className="admin-orders">{visible.map(order => <GlassCard key={order.id} className="admin-order">
        <div className="admin-order-head">
          <div><strong>{formatUsd(order.meruUsd)} → {order.meruTag}</strong><small>N° {order.id.slice(0, 8).toUpperCase()}{order.createdAt ? ` · ${order.createdAt.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</small></div>
          <span className={`status status-${order.fulfillment === 'done' ? 'paid' : order.fulfillment === 'issue' ? 'rejected' : 'pending'}`}>{fulfillmentLabel[order.fulfillment ?? 'pending']}</span>
        </div>
        <dl className="summary-list">
          <div><dt>$MeruTag / e-mail</dt><dd><span className="pay-account"><code>{order.meruTag}</code><button type="button" className="chip" aria-label="Copier" onClick={() => navigator.clipboard?.writeText(order.meruTag)}><Copy size={13} aria-hidden="true" /></button></span></dd></div>
          <div><dt>Nom du compte Meru</dt><dd>{order.meruName}</dd></div>
          <div><dt>À envoyer</dt><dd><strong>{formatUsd(order.meruUsd)}</strong></dd></div>
          <div><dt>Payé (solde)</dt><dd>{formatHtg(order.amount)} · taux {order.meruRate} · frais {order.meruFee} %</dd></div>
          <div><dt>Client</dt><dd>{order.userName}{order.userEmail ? ` · ${order.userEmail}` : ''}</dd></div>
          {order.userPhone && <div><dt>Téléphone</dt><dd><a className="inline-link" href={whatsapp(`Bonjour ${order.userName}, concernant votre recharge Meru N° ${order.id.slice(0, 8).toUpperCase()} (${formatUsd(order.meruUsd)} vers ${order.meruTag}) :`, order.userPhone.replace(/\D/g, ''))}><MessageCircle size={14} aria-hidden="true" /> {order.userPhone}</a></dd></div>}
          {order.fulfillmentNote && <div><dt>Note</dt><dd>{order.fulfillmentNote}</dd></div>}
        </dl>
        {order.fulfillment !== 'done' && <div className="form-actions">
          {order.fulfillment !== 'issue' && <button type="button" className="button button-ghost" disabled={busyId === order.id} onClick={() => act(order, 'issue')}><AlertTriangle size={16} aria-hidden="true" /> À régler avec le client</button>}
          <button type="button" className="button button-primary" disabled={busyId === order.id} onClick={() => act(order, 'done')}><Check size={18} aria-hidden="true" /> {busyId === order.id ? 'Enregistrement…' : 'Recharge effectuée'}</button>
        </div>}
      </GlassCard>)}</div>}
  </>
}
