// End-to-end check of the learning space on a deployed site (default: the test-images preview), with a
// throwaway account, an UNPUBLISHED throwaway formation (never listed on the site; enrolled students can still open it) and 3 lessons.
// Everything is deleted at the end. Usage: node tests/ui/course-e2e.mjs <scratch-dir-with-browser.mjs> [baseUrl]
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFileSync as readEnvFile } from 'node:fs'
import { deleteAutoNotifications } from '../security/_notif-cleanup.mjs'
const [scratch, BASE = 'https://genius-agency-dd98a--test-images-f3wjodl7.web.app'] = process.argv.slice(2)
const { open, sleep } = await import(pathToFileURL(join(scratch, 'browser.mjs')).href)
const tooling = join(process.cwd(), '.tooling/node-v22.16.0-win-x64')
const KEY = readEnvFile('.env.local', 'utf8').match(/VITE_FIREBASE_API_KEY=(.+)/)?.[1]?.trim()
const require = createRequire(join(tooling, 'node_modules/firebase-tools/package.json'))
const { configstore } = require('./lib/configstore'); const authLib = require('./lib/auth')
const P = 'projects/genius-agency-dd98a/databases/(default)/documents'
const DOCS = `https://firestore.googleapis.com/v1/${P}`
const { access_token: owner } = await authLib.getAccessToken(configstore.get('tokens').refresh_token, ['https://www.googleapis.com/auth/cloud-platform'])
const rnd = Math.random().toString(36).slice(2, 8)
const FID = `zz-test-${rnd}`, EMAIL = `course-e2e-${rnd}@example.com`, PASS = `Pw-${rnd}-Test!`
const s = v => ({ stringValue: v }), n = v => ({ doubleValue: v })
const ownerReq = (path, method, body) => fetch(`${DOCS}/${path}`, { method, headers: { Authorization: `Bearer ${owner}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
const su = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: EMAIL, password: PASS, returnSecureToken: true }) })).json()
const UID = su.localId
await ownerReq(`users/${UID}`, 'PATCH', { fields: { fullName: s('Test Cours'), phone: s(''), email: s(EMAIL), role: s('client'), referredBy: { nullValue: null }, referralCode: { nullValue: null } } })
await ownerReq(`formations/${FID}`, 'PATCH', { fields: { title: s('Formation test E2E'), short: s(''), published: { booleanValue: false }, price: n(1000), currency: s('HTG'), lessonCount: n(3), moduleCount: n(2), certificate: { booleanValue: true } } })
const lessons = [['l1', 'Module A', 'Leçon un', 1], ['l2', 'Module A', 'Leçon deux', 2], ['l3', 'Module B', 'Leçon trois', 3]]
for (const [id, sec, title, order] of lessons) await ownerReq(`formationContent/${FID}/lessons/${id}`, 'PATCH', { fields: { section: s(sec), title: s(title), videoUrl: s('https://youtu.be/dQw4w9WgXcQ'), text: s(`Texte de ${title}`), order: n(order) } })
await ownerReq(`enrollments/${UID}_${FID}`, 'PATCH', { fields: { userId: s(UID), formationId: s(FID), formationName: s('Formation test E2E'), orderId: s('test') } })

const results = []
const check = (label, ok, got) => results.push([label, ok, got])
const b = await open()
const typeInto = (sel, value) => b.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
const click = text => b.ev(`(() => { const el = [...document.querySelectorAll('button, a')].find(x => x.textContent.trim().includes(${JSON.stringify(text)}) && !x.disabled && x.offsetParent); if (!el) return false; el.click(); return true })()`)
const OUT = scratch.replace(/\\/g, '/')
try {
  await b.size(1280, 900)
  await b.go(BASE + '/connexion', 6000)
  await typeInto('input[name="email"]', EMAIL); await typeInto('input[name="password"]', PASS)
  await b.ev(`document.querySelector('form button[type="submit"]').click()`); await sleep(5000)
  await b.go(`${BASE}/cours/${FID}`, 7000)
  check('Ouverture : première leçon', 'Leçon un', await b.ev(`document.querySelector('.lesson-body h2')?.textContent`))
  check('Progression initiale', '0 %', await b.ev(`document.querySelector('.course-progress small')?.textContent`))
  check('Vidéo de la leçon affichée', 'true', String(await b.ev(`!!document.querySelector('.video-frame iframe')`)))
  await click('Marquer comme terminée'); await sleep(2500)
  check('Après « terminée » : 1/3', '33 % terminé · 1/3', await b.ev(`document.querySelector('.course-progress small')?.textContent`))
  await click('Suivante'); await sleep(1500)
  check('Suivante → leçon deux', 'Leçon deux', await b.ev(`document.querySelector('.lesson-body h2')?.textContent`))
  await typeInto('.lesson-notes textarea', 'Ma note de test'); await sleep(3500)
  check('Note enregistrée', 'Notes enregistrées', await b.ev(`document.querySelector('.lesson-notes small')?.textContent`))
  await b.shot(`${OUT}/course-desktop.png`)
  // Resume: reopen the course without ?lecon → must return to lesson two, with the note.
  await b.go(`${BASE}/cours/${FID}`, 7000)
  check('Reprise : dernière leçon ouverte', 'Leçon deux', await b.ev(`document.querySelector('.lesson-body h2')?.textContent`))
  check('Reprise : note retrouvée', 'Ma note de test', await b.ev(`document.querySelector('.lesson-notes textarea')?.value`))
  check('Reprise : progression conservée', '33 % terminé · 1/3', await b.ev(`document.querySelector('.course-progress small')?.textContent`))
  // Dashboard
  await b.go(`${BASE}/compte/formations`, 6000)
  check('Mon compte : barre de progression', '33 % · 1/3 leçons', await b.ev(`[...document.querySelectorAll('.my-course')].find(a => a.textContent.includes('Formation test E2E'))?.querySelector('small')?.textContent`))
  if (!(await b.ev(`!!document.querySelector('.my-course')`))) console.log('DASH:', (await b.ev(`document.querySelector('main')?.innerText`))?.slice(0, 600))
  check('Mon compte : bouton Continuer', 'Continuer', await b.ev(`[...document.querySelectorAll('.my-course')].find(a => a.textContent.includes('Formation test E2E'))?.querySelector('.chip')?.textContent`))
  // Phone: lesson menu folded behind a button
  await b.size(390, 844, true, 2)
  await b.go(`${BASE}/cours/${FID}`, 7000)
  check('Téléphone : menu replié', 'false', String(await b.ev(`!!document.querySelector('.course-menu-panel')`)))
  await click('Leçon 2 / 3'); await sleep(800)
  check('Téléphone : menu ouvert au clic', 'true', String(await b.ev(`!!document.querySelector('.course-menu-panel .course-outline')`)))
  await b.shot(`${OUT}/course-mobile.png`)
  // Another formation id the account is not enrolled in → locked
  await b.go(`${BASE}/cours/design-graphique`, 6000)
  check('Formation non achetée : accès bloqué', 'Contenu réservé aux inscrits', await b.ev(`document.querySelector('h1')?.textContent`))
  console.log('errors:', b.errors)
} finally {
  b.close()
  for (const [label, expected, got] of results) console.log(`${String(got ?? '').includes(expected) ? 'PASS' : 'FAIL'}  ${label.padEnd(40)} → ${got}`)
  for (const [id] of lessons) await ownerReq(`formationContent/${FID}/lessons/${id}`, 'DELETE')
  for (const p of [`progress/${UID}_${FID}`, `enrollments/${UID}_${FID}`, `formations/${FID}`, `users/${UID}`]) await ownerReq(p, 'DELETE')
  await deleteAutoNotifications(owner, [su.localId])
  await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: su.idToken }) })
  console.log('cleanup done')
}
