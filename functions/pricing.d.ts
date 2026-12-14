// Types for functions/pricing.js (shared with the website).
export type PricingMode = 'tiers' | 'percent' | 'hybrid'
export type Tier = { min: number; max: number | null; type: 'fixed' | 'percent'; value: number }
export type PricingConfig = { tiers: Tier[]; percent: { rate: number }; hybrid: { fixed: number; threshold: number; rate: number } }
export type ActiveParams = { tiers: Tier[] } | { rate: number } | { fixed: number; threshold: number; rate: number }
export type ActivePricing = { mode: PricingMode; params: any; version: number; legacy?: boolean; activatedAt?: unknown }
export type Quote =
  | { ok: true; mode: PricingMode; version: number; rule: number; ruleLabel: string; grossUsd: number; feeUsd: number; netUsd: number; feeHtg: number; debitHtg: number; rate: number }
  | { ok: false; reason: 'amount' | 'rate' | 'below-min' | 'above-max' | 'no-tier' | 'fee' | 'mode'; grossUsd?: number }

export const MODES: PricingMode[]
export const MODE_LABELS: Record<PricingMode, string>
export const MAX_TIERS: number
export const DEFAULT_CONFIG: PricingConfig
export function toCents(usd: number): number
export function validateConfig(mode: PricingMode, cfg: PricingConfig, unit?: string): string[]
export function activeParams(mode: PricingMode, cfg: PricingConfig): ActiveParams
export function legacyActive(feePercent: number): ActivePricing
export function ruleLabel(mode: PricingMode, params: any, index: number, unit?: string): string
export function tariffLines(active: ActivePricing, unit?: string): string[]
export function quote(htg: number, rate: number, active: ActivePricing, unit?: string): Quote
export function minHtgFor(rate: number, active: ActivePricing): number
export function startingConfig(feePercent: number): PricingConfig
export const SERVICE_RE: RegExp
export type OkQuote = Extract<Quote, { ok: true }>
export function quoteForNet(net: number, rate: number, active: ActivePricing, unit: string, minHtg: number, maxHtg: number): OkQuote | null
export function quoteForBudget(budget: number, rate: number, active: ActivePricing, unit: string, minHtg: number, maxHtg: number): OkQuote | null
