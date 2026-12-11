// Boostage plans shown on the Services page (Boostage marketing > Facebook / TikTok tabs).
// Prices in HTG.
export type BoostOption = { views: string; price: number }
export type BoostPlan = { id: string; title: string; duration: string; options: BoostOption[] }

// mode 'plans'  : several fixed plans (24 h / 7 jours / 30 jours), one price each.
// mode 'daily'  : one daily plan; the customer picks a number of days and the price is multiplied.
export type BoostPlatform =
  | { id: 'facebook'; name: string; mode: 'plans'; plans: BoostPlan[] }
  | { id: 'tiktok'; name: string; mode: 'daily'; daily: BoostOption[] }

const facebookPlans: BoostPlan[] = [
  { id: 'jour', title: 'Plan journalier', duration: '24 heures', options: [
    { views: '1.2K à 3.6K', price: 250 },
    { views: '2.5K à 7.2K', price: 500 },
    { views: '3.7K à 11K', price: 750 },
    { views: '4.9K à 14K', price: 1000 },
    { views: '5.8K à 17K', price: 1250 },
  ] },
  { id: 'semaine', title: 'Plan hebdomadaire', duration: '7 jours', options: [
    { views: '21.7K à 62.3K', price: 1600 },
    { views: '42.7K à 126K', price: 3200 },
    { views: '62.2K à 189K', price: 5000 },
    { views: '84.1K à 245K', price: 6600 },
  ] },
  { id: 'mois', title: 'Plan mensuel', duration: '30 jours', options: [
    { views: '93K à 267K', price: 7150 },
    { views: '183K à 540K', price: 14500 },
    { views: '276K à 810K', price: 21800 },
    { views: '360K à 1.2M', price: 28500 },
  ] },
]

// Tarifs journaliers TikTok (prix pour 24 heures). Plusieurs jours = prix × nombre de jours.
// Les fourchettes suivent une règle constante : minimum = prix × 8 − 1 000 ;
// maximum = prix × 160 / 11 (≈ 14,55 vues par gourde), arrondi à l'unité inférieure.
const tiktokDaily: BoostOption[] = [
  { views: '3 000 à 7 272', price: 500 },
  { views: '5 000 à 10 909', price: 750 },
  { views: '7 000 à 14 545', price: 1000 },
  { views: '9 000 à 18 181', price: 1250 },
  { views: '11 000 à 21 818', price: 1500 },
  { views: '15 000 à 29 090', price: 2000 },
  { views: '17 000 à 32 727', price: 2250 },
  { views: '19 000 à 36 363', price: 2500 },
]

export const boostPlatforms: BoostPlatform[] = [
  { id: 'facebook', name: 'Boostage Facebook', mode: 'plans', plans: facebookPlans },
  { id: 'tiktok', name: 'Boostage TikTok', mode: 'daily', daily: tiktokDaily },
]

export const MAX_BOOST_DAYS = 30

// Whole amounts are grouped by hand, exactly like toLocaleString('fr-FR') (narrow no-break space):
// on a mid-range phone, the first Intl call loads locale data and blocked the home page ~50 ms.
const groupFr = (n: number) => { const s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); return n < 0 ? `-${s}` : s }
export const formatHTG = (amount: number) => `${Number.isSafeInteger(amount) ? groupFr(amount) : amount.toLocaleString('fr-FR')} HTG`
