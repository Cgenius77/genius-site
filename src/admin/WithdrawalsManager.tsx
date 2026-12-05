import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, ImagePlus, MessageCircle, Pencil, Plus, QrCode, Save, Trash2, Undo2 } from 'lucide-react'
import { GlassCard, whatsapp } from '../components/ui'
import { MethodLogo } from '../components/method-logo'
import { formatMoney } from '../lib/account'
import { encodeImage } from '../lib/image'
import {
  deleteWithdrawalMethod, loadWithdrawalQr, markWithdrawalPaid, refuseWithdrawal, saveWithdrawalMethod, setWithdrawalsEnabled,
  starterWithdrawalMethods, useAllWithdrawals, useWithdrawalMethods, useWithdrawalsEnabled, withdrawalFee, withdrawalLabel, withdrawalReceived,
} from '../lib/withdrawals'
import type { Withdrawal, WithdrawalMethod, WithdrawalStatus } from '../lib/withdrawals'

const filters: { id: WithdrawalStatus | 'all'; label: string }[] = [
  { id: 'pending', label: 'À traiter' }, { id: 'paid', label: 'Payées' }, { id: 'refused', label: 'Refusées' }, { id: 'all', label: 'Toutes' },
]
const money = (n: number, c: 'HTG' | 'USD' = 'HTG') => formatMoney(n, c)
const saveError = (e: unknown) => (e as { code?: string }).code === 'permission-denied'
  ? 'Enregistrement refusé par les règles de sécurité (valeurs invalides).'
  : 'Enregistrement impossible. Vérifiez votre connexion.'

export function WithdrawalsManager({ adminUid }: { adminUid: string }) {
  const methods = useWithdrawalMethods(true)
  return <>
    <AvailabilityCard adminUid={adminUid} methods={methods} />
    <MethodsCard methods={methods} />
    <WithdrawalRequests adminUid={adminUid} />
  </>
}

function AvailabilityCard({ adminUid, methods }: { adminUid: string; methods: WithdrawalMethod[] | null }) {
  const enabled = useWithdrawalsEnabled()
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const active = methods?.filter(m => m.enabled).length ?? 0

  const flip = async () => {
    setBusy(true); setStatus(null)
    try {
      await setWithdrawalsEnabled(!enabled, adminUid)
      setStatus({ ok: true, text: enabled ? 'Retraits désactivés : le bouton « Retirer » est grisé pour les clients.' : 'Retraits activés.' })
    } catch (e) { setStatus({ ok: false, text: saveError(e) }) }
    finally { setBusy(false) }
  }

  return <GlassCard className="admin-card">
    <h2>Disponibilité</h2>
    {enabled === undefined ? <p className="optional">Chargement…</p> : <>
      <div className="wd-toggle">
        <button type="button" role="switch" aria-checked={enabled} aria-labelledby="wd-toggle-label" className={`wd-switch ${enabled ? 'is-on' : ''}`} disabled={busy} onClick={flip} />
        <div><strong id="wd-toggle-label">Nouvelles demandes de retrait</strong>
          <small>{enabled ? (active ? 'Le bouton « Retirer » est disponible pour les clients.' : 'Activés, mais aucun moyen de retrait actif : le bouton reste grisé.') : 'Le bouton « Retirer » est grisé : « Les retraits sont temporairement indisponibles. »'}</small></div>
        <span className={`status ${enabled ? 'status-paid' : 'status-rejected'}`}>{enabled ? 'Activés' : 'Désactivés'}</span>
      </div>
      {status && <p className={status.ok ? 'form-success' : 'form-error'} role="status">{status.text}</p>}
      <p className="optional">Les demandes déjà envoyées restent traitables même si les retraits sont désactivés.</p>
    </>}
  </GlassCard>
}

const blank = (order: number): WithdrawalMethod => ({ id: '', name: '', currency: 'HTG', kind: 'mobile', network: '', feePercent: 0, min: 500, max: 50000, color: '#0066ff', logo: '', instruction: '', enabled: false, order })

function MethodsCard({ methods }: { methods: WithdrawalMethod[] | null }) {
  const [editing, setEditing] = useState<WithdrawalMethod | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const addStarters = async () => {
    setBusy(true); setError('')
    try { for (const m of starterWithdrawalMethods) await saveWithdrawalMethod(m) }
    catch (e) { setError(saveError(e)) }
    finally { setBusy(false) }
  }

  if (editing) return <MethodForm method={editing} onDone={() => setEditing(null)} />
  return <GlassCard className="admin-card">
    <div className="wd-head">
      <div><h2>Moyens de retrait</h2><p className="optional">Frais en % retirés du montant, et limites par retrait, pour chaque moyen.</p></div>
      <button type="button" className="button button-primary" onClick={() => setEditing(blank((methods?.length ?? 0) + 1))}><Plus size={18} aria-hidden="true" /> Ajouter un moyen</button>
    </div>
    {methods === null ? <p className="optional">Chargement…</p> : methods.length === 0 ? <div className="wd-empty">
        <p>Aucun moyen de retrait. Ajoutez MonCash, NatCash et Binance USDT (TRC20) d’un clic : ils sont créés désactivés, sans frais ; réglez-les puis activez-les.</p>
        <button type="button" className="button button-ghost" disabled={busy} onClick={addStarters}><Plus size={16} aria-hidden="true" /> {busy ? 'Ajout…' : 'Ajouter MonCash, NatCash et Binance USDT'}</button>
      </div>
      : <ul className="wd-methods">{methods.map(m => <li key={m.id}>
          <MethodLogo method={m} size={40} />
          <div><strong>{m.name}{m.network ? ` · ${m.network}` : ''}</strong>
            <small>Solde {m.currency === 'USD' ? 'en dollars' : 'en gourdes'} · frais {m.feePercent.toLocaleString('fr-FR')} % · {money(m.min, m.currency)} à {money(m.max, m.currency)}</small></div>
          <div className="wd-method-actions"><span className={`status ${m.enabled ? 'status-paid' : 'status-pending'}`}>{m.enabled ? 'Actif' : 'Désactivé'}</span>
            <button type="button" className="chip" onClick={() => setEditing(m)}><Pencil size={14} aria-hidden="true" /> Modifier</button></div>
        </li>)}</ul>}
    {error && <p className="form-error">{error}</p>}
  </GlassCard>
}

function MethodForm({ method, onDone }: { method: WithdrawalMethod; onDone: () => void }) {
  const [draft, setDraft] = useState(method)
  const [nums, setNums] = useState({ feePercent: String(method.feePercent), min: String(method.min), max: String(method.max) })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const logoInput = useRef<HTMLInputElement>(null)
  const set = <K extends keyof WithdrawalMethod>(k: K, v: WithdrawalMethod[K]) => setDraft(d => ({ ...d, [k]: v }))
  const num = (v: string) => Number(v.replace(',', '.'))
  const fee = num(nums.feePercent), min = num(nums.min), max = num(nums.max)
  const exampleAmount = Number.isFinite(min) && min > 0 ? Math.max(min, draft.currency === 'USD' ? 100 : 5000) : 0

  const pickLogo = async (file: File | undefined) => {
    if (!file) return
    try { set('logo', await encodeImage(file, 160, 0.9)) } catch { setError('Image de logo invalide.') }
  }
  const save = async () => {
    if (draft.name.trim().length < 2) { setError('Indiquez le nom du moyen de retrait.'); return }
    if (!(fee >= 0 && fee <= 50) || nums.feePercent.trim() === '') { setError('Les frais doivent être entre 0 et 50 %.'); return }
    if (!(min > 0) || !(max >= min) || (draft.currency === 'HTG' && (!Number.isInteger(min) || !Number.isInteger(max)))) { setError('Vérifiez le minimum et le maximum (maximum ≥ minimum ; nombres entiers en gourdes).'); return }
    setBusy(true); setError('')
    try {
      await saveWithdrawalMethod({ ...draft, name: draft.name.trim(), network: draft.kind === 'crypto' ? draft.network.trim().toUpperCase().slice(0, 20) : '', instruction: draft.instruction.trim().slice(0, 300), feePercent: fee, min, max })
      onDone()
    } catch (e) { setError(saveError(e)) }
    finally { setBusy(false) }
  }
  const remove = async () => {
    if (!draft.id || !window.confirm(`Supprimer « ${draft.name} » ? Il ne sera plus proposé aux clients. Les demandes déjà envoyées restent dans la liste.`)) return
    try { await deleteWithdrawalMethod(draft.id); onDone() } catch (e) { setError(saveError(e)) }
  }

  return <GlassCard className="admin-card">
    <button type="button" className="back-link fm-back" onClick={onDone}><ArrowLeft size={16} aria-hidden="true" /> Moyens de retrait</button>
    <h2>{method.id ? `Modifier « ${method.name} »` : 'Nouveau moyen de retrait'}</h2>
    <div className="pm-logo-row">
      <MethodLogo method={draft} size={56} />
      <div className="gallery-admin-actions">
        <button type="button" className="chip" onClick={() => logoInput.current?.click()}><ImagePlus size={14} aria-hidden="true" /> {draft.logo ? 'Changer le logo' : 'Ajouter le logo'}</button>
        {draft.logo && <button type="button" className="chip chip-danger" onClick={() => set('logo', '')}><Trash2 size={14} aria-hidden="true" /> Retirer</button>}
        {!draft.logo && <label className="pm-color">Couleur <input type="color" value={draft.color} onChange={e => set('color', e.currentTarget.value)} /></label>}
        <input ref={logoInput} type="file" accept="image/*" hidden onChange={e => { void pickLogo(e.currentTarget.files?.[0]); e.currentTarget.value = '' }} />
      </div>
    </div>
    <div className="meru-admin-form">
      <label>Nom<input value={draft.name} maxLength={60} placeholder="Ex. MonCash, Binance USDT" onChange={e => set('name', e.currentTarget.value)} /></label>
      <label>Type<select className="fm-select" value={draft.kind} onChange={e => { const k = e.currentTarget.value as WithdrawalMethod['kind']; setDraft(d => ({ ...d, kind: k, currency: k === 'crypto' ? 'USD' : d.currency })) }}>
        <option value="mobile">Mobile money (numéro + nom)</option><option value="crypto">Crypto (adresse de portefeuille)</option></select></label>
      <label>Solde débité<select className="fm-select" value={draft.currency} onChange={e => set('currency', e.currentTarget.value as WithdrawalMethod['currency'])}>
        <option value="HTG">Gourdes (HTG)</option><option value="USD">Dollars (USD)</option></select></label>
      {draft.kind === 'crypto' && <label>Réseau<input value={draft.network} maxLength={20} placeholder="TRC20" onChange={e => set('network', e.currentTarget.value)} /></label>}
      <label>Frais de retrait (%)<input inputMode="decimal" value={nums.feePercent} onChange={e => { const v = e.currentTarget.value; setNums(n => ({ ...n, feePercent: v })) }} placeholder="0" /></label>
      <label>Minimum ({draft.currency})<input inputMode="decimal" value={nums.min} onChange={e => { const v = e.currentTarget.value; setNums(n => ({ ...n, min: v })) }} /></label>
      <label>Maximum ({draft.currency})<input inputMode="decimal" value={nums.max} onChange={e => { const v = e.currentTarget.value; setNums(n => ({ ...n, max: v })) }} /></label>
      <label>Ordre<input type="number" value={draft.order} onChange={e => set('order', Number(e.currentTarget.value) || 0)} /></label>
      <label className="wd-wide">Instruction affichée au client (facultatif)<input value={draft.instruction} maxLength={300} placeholder="Ex. Le transfert est envoyé sous 24 h." onChange={e => set('instruction', e.currentTarget.value)} /></label>
      <label className="meru-admin-toggle"><input type="checkbox" checked={draft.enabled} onChange={e => set('enabled', e.currentTarget.checked)} /> Actif (proposé aux clients)</label>
      {exampleAmount > 0 && fee >= 0 && fee <= 50 && <p className="meru-admin-example">Exemple : le client retire {money(exampleAmount, draft.currency)} → frais {money(withdrawalFee(exampleAmount, fee), draft.currency)}, il reçoit <strong>{money(withdrawalReceived(exampleAmount, fee), draft.currency)}</strong>.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="gallery-admin-actions wd-wide">
        <button type="button" className="button button-primary" disabled={busy} onClick={save}><Save size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer'}</button>
        {method.id && <button type="button" className="button button-ghost fm-delete" onClick={remove}><Trash2 size={16} aria-hidden="true" /> Supprimer</button>}
      </div>
    </div>
  </GlassCard>
}

function QrButton({ id }: { id: string }) {
  const [image, setImage] = useState<string | null | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  if (image) return <img className="wd-qr" src={image} alt="QR code envoyé par le client" />
  return <button type="button" className="chip" disabled={loading} onClick={async () => { setLoading(true); try { setImage(await loadWithdrawalQr(id)) } finally { setLoading(false) } }}>
    <QrCode size={14} aria-hidden="true" /> {image === null ? 'QR introuvable' : loading ? 'Chargement…' : 'Voir le QR code'}</button>
}

function WithdrawalRequests({ adminUid }: { adminUid: string }) {
  const { items, error } = useAllWithdrawals()
  const [filter, setFilter] = useState<WithdrawalStatus | 'all'>('pending')
  const [busyId, setBusyId] = useState('')
  const [actionError, setActionError] = useState('')
  const counts = useMemo(() => {
    const c: Record<string, number> = { all: items?.length ?? 0, pending: 0, paid: 0, refused: 0 }
    items?.forEach(w => { c[w.status]++ })
    return c
  }, [items])
  const visible = (items ?? []).filter(w => filter === 'all' || w.status === filter)
  const toSend = (w: Withdrawal) => money(w.received ?? w.amount, w.currency ?? 'HTG')

  const pay = async (w: Withdrawal) => {
    if (!window.confirm(`Confirmer que ${toSend(w)} ont été envoyés sur ${w.methodName}${w.network ? ` (${w.network})` : ''} : ${w.account} ?`)) return
    setBusyId(w.id); setActionError('')
    try { await markWithdrawalPaid(w.id, adminUid) } catch { setActionError('Action impossible. Vérifiez votre connexion.') } finally { setBusyId('') }
  }
  const refuse = async (w: Withdrawal) => {
    const reason = window.prompt(`Motif du refus (visible par le client). ${money(w.amount, w.currency ?? 'HTG')} seront remis sur son solde :`, 'Numéro ou adresse incorrecte. Envoyez une nouvelle demande.')
    if (!reason) return
    setBusyId(w.id); setActionError('')
    try { await refuseWithdrawal(w.id, reason, adminUid) }
    catch (e) { setActionError((e as Error).message === 'not-pending' ? 'Cette demande a déjà été traitée.' : 'Action impossible. Vérifiez votre connexion.') }
    finally { setBusyId('') }
  }

  return <>
    <h2 className="admin-subtitle">Demandes de retrait</h2>
    <div className="chip-row filter-row">{filters.map(f => <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => setFilter(f.id)}>
      {f.label} <span className="chip-count">{counts[f.id]}</span></button>)}</div>
    {error && <p className="form-error">Impossible de charger les demandes : {error}</p>}
    {actionError && <p className="form-error">{actionError}</p>}
    {items === null ? <p className="optional">Chargement…</p> : visible.length === 0 ? <GlassCard><p>Aucune demande dans cette catégorie.</p></GlassCard> :
      <div className="admin-orders">{visible.map(w => { const cur = w.currency ?? 'HTG'; return <GlassCard key={w.id} className="admin-order">
        <div className="admin-order-head">
          <div><strong>{toSend(w)} → {w.methodName}{w.network ? ` (${w.network})` : ''}</strong><small>N° {w.id.slice(0, 8).toUpperCase()}{w.createdAt ? ` · ${w.createdAt.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</small></div>
          <span className={`status status-${w.status === 'paid' ? 'paid' : w.status === 'refused' ? 'rejected' : 'pending'}`}>{w.status === 'pending' ? 'À traiter' : withdrawalLabel[w.status]}</span>
        </div>
        <dl className="summary-list">
          <div><dt>{w.network ? `Adresse ${w.network}` : 'Numéro'}</dt><dd><span className="pay-account"><code className="wd-account">{w.account}</code><button type="button" className="chip" aria-label="Copier" onClick={() => navigator.clipboard?.writeText(w.account)}><Copy size={13} aria-hidden="true" /></button></span></dd></div>
          {w.accountName && <div><dt>Nom du compte</dt><dd>{w.accountName}</dd></div>}
          {w.hasQr && <div><dt>QR code</dt><dd><QrButton id={w.id} /></dd></div>}
          <div><dt>À envoyer</dt><dd><strong>{toSend(w)}</strong></dd></div>
          <div><dt>Débité du solde</dt><dd>{money(w.amount, cur)}{w.fee ? ` (frais ${(w.feePercent ?? 0).toLocaleString('fr-FR')} % : ${money(w.fee, cur)})` : ' (sans frais)'}</dd></div>
          <div><dt>Statut du solde</dt><dd>{w.status === 'pending' ? 'Montant déjà réservé' : w.status === 'refused' ? 'Montant remboursé' : 'Débité'}</dd></div>
          <div><dt>Client</dt><dd>{w.userName}{w.userEmail ? ` · ${w.userEmail}` : ''}</dd></div>
          {w.userPhone && <div><dt>Téléphone</dt><dd><a className="inline-link" href={whatsapp(`Bonjour ${w.userName}, concernant votre retrait N° ${w.id.slice(0, 8).toUpperCase()} (${toSend(w)} sur ${w.methodName}) :`, w.userPhone.replace(/\D/g, ''))}><MessageCircle size={14} aria-hidden="true" /> {w.userPhone}</a></dd></div>}
          {w.refuseReason && <div><dt>Motif</dt><dd>{w.refuseReason}</dd></div>}
        </dl>
        {w.status === 'pending' && <div className="form-actions">
          <button type="button" className="button button-ghost" disabled={busyId === w.id} onClick={() => refuse(w)}><Undo2 size={16} aria-hidden="true" /> Refuser et rembourser</button>
          <button type="button" className="button button-primary" disabled={busyId === w.id} onClick={() => pay(w)}><Check size={18} aria-hidden="true" /> {busyId === w.id ? 'Enregistrement…' : 'Marquer payé'}</button>
        </div>}
      </GlassCard> })}</div>}
  </>
}
