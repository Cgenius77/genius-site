import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import { db } from '../lib/firebase'
import { GlassCard } from '../components/ui'
import type { Formation } from '../lib/formations'

// Academy dashboard (phase 10): only real data. Revenue comes from PAID formation orders; HTG and USD are
// always shown separately (no conversion is defined, so they are never added together).
type Sale = { formationId: string; amount: number; currency: 'HTG' | 'USD' | string; at: number }
type Row = { userId: string; formationId: string; createdAt: number; state: string; active: boolean }
const ms = (t: unknown) => (t as Timestamp | undefined)?.toMillis?.() ?? 0
const money = (n: number, cur: string) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${cur}`
const monthKey = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthLabel = (k: string) => new Date(`${k}-01T12:00:00`).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' })

function useSales() {
  const [sales, setSales] = useState<Sale[] | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(query(collection(db, 'orders'), where('kind', '==', 'formation')), snap => setSales(snap.docs.map(d => d.data()).filter(o => o.status === 'paid' && typeof o.amount === 'number' && o.amount > 0)
      .map(o => ({ formationId: String(o.itemId ?? ''), amount: Number(o.amount), currency: String(o.currency ?? 'HTG'), at: ms(o.validatedAt) || ms(o.createdAt) }))), () => setSales([]))
  }, [])
  return sales
}
function useCertificateCount() {
  const [n, setN] = useState<number | null>(null)
  useEffect(() => {
    if (!db) return
    return onSnapshot(query(collection(db, 'certificates'), where('status', '==', 'valid')), s => setN(s.size), () => setN(0))
  }, [])
  return n
}

export function AcademyOverview({ rows, formations }: { rows: Row[]; formations: Formation[] }) {
  const sales = useSales()
  const certs = useCertificateCount()
  const now = new Date()
  const thisMonth = monthKey(now.getTime())
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 11 + i, 15).getTime())), [thisMonth]) // eslint-disable-line react-hooks/exhaustive-deps

  const unique = new Set(rows.map(r => r.userId)).size
  const done = rows.filter(r => r.state === 'termine').length
  const revenue = (cur: string, month?: string) => (sales ?? []).filter(s => s.currency === cur && (!month || monthKey(s.at) === month)).reduce((n, s) => n + s.amount, 0)
  const currencies = [...new Set(['HTG', ...(sales ?? []).map(s => s.currency)])]
  const perMonth = months.map(m => ({ m, inscriptions: rows.filter(r => r.createdAt && monthKey(r.createdAt) === m).length, ventes: (sales ?? []).filter(s => monthKey(s.at) === m).length, rev: Object.fromEntries(currencies.map(c => [c, revenue(c, m)])) as Record<string, number> }))
  const maxIns = Math.max(1, ...perMonth.map(x => x.inscriptions))
  const popular = formations.map(f => ({ f, n: rows.filter(r => r.formationId === f.id).length, sold: (sales ?? []).filter(s => s.formationId === f.id).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 5)

  const tiles: [string, string | number][] = [
    ['Formations', `${formations.filter(f => f.published && !f.archived).length} en ligne / ${formations.length}`],
    ['Étudiants uniques', unique],
    ['Inscriptions', rows.length],
    ['Étudiants actifs (30 j)', new Set(rows.filter(r => r.active).map(r => r.userId)).size],
    ['Taux de complétion', rows.length ? `${Math.round(done / rows.length * 100)} %` : '—'],
    ['Certificats délivrés', certs ?? '…'],
    ...currencies.map(c => [`Revenus ${c} — ce mois`, sales ? money(revenue(c, thisMonth), c) : '…'] as [string, string]),
    ...currencies.map(c => [`Revenus ${c} — total`, sales ? money(revenue(c), c) : '…'] as [string, string]),
  ]
  return <GlassCard className="auth-card">
    <h3>Tableau de bord Academy</h3>
    <p className="field-hint">Données réelles. Revenus = commandes de formation validées (payées), séparés par devise : les montants HTG et USD ne sont jamais additionnés.</p>
    <div className="academy-tiles">{tiles.map(([label, value]) => <div key={label}><strong>{value}</strong><span>{label}</span></div>)}</div>

    <h4 className="overview-title">Évolution sur 12 mois</h4>
    <div className="academy-table-wrap"><table className="academy-table overview-months">
      <thead><tr><th>Mois</th><th>Inscriptions</th><th>Ventes</th>{currencies.map(c => <th key={c}>Revenus {c}</th>)}</tr></thead>
      <tbody>{perMonth.map(x => <tr key={x.m}><td>{monthLabel(x.m)}</td>
        <td><span className="overview-bar"><span style={{ width: `${x.inscriptions / maxIns * 100}%` }} /></span>{x.inscriptions}</td>
        <td>{x.ventes}</td>{currencies.map(c => <td key={c}>{x.rev[c] ? money(x.rev[c], c) : '—'}</td>)}</tr>)}</tbody>
    </table></div>

    <h4 className="overview-title">Formations les plus populaires</h4>
    {popular.length === 0 ? <p className="optional">Aucune inscription pour le moment.</p> :
      <ol className="overview-popular">{popular.map(x => <li key={x.f.id}><strong>{x.f.title}</strong><span>{x.n} inscrit{x.n > 1 ? 's' : ''} · {x.sold} vente{x.sold > 1 ? 's' : ''}</span></li>)}</ol>}
  </GlassCard>
}
