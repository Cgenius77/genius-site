import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { AlertTriangle, Check, ChevronDown, Copy, ExternalLink, MessageCircle, Plus, Save, Trash2 } from 'lucide-react'
import { GlassCard, whatsapp } from '../components/ui'
import { db } from '../lib/firebase'
import { formatHtg, formatUsd, fulfillmentLabel, meruQuote, saveMeruSettings, setFulfillment, useMeruSettings } from '../lib/meru'
import type { Fulfillment } from '../lib/meru'
import { catalogNames, deleteRecharge, ensureCatalogService, syncRechargeCatalog, formatUnit, rechargeIdOf, rechargeMatches, rechargeQuote, saveRecharge, useRecharges } from '../lib/recharges'
import type { Recharge, RechargeInput } from '../lib/recharges'
import { RechargePricingOverview, RechargeStats, ServicePricingSection } from './RechargePricing'

// « Recharges »: Meru (settings/meru, unchanged) and the other recharge services added here (Wise, USDT…),
// each with its own rate, fee and limits, then every recharge request in one list.
const filters: { id: Fulfillment | 'all'; label: string }[] = [
  { id: 'pending', label: 'À effectuer' }, { id: 'issue', label: 'À régler' }, { id: 'done', label: 'Effectuées' }, { id: 'all', label: 'Toutes' },
]
const PUBLIC_SITE = import.meta.env.DEV ? 'http://localhost:5173' : 'https://geniusagency.net'

export function MeruManager({ adminUid }: { adminUid: string }) {
  const recharges = useRecharges(true)
  const [open, setOpen] = useState<string | null>(null)
  const toggle = (id: string) => setOpen(open === id ? null : id)
  // « Configurer » in the global view: open that service's card and bring it into view.
  const configure = (id: string) => { setOpen(id); window.setTimeout(() => document.getElementById(`recharge-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60) }
  // Names of the catalogue services (Services et prix), to spot a recharge that is not there yet.
  const [catalog, setCatalog] = useState<string[] | null>(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    // Missing catalogue services are created first, then the list is read again.
    syncRechargeCatalog().catch(() => 0).then(() => catalogNames()).then(l => setCatalog(l.map(x => x.name))).catch(() => setCatalog(null))
  }, [version, recharges])
  const refresh = () => setVersion(v => v + 1)
  const missing = (r: Recharge) => catalog !== null && !catalog.some(n => rechargeMatches(n, r.name))
  return <>
    <h2 className="admin-subtitle">Services de recharge</h2>
    <p className="optional">Chaque service ouvert a sa page de calcul sur le site (paiement avec le solde ou sur WhatsApp) et apparaît dans « Recharges et paiements ».</p>
    <RechargePricingOverview onConfigure={configure} />
    <div className="recharge-admin-list">
      <ServiceCard id="meru" title="Meru" subtitle="Dollars (USD) sur un compte Meru" open={open === 'meru'} onToggle={() => toggle('meru')} link="/recharge-meru">
        <MeruSettingsForm adminUid={adminUid} />
        <ServicePricingSection id="meru" />
      </ServiceCard>
      {recharges === undefined ? <p className="optional">Chargement…</p> : recharges.map(r =>
        <ServiceCard key={r.id} id={r.id} title={r.name} subtitle={`${r.unit} · 1 ${r.unit} = ${r.rate.toLocaleString('fr-FR')} HTG${missing(r) ? ' · pas encore dans Services et prix' : ''}`} enabled={r.enabled}
          open={open === r.id} onToggle={() => toggle(r.id)} link={`/recharge/${r.id}`}>
          {missing(r) && <CatalogLink recharge={r} onDone={refresh} />}
          <RechargeForm adminUid={adminUid} recharge={r} taken={recharges.map(x => x.id)} onDone={() => setOpen(null)} />
          <ServicePricingSection id={r.id} />
        </ServiceCard>)}
      <ServiceCard title="Ajouter un service de recharge" subtitle="Wise, USDT, PayPal…" open={open === 'new'} onToggle={() => toggle('new')} add>
        <RechargeForm adminUid={adminUid} taken={(recharges ?? []).map(x => x.id)} onDone={() => { setOpen(null); refresh() }} />
      </ServiceCard>
    </div>
    <RechargeStats />
    <RechargeOrders adminUid={adminUid} />
  </>
}

// A recharge created before the automatic link (or whose service was removed from the catalogue).
function CatalogLink({ recharge, onDone }: { recharge: Recharge; onDone: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const add = async () => {
    setBusy(true); setErr('')
    try { await ensureCatalogService(recharge); onDone() } catch { setErr('Ajout refusé. Vérifiez votre connexion.') } finally { setBusy(false) }
  }
  return <div className="recharge-catalog-note">
    <p>Ce service n’est pas encore dans <strong>Services et prix</strong> : ajoutez-le pour lui mettre une image, modifier son texte et son ordre, comme Meru.</p>
    <button type="button" className="button button-primary" disabled={busy} onClick={add}><Plus size={16} aria-hidden="true" /> {busy ? 'Ajout…' : 'Ajouter dans Services et prix'}</button>
    {err && <p className="form-error" role="alert">{err}</p>}
  </div>
}

function ServiceCard({ id, title, subtitle, enabled, open, onToggle, link, add, children }: { id?: string; title: string; subtitle: string; enabled?: boolean; open: boolean; onToggle: () => void; link?: string; add?: boolean; children: React.ReactNode }) {
  return <GlassCard id={id ? `recharge-${id}` : undefined} className={`recharge-admin-card${open ? ' is-open' : ''}`}>
    <button type="button" className="recharge-admin-head" aria-expanded={open} onClick={onToggle}>
      {add ? <Plus size={18} aria-hidden="true" /> : null}
      <span><strong>{title}</strong><small>{subtitle}</small></span>
      {enabled !== undefined && <span className={`status ${enabled ? 'status-paid' : 'status-rejected'}`}>{enabled ? 'Ouvert' : 'Fermé'}</span>}
      <ChevronDown size={18} aria-hidden="true" className="recharge-admin-chevron" />
    </button>
    {open && <div className="recharge-admin-body">
      {link && <a className="inline-link" href={PUBLIC_SITE + link} target="_blank" rel="noopener"><ExternalLink size={14} aria-hidden="true" /> Voir la page sur le site</a>}
      {children}
    </div>}
  </GlassCard>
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
        ? 'Enregistrement refusé par les règles de sécurité (valeurs invalides).'
        : 'Enregistrement impossible. Vérifiez votre connexion.')
    }
    finally { setBusy(false) }
  }
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.currentTarget.type === 'checkbox' ? e.currentTarget.checked : e.currentTarget.value
    setForm(f => ({ ...f, [key]: value }))
  }

  return settings === undefined ? <p className="optional">Chargement…</p> : <form className="meru-admin-form" onSubmit={save} noValidate>
    <label>Taux (HTG pour $1)<input inputMode="decimal" value={form.rate} onChange={set('rate')} placeholder="145" /></label>
    <label>Frais ancien système (%)<input inputMode="decimal" value={form.feePercent} onChange={set('feePercent')} placeholder="7" /></label>
    <label>Minimum (HTG)<input inputMode="numeric" value={form.min} onChange={set('min')} placeholder="500" /></label>
    <label>Maximum (HTG)<input inputMode="numeric" value={form.max} onChange={set('max')} placeholder="150000" /></label>
    <label className="meru-admin-toggle"><input type="checkbox" checked={form.enabled} onChange={set('enabled')} /> Service ouvert aux clients</label>
    {example && <p className="meru-admin-example">Le pourcentage « ancien système » s’applique seulement tant qu’aucun mode n’est activé ci-dessous, dans « Configuration des frais de service ». Exemple avec ce pourcentage : le client paie {formatHtg(Math.max(parsed.min, 3000))} → conversion {formatUsd(example.conversion)}, frais {formatUsd(example.fee)}, il reçoit <strong>{formatUsd(example.received)}</strong>.</p>}
    {status && <p className={status.startsWith('Enregistré') ? 'form-success' : 'form-error'} role="status">{status}</p>}
    <button type="submit" className="button button-primary" disabled={busy}><Save size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer'}</button>
  </form>
}

const emptyDraft = { name: '', unit: 'USD', rate: '', feePercent: '', min: '500', max: '150000', enabled: false, order: '', accountLabel: '', accountPlaceholder: '', nameLabel: 'Nom du titulaire du compte', description: '' }
function RechargeForm({ adminUid, recharge, taken, onDone }: { adminUid: string; recharge?: Recharge; taken: string[]; onDone: () => void }) {
  const [form, setForm] = useState(() => recharge
    ? { ...recharge, rate: String(recharge.rate), feePercent: String(recharge.feePercent), min: String(recharge.min), max: String(recharge.max), order: String(recharge.order) }
    : { ...emptyDraft, order: String(taken.length + 1) })
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const t = e.currentTarget
    const value = t instanceof HTMLInputElement && t.type === 'checkbox' ? t.checked : t.value
    setForm(f => ({ ...f, [key]: value }))
  }
  const id = recharge?.id ?? rechargeIdOf(form.name)
  const parsed: RechargeInput = {
    name: form.name.trim(), unit: form.unit.trim().toUpperCase(), rate: Number(form.rate.replace(',', '.')), feePercent: Number(form.feePercent.replace(',', '.')),
    min: Number(form.min), max: Number(form.max), enabled: form.enabled, order: Number(form.order) || 0,
    accountLabel: form.accountLabel.trim(), accountPlaceholder: form.accountPlaceholder.trim(), nameLabel: form.nameLabel.trim(), description: form.description.trim(),
  }
  const problem = parsed.name.length < 2 ? 'Indiquez le nom du service (ex. Wise).'
    : !recharge && (id.length < 2 || id === 'meru' || taken.includes(id)) ? 'Ce nom est déjà utilisé : choisissez-en un autre.'
    : parsed.unit.length < 1 || parsed.unit.length > 10 ? 'Indiquez la devise reçue (USD, USDT, EUR…).'
    : !(parsed.rate > 0 && parsed.rate <= 100000) ? 'Le taux doit être supérieur à 0.'
    : form.feePercent === '' || !(parsed.feePercent >= 0 && parsed.feePercent <= 50) ? 'Les frais doivent être entre 0 et 50 %.'
    : !(Number.isInteger(parsed.min) && parsed.min >= 1 && Number.isInteger(parsed.max) && parsed.max >= parsed.min) ? 'Minimum et maximum en nombres entiers (maximum ≥ minimum).'
    : parsed.accountLabel.length < 2 ? 'Indiquez ce que le client doit saisir (ex. Adresse e-mail Wise).'
    : parsed.nameLabel.length < 2 ? 'Indiquez le libellé du nom (ex. Nom du titulaire du compte).'
    : ''
  const example = !problem ? rechargeQuote(Math.max(parsed.min, 3000), parsed) : null

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (problem) { setStatus({ ok: false, text: problem }); return }
    setBusy(true); setStatus(null)
    try {
      await saveRecharge(id, parsed, adminUid)
      // A new recharge also appears in Services et prix (« Recharges et paiements »), for its image and text.
      if (!recharge) { await ensureCatalogService({ ...parsed, id }).catch(() => false); onDone() }
      else setStatus({ ok: true, text: 'Enregistré. Le site est à jour.' })
    }
    catch (e) { setStatus({ ok: false, text: (e as { code?: string }).code === 'permission-denied' ? 'Enregistrement refusé par les règles de sécurité (valeurs invalides).' : 'Enregistrement impossible. Vérifiez votre connexion.' }) }
    finally { setBusy(false) }
  }
  const remove = async () => {
    if (!recharge || !window.confirm(`Supprimer le service « ${recharge.name} » ? Sa page disparaît du site. Les demandes déjà reçues restent dans la liste.`)) return
    try { await deleteRecharge(recharge.id); onDone() } catch { setStatus({ ok: false, text: 'Suppression refusée.' }) }
  }

  return <form className="meru-admin-form recharge-form" onSubmit={save} noValidate>
    <label>Nom du service<input value={form.name} onChange={set('name')} maxLength={40} placeholder="Wise" disabled={Boolean(recharge)} /></label>
    <label>Devise reçue<input value={form.unit} onChange={set('unit')} maxLength={10} placeholder="USD, USDT, EUR…" /></label>
    <label>Taux (HTG pour 1 {parsed.unit || 'unité'})<input inputMode="decimal" value={form.rate} onChange={set('rate')} placeholder="145" /></label>
    <label>Frais ancien système (%)<input inputMode="decimal" value={form.feePercent} onChange={set('feePercent')} placeholder="6" /></label>
    <label>Minimum (HTG)<input inputMode="numeric" value={form.min} onChange={set('min')} /></label>
    <label>Maximum (HTG)<input inputMode="numeric" value={form.max} onChange={set('max')} /></label>
    <label>Ce que le client saisit<input value={form.accountLabel} onChange={set('accountLabel')} maxLength={80} placeholder="Adresse e-mail Wise / Adresse USDT (TRC20)" /></label>
    <label>Exemple affiché (facultatif)<input value={form.accountPlaceholder} onChange={set('accountPlaceholder')} maxLength={80} placeholder="nom@exemple.com" /></label>
    <label>Libellé du nom<input value={form.nameLabel} onChange={set('nameLabel')} maxLength={80} /></label>
    <label>Ordre d’affichage<input inputMode="numeric" value={form.order} onChange={set('order')} /></label>
    <label className="recharge-form-wide">Courte description (facultatif)<textarea rows={2} value={form.description} onChange={set('description')} maxLength={300} placeholder="Recevez des dollars sur votre compte Wise." /></label>
    <label className="meru-admin-toggle"><input type="checkbox" checked={form.enabled} onChange={set('enabled')} /> Service ouvert aux clients</label>
    <p className="meru-admin-example recharge-form-wide">Ce pourcentage s’applique tant qu’aucun mode n’est activé pour ce service. Les tranches, le pourcentage et le mode hybride se règlent ci-dessous, dans « Configuration des frais de service ».</p>
    {example && <p className="meru-admin-example">Exemple (ancien système) : le client paie {formatHtg(Math.max(parsed.min, 3000))} → conversion {formatUnit(example.conversion, parsed.unit)}, frais {formatUnit(example.fee, parsed.unit)}, il reçoit <strong>{formatUnit(example.received, parsed.unit)}</strong>.</p>}
    {status && <p className={status.ok ? 'form-success' : 'form-error'} role="status">{status.text}</p>}
    <div className="form-actions">
      {recharge && <button type="button" className="button button-ghost" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      <button type="submit" className="button button-primary" disabled={busy}><Save size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : recharge ? 'Enregistrer' : 'Ajouter le service'}</button>
    </div>
  </form>
}

// Meru and other recharge requests, one list.
type Row = {
  id: string; service: string; userName: string; userPhone: string; userEmail: string; amount: number
  account: string; accountName: string; out: number; unit: string; rate: number; fee: number; feeText: string
  fulfillment: Fulfillment; fulfillmentNote?: string; createdAt?: { toDate: () => Date }
}
function useRechargeOrders() {
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!db) { setRows([]); return }
    return onSnapshot(query(collection(db, 'orders'), where('kind', 'in', ['meru', 'recharge'])), snap => {
      setRows(snap.docs.map(d => {
        const o = d.data() as Record<string, unknown>
        const meru = o.kind === 'meru'
        return {
          id: d.id, service: meru ? 'Meru' : String(o.itemName ?? ''), userName: String(o.userName ?? ''), userPhone: String(o.userPhone ?? ''), userEmail: String(o.userEmail ?? ''),
          amount: Number(o.amount ?? 0), account: String((meru ? o.meruTag : o.rechargeAccount) ?? ''), accountName: String((meru ? o.meruName : o.rechargeName) ?? ''),
          out: Number((meru ? o.meruUsd : o.rechargeOut) ?? 0), unit: meru ? 'USD' : String(o.rechargeUnit ?? 'USD'),
          rate: Number((meru ? o.meruRate : o.rechargeRate) ?? 0), fee: Number((meru ? o.meruFee : o.rechargeFee) ?? 0),
          // Tariffed orders (Meru and the others) keep the fee actually charged (USD) and the rule used.
          feeText: typeof o.meruFeeUsd === 'number' ? `frais ${formatUsd(o.meruFeeUsd)}${o.pricingRuleLabel ? ` (${o.pricingRuleLabel})` : ''}`
            : typeof o.rechargeFeeAmount === 'number' ? `frais ${formatUnit(o.rechargeFeeAmount, String(o.rechargeUnit ?? 'USD'))}${o.pricingRuleLabel ? ` (${o.pricingRuleLabel})` : ''}` : `frais ${Number((meru ? o.meruFee : o.rechargeFee) ?? 0)} %`,
          fulfillment: (o.fulfillment as Fulfillment) ?? 'pending', fulfillmentNote: o.fulfillmentNote as string | undefined, createdAt: o.createdAt as Row['createdAt'],
        }
      }).sort((a, b) => (b.createdAt?.toDate().getTime() ?? Date.now()) - (a.createdAt?.toDate().getTime() ?? Date.now())))
      setError('')
    }, e => { setError(e.message); setRows([]) })
  }, [])
  return { rows, error }
}

function RechargeOrders({ adminUid }: { adminUid: string }) {
  const { rows, error } = useRechargeOrders()
  const [filter, setFilter] = useState<Fulfillment | 'all'>('pending')
  const [service, setService] = useState('all')
  const [busyId, setBusyId] = useState('')
  const [actionError, setActionError] = useState('')
  const services = useMemo(() => [...new Set((rows ?? []).map(r => r.service))].sort(), [rows])
  const byService = (rows ?? []).filter(r => service === 'all' || r.service === service)
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: byService.length, pending: 0, issue: 0, done: 0 }
    byService.forEach(o => { c[o.fulfillment ?? 'pending']++ })
    return c
  }, [byService])
  const visible = byService.filter(o => filter === 'all' || (o.fulfillment ?? 'pending') === filter)
  const fmt = (o: Row) => formatUnit(o.out, o.unit)

  const act = async (order: Row, next: Fulfillment) => {
    let note = ''
    if (next === 'issue') {
      note = window.prompt('Problème à régler (visible par le client) :', `Compte ${order.service} introuvable : nous vous contactons sur WhatsApp.`) ?? ''
      if (!note) return
    } else if (!window.confirm(`Confirmer que ${fmt(order)} ont été envoyés à ${order.account} (${order.service}) ?`)) return
    setBusyId(order.id); setActionError('')
    try { await setFulfillment(order.id, next, note, adminUid) }
    catch { setActionError('Action impossible. Vérifiez votre connexion.') }
    finally { setBusyId('') }
  }

  return <>
    <h2 className="admin-subtitle">Demandes de recharge</h2>
    {services.length > 1 && <div className="chip-row filter-row" aria-label="Service">{['all', ...services].map(s => <button key={s} type="button" className={`chip ${service === s ? 'is-active' : ''}`} onClick={() => setService(s)}>{s === 'all' ? 'Tous les services' : s}</button>)}</div>}
    <div className="chip-row filter-row">{filters.map(f => <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => setFilter(f.id)}>
      {f.label} <span className="chip-count">{counts[f.id]}</span></button>)}</div>
    {error && <p className="form-error">Impossible de charger les demandes : {error}</p>}
    {actionError && <p className="form-error">{actionError}</p>}
    {rows === null ? <p className="optional">Chargement…</p> : visible.length === 0 ? <GlassCard><p>Aucune demande dans cette catégorie.</p></GlassCard> :
      <div className="admin-orders">{visible.map(order => <GlassCard key={order.id} className="admin-order">
        <div className="admin-order-head">
          <div><strong>{order.service} · {fmt(order)} → {order.account}</strong><small>N° {order.id.slice(0, 8).toUpperCase()}{order.createdAt ? ` · ${order.createdAt.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</small></div>
          <span className={`status status-${order.fulfillment === 'done' ? 'paid' : order.fulfillment === 'issue' ? 'rejected' : 'pending'}`}>{fulfillmentLabel[order.fulfillment ?? 'pending']}</span>
        </div>
        <dl className="summary-list">
          <div><dt>Compte {order.service}</dt><dd><span className="pay-account"><code>{order.account}</code><button type="button" className="chip" aria-label="Copier" onClick={() => navigator.clipboard?.writeText(order.account)}><Copy size={13} aria-hidden="true" /></button></span></dd></div>
          <div><dt>Nom du compte</dt><dd>{order.accountName}</dd></div>
          <div><dt>À envoyer</dt><dd><strong>{fmt(order)}</strong></dd></div>
          <div><dt>Payé (solde)</dt><dd>{formatHtg(order.amount)} · taux {order.rate} · {order.feeText}</dd></div>
          <div><dt>Client</dt><dd>{order.userName}{order.userEmail ? ` · ${order.userEmail}` : ''}</dd></div>
          {order.userPhone && <div><dt>Téléphone</dt><dd><a className="inline-link" href={whatsapp(`Bonjour ${order.userName}, concernant votre recharge ${order.service} N° ${order.id.slice(0, 8).toUpperCase()} (${fmt(order)} vers ${order.account}) :`, order.userPhone.replace(/\D/g, ''))}><MessageCircle size={14} aria-hidden="true" /> {order.userPhone}</a></dd></div>}
          {order.fulfillmentNote && <div><dt>Note</dt><dd>{order.fulfillmentNote}</dd></div>}
        </dl>
        {order.fulfillment !== 'done' && <div className="form-actions">
          {order.fulfillment !== 'issue' && <button type="button" className="button button-ghost" disabled={busyId === order.id} onClick={() => act(order, 'issue')}><AlertTriangle size={16} aria-hidden="true" /> À régler avec le client</button>}
          <button type="button" className="button button-primary" disabled={busyId === order.id} onClick={() => act(order, 'done')}><Check size={18} aria-hidden="true" /> {busyId === order.id ? 'Enregistrement…' : 'Recharge effectuée'}</button>
        </div>}
      </GlassCard>)}</div>}
  </>
}
