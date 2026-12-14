// Recharge pricing engine (Meru, Wise, USDT… and every future recharge service): one pure module shared by
// the server (functions/meru.js, the reference for every debit) and the website (live display), so both always
// give the same result. Each service has its own configuration; amounts are in the service's unit (USD, USDT…).
//
// How a top-up works (unchanged): the customer enters an amount in gourdes (HTG). That amount is what is
// debited from the wallet. It is converted to the service's unit at its rate (gross), then the service fee
// is DEDUCTED: net received = gross - fee. Only the fee calculation is dynamic.
//
// Three modes, one active at a time per service:
//   tiers   : [{ min, max (null = no limit), type: 'fixed' | 'percent', value }], unit amounts on the gross amount
//   percent : { rate }                      (the historical mode; legacy formula kept to the cent)
//   hybrid  : { fixed, threshold, rate }    (fixed fee below threshold, percentage from threshold)
// All money is computed in integer cents.

export const MODES = ['tiers', 'percent', 'hybrid']
export const MODE_LABELS = { tiers: 'Frais par tranche', percent: 'Frais en pourcentage', hybrid: 'Tarification hybride' }
export const MAX_TIERS = 20

export const DEFAULT_CONFIG = {
  tiers: [
    { min: 5, max: 9.99, type: 'fixed', value: 1 },
    { min: 10, max: 19.99, type: 'fixed', value: 1.5 },
    { min: 20, max: 30, type: 'fixed', value: 2 },
    { min: 30.01, max: 50, type: 'fixed', value: 3 },
    { min: 50.01, max: null, type: 'percent', value: 6 },
  ],
  percent: { rate: 6 },
  hybrid: { fixed: 1, threshold: 20, rate: 6 },
}

// Starting point of the editor for a service without saved tariffs: its current percentage in every mode,
// so nothing of another service (Meru) is ever applied without the admin's decision.
export const startingConfig = feePercent => ({
  tiers: [{ min: 1, max: null, type: 'percent', value: feePercent }],
  percent: { rate: feePercent },
  hybrid: { fixed: 1, threshold: 20, rate: feePercent },
})

// Recharge services: 'meru' (settings/meru) or the id of recharges/{id}.
export const SERVICE_RE = /^[a-z0-9-]{2,30}$/

// Half-up rounding that is not fooled by binary floating point (144.5 * 0.035 and the like).
const roundHalfUp = x => Math.floor(x + 0.5 + 1e-9)
export const toCents = usd => roundHalfUp(Number(usd) * 100)
const isNum = v => typeof v === 'number' && Number.isFinite(v)
const twoDecimals = v => isNum(v) && Math.abs(toCents(v) - v * 100) < 1e-6

// ---------- Validation (the server refuses any invalid configuration) ----------
export function validateConfig(mode, cfg, unit = 'USD') {
  const U = unit
  const errors = []
  if (!MODES.includes(mode)) return ['Mode de tarification inconnu.']
  if (mode === 'percent') {
    const r = cfg?.percent?.rate
    if (!isNum(r) || r < 0 || r > 50 || !twoDecimals(r)) errors.push('Le pourcentage doit être compris entre 0 et 50 % (2 décimales au plus).')
  }
  if (mode === 'hybrid') {
    const h = cfg?.hybrid ?? {}
    if (!isNum(h.fixed) || h.fixed < 0 || h.fixed > 1000 || !twoDecimals(h.fixed)) errors.push(`Frais fixes : un montant entre 0 et 1 000 ${U} (2 décimales au plus).`)
    if (!isNum(h.threshold) || h.threshold <= 0 || h.threshold > 100000 || !twoDecimals(h.threshold)) errors.push(`Seuil : un montant positif en ${U} (2 décimales au plus).`)
    if (!isNum(h.rate) || h.rate < 0 || h.rate > 50 || !twoDecimals(h.rate)) errors.push('Pourcentage : entre 0 et 50 % (2 décimales au plus).')
    if (isNum(h.fixed) && isNum(h.threshold) && h.fixed >= h.threshold) errors.push('Les frais fixes doivent être inférieurs au seuil, sinon le client recevrait 0 ou moins.')
  }
  if (mode === 'tiers') {
    const tiers = cfg?.tiers
    if (!Array.isArray(tiers) || tiers.length === 0) return ['Ajoutez au moins une tranche.']
    if (tiers.length > MAX_TIERS) return [`${MAX_TIERS} tranches au maximum.`]
    tiers.forEach((t, i) => {
      const n = `Tranche ${i + 1}`
      if (!isNum(t?.min) || t.min < 0 || !twoDecimals(t.min)) errors.push(`${n} : minimum invalide (montant en ${U}, 2 décimales au plus).`)
      const last = i === tiers.length - 1
      if (t?.max === null) { if (!last) errors.push(`${n} : seule la dernière tranche peut être sans limite maximale.`) }
      else if (!isNum(t?.max) || !twoDecimals(t.max)) errors.push(`${n} : maximum invalide (montant en ${U}, 2 décimales au plus).`)
      else if (isNum(t.min) && t.max < t.min) errors.push(`${n} : le maximum doit être supérieur ou égal au minimum.`)
      if (t?.type !== 'fixed' && t?.type !== 'percent') errors.push(`${n} : choisissez frais fixes ou pourcentage.`)
      else if (t.type === 'fixed') {
        if (!isNum(t.value) || t.value < 0 || t.value > 1000 || !twoDecimals(t.value)) errors.push(`${n} : frais fixes entre 0 et 1 000 ${U}.`)
        else if (isNum(t.min) && t.value >= t.min) errors.push(`${n} : les frais (${t.value} ${U}) doivent être inférieurs au minimum de la tranche, sinon le client recevrait 0 ou moins.`)
      } else if (!isNum(t.value) || t.value < 0 || t.value > 50 || !twoDecimals(t.value)) errors.push(`${n} : pourcentage entre 0 et 50 %.`)
      if (i > 0 && errors.length === 0) {
        const prev = tiers[i - 1]
        if (prev.max === null) return
        const gap = toCents(t.min) - toCents(prev.max)
        if (gap <= 0) errors.push(`Tranches ${i} et ${i + 1} : elles se chevauchent (${prev.max} et ${t.min}).`)
        else if (gap > 1) errors.push(`Tranches ${i} et ${i + 1} : intervalle non couvert entre ${prev.max} et ${t.min} ${U} (la tranche suivante doit commencer à ${(toCents(prev.max) + 1) / 100}).`)
      }
    })
  }
  return errors
}

// Only the active mode, as stored in meruPricing/active (public: no inactive mode, no admin data).
export function activeParams(mode, cfg) {
  if (mode === 'tiers') return { tiers: cfg.tiers.map(t => ({ min: t.min, max: t.max, type: t.type, value: t.value })) }
  if (mode === 'percent') return { rate: cfg.percent.rate }
  return { fixed: cfg.hybrid.fixed, threshold: cfg.hybrid.threshold, rate: cfg.hybrid.rate }
}

// Before the first activation, the site keeps the historical percentage of settings/meru.
export const legacyActive = feePercent => ({ mode: 'percent', params: { rate: feePercent }, version: 0, legacy: true })

const fmt = v => (Number.isInteger(v) ? String(v) : v.toFixed(2)).replace('.', ',')
export function ruleLabel(mode, params, index, unit = 'USD') {
  if (mode === 'percent') return `${fmt(params.rate)} %`
  if (mode === 'hybrid') return index === 0 ? `Moins de ${fmt(params.threshold)} ${unit} : ${fmt(params.fixed)} ${unit}` : `À partir de ${fmt(params.threshold)} ${unit} : ${fmt(params.rate)} %`
  const t = params.tiers[index]
  const range = t.max === null ? `À partir de ${fmt(t.min)} ${unit}` : `De ${fmt(t.min)} à ${fmt(t.max)} ${unit}`
  return `${range} : ${t.type === 'fixed' ? `${fmt(t.value)} ${unit}` : `${fmt(t.value)} %`}`
}

// Customer-facing list of the active tariffs ("Consulter les frais de service").
export function tariffLines(active, unit = 'USD') {
  const { mode, params } = active
  if (mode === 'percent') return [`${fmt(params.rate)} % du montant de la recharge`]
  if (mode === 'hybrid') return [ruleLabel(mode, params, 0, unit), ruleLabel(mode, params, 1, unit) + ' du montant']
  return params.tiers.map((_, i) => ruleLabel(mode, params, i, unit))
}

// The quote for an amount in HTG. ok: false = the amount cannot be paid with these tariffs.
export function quote(htg, rate, active, unit = 'USD') {
  if (!Number.isInteger(htg) || htg <= 0) return { ok: false, reason: 'amount' }
  if (!isNum(rate) || rate <= 0) return { ok: false, reason: 'rate' }
  const { mode, params } = active
  const grossCents = roundHalfUp(htg * 100 / rate)
  let feeCents, rule = 0
  if (mode === 'percent') {
    // Historical formula, kept as is: net = round(htg / rate * (100 - fee %)) cents.
    const netCents = roundHalfUp(htg / rate * (100 - params.rate))
    feeCents = grossCents - netCents
  } else if (mode === 'hybrid') {
    if (grossCents < toCents(params.threshold)) feeCents = toCents(params.fixed)
    else { feeCents = roundHalfUp(grossCents * params.rate / 100); rule = 1 }
  } else if (mode === 'tiers') {
    rule = params.tiers.findIndex(t => grossCents >= toCents(t.min) && (t.max === null || grossCents <= toCents(t.max)))
    if (rule < 0) {
      const first = params.tiers[0], last = params.tiers[params.tiers.length - 1]
      return { ok: false, reason: grossCents < toCents(first.min) ? 'below-min' : last.max !== null && grossCents > toCents(last.max) ? 'above-max' : 'no-tier', grossUsd: grossCents / 100 }
    }
    const t = params.tiers[rule]
    feeCents = t.type === 'fixed' ? toCents(t.value) : roundHalfUp(grossCents * t.value / 100)
  } else return { ok: false, reason: 'mode' }
  if (feeCents < 0) return { ok: false, reason: 'fee' }
  const netCents = grossCents - feeCents
  if (netCents <= 0) return { ok: false, reason: 'below-min', grossUsd: grossCents / 100 }
  return {
    ok: true, mode, version: active.version ?? 0, rule, ruleLabel: ruleLabel(mode, params, rule, unit),
    grossUsd: grossCents / 100, feeUsd: feeCents / 100, netUsd: netCents / 100,
    feeHtg: roundHalfUp(feeCents * rate) / 100, debitHtg: htg, rate,
  }
}

// Smallest whole HTG amount accepted by the tariffs (tiers start at a minimum in the service unit).
export function minHtgFor(rate, active) {
  if (active.mode !== 'tiers') return 1
  return Math.max(1, Math.ceil(toCents(active.params.tiers[0].min) * rate / 100 - 1e-9))
}

// ---------- Inverse calculation (calculator of the recharge pages) ----------
// Display only. Both searches return a result of quote() itself, so the calculator can never differ from
// the amount really charged. Inside one rule (a tranche, or one side of the hybrid threshold) the net grows
// with the amount, but it can DROP when the next rule starts (30 USD -> 28 net, 30.01 USD -> 27.01 net):
// each rule is therefore searched on its own.
function htgRanges(rate, active, minHtg, maxHtg) {
  const { mode, params } = active
  const rules = mode === 'tiers' ? params.tiers.map(t => [toCents(t.min), t.max === null ? Infinity : toCents(t.max)])
    : mode === 'hybrid' ? [[1, toCents(params.threshold) - 1], [toCents(params.threshold), Infinity]] : [[1, Infinity]]
  const gross = h => roundHalfUp(h * 100 / rate)
  // Smallest whole HTG amount converted to at least this number of cents.
  const first = cents => { let h = Math.max(1, Math.floor((cents - 0.5) * rate / 100)); while (gross(h) < cents) h++; while (h > 1 && gross(h - 1) >= cents) h--; return h }
  const lo = Math.max(1, Math.ceil(minHtg)), hi = Math.floor(maxHtg)
  return rules.map(([a, b]) => [Math.max(lo, first(a)), b === Infinity ? hi : Math.min(hi, first(b + 1) - 1)]).filter(([a, b]) => a <= b)
}
const netCentsOf = q => (q.ok ? toCents(q.netUsd) : -1)

// "Je souhaite recevoir": the smallest HTG amount (within the service limits) whose net is at least `net`.
// null = more than the service can send in one top-up.
export function quoteForNet(net, rate, active, unit, minHtg, maxHtg) {
  const wanted = toCents(net)
  if (!(wanted > 0) || !isNum(rate) || rate <= 0) return null
  const netAt = h => netCentsOf(quote(h, rate, active, unit))
  for (const [a, b] of htgRanges(rate, active, minHtg, maxHtg)) {
    if (netAt(b) < wanted) continue
    let lo = a, hi = b
    while (lo < hi) { const mid = Math.floor((lo + hi) / 2); if (netAt(mid) >= wanted) hi = mid; else lo = mid + 1 }
    return quote(lo, rate, active, unit)
  }
  return null
}

// "Je dispose de": the highest net possible without ever spending more than `budget`. The whole budget is
// used, unless a smaller amount gives more (just after a change of tranche). null = below the minimum.
export function quoteForBudget(budget, rate, active, unit, minHtg, maxHtg) {
  if (!isNum(budget) || !isNum(rate) || rate <= 0) return null
  let best = null
  for (const [, b] of htgRanges(rate, active, minHtg, Math.min(maxHtg, budget))) {
    const q = quote(b, rate, active, unit)
    if (q.ok && (!best || q.netUsd >= best.netUsd)) best = q
  }
  return best
}
