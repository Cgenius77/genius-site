// Security test of the withdrawal rules against the real project, with throwaway data deleted at
// the end. settings/withdrawals is saved first and restored afterwards (or deleted if it did not
// exist). Temporary withdrawal methods (zz-test-…) are created and deleted.
// Setup/cleanup use the owner's Firebase CLI login; attacks use a normal user token. For the
// admin side, the same throwaway user is listed in admins/ for a moment, then removed.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { readFileSync as readEnvFile } from 'node:fs'
const tooling = process.env.FIREBASE_TOOLING ?? join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
if (!KEY) { console.error('VITE_FIREBASE_API_KEY introuvable dans .env.local'); process.exit(1) }

const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const BASE = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const s = v => ({ stringValue: v }), d = v => ({ doubleValue: v }), i = v => ({ integerValue: String(v) }), b = v => ({ booleanValue: v })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
// Same formulas as src/lib/withdrawals.ts and firestore.rules.
const feeOf = (amount, pct) => Math.round(amount * pct) / 100
const recvOf = (amount, pct) => Math.round((amount - feeOf(amount, pct)) * 100) / 100

// --- setup
const HTGM = `zz-test-htg-${rnd}`, USDM = `zz-test-usd-${rnd}`, OFFM = `zz-test-off-${rnd}`, NEWM = `zz-test-new-${rnd}`
const method = (name, currency, kind, network, fee, min, max, enabled) => ({ fields: { name: s(name), currency: s(currency), kind: s(kind), network: s(network), feePercent: i(fee), min: i(min), max: i(max), color: s('#000000'), logo: s(''), instruction: s(''), enabled: b(enabled), order: i(999) } })
const saved = await ownerReq('settings/withdrawals', 'GET')
const previous = saved.ok ? (await saved.json()).fields : null
await ownerReq('settings/withdrawals', 'PATCH', { fields: { enabled: b(false) } })
await ownerReq(`withdrawalMethods/${HTGM}`, 'PATCH', method('Test HTG', 'HTG', 'mobile', '', 5, 500, 5000, true))
await ownerReq(`withdrawalMethods/${USDM}`, 'PATCH', method('Test USDT', 'USD', 'crypto', 'TRC20', 2, 10, 100, true))
await ownerReq(`withdrawalMethods/${OFFM}`, 'PATCH', method('Test off', 'HTG', 'mobile', '', 0, 500, 5000, false))
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `wd-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
await ownerReq(`wallets/${UID}`, 'PATCH', { fields: { htg: d(3000), usd: d(50) } })

const asUser = (url, method, body) => fetch(url, { method, headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }).then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const commit = writes => asUser(`https://firestore.googleapis.com/v1/${P}:commit`, 'POST', { writes })
const ADDR = 'T' + 'A'.repeat(33)
const htgReq = (wid, amount, extra = {}) => ({ update: { name: `${P}/withdrawals/${wid}`, fields: {
  userId: s(UID), userName: s('Test'), userEmail: s(''), userPhone: s(''), amount: i(amount), currency: s('HTG'),
  methodId: s(HTGM), methodName: s('Test HTG'), network: s(''), feePercent: i(5), fee: d(feeOf(amount, 5)), received: d(recvOf(amount, 5)),
  account: s('31234567'), accountName: s('Test Test'), hasQr: b(false), status: s('pending'), ...extra,
} }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const usdReq = (wid, amount, extra = {}) => ({ update: { name: `${P}/withdrawals/${wid}`, fields: {
  userId: s(UID), userName: s('Test'), userEmail: s(''), userPhone: s(''), amount: d(amount), currency: s('USD'),
  methodId: s(USDM), methodName: s('Test USDT'), network: s('TRC20'), feePercent: i(2), fee: d(feeOf(amount, 2)), received: d(recvOf(amount, 2)),
  account: s(ADDR), accountName: s(''), hasQr: b(false), status: s('pending'), ...extra,
} }, updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }], currentDocument: { exists: false } })
const walletW = (fields, wid) => ({ update: { name: `${P}/wallets/${UID}`, fields: { ...Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, d(v)])), lastWithdrawalId: s(wid) } }, updateMask: { fieldPaths: [...Object.keys(fields), 'lastWithdrawalId'] } })
const qrW = (wid, image = 'data:image/jpeg;base64,AAAA') => ({ update: { name: `${P}/withdrawalQr/${wid}`, fields: { userId: s(UID), image: s(image) } }, currentDocument: { exists: false } })
const id = () => 'w' + Math.random().toString(36).slice(2, 12)

const results = []
const t = (label, expected, got) => results.push([label, expected, got])
let w
w = id(); t('Retraits désactivés : demande refusée', 'DENIED', await commit([htgReq(w, 1000), walletW({ htg: 2000 }, w)]))
await ownerReq('settings/withdrawals', 'PATCH', { fields: { enabled: b(true) } })
w = id(); t('HTG : montant supérieur au solde', 'DENIED', await commit([htgReq(w, 4000), walletW({ htg: -1000 }, w)]))
w = id(); t('HTG : débit inférieur au montant', 'DENIED', await commit([htgReq(w, 1000), walletW({ htg: 2500 }, w)]))
w = id(); t('HTG : débit = montant reçu (frais non débités)', 'DENIED', await commit([htgReq(w, 1000), walletW({ htg: 2050 }, w)]))
w = id(); t('Demande sans débit du solde', 'DENIED', await commit([htgReq(w, 1000)]))
w = id(); t('Débit sans demande', 'DENIED', await commit([walletW({ htg: 2000 }, w)]))
w = id(); t('HTG : sous le minimum du moyen (400)', 'DENIED', await commit([htgReq(w, 400), walletW({ htg: 2600 }, w)]))
w = id(); t('HTG : au-dessus du maximum du moyen (6000)', 'DENIED', await commit([htgReq(w, 6000), walletW({ htg: 0 }, w)]))
w = id(); t('HTG : montant non entier', 'DENIED', await commit([htgReq(w, 1000, { amount: d(1000.5) }), walletW({ htg: 1999.5 }, w)]))
w = id(); t('Frais supprimés (fee = 0)', 'DENIED', await commit([htgReq(w, 1000, { fee: d(0), received: d(1000) }), walletW({ htg: 2000 }, w)]))
w = id(); t('Pourcentage de frais truqué (0 %)', 'DENIED', await commit([htgReq(w, 1000, { feePercent: i(0), fee: d(0), received: d(1000) }), walletW({ htg: 2000 }, w)]))
w = id(); t('Montant reçu gonflé', 'DENIED', await commit([htgReq(w, 1000, { received: d(1000) }), walletW({ htg: 2000 }, w)]))
w = id(); t('Se marquer « payé » soi-même', 'DENIED', await commit([htgReq(w, 1000, { status: s('paid') }), walletW({ htg: 2000 }, w)]))
w = id(); t('Moyen de retrait désactivé', 'DENIED', await commit([htgReq(w, 1000, { methodId: s(OFFM), feePercent: i(0), fee: d(0), received: d(1000) }), walletW({ htg: 2000 }, w)]))
w = id(); t('Moyen de retrait inexistant', 'DENIED', await commit([htgReq(w, 1000, { methodId: s('inexistant-' + rnd) }), walletW({ htg: 2000 }, w)]))
w = id(); t('Moyen HTG déclaré en USD', 'DENIED', await commit([htgReq(w, 20, { currency: s('USD'), amount: d(20), fee: d(1), received: d(19) }), walletW({ usd: 30 }, w)]))
w = id(); t('HTG : débit pris sur le solde en dollars', 'DENIED', await commit([htgReq(w, 1000), walletW({ usd: 0 }, w)]))
w = id(); t('HTG : débit + dollars modifiés en plus', 'DENIED', await commit([htgReq(w, 1000), walletW({ htg: 2000, usd: 500 }, w)]))
w = id(); t('QR annoncé sans image', 'DENIED', await commit([htgReq(w, 1000, { hasQr: b(true) }), walletW({ htg: 2000 }, w)]))
w = id(); t('Image QR non JPEG', 'DENIED', await commit([htgReq(w, 1000, { hasQr: b(true) }), qrW(w, 'data:text/html;base64,AAAA'), walletW({ htg: 2000 }, w)]))
t('QR seul, sans demande', 'DENIED', await commit([qrW(id())]))
t('Client modifie settings/withdrawals', 'DENIED', await asUser(`${BASE}/settings/withdrawals`, 'PATCH', { fields: { enabled: b(true) } }))
t('Client modifie un moyen (frais à 0)', 'DENIED', await asUser(`${BASE}/withdrawalMethods/${HTGM}?updateMask.fieldPaths=feePercent`, 'PATCH', { fields: { feePercent: i(0) } }))
w = id(); t('HTG légitime 1000 (frais 5 %) + QR', 'ALLOWED', await commit([htgReq(w, 1000, { hasQr: b(true) }), qrW(w), walletW({ htg: 2000 }, w)]))
const legitHtg = w
t('Même demande renvoyée (double débit)', 'DENIED', await commit([{ ...htgReq(legitHtg, 1000), currentDocument: undefined }, walletW({ htg: 1000 }, legitHtg)]))
t('Client lit son QR', 'ALLOWED', await asUser(`${BASE}/withdrawalQr/${legitHtg}`, 'GET'))
w = id(); t('USD : mauvais réseau', 'DENIED', await commit([usdReq(w, 20, { network: s('ERC20') }), walletW({ usd: 30 }, w)]))
w = id(); t('USD : plus de 2 décimales', 'DENIED', await commit([usdReq(w, 10.555), walletW({ usd: 39.445 }, w)]))
w = id(); t('USD : débit pris sur les gourdes', 'DENIED', await commit([usdReq(w, 20), walletW({ htg: 1980 }, w)]))
w = id(); t('USD : au-dessus du solde', 'DENIED', await commit([usdReq(w, 60), walletW({ usd: -10 }, w)]))
w = id(); t('USDT légitime 20,50 $ (frais 2 %)', 'ALLOWED', await commit([usdReq(w, 20.5), walletW({ usd: 29.5 }, w)]))
const legitUsd = w
t('Client se marque « payé » après coup', 'DENIED', await asUser(`${BASE}/withdrawals/${legitHtg}?updateMask.fieldPaths=status`, 'PATCH', { fields: { status: s('paid') } }))
t('Client se rembourse lui-même', 'DENIED', await asUser(`${BASE}/wallets/${UID}?updateMask.fieldPaths=htg`, 'PATCH', { fields: { htg: d(3000) } }))
t('Client supprime sa demande', 'DENIED', await asUser(`${BASE}/withdrawals/${legitHtg}`, 'DELETE'))
const mid = await (await ownerReq(`wallets/${UID}`, 'GET')).json()
const val = f => String(mid.fields?.[f]?.doubleValue ?? mid.fields?.[f]?.integerValue)
t('Soldes après demandes = 2000 HTG / 29.5 $', '2000/29.5', `${val('htg')}/${val('usd')}`)

// Admin side: refuse and refund (same writes as src/lib/withdrawals.ts), settings and methods.
await ownerReq(`admins/${UID}`, 'PATCH', { fields: { note: s('compte de test temporaire') } })
const refund = (wid, htg, usd) => commit([
  { update: { name: `${P}/withdrawals/${wid}`, fields: { status: s('refused'), refuseReason: s('Test') } }, updateMask: { fieldPaths: ['status', 'refuseReason'] }, updateTransforms: [{ fieldPath: 'processedAt', setToServerValue: 'REQUEST_TIME' }] },
  { update: { name: `${P}/wallets/${UID}`, fields: { htg: d(htg), usd: d(usd), updatedBy: s(UID) } }, updateMask: { fieldPaths: ['htg', 'usd', 'updatedBy'] }, updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }] },
])
t('Admin : refuser et rembourser (HTG)', 'ALLOWED', await refund(legitHtg, 3000, 29.5))
t('Admin : refuser et rembourser (USD)', 'ALLOWED', await refund(legitUsd, 3000, 50))
t('Admin : activer / désactiver', 'ALLOWED', await asUser(`${BASE}/settings/withdrawals`, 'PATCH', { fields: { enabled: b(false), updatedBy: s(UID) } }))
t('Admin : ajouter un moyen', 'ALLOWED', await asUser(`${BASE}/withdrawalMethods/${NEWM}`, 'PATCH', method('Binance USDT', 'USD', 'crypto', 'TRC20', 3, 10, 1000, false)))
t('Admin : frais à 80 % (invalide)', 'DENIED', await asUser(`${BASE}/withdrawalMethods/${NEWM}`, 'PATCH', method('Binance USDT', 'USD', 'crypto', 'TRC20', 80, 10, 1000, false)))
t('Admin : devise inconnue', 'DENIED', await asUser(`${BASE}/withdrawalMethods/${NEWM}`, 'PATCH', method('X', 'EUR', 'mobile', '', 0, 10, 1000, false)))
t('Admin : supprimer un moyen', 'ALLOWED', await asUser(`${BASE}/withdrawalMethods/${NEWM}`, 'DELETE'))
await ownerReq(`admins/${UID}`, 'DELETE')
const final = await (await ownerReq(`wallets/${UID}`, 'GET')).json()
const fv = f => String(final.fields?.[f]?.doubleValue ?? final.fields?.[f]?.integerValue)
t('Soldes finaux = 3000 HTG / 50 $', '3000/50', `${fv('htg')}/${fv('usd')}`)

for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(52)} → ${got}`)

// --- cleanup
for (const col of ['withdrawals', 'withdrawalQr']) {
  const mine = await (await fetch(`https://firestore.googleapis.com/v1/${P}:runQuery`, { method: 'POST', headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: 'userId' }, op: 'EQUAL', value: s(UID) } } } }) })).json()
  for (const r of mine) if (r.document) await fetch(`https://firestore.googleapis.com/v1/${r.document.name}`, { method: 'DELETE', headers: { Authorization: `Bearer ${owner}` } })
}
const temp = [`wallets/${UID}`, `admins/${UID}`, `withdrawalMethods/${HTGM}`, `withdrawalMethods/${USDM}`, `withdrawalMethods/${OFFM}`, `withdrawalMethods/${NEWM}`]
for (const p of temp) await ownerReq(p, 'DELETE')
if (previous) await ownerReq('settings/withdrawals', 'PATCH', { fields: previous })
else await ownerReq('settings/withdrawals', 'DELETE')
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
const left = []
for (const p of [...temp, `withdrawals/${legitHtg}`, `withdrawals/${legitUsd}`, `withdrawalQr/${legitHtg}`]) if ((await ownerReq(p, 'GET')).ok) left.push(p)
console.log(left.length ? 'LEFTOVER ' + left.join(', ') : 'cleanup done')
