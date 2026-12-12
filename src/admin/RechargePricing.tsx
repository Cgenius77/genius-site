import { useEffect, useMemo, useRef, useState } from 'react'
import { collection, doc, getDoc, onSnapshot, query, where } from 'firebase/firestore'
import { Check, Copy, Eye, History, Plus, RotateCcw, Save, Trash2, Undo2, Zap } from 'lucide-react'
import { GlassCard } from '../components/ui'
import { db } from '../lib/firebase'
import { formatHtg, useMeruSettings } from '../lib/meru'
import { pricingPaths, savePricing, usePricingConfig, usePricingHistory, useServicePricing } from '../lib/pricing'
import type { PricingHistory } from '../lib/pricing'
import { formatUnit, useRecharges } from '../lib/recharges'
import { DEFAULT_CONFIG, MODES, MODE_LABELS, activeParams, quote, startingConfig, tariffLines, validateConfig } from '../../functions/pricing.js'
import type { ActivePricing, PricingConfig, PricingMode, Tier } from '../../functions/pricing.js'

// « Gestion de la tarification »: every recharge service (Meru, Wise, USDT… and the future ones) has its own
// 3 modes, one active. The admin edits here; the server (functions/meru.js) validates and activates per service.
// The customer site only ever reads the active mode of the service it shows.

export type PricedService = { id: string; name: string; unit: string; rate: number; min: number; max: number; enabled: boolean; feePercent: number }

// Meru (settings/meru) + every recharge created in the admin. undefined = loading.
export function usePricedServices(): PricedService[] | undefined {
  const meru = useMeruSettings()
  const others = useRecharges(true)
  return useMemo(() => {
    if (meru === undefined || others === undefined) return undefined
    return [
      ...(meru ? [{ id: 'meru', name: 'Meru', unit: 'USD', rate: meru.rate, min: meru.min, max: meru.max, enabled: meru.enabled, feePercent: meru.feePercent }] : []),
      ...others.map(r => ({ id: r.id, name: r.name, unit: r.unit, rate: r.rate, min: r.min, max: r.max, enabled: r.enabled, feePercent: r.feePercent })),
    ]
  }, [meru, others])
}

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
// A service without saved tariffs starts from its own current percentage (Meru from its original grid).
const startOf = (s: PricedService) => (s.id === 'meru' ? DEFAULT_CONFIG : startingConfig(s.feePercent))
const dateTime = (d?: { toDate: () => Date }) => (d ? d.toDate().toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const errorText = (e: unknown) => {
  const err = e as Error & { data?: { errors?: string[] } }
  if (err.message === 'stale') return 'Un autre administrateur vient de modifier ces tarifs. La page a été mise à jour : vérifiez puis recommencez.'
  if (err.message === 'invalid-config') return `Configuration refusée : ${(err.data?.errors ?? []).join(' ')}`
  if (err.message === 'not-admin') return 'Action réservée aux administrateurs.'
  if (err.message === 'unknown-service') return 'Ce service n’existe plus. Rechargez la page.'
  return 'Enregistrement impossible. Vérifiez votre connexion.'
}

// Saved configuration (or starting point) and active mode of a service, read once (for « Copier la configuration »).
async function readServiceConfig(s: PricedService): Promise<{ config: PricingConfig; mode: PricingMode | null }> {
  if (!db) throw new Error('firebase-not-configured')
  const p = pricingPaths(s.id)
  const [cfg, act] = await Promise.all([getDoc(doc(db, p.config[0], ...p.config.slice(1))), getDoc(doc(db, p.active[0], ...p.active.slice(1)))])
  const mode = act.exists() && MODES.includes(act.get('mode')) ? act.get('mode') as PricingMode : null
  return { config: cfg.exists() ? configOf(cfg.data() as PricingConfig) : startOf(s), mode }
}

// Global view: every recharge service with the tariffs its customers pay right now.
export function RechargePricingOverview({ onConfigure }: { onConfigure: (id: string) => void }) {
  const services = usePricedServices()
  return <GlassCard className="pricing-overview">
    <h3>Tarification de tous les services</h3>
    {services === undefined ? <p className="optional">Chargement…</p> : services.length === 0 ? <p className="optional">Aucun service de recharge pour l’instant.</p> :
      <ul>{services.map(s => <OverviewRow key={s.id} service={s} onConfigure={() => onConfigure(s.id)} />)}</ul>}
  </GlassCard>
}
function OverviewRow({ service, onConfigure }: { service: PricedService; onConfigure: () => void }) {
  const active = useServicePricing(service.id, service.feePercent)
  const label = active === undefined ? 'Chargement…' : active === null ? 'Indisponible' : active.legacy ? `Pourcentage (${str(service.feePercent)} %, réglage d’origine)` : MODE_LABELS[active.mode]
  return <li>
    <div><strong>{service.name}</strong>
      <small>{label}{active && !active.legacy ? ` · v${active.version}` : ''} · 1 {service.unit} = {service.rate.toLocaleString('fr-FR')} HTG{service.enabled ? '' : ' · fermé'}</small>
      {active && <small>{tariffLines(active, service.unit).slice(0, 2).join(' · ')}{tariffLines(active, service.unit).length > 2 ? ' · …' : ''}</small>}</div>
    <button type="button" className="chip" onClick={onConfigure}>Configurer</button>
  </li>
}

// « Configuration des frais de service », inside each service's card.
export function ServicePricingSection({ id }: { id: string }) {
  const services = usePricedServices()
  const service = services?.find(s => s.id === id)
  return <section className="pricing-section" aria-label={`Configuration des frais de service${service ? ` ${service.name}` : ''}`}>
    <h3 className="pricing-title">Configuration des frais de service</h3>
    {services === undefined ? <p className="optional">Chargement…</p> : !service ? <p className="optional">Enregistrez d’abord le service (taux, minimum, maximum) pour configurer ses frais.</p>
      : <ServicePricing key={service.id} service={service} services={services} />}
  </section>
}

function ServicePricing({ service, services }: { service: PricedService; services: PricedService[] }) {
  const { id, unit } = service
  const active = useServicePricing(id, service.feePercent)
  const stored = usePricingConfig(id)
  const history = usePricingHistory(id)
  const base = useMemo(() => (stored ? configOf(stored) : startOf(service)), [stored, service])
  const [draft, setDraft] = useState<Draft>(() => toDraft(startOf(service)))
  const [mode, setMode] = useState<PricingMode>('percent')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [copyFrom, setCopyFrom] = useState('')
  const startMode: PricingMode = active && !active.legacy ? active.mode : 'percent'

  const reset = () => { setDraft(toDraft(base)); setMode(startMode); setMsg(null) }
  useEffect(() => { if (!loaded && stored !== undefined && active !== undefined) { reset(); setLoaded(true) } }, [stored, active, loaded]) // eslint-disable-line react-hooks/exhaustive-deps

  const config = fromDraft(draft)
  const errors = MODES.flatMap(m => validateConfig(m, config, unit).map(e => ({ mode: m, text: e })))
  const modeErrors = errors.filter(e => e.mode === mode)
  const dirty = JSON.stringify(config) !== JSON.stringify(base) || mode !== startMode
  const revision = stored?.revision ?? 0

  const submit = async (action: 'save' | 'activate') => {
    if (errors.length) { setMsg({ ok: false, text: 'Corrigez les erreurs signalées avant d’enregistrer.' }); return }
    if (action === 'activate' && !window.confirm(`Activer « ${MODE_LABELS[mode]} » pour les nouvelles recharges ${service.name} uniquement ?\n\n${tariffLines({ mode, params: activeParams(mode, config), version: 0 }, unit).join('\n')}\n\nLes autres services ne changent pas. Les recharges déjà payées gardent leurs frais.`)) return
    setBusy(true); setMsg(null)
    try {
      const r = await savePricing(id, action, mode, config, revision)
      setMsg({ ok: true, text: action === 'activate' ? `Activé pour ${service.name} (version ${r.version}). Le site applique ces frais immédiatement.` : 'Enregistré. Le mode actif n’a pas changé.' })
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) })
      if ((e as Error).message === 'stale') setLoaded(false)
    } finally { setBusy(false) }
  }
  // The activation before the one in force (its full settings, kept in the history).
  const previous = (history ?? []).filter(h => h.action === 'activate' && h.version !== active?.version)[0]
  const restorePrevious = () => {
    if (!previous) return
    if (!window.confirm(`Charger la configuration précédente (${previous.mode ? MODE_LABELS[previous.mode] : ''}, version ${previous.version}, du ${dateTime(previous.at)}) ?\n\nRien ne change pour les clients tant que vous n’activez pas.`)) return
    restore(previous)
  }
  const simRef = useRef<HTMLDivElement>(null)
  const preview = () => {
    const el = simRef.current
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash')
  }
  const restore = (h: PricingHistory) => {
    setDraft(toDraft(h.config)); if (h.mode) setMode(h.mode)
    setMsg({ ok: true, text: `Configuration du ${dateTime(h.at)} chargée. Vérifiez-la, puis « Enregistrer et activer ».` })
  }
  // « Copier la configuration »: the other service's tariffs are loaded HERE (nothing is saved until activation).
  const copy = async () => {
    const src = services.find(s => s.id === copyFrom)
    if (!src) return
    const unitNote = src.unit !== unit ? `\n\nAttention : ${src.name} est en ${src.unit} et ${service.name} en ${unit}. Les montants seront repris tels quels.` : ''
    if (!window.confirm(`Remplacer les réglages affichés pour ${service.name} par ceux de ${src.name} ?${unitNote}\n\nRien n’est enregistré tant que vous n’activez pas.`)) return
    try {
      const r = await readServiceConfig(src)
      setDraft(toDraft(r.config)); if (r.mode) setMode(r.mode)
      setMsg({ ok: true, text: `Configuration de ${src.name} copiée. Vérifiez-la, puis « Enregistrer et activer » pour ${service.name}.` })
    } catch { setMsg({ ok: false, text: 'Copie impossible. Vérifiez votre connexion.' }) }
  }

  if (active === undefined || stored === undefined) return <p className="optional">Chargement des tarifs…</p>

  return <div className="pricing">
    <div className="pricing-status">
      <div>
        <strong>Frais en vigueur : {active?.legacy ? `ancien système (${str(service.feePercent)} %)` : active ? MODE_LABELS[active.mode] : 'indisponibles'}</strong>
        {active && <small>{tariffLines(active, unit).join(' · ')}</small>}
        <small>Taux : 1 {unit} = {service.rate.toLocaleString('fr-FR')} HTG · minimum {formatHtg(service.min)} · maximum {formatHtg(service.max)} · {service.enabled ? 'ouvert aux clients' : 'fermé aux clients'}</small>
        <small>{active?.legacy ? 'Aucune tarification activée : le pourcentage des réglages du service s’applique.' : active ? `Version ${active.version}${active.activatedAt ? ` · activée le ${dateTime(active.activatedAt as { toDate: () => Date })}` : ''}` : ''}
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
      {mode === 'tiers' && <TiersEditor unit={unit} tiers={draft.tiers} onChange={tiers => setDraft(d => ({ ...d, tiers }))} />}
      {mode === 'percent' && <div className="meru-admin-form">
        <label>Pourcentage (%)<input inputMode="decimal" value={draft.percent.rate} onChange={e => { const v = e.currentTarget.value; setDraft(d => ({ ...d, percent: { rate: v } })) }} /></label>
        <p className="meru-admin-example">Mêmes frais pour tous les montants, calculés comme aujourd’hui.</p>
      </div>}
      {mode === 'hybrid' && <div className="meru-admin-form">
        {(['fixed', 'threshold', 'rate'] as const).map(k => <label key={k}>{k === 'fixed' ? `Frais fixes (${unit})` : k === 'threshold' ? `Seuil (${unit})` : 'Pourcentage au-delà (%)'}
          <input inputMode="decimal" value={draft.hybrid[k]} onChange={e => { const v = e.currentTarget.value; setDraft(d => ({ ...d, hybrid: { ...d.hybrid, [k]: v } })) }} /></label>)}
        <p className="meru-admin-example">Moins de {draft.hybrid.threshold || '…'} {unit} : {draft.hybrid.fixed || '…'} {unit} de frais. À partir de {draft.hybrid.threshold || '…'} {unit} (inclus) : {draft.hybrid.rate || '…'} %.</p>
      </div>}
      {modeErrors.length > 0 && <ul className="pricing-errors" role="alert">{modeErrors.map(e => <li key={e.text}>{e.text}</li>)}</ul>}
    </div>

    {msg && <p className={msg.ok ? 'form-success' : 'form-error'} role="status">{msg.text}</p>}
    <div className="form-actions pricing-actions">
      <button type="button" className="button button-ghost" disabled={busy || !dirty} onClick={reset}><RotateCcw size={16} aria-hidden="true" /> Annuler les modifications</button>
      <button type="button" className="button button-ghost" disabled={busy || errors.length > 0} onClick={() => submit('save')}><Save size={16} aria-hidden="true" /> Enregistrer sans activer</button>
      <button type="button" className="button button-primary" disabled={busy || errors.length > 0} onClick={() => submit('activate')}><Zap size={16} aria-hidden="true" /> {busy ? 'Enregistrement…' : 'Enregistrer et activer'}</button>
    </div>
    <div className="pricing-tools">
      <button type="button" className="chip" onClick={preview}><Eye size={14} aria-hidden="true" /> Prévisualiser</button>
      <button type="button" className="chip" disabled={!previous || busy} title={previous ? '' : 'Aucune configuration précédente'} onClick={restorePrevious}><Undo2 size={14} aria-hidden="true" /> Restaurer la configuration précédente</button>
    </div>

    {services.length > 1 && <div className="pricing-copy">
      <label>Copier la configuration de
        <select value={copyFrom} onChange={e => setCopyFrom(e.currentTarget.value)}>
          <option value="">Choisir un service…</option>
          {services.filter(s => s.id !== id).map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      <button type="button" className="button button-ghost" disabled={!copyFrom || busy} onClick={() => void copy()}><Copy size={16} aria-hidden="true" /> Copier la configuration</button>
    </div>}

    <div ref={simRef} className="pricing-sim-anchor"><Simulator service={service} config={config} mode={mode} active={active} errors={errors.map(e => e.mode)} /></div>

    <details className="pricing-history">
      <summary><History size={16} aria-hidden="true" /> Historique des modifications ({service.name})</summary>
      {history === null ? <p className="optional">Chargement…</p> : history.length === 0 ? <p className="optional">Aucune modification pour l’instant.</p> :
        <ul>{history.map(h => <li key={h.id}>
          <div><strong>{h.action === 'activate' ? `Activation : ${h.mode ? MODE_LABELS[h.mode] : ''} (v${h.version})` : 'Enregistrement sans activation'}</strong>
            <small>{dateTime(h.at)}{h.byEmail ? ` · ${h.byEmail}` : ''}</small></div>
          <button type="button" className="chip" onClick={() => restore(h)}><RotateCcw size={13} aria-hidden="true" /> Restaurer</button>
        </li>)}</ul>}
    </details>
  </div>
}

function TiersEditor({ tiers, unit, onChange }: { tiers: TierDraft[]; unit: string; onChange: (t: TierDraft[]) => void }) {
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
    <div className="tiers-head" aria-hidden="true"><span>De ({unit})</span><span>À ({unit})</span><span>Type</span><span>Frais</span><span /></div>
    {tiers.map((t, i) => <div className="tier-row" key={i}>
      <label><span className="sr-only">Tranche {i + 1}, minimum</span><input inputMode="decimal" value={t.min} onChange={e => set(i, { min: e.currentTarget.value })} /></label>
      <label><span className="sr-only">Tranche {i + 1}, maximum</span><input inputMode="decimal" value={t.max} placeholder={i === tiers.length - 1 ? 'Sans limite' : ''} onChange={e => set(i, { max: e.currentTarget.value })} /></label>
      <label><span className="sr-only">Tranche {i + 1}, type</span><select value={t.type} onChange={e => set(i, { type: e.currentTarget.value as Tier['type'] })}><option value="fixed">Fixe ({unit})</option><option value="percent">%</option></select></label>
      <label><span className="sr-only">Tranche {i + 1}, frais</span><input inputMode="decimal" value={t.value} onChange={e => set(i, { value: e.currentTarget.value })} /></label>
      <button type="button" className="chip" aria-label={`Supprimer la tranche ${i + 1}`} disabled={tiers.length <= 1} onClick={() => onChange(tiers.filter((_, j) => j !== i))}><Trash2 size={14} aria-hidden="true" /></button>
    </div>)}
    <button type="button" className="chip tiers-add" onClick={add}><Plus size={14} aria-hidden="true" /> Ajouter une tranche</button>
    <p className="optional">Montants en {unit} convertis, avant frais. Laissez « À » vide sur la dernière tranche pour « et plus ». Chaque tranche commence 0,01 {unit} après la précédente.</p>
  </div>
}

// Admin simulator: no transaction, only the calculation (draft settings, before activation).
function Simulator({ service, config, mode, active, errors }: { service: PricedService; config: PricingConfig; mode: PricingMode; active: ActivePricing | null; errors: PricingMode[] }) {
  const { unit, rate } = service
  const [amount, setAmount] = useState('20')
  const value = n(amount)
  // The customer types whole gourdes: the simulated amount is the nearest HTG amount.
  const htg = Number.isFinite(value) && value > 0 ? Math.round(value * rate) : 0
  const line = (m: PricingMode) => errors.includes(m) ? null : quote(htg, rate, { mode: m, params: activeParams(m, config), version: 0 }, unit)
  const q = line(mode)
  const fmt = (v: number) => formatUnit(v, unit)
  const pct = (r: { feeUsd: number; grossUsd: number }) => `${(r.grossUsd > 0 ? Math.round(r.feeUsd / r.grossUsd * 10000) / 100 : 0).toLocaleString('fr-FR')} %`
  const reason = (r: string) => (r === 'below-min' ? 'sous le minimum' : r === 'above-max' ? 'au-dessus du maximum' : 'montant non couvert')
  return <GlassCard className="pricing-sim">
    <h3>Simulateur · {service.name}</h3>
    <div className="meru-admin-form">
      <label>Montant ({unit})<input inputMode="decimal" value={amount} onChange={e => setAmount(e.currentTarget.value)} /></label>
      <p className="meru-admin-example">Taux : 1 {unit} = {rate.toLocaleString('fr-FR')} HTG · le client saisit {formatHtg(htg)}{htg && (htg < service.min || htg > service.max) ? ' (hors des limites du service)' : ''}</p>
    </div>
    {!htg ? null : !q ? <p className="form-error">Corrigez la configuration de ce mode pour simuler.</p> : !q.ok ? <p className="form-error">Montant refusé avec ce mode ({reason(q.reason)}).</p> :
      <dl className="summary-list">
        <div><dt>Mode utilisé</dt><dd>{MODE_LABELS[mode]} · {q.ruleLabel}</dd></div>
        <div><dt>Équivalent converti</dt><dd>{fmt(q.grossUsd)} ({formatHtg(htg)})</dd></div>
        <div><dt>Frais</dt><dd>{fmt(q.feeUsd)} · {formatHtg(q.feeHtg)} · {pct(q)} effectif</dd></div>
        <div><dt>Net reçu</dt><dd><strong>{fmt(q.netUsd)}</strong></dd></div>
        <div><dt>Total débité du solde</dt><dd>{formatHtg(q.debitHtg)}</dd></div>
      </dl>}
    {htg > 0 && <div className="pricing-table-wrap"><table className="pricing-compare pricing-compare-wide">
      <caption>Comparaison des 3 modes pour {formatHtg(htg)} ({fmt(htg / rate)})</caption>
      <thead><tr><th scope="col">Mode</th><th scope="col">Frais</th><th scope="col">Frais HTG</th><th scope="col">% effectif</th><th scope="col">Total à payer</th><th scope="col">Net reçu</th></tr></thead>
      <tbody>{MODES.map(m => { const r = line(m); return <tr key={m} className={m === mode ? 'is-current' : ''}>
        <th scope="row">{MODE_LABELS[m]}{active && !active.legacy && active.mode === m ? ' (actif)' : ''}</th>
        {r?.ok ? <><td>{fmt(r.feeUsd)}</td><td>{formatHtg(r.feeHtg)}</td><td>{pct(r)}</td><td>{formatHtg(r.debitHtg)}</td><td><strong>{fmt(r.netUsd)}</strong></td></>
          : <td colSpan={5}>{r ? reason(r.reason) : 'à corriger'}</td>}
      </tr> })}</tbody>
    </table></div>}
  </GlassCard>
}

// ---------- Statistics: completed recharges only, every service ----------
type StatOrder = { service: string; serviceName: string; unit: string; amount: number; grossOut: number; fee: number; feeHtg: number; mode: string; rule: string; at: number; fulfillment: string }
const DAY = 86400000
const r2 = (v: number) => Math.round(v * 100) / 100
function useRechargeStatOrders() {
  const [rows, setRows] = useState<StatOrder[] | null>(null)
  useEffect(() => {
    if (!db) { setRows([]); return }
    return onSnapshot(query(collection(db, 'orders'), where('kind', 'in', ['meru', 'recharge'])), snap => setRows(snap.docs.map(d => {
      const o = d.data()
      const meru = o.kind === 'meru'
      const rate = Number(meru ? o.meruRate : o.rechargeRate) || 0, amount = Number(o.amount) || 0
      const storedGross = meru ? o.meruGrossUsd : o.rechargeGross, storedFee = meru ? o.meruFeeUsd : o.rechargeFeeAmount, storedFeeHtg = meru ? o.meruFeeHtg : o.rechargeFeeHtg
      // Orders paid before the tariffs (no stored fee): fee = converted amount − amount received.
      const grossOut = typeof storedGross === 'number' ? storedGross : rate ? r2(amount / rate) : 0
      const fee = typeof storedFee === 'number' ? storedFee : r2(grossOut - (Number(meru ? o.meruUsd : o.rechargeOut) || 0))
      return {
        service: meru ? 'meru' : String(o.itemId ?? ''), serviceName: meru ? 'Meru' : String(o.itemName ?? ''), unit: meru ? 'USD' : String(o.rechargeUnit ?? 'USD'),
        amount, grossOut, fee, feeHtg: typeof storedFeeHtg === 'number' ? storedFeeHtg : r2(fee * rate),
        mode: typeof o.pricingMode === 'string' ? o.pricingMode : 'legacy',
        rule: typeof o.pricingRuleLabel === 'string' ? o.pricingRuleLabel : `Ancien système (${(meru ? o.meruFee : o.rechargeFee) ?? '?'} %)`,
        at: o.createdAt?.toMillis?.() ?? 0, fulfillment: String(o.fulfillment ?? 'pending'),
      }
    })), () => setRows([]))
  }, [])
  return rows
}

const PERIODS = [{ id: 'day', label: 'Aujourd’hui' }, { id: 'week', label: '7 jours' }, { id: 'month', label: 'Ce mois' }, { id: 'all', label: 'Tout' }, { id: 'custom', label: 'Période' }] as const
export function RechargeStats() {
  const rows = useRechargeStatOrders()
  const [period, setPeriod] = useState<(typeof PERIODS)[number]['id']>('month')
  const [service, setService] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const now = new Date()
  const range: [number, number] = period === 'day' ? [new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), Infinity]
    : period === 'week' ? [Date.now() - 7 * DAY, Infinity]
    : period === 'month' ? [new Date(now.getFullYear(), now.getMonth(), 1).getTime(), Infinity]
    : period === 'custom' ? [from ? new Date(`${from}T00:00`).getTime() : 0, to ? new Date(`${to}T00:00`).getTime() + DAY : Infinity] : [0, Infinity]
  const services = useMemo(() => [...new Map((rows ?? []).map(r => [r.service, r.serviceName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [rows])
  // Only recharges actually sent ("Effectuée"); pending or "À régler" ones are not revenue yet.
  const done = (rows ?? []).filter(r => r.fulfillment === 'done' && r.at >= range[0] && r.at < range[1] && (service === 'all' || r.service === service))
  const sum = (a: StatOrder[], k: 'fee' | 'feeHtg' | 'amount' | 'grossOut') => r2(a.reduce((s, r) => s + r[k], 0))
  const group = (key: 'rule' | 'mode' | 'serviceName') => Object.entries(done.reduce<Record<string, StatOrder[]>>((g, r) => { (g[r[key]] ??= []).push(r); return g }, {})).sort((a, b) => sum(b[1], 'feeHtg') - sum(a[1], 'feeHtg'))
  const modeName = (m: string) => (m in MODE_LABELS ? MODE_LABELS[m as PricingMode] : 'Ancien système')
  // One service = amounts in its unit too; all services = gourdes (units differ between services).
  const unit = service !== 'all' ? done[0]?.unit ?? (service === 'meru' ? 'USD' : '') : ''
  return <GlassCard className="pricing-stats">
    <h3>Statistiques des recharges</h3>
    <div className="pricing-stats-filters">
      <label className="pricing-service">Service
        <select value={service} onChange={e => setService(e.currentTarget.value)}>
          <option value="all">Tous les services de recharge</option>
          {services.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <div className="chip-row filter-row">{PERIODS.map(p => <button key={p.id} type="button" className={`chip ${period === p.id ? 'is-active' : ''}`} onClick={() => setPeriod(p.id)}>{p.label}</button>)}</div>
    </div>
    {period === 'custom' && <div className="meru-admin-form"><label>Du<input type="date" value={from} onChange={e => setFrom(e.currentTarget.value)} /></label><label>Au<input type="date" value={to} onChange={e => setTo(e.currentTarget.value)} /></label></div>}
    {rows === null ? <p className="optional">Chargement…</p> : <>
      <div className="kpi-grid">
        <div className="kpi"><span className="kpi-label">Frais encaissés</span><span className="kpi-value">{formatHtg(sum(done, 'feeHtg'))}</span>{unit && <span className="kpi-hint">{formatUnit(sum(done, 'fee'), unit)}</span>}</div>
        <div className="kpi"><span className="kpi-label">Recharges effectuées</span><span className="kpi-value">{done.length}</span><span className="kpi-hint">Frais moyen {formatHtg(done.length ? r2(sum(done, 'feeHtg') / done.length) : 0)}</span></div>
        <div className="kpi"><span className="kpi-label">Volume</span><span className="kpi-value">{formatHtg(sum(done, 'amount'))}</span>{unit && <span className="kpi-hint">{formatUnit(sum(done, 'grossOut'), unit)} convertis</span>}</div>
      </div>
      {done.length > 0 && <div className="pricing-breakdown">
        {service === 'all' && <table className="pricing-compare"><caption>Par service</caption><thead><tr><th scope="col">Service</th><th scope="col">Nombre</th><th scope="col">Frais</th></tr></thead>
          <tbody>{group('serviceName').map(([s, a]) => <tr key={s}><th scope="row">{s}</th><td>{a.length}</td><td>{formatHtg(sum(a, 'feeHtg'))}</td></tr>)}</tbody></table>}
        <table className="pricing-compare"><caption>Par mode</caption><thead><tr><th scope="col">Mode</th><th scope="col">Nombre</th><th scope="col">Frais</th></tr></thead>
          <tbody>{group('mode').map(([m, a]) => <tr key={m}><th scope="row">{modeName(m)}</th><td>{a.length}</td><td>{formatHtg(sum(a, 'feeHtg'))}</td></tr>)}</tbody></table>
        {service !== 'all' && <table className="pricing-compare"><caption>Par tranche ou règle</caption><thead><tr><th scope="col">Règle</th><th scope="col">Nombre</th><th scope="col">Frais</th></tr></thead>
          <tbody>{group('rule').map(([r, a]) => <tr key={r}><th scope="row">{r}</th><td>{a.length}</td><td>{unit ? formatUnit(sum(a, 'fee'), unit) : formatHtg(sum(a, 'feeHtg'))}</td></tr>)}</tbody></table>}
      </div>}
      <p className="optional"><Check size={13} aria-hidden="true" /> Seules les recharges « Effectuées » sont comptées. Les frais sont un revenu brut, pas un bénéfice net.</p>
    </>}
  </GlassCard>
}
