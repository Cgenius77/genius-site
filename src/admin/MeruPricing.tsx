import { useEffect, useMemo, useState } from 'react'
import { collection, onSnapshot, query, where } from 'firebase/firestore'
import { Check, History, Plus, RotateCcw, Save, Trash2, Zap } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { db } from '../lib/firebase'
import { formatHtg, formatUsd, savePricing, useMeruPricing, useMeruPricingConfig, useMeruPricingHistory, useMeruSettings } from '../lib/meru'
import type { MeruSettings, PricingHistory } from '../lib/meru'
import { DEFAULT_CONFIG, MODES, MODE_LABELS, activeParams, quote, tariffLines, validateConfig } from '../../functions/meru-pricing.js'
import type { ActivePricing, PricingConfig, PricingMode, Tier } from '../../functions/meru-pricing.js'

// Meru tariffs: 3 modes, one active. The admin edits here; the server (functions/meru.js) validates
// and activates in one transaction. The customer site only ever reads the active mode.

type TierDraft = { min: string; max: string; type: Tier['type']; value: string }
type Draft = { tiers: TierDraft[]; percent: { rate: string }; hybrid: { fixed: string; threshold: string; rate: string } }

const str = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v).replace('.', ','))
const toDraft = (c: PricingConfig): Draft => ({
  tiers: c.tiers.map(t => ({ min: str(t.min), max: str(t.max), type: t.type, value: str(t.value) })),
  percent: { rate: str(c.percent.rate) },
  hybrid: { fixed: str(c.hybrid.fixed), threshold: str(c.hybrid.threshold), rate: str(c.hybrid.rate) },
})
const n = (s: string) => (s.trim() === '' ? NaN : Number(s.trim().replace(',', '.')))
const fromDraft = (d: Draft): PricingConfig => ({
  tiers: d.tiers.map(t => ({ min: n(t.min), max: t.max.trim() === '' ? null : n(t.max), type: t.type, value: n(t.value) })),
  percent: { rate: n(d.percent.rate) },
  hybrid: { fixed: n(d.hybrid.fixed), threshold: n(d.hybrid.threshold), rate: n(d.hybrid.rate) },
})
const configOf = (c: PricingConfig): PricingConfig => ({ tiers: c.tiers, percent: c.percent, hybrid: c.hybrid })
const dateTime = (d?: { toDate: () => Date }) => (d ? d.toDate().toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const errorText = (e: unknown) => {
  const err = e as Error & { data?: { errors?: string[] } }
  if (err.message === 'stale') return 'Un autre administrateur vient de modifier les tarifs. La page a été mise à jour : vérifiez puis recommencez.'
  if (err.message === 'invalid-config') return `Configuration refusée : ${(err.data?.errors ?? []).join(' ')}`
  if (err.message === 'not-admin') return 'Action réservée aux administrateurs.'
  return 'Enregistrement impossible. Vérifiez votre connexion.'
}

export function MeruPricingPanel() {
  const settings = useMeruSettings()
  const active = useMeruPricing(settings)
  const stored = useMeruPricingConfig(true)
  const history = useMeruPricingHistory(true)
  const base = useMemo(() => (stored ? configOf(stored) : DEFAULT_CONFIG), [stored])
  const [draft, setDraft] = useState<Draft>(() => toDraft(DEFAULT_CONFIG))
  const [mode, setMode] = useState<PricingMode>('tiers')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)

  // Load the saved configuration once (and again after "Annuler les modifications").
  const reset = () => { setDraft(toDraft(base)); setMode(active && !active.legacy ? active.mode : 'tiers'); setMsg(null) }
  useEffect(() => { if (!loaded && stored !== undefined && active !== undefined) { reset(); setLoaded(true) } }, [stored, active, loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  const config = fromDraft(draft)
  const errors = MODES.flatMap(m => validateConfig(m, config).map(e => ({ mode: m, text: e })))
  const modeErrors = errors.filter(e => e.mode === mode)
  const dirty = JSON.stringify(config) !== JSON.stringify(base) || (active ? (active.legacy ? mode !== 'tiers' : mode !== active.mode) : false)
  const revision = stored?.revision ?? 0

  const submit = async (action: 'save' | 'activate') => {
    if (errors.length) { setMsg({ ok: false, text: 'Corrigez les erreurs signalées avant d’enregistrer.' }); return }
    if (action === 'activate' && !window.confirm(`Activer « ${MODE_LABELS[mode]} » pour toutes les nouvelles recharges Meru ?\n\n${tariffLines({ mode, params: activeParams(mode, config), version: 0 }).join('\n')}\n\nLes recharges déjà payées gardent leurs frais.`)) return
    setBusy(true); setMsg(null)
    try {
      const r = await savePricing(action, mode, config, revision)
      setMsg({ ok: true, text: action === 'activate' ? `Activé (version ${r.version}). Le site applique ces frais immédiatement.` : 'Enregistré. Le mode actif n’a pas changé.' })
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) })
      if ((e as Error).message === 'stale') setLoaded(false)
    } finally { setBusy(false) }
  }
  const restore = (h: PricingHistory) => {
    setDraft(toDraft(h.config)); if (h.mode) setMode(h.mode)
    setMsg({ ok: true, text: `Configuration du ${dateTime(h.at)} chargée. Vérifiez-la, puis « Enregistrer et activer ».` })
  }

  if (settings === undefined || active === undefined || stored === undefined) return <p className="optional">Chargement des tarifs…</p>
  if (!settings) return <p className="form-error">Enregistrez d’abord le taux et les limites Meru ci-dessus.</p>

  return <div className="pricing">
    <div className="pricing-status">
      <div>
        <strong>Frais en vigueur : {active?.legacy ? `ancien système (${str(settings.feePercent)} %)` : active ? MODE_LABELS[active.mode] : 'indisponibles'}</strong>
        <small>{active?.legacy ? 'Aucune tarification activée : le pourcentage des réglages ci-dessus s’applique.' : active ? `Version ${active.version}${active.activatedAt ? ` · activée le ${dateTime(active.activatedAt as { toDate: () => Date })}` : ''}` : ''}
          {stored?.updatedAt ? ` · dernière modification le ${dateTime(stored.updatedAt)}${stored.updatedByEmail ? ` par ${stored.updatedByEmail}` : ''}` : ''}</small>
      </div>
    </div>

    <div className="pricing-modes" role="tablist" aria-label="Mode de tarification">
      {MODES.map(m => <button key={m} type="button" role="tab" aria-selected={mode === m} className={`pricing-mode${mode === m ? ' is-active' : ''}`} onClick={() => setMode(m)}>
        <span>{MODE_LABELS[m]}</span>
        {active && !active.legacy && active.mode === m && <em className="status status-paid">Actif</em>}
        {errors.some(e => e.mode === m) && <em className="status status-rejected">À corriger</em>}
      </button>)}
    </div>

    <div className="pricing-editor" role="tabpanel">
      {mode === 'tiers' && <TiersEditor tiers={draft.tiers} onChange={tiers => setDraft(d => ({ ...d, tiers }))} />}
      {mode === 'percent' && <div className="meru-admin-form">
        <label>Pourcentage (%)<input inputMode="decimal" value={draft.percent.rate} onChange={e => { const v = e.currentTarget.value; setDraft(d => ({ ...d, percent: { rate: v } })) }} /></label>
        <p className="meru-admin-example">Mêmes frais pour tous les montants, calculés comme aujourd’hui.</p>
      </div>}
      {mode === 'hybrid' && <div className="meru-admin-form">
        {(['fixed', 'threshold', 'rate'] as const).map(k => <label key={k}>{k === 'fixed' ? 'Frais fixes (USD)' : k === 'threshold' ? 'Seuil (USD)' : 'Pourcentage au-delà (%)'}
          <input inputMode="decimal" value={draft.hybrid[k]} onChange={e => { const v = e.currentTarget.value; setDraft(d => ({ ...d, hybrid: { ...d.hybrid, [k]: v } })) }} /></label>)}
        <p className="meru-admin-example">Moins de {draft.hybrid.threshold || '…'} USD : {draft.hybrid.fixed || '…'} USD de frais. À partir de {draft.hybrid.threshold || '…'} USD (inclus) : {draft.hybrid.rate || '…'} %.</p>
      </div>}
      {modeErrors.length > 0 && <ul className="pricing-errors" role="alert">{modeErrors.map(e => <li key={e.text}>{e.text}</li>)}</ul>}
    </div>

    {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
    <div className="form-actions pricing-actions">
      <button type="button" className="button button-ghost" disabled={busy || !dirty} onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Annuler les modifications</button>
      <button type="button" className="button button-ghost" disabled={busy || errors.length > 0} onClick={() => submit('save')}><Save size={16} aria-hidden="true" /> Enregistrer sans activer</button>
      <button type="button" className="button button-primary" disabled={busy || errors.length > 0} onClick={() => submit('activate')}><Zap size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer et activer'}</button>
    </div>

    <Simulator settings={settings} config={config} mode={mode} active={active} errors={errors.map(e => e.mode)} />

    <details className="pricing-history">
      <summary><History size={16} aria-hidden="true" /> Historique des modifications</summary>
      {history === null ? <p className="optional">Chargement…</p> : history.length === 0 ? <p className="optional">Aucune modification pour l’instant.</p> :
        <ul>{history.map(h => <li key={h.id}>
          <div><strong>{h.action === 'activate' ? `Activation : ${h.mode ? MODE_LABELS[h.mode] : ''} (v${h.version})` : 'Enregistrement sans activation'}</strong>
            <small>{dateTime(h.at)}{h.byEmail ? ` · ${h.byEmail}` : ''}</small></div>
          <button type="button" className="chip" onClick={() => restore(h)}><RotateCcw size={13} aria-hidden="true" /> Restaurer</button>
        </li>)}</ul>}
    </details>
  </div>
}

function TiersEditor({ tiers, onChange }: { tiers: TierDraft[]; onChange: (t: TierDraft[]) => void }) {
  const set = (i: number, patch: Partial<TierDraft>) => onChange(tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)))
  const add = () => {
    const last = tiers[tiers.length - 1]
    const lastMax = last ? n(last.max) : NaN
    // New tranche right after the last one (which gets a maximum if it had none).
    if (last && Number.isNaN(lastMax)) {
      const min = n(last.min)
      const max = Number.isFinite(min) ? Math.round((min + 50) * 100) / 100 : NaN
      onChange([...tiers.slice(0, -1), { ...last, max: str(max) }, { min: str(Math.round((max + 0.01) * 100) / 100), max: '', type: last.type, value: last.value }])
    } else onChange([...tiers, { min: Number.isFinite(lastMax) ? str(Math.round((lastMax + 0.01) * 100) / 100) : '5', max: '', type: 'percent', value: '6' }])
  }
  return <div className="tiers">
    <div className="tiers-head" aria-hidden="true"><span>De (USD)</span><span>À (USD)</span><span>Type</span><span>Frais</span><span /></div>
    {tiers.map((t, i) => <div className="tier-row" key={i}>
      <label><span className="sr-only">Tranche {i + 1}, minimum</span><input inputMode="decimal" value={t.min} onChange={e => set(i, { min: e.currentTarget.value })} /></label>
      <label><span className="sr-only">Tranche {i + 1}, maximum</span><input inputMode="decimal" value={t.max} placeholder={i === tiers.length - 1 ? 'Sans limite' : ''} onChange={e => set(i, { max: e.currentTarget.value })} /></label>
      <label><span className="sr-only">Tranche {i + 1}, type</span><select value={t.type} onChange={e => set(i, { type: e.currentTarget.value as Tier['type'] })}><option value="fixed">Fixe (USD)</option><option value="percent">%</option></select></label>
      <label><span className="sr-only">Tranche {i + 1}, frais</span><input inputMode="decimal" value={t.value} onChange={e => set(i, { value: e.currentTarget.value })} /></label>
      <button type="button" className="chip" aria-label={`Supprimer la tranche ${i + 1}`} disabled={tiers.length <= 1} onClick={() => onChange(tiers.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden="true" /></button>
    </div>)}
    <button type="button" className="chip tiers-add" onClick={add}><Plus size={14} aria-hidden="true" /> Ajouter une tranche</button>
    <p className="optional">Montants en dollars convertis, avant frais. Laissez « À » vide sur la dernière tranche pour « et plus ». Chaque tranche commence 0,01 USD après la précédente.</p>
  </div>
}

// Admin simulator: no transaction, only the calculation (draft settings, before activation).
function Simulator({ settings, config, mode, active, errors }: { settings: MeruSettings; config: PricingConfig; mode: PricingMode; active: ActivePricing | null; errors: PricingMode[] }) {
  const [usd, setUsd] = useState('20')
  const amount = n(usd)
  // The customer types whole gourdes: the simulated amount is the nearest HTG amount.
  const htg = Number.isFinite(amount) && amount > 0 ? Math.round(amount * settings.rate) : 0
  const line = (m: PricingMode) => errors.includes(m) ? null : quote(htg, settings.rate, { mode: m, params: activeParams(m, config), version: 0 })
  const q = line(mode)
  const reason = (r: string) => (r === 'below-min' ? 'sous le minimum' : r === 'above-max' ? 'au-dessus du maximum' : 'montant non couvert')
  return <GlassCard className="pricing-sim">
    <h3>Simulateur</h3>
    <div className="meru-admin-form">
      <label>Montant (USD)<input inputMode="decimal" value={usd} onChange={e => setUsd(e.currentTarget.value)} /></label>
      <p className="meru-admin-example">Taux : 1 USD = {settings.rate.toLocaleString('fr-FR')} HTG · le client saisit {formatHtg(htg)}{htg && (htg < settings.min || htg > settings.max) ? ' (hors des limites Meru)' : ''}</p>
    </div>
    {!htg ? null : !q ? <p className="form-error">Corrigez la configuration de ce mode pour simuler.</p> : !q.ok ? <p className="form-error">Montant refusé avec ce mode ({reason(q.reason)}).</p> :
      <dl className="summary-list">
        <div><dt>Mode utilisé</dt><dd>{MODE_LABELS[mode]} · {q.ruleLabel}</dd></div>
        <div><dt>Équivalent converti</dt><dd>{formatUsd(q.grossUsd)} ({formatHtg(htg)})</dd></div>
        <div><dt>Frais</dt><dd>{formatUsd(q.feeUsd)} · {formatHtg(q.feeHtg)}</dd></div>
        <div><dt>Net reçu sur Meru</dt><dd><strong>{formatUsd(q.netUsd)}</strong></dd></div>
        <div><dt>Total débité du solde</dt><dd>{formatHtg(q.debitHtg)}</dd></div>
      </dl>}
    {htg > 0 && <table className="pricing-compare">
      <caption>Comparaison des 3 modes pour {formatHtg(htg)}</caption>
      <thead><tr><th scope="col">Mode</th><th scope="col">Frais</th><th scope="col">Net reçu</th></tr></thead>
      <tbody>{MODES.map(m => { const r = line(m); return <tr key={m} className={m === mode ? 'is-current' : ''}>
        <th scope="row">{MODE_LABELS[m]}{active && !active.legacy && active.mode === m ? ' (actif)' : ''}</th>
        <td>{r?.ok ? `${formatUsd(r.feeUsd)} · ${formatHtg(r.feeHtg)}` : '—'}</td><td>{r?.ok ? formatUsd(r.netUsd) : r ? reason(r.reason) : 'à corriger'}</td>
      </tr> })}</tbody>
    </table>}
  </GlassCard>
}

// ---------- Statistics: completed Meru top-ups only ----------
type StatOrder = { amount: number; rate: number; grossUsd: number; feeUsd: number; feeHtg: number; mode: string; rule: string; at: number; fulfillment: string }
const DAY = 86400000
function useMeruStatOrders() {
  const [rows, setRows] = useState<StatOrder[] | null>(null)
  useEffect(() => {
    if (!db) { setRows([]); return }
    return onSnapshot(query(collection(db, 'orders'), where('kind', '==', 'meru')), snap => setRows(snap.docs.map(d => {
      const o = d.data()
      const rate = Number(o.meruRate) || 0, amount = Number(o.amount) || 0
      // Orders paid before the tariffs (no stored fee): fee = converted amount − amount received.
      const grossUsd = typeof o.meruGrossUsd === 'number' ? o.meruGrossUsd : rate ? Math.round(amount / rate * 100) / 100 : 0
      const feeUsd = typeof o.meruFeeUsd === 'number' ? o.meruFeeUsd : Math.round((grossUsd - (Number(o.meruUsd) || 0)) * 100) / 100
      return {
        amount, rate, grossUsd, feeUsd, feeHtg: typeof o.meruFeeHtg === 'number' ? o.meruFeeHtg : Math.round(feeUsd * rate * 100) / 100,
        mode: typeof o.pricingMode === 'string' ? o.pricingMode : 'legacy',
        rule: typeof o.pricingRuleLabel === 'string' ? o.pricingRuleLabel : `Ancien système (${o.meruFee ?? '?'} %)`,
        at: o.createdAt?.toMillis?.() ?? 0, fulfillment: String(o.fulfillment ?? 'pending'),
      }
    })), () => setRows([]))
  }, [])
  return rows
}

const PERIODS = [{ id: 'day', label: 'Aujourd’hui' }, { id: 'week', label: '7 jours' }, { id: 'month', label: 'Ce mois' }, { id: 'all', label: 'Tout' }, { id: 'custom', label: 'Période' }] as const
export function MeruStats() {
  const rows = useMeruStatOrders()
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const now = new Date()
  const range: [number, number] = period === 'day' ? [new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), Infinity]
    : period === 'week' ? [Date.now() - 7 * DAY, Infinity]
    : period === 'month' ? [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Infinity]
    : period === 'custom' ? [from ? new Date(`${from}T00:00`).getTime() : 0, to ? new Date(`${to}T00:00`).getTime() + DAY : Infinity] : [0, Infinity]
  // Only top-ups actually sent ("Effectuée"); pending or "À régler" ones are not revenue yet.
  const done = (rows ?? []).filter(r => r.fulfillment === 'done' && r.at >= range[0] && r.at < range[1])
  const sum = (a: StatOrder[], k: 'feeUsd' | 'feeHtg' | 'amount' | 'grossUsd') => Math.round(a.reduce((s, r) => s + r[k], 0) * 100) / 100
  const group = (key: 'rule' | 'mode') => Object.entries(done.reduce<Record<string, StatOrder[]>>((g, r) => { (g[r[key]] ??= []).push(r); return g }, {})).sort((a, b) => sum(b[1], 'feeUsd') - sum(a[1], 'feeUsd'))
  const modeName = (m: string) => (m in MODE_LABELS ? MODE_LABELS[m as PricingMode] : 'Ancien système')
  return <GlassCard className="pricing-stats">
    <h3>Statistiques Meru</h3>
    <div className="chip-row filter-row">{PERIODS.map(p => <button key={p.id} type="button" className={`chip ${period === p.id ? 'is-active' : ''}`} onClick={() => setPeriod(p.id)}>{p.label}</button>)}</div>
    {period === 'custom' && <div className="meru-admin-form"><label>Du<input type="date" value={from} onChange={e => setFrom(e.currentTarget.value)} /></label><label>Au<input type="date" value={to} onChange={e => setTo(e.currentTarget.value)} /></label></div>}
    {rows === null ? <p className="optional">Chargement…</p> : <>
      <div className="kpi-grid">
        <div className="kpi"><span className="kpi-label">Frais encaissés</span><span className="kpi-value">{formatUsd(sum(done, 'feeUsd'))}</span><span className="kpi-hint">{formatHtg(sum(done, 'feeHtg'))}</span></div>
        <div className="kpi"><span className="kpi-label">Recharges effectuées</span><span className="kpi-value">{done.length}</span><span className="kpi-hint">Frais moyen {formatUsd(done.length ? Math.round(sum(done, 'feeUsd') / done.length * 100) / 100 : 0)}</span></div>
        <div className="kpi"><span className="kpi-label">Volume</span><span className="kpi-value">{formatHtg(sum(done, 'amount'))}</span><span className="kpi-hint">{formatUsd(sum(done, 'grossUsd'))} convertis</span></div>
      </div>
      {done.length > 0 && <div className="pricing-breakdown">
        <table className="pricing-compare"><caption>Par mode</caption><thead><tr><th scope="col">Mode</th><th scope="col">Nombre</th><th scope="col">Frais</th></tr></thead>
          <tbody>{group('mode').map(([m, a]) => <tr key={m}><th scope="row">{modeName(m)}</th><td>{a.length}</td><td>{formatUsd(sum(a, 'feeUsd'))}</td></tr>)}</tbody></table>
        <table className="pricing-compare"><caption>Par tranche ou règle</caption><thead><tr><th scope="col">Règle</th><th scope="col">Nombre</th><th scope="col">Frais</th></tr></thead>
          <tbody>{group('rule').map(([r, a]) => <tr key={r}><th scope="row">{r}</th><td>{a.length}</td><td>{formatUsd(sum(a, 'feeUsd'))}</td></tr>)}</tbody></table>
      </div>}
      <p className="optional"><Check size={13} aria-hidden="true" /> Seules les recharges « Effectuées » sont comptées. Les frais sont un revenu brut, pas un bénéfice net.</p>
    </>}
  </GlassCard>
}
