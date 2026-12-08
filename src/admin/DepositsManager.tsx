import { useEffect, useMemo, useState } from 'react'
import { collection, doc, getDoc, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, updateDoc } from 'firebase/firestore'
import { Check, ChevronDown, Copy, ImageIcon, X } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatMoney } from '../lib/account'
import type { Deposit, DepositStatus } from '../lib/payments'
import { GlassCard } from '../components/ui'
import { Lightbox } from '../components/lightbox'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
const filters: { id: DepositStatus | 'all'; label: string }[] = [
  { id: 'pending', label: 'À vérifier' }, { id: 'approved', label: 'Crédités' }, { id: 'rejected', label: 'Refusés' }, { id: 'all', label: 'Tous' },
]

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
