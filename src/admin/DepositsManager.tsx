import { useEffect, useMemo, useState } from 'react'
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc, where } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { AlertTriangle, Check, ChevronDown, Copy, ImageIcon, Save, X, Zap } from 'lucide-react'
import { saveMoncashSettings, useMoncashSettings } from '../lib/moncash'
import { db } from '../lib/firebase'
import { formatMoney } from '../lib/account'
import type { Deposit, DepositStatus } from '../lib/payments'
import { GlassCard } from '../components/ui'
import { Lightbox } from '../components/lightbox'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
const filters: { id: DepositStatus | 'all'; label: string }[] = [
  { id: 'pending', label: 'À vérifier' }, { id: 'approved', label: 'Crédités' }, { id: 'rejected', label: 'Refusés' }, { id: 'all', label: 'Tous' },
]

type MoncashIssue = { id: string; userName: string; userEmail: string; amount: number; cost?: number | null; transactionId?: string; checkedAt?: Timestamp }

// MonCash automatic deposits: on/off, min / max, and payments whose paid amount did not match.
function MoncashCard({ adminUid }: { adminUid: string }) {
  const { settings, loading } = useMoncashSettings()
  const [form, setForm] = useState({ enabled: false, min: '', max: '' })
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [issues, setIssues] = useState<MoncashIssue[]>([])
  useEffect(() => { if (!loading) setForm({ enabled: settings.enabled, min: String(settings.min), max: String(settings.max) }) }, [loading, settings.enabled, settings.min, settings.max])
  useEffect(() => onSnapshot(query(collection(fs(), 'moncashPayments'), where('status', '==', 'mismatch'), limit(50)),
    snap => setIssues(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<MoncashIssue, 'id'>) }))), () => setIssues([])), [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setStatus(null)
    const min = Number(form.min), max = Number(form.max)
    if (!Number.isInteger(min) || min < 1 || !Number.isInteger(max) || max < min || max > 1_000_000) { setStatus({ ok: false, text: 'Minimum et maximum : nombres entiers de gourdes, maximum ≥ minimum.' }); return }
    setBusy(true)
    try { await saveMoncashSettings({ enabled: form.enabled, min, max }, adminUid); setStatus({ ok: true, text: form.enabled ? 'Enregistré : MonCash automatique proposé aux clients.' : 'Enregistré : MonCash automatique masqué.' }) }
    catch { setStatus({ ok: false, text: 'Enregistrement impossible (règles pas encore publiées, ou connexion).' }) }
    finally { setBusy(false) }
  }

  return <GlassCard className="admin-card">
    <h2><Zap size={18} aria-hidden="true" /> MonCash automatique</h2>
    <p className="optional">Le client paie sur la page MonCash ; le serveur vérifie le paiement auprès de MonCash puis crédite son solde HTG tout seul. Ces dépôts apparaissent dans « Crédités ».</p>
    {loading ? <p className="optional">Chargement…</p> : <form className="meru-admin-form" onSubmit={save} noValidate>
      <label>Minimum (HTG)<input inputMode="numeric" value={form.min} onChange={e => { const min = e.currentTarget.value; setForm(f => ({ ...f, min })) }} /></label>
      <label>Maximum (HTG)<input inputMode="numeric" value={form.max} onChange={e => { const max = e.currentTarget.value; setForm(f => ({ ...f, max })) }} /></label>
      <label className="meru-admin-toggle"><input type="checkbox" checked={form.enabled} onChange={e => { const enabled = e.currentTarget.checked; setForm(f => ({ ...f, enabled })) }} /> Proposer MonCash automatique aux clients</label>
      {status && <p className={status.ok ? 'form-success' : 'form-error'} role="status">{status.text}</p>}
      <button type="submit" className="button button-primary" disabled={busy}><Save size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>}
    {issues.length > 0 && <div className="mc-issues">
      <p className="form-error"><AlertTriangle size={15} aria-hidden="true" /> {issues.length} paiement(s) MonCash avec un montant différent de la demande : rien n’a été crédité. Vérifiez puis créditez à la main si besoin.</p>
      <ul>{issues.map(i => <li key={i.id}><strong>{i.userName || i.userEmail || '—'}</strong> · demandé {formatMoney(i.amount, 'HTG')} · payé {i.cost != null ? formatMoney(i.cost, 'HTG') : '?'} · transaction <code>{i.transactionId || '—'}</code></li>)}</ul>
    </div>}
  </GlassCard>
}

// Admin: check deposit proofs, then credit the customer's balance (atomic) or refuse.
export function DepositsManager({ adminUid }: { adminUid: string }) {
  const [deposits, setDeposits] = useState<Deposit[] | null>(null)
  const [filter, setFilter] = useState<DepositStatus | 'all'>('pending')
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [proof, setProof] = useState<{ id: string; image: string; caption: string } | null>(null)

  useEffect(() => onSnapshot(query(collection(fs(), 'deposits'), orderBy('createdAt', 'desc'), limit(300)),
    snap => setDeposits(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<Deposit, 'id'>) }))), () => setDeposits([])), [])

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: deposits?.length ?? 0, pending: 0, approved: 0, rejected: 0 }
    deposits?.forEach(d => { c[d.status]++ })
    return c
  }, [deposits])
  const visible = (deposits ?? []).filter(d => filter === 'all' || d.status === filter)

  const showProof = async (d: Deposit) => {
    setError('')
    const snap = await getDoc(doc(fs(), 'depositProofs', d.id)).catch(() => null)
    const image = snap?.exists() ? String(snap.data().image ?? '') : ''
    if (image) setProof({ id: d.id, image, caption: `${d.userName} · ${formatMoney(d.amount, d.currency)} · ${d.methodName}` })
    else setError('Preuve introuvable.')
  }

  const approve = async (d: Deposit) => {
    if (!window.confirm(`Créditer ${formatMoney(d.amount, d.currency)} sur le solde de ${d.userName} ?`)) return
    setBusyId(d.id); setError('')
    try {
      const firestore = fs()
      await runTransaction(firestore, async tx => {
        const depRef = doc(firestore, 'deposits', d.id)
        const walletRef = doc(firestore, 'wallets', d.userId)
        const [dep, wallet] = [await tx.get(depRef), await tx.get(walletRef)]
        if (dep.data()?.status !== 'pending') throw new Error('already-reviewed')
        const field = d.currency === 'USD' ? 'usd' : 'htg'
        const current = { htg: Number(wallet.data()?.htg ?? 0), usd: Number(wallet.data()?.usd ?? 0) }
        current[field] = Math.round((current[field] + d.amount) * 100) / 100
        tx.set(walletRef, { ...current, updatedAt: serverTimestamp(), updatedBy: adminUid }, { merge: true })
        tx.update(depRef, { status: 'approved', reviewedAt: serverTimestamp(), reviewedBy: adminUid })
      })
    } catch (e) { setError((e as Error).message === 'already-reviewed' ? 'Ce dépôt a déjà été traité.' : 'Échec de la validation.') }
    finally { setBusyId('') }
  }

  const reject = async (d: Deposit) => {
    const reason = window.prompt('Raison du refus (visible par le client) :', 'Paiement introuvable')
    if (!reason) return
    setBusyId(d.id); setError('')
    try { await updateDoc(doc(fs(), 'deposits', d.id), { status: 'rejected', rejectReason: reason.slice(0, 300), reviewedAt: serverTimestamp(), reviewedBy: adminUid }) }
    catch { setError('Échec du refus.') }
    finally { setBusyId('') }
  }

  return <>
    <MoncashCard adminUid={adminUid} />
    <div className="chip-row filter-row">{filters.map(f => <button key={f.id} type="button" className={`chip ${filter === f.id ? 'is-active' : ''}`} onClick={() => setFilter(f.id)}>
      {f.label} <span className="chip-count">{counts[f.id]}</span></button>)}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    {deposits === null ? <p className="optional">Chargement…</p> : visible.length === 0 ? <GlassCard><p>Aucun dépôt dans cette catégorie.</p></GlassCard> :
      // Compact rows: one line per deposit, details and actions when opened.
      <ul className="deposit-list">{visible.map(d => <li key={d.id}><details className="deposit-row">
        <summary>
          <span className="deposit-main"><strong>{formatMoney(d.amount, d.currency)} · {d.methodName}</strong>
            <small>{d.userName || '—'}{d.createdAt ? ` · ${d.createdAt.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}{d.hasProof ? ' · preuve jointe' : ''}{(d as Deposit & { auto?: boolean }).auto ? ' · automatique' : ''}</small></span>
          <span className={`status status-${d.status === 'approved' ? 'paid' : d.status}`}>{d.status === 'approved' ? 'Crédité' : d.status === 'rejected' ? 'Refusé' : 'À vérifier'}</span>
          <ChevronDown size={18} className="deposit-chevron" aria-hidden="true" />
        </summary>
        <div className="deposit-body">
          <dl className="summary-list">
            <div><dt>N°</dt><dd>{d.id.slice(0, 8).toUpperCase()}</dd></div>
            <div><dt>E-mail</dt><dd>{d.userEmail || '—'}</dd></div>
            <div><dt>ID transaction</dt><dd><span className="pay-account"><code>{d.reference}</code><button type="button" className="chip" onClick={() => navigator.clipboard?.writeText(d.reference)} aria-label="Copier l’ID"><Copy size={13} /></button></span></dd></div>
            {d.rejectReason && <div><dt>Raison du refus</dt><dd>{d.rejectReason}</dd></div>}
          </dl>
          <div className="deposit-actions">
            {d.hasProof && <button type="button" className="button button-ghost" onClick={() => showProof(d)}><ImageIcon size={16} aria-hidden="true" /> Voir la preuve</button>}
            {d.status === 'pending' && <>
              <button type="button" className="button button-ghost" disabled={busyId === d.id} onClick={() => reject(d)}><X size={16} aria-hidden="true" /> Refuser</button>
              <button type="button" className="button button-primary" disabled={busyId === d.id} onClick={() => approve(d)}><Check size={18} aria-hidden="true" /> {busyId === d.id ? 'Validation…' : 'Valider et créditer'}</button>
            </>}
          </div>
        </div>
      </details></li>)}</ul>}
    {proof && <Lightbox items={[{ id: `proof-${proof.id}`, category: '', caption: proof.caption, thumb: proof.image, order: 0 }]} index={0} onIndex={() => {}} onClose={() => setProof(null)} />}
  </>
}
