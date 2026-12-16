// Pre-launch security check of firestore.rules (local file) with the official Firebase Rules test API.
// Nothing is read or written in the real database: every document the rules look at is a mock below.
// Owner login of the Firebase CLI is only used to call the test API.  Run: node tests/security/launch-rules.mjs
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'

const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const { access_token: token } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])

const D = '/databases/(default)/documents'
const NOW = '2026-12-20T12:00:00Z'
const OLD = '2026-11-01T10:00:00Z'      // account created before the e-mail code went live
const NEW = '2026-12-15T10:00:00Z'      // account created after
const auth = (uid, verified) => ({ uid, token: { email_verified: verified } })

// Mocked database. get()/exists() of a path not listed = document absent.
function mocks(db, after = {}) {
  const list = []
  const all = new Set([...Object.keys(db), ...Object.keys(after)])
  for (const path of all) {
    if (path in db) { list.push({ function: 'get', args: [{ exactValue: `${D}/${path}` }], result: { value: { data: db[path] } } }); list.push({ function: 'exists', args: [{ exactValue: `${D}/${path}` }], result: { value: true } }) }
    const a = path in after ? after[path] : db[path]
    if (a !== undefined) { list.push({ function: 'getAfter', args: [{ exactValue: `${D}/${path}` }], result: { value: { data: a } } }); list.push({ function: 'existsAfter', args: [{ exactValue: `${D}/${path}` }], result: { value: true } }) }
  }
  list.push({ function: 'get', args: [{ anyValue: {} }], result: { undefined: {} } })
  list.push({ function: 'exists', args: [{ anyValue: {} }], result: { value: false } })
  list.push({ function: 'existsAfter', args: [{ anyValue: {} }], result: { value: false } })
  list.push({ function: 'getAfter', args: [{ anyValue: {} }], result: { undefined: {} } })
  return list
}

const userA = { fullName: 'A Test', phone: '', email: 'a@example.com', role: 'client', referredBy: null, referralCode: null, createdAt: NEW }
const base = {
  'users/A': userA, 'users/B': { ...userA, email: 'b@example.com' },
  'wallets/A': { htg: 1000, usd: 10 }, 'wallets/B': { htg: 5000, usd: 0 },
  'paymentMethods/natcash': { name: 'NatCash', currency: 'HTG', enabled: true },
  'paymentMethods/off': { name: 'Ancien', currency: 'HTG', enabled: false },
  'settings/withdrawals': { enabled: true },
  'withdrawalMethods/moncash': { name: 'MonCash', currency: 'HTG', kind: 'mobile', network: '', feePercent: 2, min: 100, max: 50000, enabled: true },
  'settings/meru': { rate: 144, feePercent: 7, min: 500, max: 150000, enabled: true },
  'formations/f1': { title: 'F', price: 2000, currency: 'HTG', published: true },
}
const deposit = (methodId = 'natcash') => ({ userId: 'A', userName: 'A Test', userEmail: 'a@example.com', methodId, methodName: 'NatCash', amount: 500, currency: 'HTG', reference: 'TX12345', hasProof: false, status: 'pending', createdAt: NOW })
const withdrawal = (amount = 500) => ({ userId: 'A', userName: 'A Test', userEmail: 'a@example.com', userPhone: '', amount, currency: 'HTG', methodId: 'moncash', methodName: 'MonCash', network: '', feePercent: 2, fee: amount * 2 / 100, received: amount - amount * 2 / 100, account: '50930000000', accountName: 'A Test', hasQr: false, status: 'pending', createdAt: NOW })
const meruOrder = (amount = 1000) => ({ userId: 'A', userName: 'A Test', userPhone: '', userEmail: 'a@example.com', referredBy: null, kind: 'meru', itemId: 'meru', itemName: 'Recharge Meru', amount, currency: 'HTG', method: 'Solde du compte', reference: '', status: 'paid', paidWith: 'wallet', createdAt: NOW, meruTag: '@atest', meruName: 'A Test', meruUsd: Math.round(amount / 144 * 93) / 100, meruRate: 144, meruFee: 7, fulfillment: 'pending' })
const formationOrder = () => ({ userId: 'A', userName: 'A Test', userPhone: '', userEmail: 'a@example.com', referredBy: null, kind: 'formation', itemId: 'f1', itemName: 'F', amount: 2000, currency: 'HTG', method: 'NatCash', reference: 'REF1', status: 'pending', createdAt: NOW })

const cases = []
const c = (label, expectation, request, db = base, after = {}, resource) => cases.push({ label, expectation, request: { time: NOW, ...request, path: `${D}/${request.path}` }, ...(resource ? { resource: { data: resource } } : {}), functionMocks: mocks(db, after) })

// 1. Own data vs other account vs admin actions
c('A lit son propre profil', 'ALLOW', { auth: auth('A', true), path: 'users/A', method: 'get' }, base, {}, userA)
c('A lit le profil de B', 'DENY', { auth: auth('A', true), path: 'users/B', method: 'get' }, base, {}, base['users/B'])
c('A lit son solde', 'ALLOW', { auth: auth('A', true), path: 'wallets/A', method: 'get' }, base, {}, base['wallets/A'])
c('A lit le solde de B', 'DENY', { auth: auth('A', true), path: 'wallets/B', method: 'get' }, base, {}, base['wallets/B'])
c('A lit son dépôt', 'ALLOW', { auth: auth('A', true), path: 'deposits/d1', method: 'get' }, base, {}, deposit())
c('A lit le dépôt de B', 'DENY', { auth: auth('A', true), path: 'deposits/d2', method: 'get' }, base, {}, { ...deposit(), userId: 'B' })
c('A lit la commande de B', 'DENY', { auth: auth('A', true), path: 'orders/o2', method: 'get' }, base, {}, { ...formationOrder(), userId: 'B' })
c('A lit la progression de B', 'DENY', { auth: auth('A', true), path: 'progress/B_f1', method: 'get' }, base, {}, { userId: 'B' })
c('A modifie son nom', 'ALLOW', { auth: auth('A', true), path: 'users/A', method: 'update', resource: { data: { ...userA, fullName: 'A Nouveau' } } }, base, {}, userA)
c('A se donne le rôle agent', 'DENY', { auth: auth('A', true), path: 'users/A', method: 'update', resource: { data: { ...userA, role: 'agent' } } }, base, {}, userA)
c('A se crédite lui-même', 'DENY', { auth: auth('A', true), path: 'wallets/A', method: 'update', resource: { data: { htg: 99999, usd: 10 } } }, base, {}, base['wallets/A'])
c('A valide son propre dépôt', 'DENY', { auth: auth('A', true), path: 'deposits/d1', method: 'update', resource: { data: { ...deposit(), status: 'approved' } } }, base, {}, deposit())
c('A modifie les réglages Meru (action admin)', 'DENY', { auth: auth('A', true), path: 'settings/meru', method: 'update', resource: { data: { ...base['settings/meru'], feePercent: 0 } } }, base, {}, base['settings/meru'])
c('A met en pause les retraits (action admin)', 'DENY', { auth: auth('A', true), path: 'settings/withdrawals', method: 'update', resource: { data: { enabled: false } } }, base, {}, { enabled: true })
c('A s’ajoute comme admin', 'DENY', { auth: auth('A', true), path: 'admins/A', method: 'create', resource: { data: { role: 'admin' } } })
c('A s’inscrit seul à une formation', 'DENY', { auth: auth('A', true), path: 'enrollments/A_f1', method: 'create', resource: { data: { userId: 'A', formationId: 'f1', formationName: 'F', orderId: 'fake', createdAt: NOW } } })
c('A lit les tentatives d’examen de B', 'DENY', { auth: auth('A', true), path: 'examAttempts/x', method: 'get' }, base, {}, { userId: 'B' })
c('A lit les paiements MonCash de B', 'DENY', { auth: auth('A', true), path: 'moncashPayments/mc1', method: 'get' }, base, {}, { userId: 'B' })
c('A lit les codes OTP', 'DENY', { auth: auth('A', true), path: 'emailOtp/A', method: 'get' }, base, {}, { hash: 'x' })
c('Admin lit le solde de B', 'ALLOW', { auth: auth('ADM', true), path: 'wallets/B', method: 'get' }, { ...base, 'admins/ADM': { role: 'admin' } }, {}, base['wallets/B'])

// 2. E-mail verification (server side)
const legacy = { ...base, 'users/A': { ...userA, createdAt: OLD } }
c('Nouveau compte non vérifié : dépôt refusé', 'DENY', { auth: auth('A', false), path: 'deposits/d9', method: 'create', resource: { data: deposit() } })
c('Nouveau compte vérifié : dépôt accepté', 'ALLOW', { auth: auth('A', true), path: 'deposits/d9', method: 'create', resource: { data: deposit() } })
c('Ancien compte non vérifié : dépôt accepté (non touché)', 'ALLOW', { auth: auth('A', false), path: 'deposits/d9', method: 'create', resource: { data: deposit() } }, legacy)
c('Nouveau compte non vérifié : commande de formation refusée', 'DENY', { auth: auth('A', false), path: 'orders/o9', method: 'create', resource: { data: formationOrder() } })
c('Nouveau compte vérifié : commande de formation acceptée', 'ALLOW', { auth: auth('A', true), path: 'orders/o9', method: 'create', resource: { data: formationOrder() } })
c('Nouveau compte non vérifié : recharge Meru refusée', 'DENY', { auth: auth('A', false), path: 'orders/o8', method: 'create', resource: { data: meruOrder() } }, base, { 'wallets/A': { htg: 0, usd: 10, lastOrderId: 'o8' } })
c('Nouveau compte non vérifié : retrait refusé', 'DENY', { auth: auth('A', false), path: 'withdrawals/w9', method: 'create', resource: { data: withdrawal() } }, base, { 'wallets/A': { htg: 500, usd: 10, lastWithdrawalId: 'w9' } })

// 3. Wallet: purchases, withdrawals, balance
c('Recharge Meru créée par le navigateur (désormais via le serveur seulement) : refusée', 'DENY', { auth: auth('A', true), path: 'orders/o8', method: 'create', resource: { data: meruOrder() } }, base, { 'wallets/A': { htg: 0, usd: 10, lastOrderId: 'o8' } })
c('Débit du solde pour cette recharge', 'ALLOW', { auth: auth('A', true), path: 'wallets/A', method: 'update', resource: { data: { htg: 0, usd: 10, lastOrderId: 'o8' } } }, base, { 'orders/o8': meruOrder(), 'wallets/A': { htg: 0, usd: 10, lastOrderId: 'o8' } }, base['wallets/A'])
c('Débit inférieur au prix de la commande', 'DENY', { auth: auth('A', true), path: 'wallets/A', method: 'update', resource: { data: { htg: 900, usd: 10, lastOrderId: 'o8' } } }, base, { 'orders/o8': meruOrder(), 'wallets/A': { htg: 900, usd: 10, lastOrderId: 'o8' } }, base['wallets/A'])
c('Solde insuffisant : achat refusé', 'DENY', { auth: auth('A', true), path: 'wallets/A', method: 'update', resource: { data: { htg: -1000, usd: 10, lastOrderId: 'o7' } } }, base, { 'orders/o7': meruOrder(2000), 'wallets/A': { htg: -1000, usd: 10, lastOrderId: 'o7' } }, base['wallets/A'])
c('Taux Meru choisi par le client : refusé', 'DENY', { auth: auth('A', true), path: 'orders/o6', method: 'create', resource: { data: { ...meruOrder(), meruRate: 100, meruUsd: 9.3 } } }, base, { 'wallets/A': { htg: 0, usd: 10, lastOrderId: 'o6' } })
const reused = { ...base, 'wallets/A': { htg: 1000, usd: 10, lastOrderId: 'o5' } }
c('Commande supprimée recréée sans payer (même id) : refusée', 'DENY', { auth: auth('A', true), path: 'orders/o5', method: 'create', resource: { data: meruOrder() } }, reused, { 'wallets/A': { htg: 1000, usd: 10, lastOrderId: 'o5' } })
c('Retrait valide (solde réservé)', 'ALLOW', { auth: auth('A', true), path: 'withdrawals/w1', method: 'create', resource: { data: withdrawal() } }, base, { 'wallets/A': { htg: 500, usd: 10, lastWithdrawalId: 'w1' } })
c('Retrait : débit du solde', 'ALLOW', { auth: auth('A', true), path: 'wallets/A', method: 'update', resource: { data: { htg: 500, usd: 10, lastWithdrawalId: 'w1' } } }, base, { 'withdrawals/w1': withdrawal(), 'wallets/A': { htg: 500, usd: 10, lastWithdrawalId: 'w1' } }, base['wallets/A'])
c('Retrait supérieur au solde : refusé', 'DENY', { auth: auth('A', true), path: 'wallets/A', method: 'update', resource: { data: { htg: -1000, usd: 10, lastWithdrawalId: 'w2' } } }, base, { 'withdrawals/w2': withdrawal(2000), 'wallets/A': { htg: -1000, usd: 10, lastWithdrawalId: 'w2' } }, base['wallets/A'])
c('Retraits désactivés : refusé', 'DENY', { auth: auth('A', true), path: 'withdrawals/w3', method: 'create', resource: { data: withdrawal() } }, { ...base, 'settings/withdrawals': { enabled: false } }, { 'wallets/A': { htg: 500, usd: 10, lastWithdrawalId: 'w3' } })
c('Retrait avec frais réduits par le client : refusé', 'DENY', { auth: auth('A', true), path: 'withdrawals/w4', method: 'create', resource: { data: { ...withdrawal(), fee: 0, received: 500 } } }, base, { 'wallets/A': { htg: 500, usd: 10, lastWithdrawalId: 'w4' } })
const reusedW = { ...base, 'wallets/A': { htg: 1000, usd: 10, lastWithdrawalId: 'w5' } }
c('Retrait supprimé recréé sans débit (même id) : refusé', 'DENY', { auth: auth('A', true), path: 'withdrawals/w5', method: 'create', resource: { data: withdrawal() } }, reusedW, { 'wallets/A': { htg: 1000, usd: 10, lastWithdrawalId: 'w5' } })
c('Dépôt sur un moyen désactivé : refusé', 'DENY', { auth: auth('A', true), path: 'deposits/d8', method: 'create', resource: { data: deposit('off') } })
c('Dépôt déclaré déjà « approuvé » : refusé', 'DENY', { auth: auth('A', true), path: 'deposits/d7', method: 'create', resource: { data: { ...deposit(), status: 'approved' } } })
c('Dépôt au nom de B : refusé', 'DENY', { auth: auth('A', true), path: 'deposits/d6', method: 'create', resource: { data: { ...deposit(), userId: 'B' } } })

// 3b. Meru tariffs: written only by the server, active tariffs public, configuration admin only
const adm = { ...base, 'admins/ADM': { role: 'admin' } }
const activeP = { mode: 'tiers', params: { tiers: [{ min: 5, max: null, type: 'percent', value: 6 }] }, version: 1 }
c('Visiteur lit les tarifs actifs', 'ALLOW', { path: 'meruPricing/active', method: 'get' }, base, {}, activeP)
c('Client modifie les tarifs actifs', 'DENY', { auth: auth('A', true), path: 'meruPricing/active', method: 'update', resource: { data: { ...activeP, params: { rate: 0 }, mode: 'percent' } } }, base, {}, activeP)
c('Admin écrit les tarifs depuis le navigateur (serveur seulement)', 'DENY', { auth: auth('ADM', true), path: 'meruPricing/active', method: 'update', resource: { data: activeP } }, adm, {}, activeP)
c('Client lit la configuration des 3 modes', 'DENY', { auth: auth('A', true), path: 'meruPricing/config', method: 'get' }, base, {}, { revision: 1 })
c('Admin lit la configuration des 3 modes', 'ALLOW', { auth: auth('ADM', true), path: 'meruPricing/config', method: 'get' }, adm, {}, { revision: 1 })
c('Client lit l’historique des tarifs', 'DENY', { auth: auth('A', true), path: 'meruPricingHistory/h1', method: 'get' }, base, {}, { action: 'activate' })
c('Admin efface l’historique des tarifs', 'DENY', { auth: auth('ADM', true), path: 'meruPricingHistory/h1', method: 'delete' }, adm, {}, { action: 'activate' })
c('Admin lit l’historique des tarifs', 'ALLOW', { auth: auth('ADM', true), path: 'meruPricingHistory/h1', method: 'get' }, adm, {}, { action: 'activate' })

// 3b'. Other recharge services: one tariff document per service, server writes only
const wise = { ...base, 'recharges/wise': { name: 'Wise', unit: 'USD', rate: 140, feePercent: 6, min: 500, max: 150000, enabled: true } }
const wiseOrder = { userId: 'A', userName: 'A Test', userPhone: '', userEmail: 'a@example.com', referredBy: null, kind: 'recharge', itemId: 'wise', itemName: 'Wise', amount: 1000, currency: 'HTG', method: 'Solde du compte', reference: '', status: 'paid', paidWith: 'wallet', createdAt: NOW, rechargeAccount: 'a@example.com', rechargeName: 'A Test', rechargeOut: Math.round(1000 / 140 * 94) / 100, rechargeUnit: 'USD', rechargeRate: 140, rechargeFee: 6, fulfillment: 'pending' }
c('Recharge Wise créée par le navigateur (désormais via le serveur seulement) : refusée', 'DENY', { auth: auth('A', true), path: 'orders/o4', method: 'create', resource: { data: wiseOrder } }, wise, { 'wallets/A': { htg: 0, usd: 10, lastOrderId: 'o4' } })
c('Visiteur lit les tarifs actifs de Wise', 'ALLOW', { path: 'rechargePricing/wise', method: 'get' }, base, {}, activeP)
c('Client modifie les tarifs actifs de Wise', 'DENY', { auth: auth('A', true), path: 'rechargePricing/wise', method: 'update', resource: { data: { ...activeP, params: { rate: 0 } } } }, base, {}, activeP)
c('Admin écrit les tarifs de Wise depuis le navigateur', 'DENY', { auth: auth('ADM', true), path: 'rechargePricing/wise', method: 'create', resource: { data: activeP } }, adm)
c('Client lit la configuration de Wise', 'DENY', { auth: auth('A', true), path: 'rechargePricing/wise/private/config', method: 'get' }, base, {}, { revision: 1 })
c('Admin lit la configuration de Wise', 'ALLOW', { auth: auth('ADM', true), path: 'rechargePricing/wise/private/config', method: 'get' }, adm, {}, { revision: 1 })
c('Admin modifie la configuration de Wise depuis le navigateur', 'DENY', { auth: auth('ADM', true), path: 'rechargePricing/wise/private/config', method: 'update', resource: { data: { revision: 9 } } }, adm, {}, { revision: 1 })
c('Client lit l’historique de Wise', 'DENY', { auth: auth('A', true), path: 'rechargePricing/wise/history/h1', method: 'get' }, base, {}, { action: 'activate' })
c('Admin lit l’historique de Wise', 'ALLOW', { auth: auth('ADM', true), path: 'rechargePricing/wise/history/h1', method: 'get' }, adm, {}, { action: 'activate' })
c('Admin efface l’historique de Wise', 'DENY', { auth: auth('ADM', true), path: 'rechargePricing/wise/history/h1', method: 'delete' }, adm, {}, { action: 'activate' })

// 3c. Security PIN: a PIN account reaches its private data only with THIS session unlocked
const AT = 1797000000 // auth_time (full sign-in of the device)
const pinAuth = (uid, at = AT) => ({ uid, token: { email_verified: true, pin: true, auth_time: at } })
const unlockedDb = until => ({ ...base, 'pinUnlocks/A': { s: { [String(AT)]: until } } })
c('PIN : session verrouillée, lecture du solde refusée', 'DENY', { auth: pinAuth('A'), path: 'wallets/A', method: 'get' }, base, {}, base['wallets/A'])
c('PIN : session déverrouillée, lecture du solde', 'ALLOW', { auth: pinAuth('A'), path: 'wallets/A', method: 'get' }, unlockedDb('2026-12-20T12:04:00Z'), {}, base['wallets/A'])
c('PIN : déverrouillage expiré (inactivité), refusé', 'DENY', { auth: pinAuth('A'), path: 'wallets/A', method: 'get' }, unlockedDb('2026-12-20T11:59:00Z'), {}, base['wallets/A'])
c('PIN : autre appareil (autre session) non déverrouillé', 'DENY', { auth: pinAuth('A', AT + 999), path: 'wallets/A', method: 'get' }, unlockedDb('2026-12-20T12:04:00Z'), {}, base['wallets/A'])
c('PIN : session verrouillée, profil refusé', 'DENY', { auth: pinAuth('A'), path: 'users/A', method: 'get' }, base, {}, userA)
c('PIN : session verrouillée, dépôt refusé', 'DENY', { auth: pinAuth('A'), path: 'deposits/d1', method: 'create', resource: { data: deposit() } })
c('PIN : session déverrouillée, dépôt accepté', 'ALLOW', { auth: pinAuth('A'), path: 'deposits/d1', method: 'create', resource: { data: deposit() } }, unlockedDb('2026-12-20T12:04:00Z'))
c('Sans PIN : lecture du solde (inchangé)', 'ALLOW', { auth: auth('A', true), path: 'wallets/A', method: 'get' }, base, {}, base['wallets/A'])
c('Admin avec PIN non déverrouillé : site admin inchangé', 'ALLOW', { auth: pinAuth('ADM'), path: 'wallets/B', method: 'get' }, adm, {}, base['wallets/B'])
c('Client lit le hash de son PIN', 'DENY', { auth: auth('A', true), path: 'pins/A', method: 'get' }, base, {}, { hash: 'x' })
c('Client se déverrouille lui-même', 'DENY', { auth: pinAuth('A'), path: 'pinUnlocks/A', method: 'create', resource: { data: { s: { [String(AT)]: '2027-01-01T00:00:00Z' } } } })

// 4. Formations
c('Visiteur lit une leçon directement', 'DENY', { path: 'formationContent/f1/lessons/l1', method: 'get' }, base, {}, { title: 'L' })
c('Élève inscrit lit une leçon directement (serveur seulement)', 'DENY', { auth: auth('A', true), path: 'formationContent/f1/lessons/l1', method: 'get' }, { ...base, 'enrollments/A_f1': { userId: 'A', formationId: 'f1' } }, {}, { title: 'L' })
c('Visiteur lit une formation publiée', 'ALLOW', { path: 'formations/f1', method: 'get' }, base, {}, base['formations/f1'])
c('Visiteur lit une formation non publiée', 'DENY', { path: 'formations/f2', method: 'get' }, base, {}, { ...base['formations/f1'], published: false })

// 5. Guide vidéo (tutoriels YouTube + vidéo d'accueil)
const gv = (o = {}) => ({ title: 'Créer mon compte', description: 'Étape par étape', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', category: 'compte', order: 1, published: true, updatedAt: NOW, ...o })
const wv = (o = {}) => ({ enabled: true, url: 'https://youtu.be/dQw4w9WgXcQ', title: 'Bienvenue', text: '', version: 1, updatedAt: NOW, ...o })
c('Visiteur lit un tutoriel publié', 'ALLOW', { path: 'guideVideos/g1', method: 'get' }, base, {}, gv())
c('Visiteur lit un tutoriel masqué', 'DENY', { path: 'guideVideos/g2', method: 'get' }, base, {}, gv({ published: false }))
c('Admin lit un tutoriel masqué', 'ALLOW', { auth: auth('ADM', true), path: 'guideVideos/g2', method: 'get' }, adm, {}, gv({ published: false }))
c('Client ajoute un tutoriel', 'DENY', { auth: auth('A', true), path: 'guideVideos/g3', method: 'create', resource: { data: gv() } })
c('Admin ajoute un tutoriel', 'ALLOW', { auth: auth('ADM', true), path: 'guideVideos/g3', method: 'create', resource: { data: gv() } }, adm)
c('Admin ajoute un Short YouTube', 'ALLOW', { auth: auth('ADM', true), path: 'guideVideos/g4', method: 'create', resource: { data: gv({ url: 'https://youtube.com/shorts/dQw4w9WgXcQ?si=abc' }) } }, adm)
c('Admin ajoute un lien qui n’est pas YouTube', 'DENY', { auth: auth('ADM', true), path: 'guideVideos/g5', method: 'create', resource: { data: gv({ url: 'https://evil.example.com/watch?v=dQw4w9WgXcQ' }) } }, adm)
c('Admin ajoute un champ inconnu', 'DENY', { auth: auth('ADM', true), path: 'guideVideos/g6', method: 'create', resource: { data: gv({ html: '<script>' }) } }, adm)
c('Admin met un thème inconnu', 'DENY', { auth: auth('ADM', true), path: 'guideVideos/g7', method: 'create', resource: { data: gv({ category: 'x' }) } }, adm)
c('Client supprime un tutoriel', 'DENY', { auth: auth('A', true), path: 'guideVideos/g1', method: 'delete' }, base, {}, gv())
c('Visiteur lit la vidéo d’accueil', 'ALLOW', { path: 'settings/welcomeVideo', method: 'get' }, base, {}, wv())
c('Client modifie la vidéo d’accueil', 'DENY', { auth: auth('A', true), path: 'settings/welcomeVideo', method: 'update', resource: { data: wv() } }, base, {}, wv())
c('Admin enregistre la vidéo d’accueil', 'ALLOW', { auth: auth('ADM', true), path: 'settings/welcomeVideo', method: 'update', resource: { data: wv({ version: 2 }) } }, adm, {}, wv())
c('Admin désactive sans vidéo', 'ALLOW', { auth: auth('ADM', true), path: 'settings/welcomeVideo', method: 'create', resource: { data: wv({ enabled: false, url: '' }) } }, adm)
c('Admin active sans lien', 'DENY', { auth: auth('ADM', true), path: 'settings/welcomeVideo', method: 'create', resource: { data: wv({ url: '' }) } }, adm)
c('Admin met un lien non YouTube en accueil', 'DENY', { auth: auth('ADM', true), path: 'settings/welcomeVideo', method: 'create', resource: { data: wv({ url: 'https://example.com/x' }) } }, adm)

const r = await (await fetch('https://firebaserules.googleapis.com/v1/projects/genius-agency-dd98a:test', {
  method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ source: { files: [{ name: 'firestore.rules', content: readFileSync('firestore.rules', 'utf8') }] }, testSuite: { testCases: cases.map(({ label, ...t }) => t) } }),
})).json()
if (!r.testResults) { console.error(JSON.stringify(r).slice(0, 1500)); process.exit(1) }
let failed = 0
r.testResults.forEach((x, i) => {
  const ok = x.state === 'SUCCESS'; if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${cases[i].label} (attendu ${cases[i].expectation})${ok ? '' : '  ' + (x.debugMessages || []).join(' | ').slice(0, 200)}`)
})
console.log(`\n${cases.length - failed}/${cases.length} OK`)
process.exit(failed ? 1 : 0)
