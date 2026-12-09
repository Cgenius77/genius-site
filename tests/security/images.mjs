// Security test of the image library rules (media, mediaData, siteImages, serviceImages) against the
// real project. A normal (non-admin) user must not be able to write anything; visitors can read.
// Throwaway user and documents, deleted at the end.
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
const MID = `zz-test-${rnd}`
const s = v => ({ stringValue: v }), i = v => ({ integerValue: String(v) })
const ownerReq = (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
const PIXEL = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='

// --- setup: one library image created by the owner (as the admin would)
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `images-test-${rnd}@example.com`, password: `Pw-${rnd}-Test!`, returnSecureToken: true }) })).json()
const UID = su.localId, TOKEN = su.idToken
const mediaFields = { name: s('Test'), alt: s('Image de test'), folder: s('media'), thumb: s(PIXEL), width: i(1), height: i(1), bytes: i(30), source: s('upload'), sourceUrl: s(''), updatedBy: s(UID) }
await ownerReq(`media/${MID}`, 'PATCH', { fields: mediaFields })
await ownerReq(`mediaData/${MID}`, 'PATCH', { fields: { src: s(PIXEL) } })

const as = token => (path, method, body) => fetch(`${BASE}/${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
  .then(async r => r.ok ? 'ALLOWED' : 'DENIED (' + ((await r.json()).error?.status) + ')')
const user = as(TOKEN), visitor = as(null)

const results = []
results.push(['Visiteur : lire media', 'ALLOWED', await visitor(`media/${MID}`, 'GET')])
results.push(['Visiteur : lire mediaData', 'ALLOWED', await visitor(`mediaData/${MID}`, 'GET')])
results.push(['Visiteur : lister siteImages', 'ALLOWED', await visitor('siteImages', 'GET')])
results.push(['Visiteur : créer une image', 'DENIED', await visitor(`media/${MID}-v`, 'PATCH', { fields: mediaFields })])
results.push(['Client : créer une image (media)', 'DENIED', await user(`media/${MID}-u`, 'PATCH', { fields: mediaFields })])
results.push(['Client : créer mediaData', 'DENIED', await user(`mediaData/${MID}-u`, 'PATCH', { fields: { src: s(PIXEL) } })])
results.push(['Client : modifier le texte ALT', 'DENIED', await user(`media/${MID}?updateMask.fieldPaths=alt`, 'PATCH', { fields: { alt: s('piraté') } })])
results.push(['Client : remplacer l’image', 'DENIED', await user(`mediaData/${MID}`, 'PATCH', { fields: { src: s(PIXEL) } })])
results.push(['Client : supprimer une image', 'DENIED', await user(`media/${MID}`, 'DELETE')])
results.push(['Client : choisir l’image d’une carte', 'DENIED', await user('siteImages/home-design', 'PATCH', { fields: { mediaId: s(MID), updatedBy: s(UID) } })])
results.push(['Client : retirer l’image d’une carte', 'DENIED', await user('siteImages/home-design', 'DELETE')])
results.push(['Client : image d’un service', 'DENIED', await user(`serviceImages/${MID}`, 'PATCH', { fields: { thumb: s(PIXEL), mediaId: s(MID) } })])
results.push(['Client : couverture de formation', 'DENIED', await user(`formationCovers/${MID}`, 'PATCH', { fields: { image: s(PIXEL) } })])
const still = await (await ownerReq(`media/${MID}`, 'GET')).json()
results.push(['Image intacte après les attaques', 'Image de test', still.fields?.alt?.stringValue ?? '?'])
for (const [label, expected, got] of results) console.log(`${got.startsWith(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} → ${got}`)

// --- cleanup
for (const p of [`media/${MID}`, `mediaData/${MID}`]) await ownerReq(p, 'DELETE')
await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: TOKEN }) })
console.log('cleanup done')
