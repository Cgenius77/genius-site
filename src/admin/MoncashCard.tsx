import { useEffect, useState } from 'react'
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { AlertTriangle, Save, Zap } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatMoney } from '../lib/account'
import { saveMoncashSettings, useMoncashSettings } from '../lib/moncash'
import { GlassCard } from '../components/ui'

const fs = () => { if (!db) throw new Error('firebase-not-configured'); return db }
type MoncashIssue = { id: string; userName: string; userEmail: string; amount: number; cost?: number | null; transactionId?: string; checkedAt?: Timestamp }

// MonCash automatic deposits settings: min / max, and payments whose paid amount did not match.
// On / off is the switch of the "MonCash automatique" row in the payment methods list.
export function MoncashCard({ adminUid }: { adminUid: string }) {
  const { settings, loading } = useMoncashSettings()
  const [form, setForm] = useState({ min: '', max: '' })
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [issues, setIssues] = useState<MoncashIssue[]>([])
  useEffect(() => { if (!loading) setForm({ min: String(settings.min), max: String(settings.max) }) }, [loading, settings.min, settings.max])
  useEffect(() => onSnapshot(query(collection(fs(), 'moncashPayments'), where('status', '==', 'mismatch'), limit(50)),
    snap => setIssues(snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<MoncashIssue, 'id'>) }))), () => setIssues([])), [])

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setStatus(null)
    const min = Number(form.min), max = Number(form.max)
    if (!Number.isInteger(min) || min < 1 || !Number.isInteger(max) || max < min || max > 1_000_000) { setStatus({ ok: false, text: 'Minimum et maximum : nombres entiers de gourdes, maximum ≥ minimum.' }); return }
    setBusy(true)
    try { await saveMoncashSettings({ enabled: settings.enabled, min, max }, adminUid); setStatus({ ok: true, text: 'Montants enregistrés.' }) }
    catch { setStatus({ ok: false, text: 'Enregistrement impossible. Vérifiez votre connexion.' }) }
    finally { setBusy(false) }
  }

  return <GlassCard className="admin-card mc-card">
    <h2><Zap size={18} aria-hidden="true" /> MonCash automatique : montants</h2>
    <p className="optional">Le client paie sur la page MonCash ; le serveur vérifie le paiement auprès de MonCash puis crédite son solde HTG tout seul. Ces dépôts apparaissent dans Dépôts → « Crédités ». Activez ou désactivez-le avec le bouton de la ligne « MonCash automatique » ci-dessus.</p>
    {loading ? <p className="optional">Chargement…</p> : <form className="meru-admin-form" onSubmit={save} noValidate>
      <label>Minimum (HTG)<input inputMode="numeric" value={form.min} onChange={e => { const min = e.currentTarget.value; setForm(f => ({ ...f, min })) }} /></label>
      <label>Maximum (HTG)<input inputMode="numeric" value={form.max} onChange={e => { const max = e.currentTarget.value; setForm(f => ({ ...f, max })) }} /></label>
      {status && <p className={status.ok ? 'form-success' : 'form-error'} role="status">{status.text}</p>}
      <button type="submit" className="button button-primary" disabled={busy}><Save size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>}
    {issues.length > 0 && <div className="mc-issues">
      <p className="form-error"><AlertTriangle size={15} aria-hidden="true" /> {issues.length} paiement(s) MonCash avec un montant différent de la demande : rien n’a été crédité. Vérifiez puis créditez à la main si besoin.</p>
      <ul>{issues.map(i => <li key={i.id}><strong>{i.userName || i.userEmail || '—'}</strong> · demandé {formatMoney(i.amount, 'HTG')} · payé {i.cost != null ? formatMoney(i.cost, 'HTG') : '?'} · transaction <code>{i.transactionId || '—'}</code></li>)}</ul>
    </div>}
  </GlassCard>
}
