import { useEffect, useMemo, useRef, useState } from 'react'
import { addDoc, collection, deleteDoc, doc, limit, onSnapshot, orderBy, query, serverTimestamp, Timestamp as FsTimestamp } from 'firebase/firestore'
import type { Timestamp } from 'firebase/firestore'
import type { FormEvent, ReactNode } from 'react'
import { ArrowDownToLine, Briefcase, Clock, GraduationCap, Plus, Smartphone, Trash2, Users, Wallet } from 'lucide-react'
import { db } from '../lib/firebase'
import { formatMoney } from '../lib/account'
import type { Deposit } from '../lib/payments'
import type { Order } from '../lib/store'
import { GlassCard } from '../components/ui'
import { PushCard } from './PushCard'

type Currency = 'HTG' | 'USD'
type Period = '7' | '30' | '90' | 'all'
const periods: { id: Period; label: string }[] = [{ id: '7', label: '7 jours' }, { id: '30', label: '30 jours' }, { id: '90', label: '90 jours' }, { id: 'all', label: 'Tout' }]
const DAY = 864e5
const ms = (t?: Timestamp) => t?.toMillis() ?? 0

// Money that actually came in: approved deposits + formation orders paid by MonCash/NatCash/… and
// validated by the admin. Orders paid with the balance are NOT new money (it was already deposited).
type Entry = { at: number; amount: number; currency: Currency; source: string }

function useLive<T>(build: () => ReturnType<typeof query> | ReturnType<typeof collection> | null, map: (id: string, d: Record<string, unknown>) => T) {
  const [items, setItems] = useState<T[] | null>(null)
  useEffect(() => {
    const q = build()
    if (!q) return
    return onSnapshot(q, snap => setItems(snap.docs.map(d => map(d.id, d.data() as Record<string, unknown>))), () => setItems([]))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return items
}

// Service payments recorded by hand (services are ordered through WhatsApp, not on the site).
type ServiceIncome = { id: string; service: string; client: string; amount: number; currency: Currency; method: string; note: string; at: number }

export function Overview({ adminUid }: { adminUid: string }) {
  const [period, setPeriod] = useState<Period>('30')
  const [currency, setCurrency] = useState<Currency>('HTG')
  const deposits = useLive(() => db && query(collection(db, 'deposits'), orderBy('createdAt', 'desc'), limit(2000)), (id, d) => ({ id, ...d }) as Deposit)
  const orders = useLive(() => db && query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(2000)), (id, d) => ({ id, ...d }) as Order & { paidWith?: string })
  const wallets = useLive(() => db && collection(db, 'wallets'), (_id, d) => ({ htg: Number(d.htg ?? 0), usd: Number(d.usd ?? 0) }))
  const users = useLive(() => db && collection(db, 'users'), (id) => id)
  const services = useLive(() => db && query(collection(db, 'serviceIncome'), orderBy('at', 'desc'), limit(2000)), (id, d) => ({ id, service: String(d.service ?? ''), client: String(d.client ?? ''), amount: Number(d.amount ?? 0), currency: (d.currency === 'USD' ? 'USD' : 'HTG') as Currency, method: String(d.method ?? ''), note: String(d.note ?? ''), at: ms(d.at as Timestamp | undefined) }) as ServiceIncome)

  const loading = !deposits || !orders || !wallets || !users || !services
  const since = period === 'all' ? 0 : Date.now() - Number(period) * DAY

  const entries: Entry[] = useMemo(() => [
    ...(deposits ?? []).filter(d => d.status === 'approved').map(d => ({ at: ms(d.reviewedAt) || ms(d.createdAt), amount: d.amount, currency: d.currency, source: d.methodName })),
    ...(orders ?? []).filter(o => o.status === 'paid' && o.paidWith !== 'wallet' && typeof o.amount === 'number')
      .map(o => ({ at: ms(o.validatedAt) || ms(o.createdAt), amount: o.amount as number, currency: (o.currency === 'USD' ? 'USD' : 'HTG') as Currency, source: o.method })),
    ...(services ?? []).map(x => ({ at: x.at, amount: x.amount, currency: x.currency, source: x.method || 'Services' })),
  ], [deposits, orders, services])

  const inPeriod = entries.filter(e => e.at >= since && e.currency === currency)
  const totalIn = inPeriod.reduce((s, e) => s + e.amount, 0)
  // Money per activity over the period (orders paid with the balance included: it is what each activity brought in).
  const paid = (orders ?? []).filter(o => o.status === 'paid' && (ms(o.validatedAt) || ms(o.createdAt)) >= since && (o.currency === 'USD' ? 'USD' : 'HTG') === currency)
  const meru = paid.filter(o => o.kind === 'meru' || o.kind === 'recharge'), formations = paid.filter(o => o.kind === 'formation')
  const serviceList = (services ?? []).filter(x => x.at >= since && x.currency === currency)
  const sum = (l: { amount?: number | null }[]) => l.reduce((s, o) => s + (o.amount ?? 0), 0)
  const n = (c: number, w: string) => `${c} ${w}${c > 1 ? 's' : ''}`
  const pendingDeposits = (deposits ?? []).filter(d => d.status === 'pending')
  const pendingDepositsTotal = pendingDeposits.filter(d => d.currency === currency).reduce((s, d) => s + d.amount, 0)
  const pendingOrders = (orders ?? []).filter(o => o.status === 'pending').length
  const balances = (wallets ?? []).reduce((s, w) => s + (currency === 'USD' ? w.usd : w.htg), 0)

  const bySource = Object.entries(inPeriod.reduce<Record<string, number>>((acc, e) => { acc[e.source] = (acc[e.source] ?? 0) + e.amount; return acc }, {}))
    .sort((a, b) => b[1] - a[1])

  return <div className="overview">
    <PushCard />
    <div className="overview-filters">
      <div className="seg" role="group" aria-label="Période">{periods.map(p => <button key={p.id} type="button" aria-pressed={period === p.id} onClick={() => setPeriod(p.id)}>{p.label}</button>)}</div>
      <div className="seg" role="group" aria-label="Devise">{(['HTG', 'USD'] as Currency[]).map(c => <button key={c} type="button" aria-pressed={currency === c} onClick={() => setCurrency(c)}>{c}</button>)}</div>
    </div>

    {loading ? <p className="optional">Chargement des chiffres…</p> : <>
      <div className="kpi-grid">
        <Kpi icon={<ArrowDownToLine size={18} />} label="Argent entré" value={formatMoney(totalIn, currency)} hint={`${inPeriod.length} opération${inPeriod.length > 1 ? 's' : ''} · dépôts crédités, paiements validés et services`} hero />
        <Kpi icon={<Clock size={18} />} label="Dépôts à vérifier" value={formatMoney(pendingDepositsTotal, currency)} hint={`${pendingDeposits.length} dépôt${pendingDeposits.length > 1 ? 's' : ''} · ${pendingOrders} demande${pendingOrders > 1 ? 's' : ''} de formation`} />
        <Kpi icon={<Wallet size={18} />} label="Soldes des clients" value={formatMoney(balances, currency)} hint="Total disponible sur les comptes clients" />
        <Kpi icon={<Users size={18} />} label="Clients inscrits" value={String(users?.length ?? 0)} hint="Comptes clients" />
      </div>

      <h3 className="overview-subtitle">Revenus par activité</h3>
      <div className="kpi-grid">
        <Kpi icon={<Smartphone size={18} />} label="Recharges (Meru, etc.)" value={formatMoney(sum(meru), currency)} hint={`${n(meru.length, 'recharge')} payée${meru.length > 1 ? 's' : ''}`} />
        <Kpi icon={<GraduationCap size={18} />} label="Formations" value={formatMoney(sum(formations), currency)} hint={`${n(formations.length, 'vente')} validée${formations.length > 1 ? 's' : ''}`} />
        <Kpi icon={<Briefcase size={18} />} label="Services" value={formatMoney(sum(serviceList), currency)} hint={`${n(serviceList.length, 'paiement')} enregistré${serviceList.length > 1 ? 's' : ''}`} />
      </div>
      <ServiceIncomeCard items={serviceList} currency={currency} adminUid={adminUid} />

      <GlassCard className="chart-card">
        <div className="chart-head"><h3>Argent entré par {period === 'all' ? 'mois' : 'jour'}</h3><span className="optional">{currency}</span></div>
        <MoneyChart entries={inPeriod} period={period} currency={currency} />
      </GlassCard>

      <GlassCard className="chart-card">
        <div className="chart-head"><h3>Répartition par moyen de paiement</h3></div>
        {bySource.length === 0 ? <p className="optional">Aucune entrée d’argent sur cette période.</p> :
          <ul className="source-list">{bySource.map(([name, amount]) => <li key={name}>
            <span className="source-name">{name}</span>
            <span className="source-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, amount / bySource[0][1] * 100)}%` }} /></span>
            <span className="source-value">{formatMoney(amount, currency)}<small>{totalIn ? ` · ${Math.round(amount / totalIn * 100)} %` : ''}</small></span>
          </li>)}</ul>}
      </GlassCard>
    </>}
  </div>
}

// Services are paid outside the site (WhatsApp): the admin records each payment here.
const today = () => new Date().toISOString().slice(0, 10)
function ServiceIncomeCard({ items, currency, adminUid }: { items: ServiceIncome[]; currency: Currency; adminUid: string }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ service: '', client: '', amount: '', currency, method: '', note: '', day: today() })
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof draft) => (e: { currentTarget: { value: string } }) => setDraft({ ...draft, [k]: e.currentTarget.value })
  const save = async (e: FormEvent) => {
    e.preventDefault()
    const amount = Number(draft.amount.replace(',', '.'))
    if (draft.service.trim().length < 2) { setMsg({ ok: false, text: 'Indiquez le service.' }); return }
    if (!(amount > 0)) { setMsg({ ok: false, text: 'Indiquez un montant valide.' }); return }
    if (!db) return
    setBusy(true); setMsg(null)
    try {
      await addDoc(collection(db, 'serviceIncome'), { service: draft.service.trim().slice(0, 100), client: draft.client.trim().slice(0, 100), amount, currency: draft.currency,
        method: draft.method.trim().slice(0, 40), note: draft.note.trim().slice(0, 200), at: FsTimestamp.fromDate(new Date(draft.day + 'T12:00:00')), createdAt: serverTimestamp(), createdBy: adminUid })
      setDraft({ ...draft, service: '', client: '', amount: '', note: '' }); setMsg({ ok: true, text: 'Paiement enregistré.' })
    } catch { setMsg({ ok: false, text: 'Enregistrement refusé. Vérifiez votre connexion.' }) }
    finally { setBusy(false) }
  }
  const remove = (x: ServiceIncome) => {
    if (!db || !window.confirm(`Supprimer le paiement « ${x.service} » de ${formatMoney(x.amount, x.currency)} ?`)) return
    deleteDoc(doc(db, 'serviceIncome', x.id)).catch(() => setMsg({ ok: false, text: 'Suppression refusée.' }))
  }
  return <GlassCard className="chart-card">
    <div className="chart-head"><h3>Paiements de services</h3>
      <button type="button" className="chip" aria-expanded={open} onClick={() => { setOpen(!open); setMsg(null) }}><Plus size={14} aria-hidden="true" /> Enregistrer un paiement</button></div>
    <p className="field-hint">Les services (boost, design, sites…) se commandent sur WhatsApp : enregistrez ici chaque paiement reçu pour les compter à part.</p>
    {open && <form className="service-income-form" onSubmit={save} noValidate>
      <label className="field"><span className="field-label">Service</span><input value={draft.service} onChange={set('service')} maxLength={100} placeholder="Ex. Boostage Facebook 7 jours" required /></label>
      <label className="field"><span className="field-label">Client (facultatif)</span><input value={draft.client} onChange={set('client')} maxLength={100} /></label>
      <label className="field"><span className="field-label">Montant</span><input value={draft.amount} onChange={set('amount')} inputMode="decimal" required /></label>
      <label className="field"><span className="field-label">Devise</span><select value={draft.currency} onChange={set('currency')}><option>HTG</option><option>USD</option></select></label>
      <label className="field"><span className="field-label">Moyen de paiement</span><input value={draft.method} onChange={set('method')} maxLength={40} placeholder="MonCash, NatCash…" /></label>
      <label className="field"><span className="field-label">Date</span><input type="date" value={draft.day} max={today()} onChange={set('day')} /></label>
      <label className="field service-income-note"><span className="field-label">Note (facultatif)</span><input value={draft.note} onChange={set('note')} maxLength={200} /></label>
      <button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
    </form>}
    {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
    {items.length === 0 ? <p className="optional">Aucun paiement de service en {currency} sur cette période.</p> :
      <ul className="service-income-list">{items.map(x => <li key={x.id}>
        <div><strong>{x.service}</strong><small>{new Date(x.at).toLocaleDateString('fr-FR')}{x.client && ` · ${x.client}`}{x.method && ` · ${x.method}`}{x.note && ` · ${x.note}`}</small></div>
        <span className="source-value">{formatMoney(x.amount, x.currency)}</span>
        <button type="button" className="icon-button" aria-label={`Supprimer ${x.service}`} onClick={() => remove(x)}><Trash2 size={16} aria-hidden="true" /></button>
      </li>)}</ul>}
  </GlassCard>
}

export function Kpi({ icon, label, value, hint, hero }: { icon: ReactNode; label: string; value: string; hint: string; hero?: boolean }) {
  return <div className={`kpi ${hero ? 'is-hero' : ''}`}>
    <span className="kpi-label"><span aria-hidden="true">{icon}</span>{label}</span>
    <strong className="kpi-value">{value}</strong>
    <small className="kpi-hint">{hint}</small>
  </div>
}

// Single-series bar chart (one hue), recessive grid, hover/focus tooltip, table fallback for screen readers.
export function MoneyChart({ entries, period, currency }: { entries: Entry[]; period: Period; currency: Currency }) {
  const [hover, setHover] = useState<number | null>(null)
  // Draw at the real container width so text stays readable on phones (no viewBox down-scaling).
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(720)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const buckets = useMemo(() => {
    const out: { label: string; long: string; value: number }[] = []
    if (period === 'all') {
      const now = new Date()
      for (let i = 11; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const next = new Date(d.getFullYear(), d.getMonth() + 1, 1)
        out.push({ label: d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''), long: d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
          value: entries.filter(e => e.at >= d.getTime() && e.at < next.getTime()).reduce((s, e) => s + e.amount, 0) })
      }
    } else {
      const days = Number(period)
      const start = new Date(); start.setHours(0, 0, 0, 0)
      for (let i = days - 1; i >= 0; i--) {
        const d = start.getTime() - i * DAY
        out.push({ label: new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' }), long: new Date(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }),
          value: entries.filter(e => e.at >= d && e.at < d + DAY).reduce((s, e) => s + e.amount, 0) })
      }
    }
    return out
  }, [entries, period])

  const max = Math.max(1, ...buckets.map(b => b.value))
  const nice = niceMax(max)
  const W = Math.max(280, width), H = W < 500 ? 200 : 220, padL = W < 500 ? 40 : 54, padB = 26, padT = 10
  const innerW = W - padL - 8, innerH = H - padB - padT
  const slot = innerW / buckets.length
  const barW = Math.max(3, Math.min(28, slot - 2))
  const step = Math.ceil(buckets.length / (W < 500 ? 4 : 8)) // keep x labels from colliding
  const fmt = (v: number) => v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v))

  return <div className="money-chart" ref={box}>
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Argent entré, ${buckets.length} ${period === 'all' ? 'mois' : 'jours'}, maximum ${formatMoney(max, currency)}`} onMouseLeave={() => setHover(null)}>
      {[0, 0.25, 0.5, 0.75, 1].map(t => { const y = padT + innerH * (1 - t); return <g key={t}>
        <line x1={padL} x2={W - 8} y1={y} y2={y} className="grid" />
        <text x={padL - 8} y={y + 4} textAnchor="end" className="axis">{fmt(nice * t)}</text>
      </g> })}
      {buckets.map((b, i) => {
        const h = b.value / nice * innerH
        const x = padL + i * slot + (slot - barW) / 2
        const y = padT + innerH - h
        return <g key={i}>
          <rect x={padL + i * slot} y={padT} width={slot} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1} />
          {b.value > 0 && <path className={`bar ${hover === i ? 'is-hover' : ''}`} d={roundedTop(x, y, barW, h, Math.min(4, barW / 2))} pointerEvents="none" />}
          {i % step === 0 && <text x={padL + i * slot + slot / 2} y={H - 8} textAnchor="middle" className="axis">{b.label}</text>}
        </g>
      })}
    </svg>
    {hover !== null && <div className="chart-tip" style={{ left: `${(padL + hover * slot + slot / 2) / W * 100}%` }}>
      <strong>{formatMoney(buckets[hover].value, currency)}</strong><span>{buckets[hover].long}</span>
    </div>}
    <table className="sr-only"><caption>Argent entré ({currency})</caption><tbody>{buckets.map((b, i) => <tr key={i}><th>{b.long}</th><td>{formatMoney(b.value, currency)}</td></tr>)}</tbody></table>
  </div>
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= r) return `M${x},${y + h}V${y}H${x + w}V${y + h}Z`
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}
