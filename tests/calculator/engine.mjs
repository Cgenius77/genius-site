// Calculator of the recharge pages: the inverse search is compared with an exhaustive search on quote(),
// the function the server uses for the real debit. Offline, no transaction.  node tests/calculator/engine.mjs
import { DEFAULT_CONFIG, activeParams, legacyActive, minHtgFor, quote, quoteForBudget, quoteForNet } from '../../functions/pricing.js'

let pass = 0, fail = 0
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra) } }
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)} want ${JSON.stringify(want)}`)
const act = (mode, cfg = DEFAULT_CONFIG) => ({ mode, params: activeParams(mode, cfg), version: 1 })
const MODES = { percent: act('percent'), tiers: act('tiers'), hybrid: act('hybrid'), ancien7: legacyActive(7),
  falaise: act('tiers', { ...DEFAULT_CONFIG, tiers: [{ min: 5, max: 20, type: 'fixed', value: 1 }, { min: 20.01, max: 60, type: 'fixed', value: 9 }, { min: 60.01, max: 100, type: 'percent', value: 2 }] }) }
// 0.9 = a unit worth less than one gourde; 144.37 = decimal rate.
const RATES = [144, 145, 144.37, 100, 0.9]
const NETS = [0.01, 1, 4, 4.01, 8.99, 9, 18, 18.49, 18.5, 18.8, 19, 20, 27.99, 28, 28.01, 47, 47.01, 50, 94, 120.55]

for (const [name, active] of Object.entries(MODES)) for (const rate of RATES) {
  const min = Math.max(rate < 1 ? 5 : 500, minHtgFor(rate, active)), max = rate < 1 ? 400 : 15000
  const all = []
  for (let h = min; h <= max; h++) { const q = quote(h, rate, active); if (q.ok) all.push(q) }
  const badNet = NETS.filter(n => {
    const got = quoteForNet(n, rate, active, 'USD', min, max), want = all.find(q => q.netUsd >= n) ?? null
    return JSON.stringify(got) !== JSON.stringify(want)
  })
  eq(`recevoir ${name} @${rate} = recherche complète`, badNet, [])
  // Every budget around the changes of tranche, and a spread of others.
  const budgets = new Set([0, 1, min - 1, min, min + 1, max, max + 5000])
  for (const usd of [5, 9.99, 10, 19.99, 20, 20.01, 30, 30.01, 50, 50.01, 60, 60.01, 100]) for (let d = -2; d <= 2; d++) budgets.add(Math.round(usd * rate) + d)
  for (let b = min; b < max; b += 137) budgets.add(b)
  const badBudget = [...budgets].filter(b => {
    const got = quoteForBudget(b, rate, active, 'USD', min, max), usable = all.filter(q => q.debitHtg <= b)
    if (!usable.length) return got !== null
    const top = Math.max(...usable.map(q => q.netUsd))
    return !got || got.netUsd !== top || got.debitHtg > b || JSON.stringify(got) !== JSON.stringify(quote(got.debitHtg, rate, active))
  })
  eq(`budget ${name} @${rate} = maximum réel, jamais dépassé`, badBudget, [])
}

// Readable examples at 145 HTG.
const net = (n, m) => { const q = quoteForNet(n, 145, MODES[m], 'USD', 500, 150000); return [q.debitHtg, q.feeUsd, q.netUsd] }
eq('recevoir 20 USD, tranches : 22 USD envoyés, 2 USD de frais', net(20, 'tiers'), [3190, 2, 20])
eq('recevoir 20 USD, hybride', net(20, 'hybrid'), [3085, 1.28, 20])
const b = quoteForBudget(4400, 145, MODES.tiers, 'USD', 500, 150000)
ok('budget 4 400 HTG (30,34 USD, juste après la tranche) : mieux vaut rester à 30 USD', b.netUsd === 28 && b.debitHtg <= 4350 && quote(4400, 145, MODES.tiers).netUsd < 28, JSON.stringify(b))
eq('budget sous le minimum', quoteForBudget(499, 145, MODES.hybrid, 'USD', 500, 150000), null)
eq('montant trop élevé pour le service', quoteForNet(5000, 145, MODES.hybrid, 'USD', 500, 150000), null)
eq('montant nul ou invalide', [quoteForNet(0, 145, MODES.hybrid, 'USD', 500, 150000), quoteForNet(NaN, 145, MODES.hybrid, 'USD', 500, 150000), quoteForBudget(NaN, 145, MODES.hybrid, 'USD', 500, 150000)], [null, null, null])
ok('nouveaux tarifs = nouveau résultat', net(20, 'tiers')[0] !== net(20, 'hybrid')[0])
console.log(`${pass}/${pass + fail} OK`)
process.exit(fail ? 1 : 0)
