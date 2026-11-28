// Boostage plans shown on the Services page (Boostage marketing > Facebook / TikTok tabs).
// Prices in HTG. Add or edit rows here; an empty `plans` list shows "Tarifs sur demande".
export type BoostOption = { views: string; price: number }
export type BoostPlan = { id: string; title: string; duration: string; options: BoostOption[] }
export type BoostPlatform = { id: 'facebook' | 'tiktok'; name: string; plans: BoostPlan[] }

// Same plans and prices for Facebook and TikTok. To give TikTok its own prices later,
// replace `plans: standardPlans` in the TikTok entry with its own list.
const standardPlans: BoostPlan[] = [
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

export const boostPlatforms: BoostPlatform[] = [
  { id: 'facebook', name: 'Boostage Facebook', plans: standardPlans },
  { id: 'tiktok', name: 'Boostage TikTok', plans: standardPlans },
]

export const formatHTG = (amount: number) => `${amount.toLocaleString('fr-FR')} HTG`
