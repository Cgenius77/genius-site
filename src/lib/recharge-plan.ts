// The top-up being prepared in the calculator, kept while the customer makes the deposit (also through the
// MonCash site) so they can come back to it. Only the wished amount is kept: the cost is always computed
// again on return, with the tariffs and rate of that moment. No balance, no personal data.
const KEY = 'genius:recharge-plan'
const MAX_AGE = 24 * 60 * 60 * 1000
export type RechargePlan = { service: string; path: string; net: number }

export function savePlan(p: RechargePlan) { try { localStorage.setItem(KEY, JSON.stringify({ ...p, at: Date.now() })) } catch { /* private mode */ } }
export function clearPlan() { try { localStorage.removeItem(KEY) } catch { /* ignore */ } }
export function readPlan(): RechargePlan | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!p || typeof p.service !== 'string' || !(p.net > 0) || !/^\/recharge(-meru|\/[a-z0-9%-]+)$/.test(p.path) || !(Date.now() - p.at < MAX_AGE)) return null
    return { service: p.service, path: p.path, net: p.net }
  } catch { return null }
}
export const planLink = (p: RechargePlan) => `${p.path}?recevoir=${p.net}`

// /recharge-meru?recevoir=20 : amount wished, in the currency of the service.
export function wishedNet(): number | null {
  const v = new URLSearchParams(window.location.search).get('recevoir') ?? ''
  return /^\d{1,7}(\.\d{1,2})?$/.test(v) && Number(v) > 0 ? Number(v) : null
}
// /depot?montant=2190 : amount missing, in whole gourdes.
export function missingAmount(): number | null {
  const v = new URLSearchParams(window.location.search).get('montant') ?? ''
  return /^\d{1,7}$/.test(v) && Number(v) > 0 ? Number(v) : null
}
// Whole gourdes still to deposit, never negative (the balance can have centimes).
export const toDeposit = (total: number, balance: number) => Math.max(0, Math.ceil(Math.round((total - balance) * 100) / 100))
