// Phase 6: forms and interactions on the production build. Nothing is created: invalid inputs only,
// and one sign-in attempt with an address that has no account.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const base = process.argv[2] ?? 'http://localhost:4173'
const edge = process.env.CHROME_PATH ?? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => existsSync(p))
const port = 9850 + Math.floor(Math.random() * 100)
const proc = spawn(edge, ['--headless=new', '--inprivate', '--incognito', '--disable-sync', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'forms-'))}`, 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))

try {
  let target
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page') } catch { } }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r))
  let id = 0; const pending = new Map(); const errors = []
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id) } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]) })
  const send = (method, params = {}) => new Promise(r => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (pending.has(n)) { pending.delete(n); r({}) } }, 15000) })
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }))?.result?.result?.value
  const go = async (path, wait = 3000) => { await send('Page.navigate', { url: base + path }); await sleep(wait) }
  await send('Runtime.enable'); await send('Page.enable')
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  // React-controlled inputs: use the native setter, then dispatch an input event.
  const fill = (sel, value) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
  const results = []
  const check = (label, ok, detail) => results.push(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(50)} ${detail ?? ''}`)

  await go('/inscription')
  await ev(`document.querySelector('form.auth-form button[type=submit]').click()`); await sleep(500)
  const signupErr = await ev(`[...document.querySelectorAll('.field-error')].map(e => e.textContent).join(' | ')`)
  check('Inscription vide : erreurs affichées', Boolean(signupErr), signupErr?.slice(0, 90))

  await go('/connexion')
  await ev(fill('input[name="email"]', `phase6-aucun-compte-${Date.now()}@example.com`))
  await ev(fill('input[name="password"]', 'Mauvais-mot-de-passe-1'))
  await ev(`document.querySelector('form.auth-form button[type=submit]').click()`); await sleep(5000)
  const loginErr = await ev(`document.querySelector('.form-error')?.textContent ?? ''`)
  check('Connexion refusée : message clair', /incorrect|Aucun compte/.test(loginErr), loginErr)
  check('Connexion refusée : reste sur /connexion', (await ev('location.pathname')) === '/connexion')

  await go('/mot-de-passe-oublie')
  await ev(fill('input[type="email"]', 'pas-une-adresse'))
  await ev(`document.querySelector('form button[type=submit]').click()`); await sleep(600)
  const forgotErr = await ev(`document.querySelector('.form-error')?.textContent ?? ''`)
  check('Mot de passe oublié : e-mail invalide refusé', Boolean(forgotErr), forgotErr)

  await go('/contact')
  await ev(`document.querySelector('#contact form button[type=submit]').click()`); await sleep(500)
  const contactMsg = await ev(`document.querySelector('#contact form [name=name]').validationMessage`)
  check('Contact vide : nom exigé, pas d’ouverture WhatsApp', Boolean(contactMsg) && (await ev('location.pathname')) === '/contact', contactMsg)
  const subjects = await ev(`document.querySelectorAll('#contact select option').length`)
  check('Contact : liste des sujets remplie', subjects > 10, `${subjects} sujets`)

  await go('/formations', 4500)
  for (let i = 0; i < 30 && !(await ev(`document.querySelectorAll('.formation-card').length`)); i++) await sleep(500) // Firestore can be slow
  const total = await ev(`document.querySelectorAll('.formation-card').length`)
  check('Formations : liste chargée', total > 0, `${total} formations`)
  await ev(fill('.formation-search input', 'zzzzqqq')); await sleep(400)
  const none = await ev(`document.body.innerText.includes('Aucune formation ne correspond')`)
  check('Formations : recherche sans résultat', none, `${total} formations au départ`)
  await ev(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Effacer les filtres'))?.click()`); await sleep(400)
  check('Formations : « Effacer les filtres » rétablit la liste', (await ev(`document.querySelectorAll('.formation-card').length`)) === total)
  await ev(fill('.formation-search input', 'canva')); await sleep(400)
  const canva = await ev(`[...document.querySelectorAll('.formation-card h3')].map(h => h.textContent).join(', ')`)
  check('Formations : recherche « canva »', /canva/i.test(canva ?? ''), canva)
  const promoChip = await ev(`!![...document.querySelectorAll('.chip')].find(b => b.textContent === 'En promotion')`)
  if (promoChip) {
    await ev(fill('.formation-search input', '')); await sleep(200)
    await ev(`[...document.querySelectorAll('.chip')].find(b => b.textContent === 'En promotion').click()`); await sleep(400)
    check('Formations : filtre « En promotion »', (await ev(`[...document.querySelectorAll('.formation-card')].every(c => c.querySelector('.price-discount, [class*=promo], [class*=discount]') || /-\\d+ %/.test(c.textContent))`)), `${await ev(`document.querySelectorAll('.formation-card').length`)} formation(s)`)
  }

  await go('/services', 4000)
  await ev(`document.querySelector('.acc-trigger').click()`); await sleep(700)
  check('Services : ouverture d’un accordéon Design', (await ev(`document.querySelector('.acc-trigger').getAttribute('aria-expanded')`)) === 'true')
  const details = await ev(`(() => { const t = document.querySelector('.details-toggle'); if (!t) return 'absent'; t.click(); return 'ok' })()`); await sleep(600)
  check('Services : « Voir les détails » (campagnes)', details === 'ok' && (await ev(`document.querySelector('.details-toggle').getAttribute('aria-expanded')`)) === 'true')
  const waLinks = await ev(`[...document.querySelectorAll('a[href^="https://wa.me/"]')].length`)
  check('Services : liens Commander vers WhatsApp', waLinks > 10, `${waLinks} liens`)

  await go('/', 3000)
  await ev(`[...document.querySelectorAll('.bottom-nav a')].find(a => a.textContent.includes('Formations')).click()`); await sleep(1500)
  check('Mobile : onglet Formations de la barre du bas', (await ev('location.pathname')) === '/formations')
  await go('/compte', 3500)
  check('Mon compte sans session : propose la connexion', await ev(`document.body.innerText.includes('Se connecter') && document.body.innerText.includes('Créer un compte')`))
  await go('/depot', 3500)
  check('Dépôt sans session : demande la connexion', await ev(`document.body.innerText.includes('Se connecter')`))

  // Quote form: validation, then the WhatsApp request (wa.me is blocked, nothing leaves the computer).
  await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*wa.me*', '*whatsapp.com*'] })
  let opened = ''
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('wa.me')) opened = m.params.request.url })
  const put = (name, value, proto = 'HTMLInputElement') => `(() => { const el = document.querySelector('#devis-form [name=${name}]'); Object.getOwnPropertyDescriptor(${proto}.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })) })()`
  for (const path of ['/', '/devis']) {
    await go(path, 4000); opened = ''
    if (path === '/') { // the header button opens the form in a window
      check('Accueil : pas de formulaire dans la page', !(await ev(`!!document.querySelector('#devis-form')`)))
      await ev(`document.querySelector('.nav-quote').click()`); await sleep(1500)
      check('Demander un devis : fenêtre ouverte', await ev(`!!document.querySelector('dialog.quote-dialog[open] #devis-form')`))
    }
    const send1 = `document.querySelector('#devis-form button[type=submit]').click()`
    await ev(send1); await sleep(300)
    check(`Devis (${path}) vide : refusé`, (await ev(`document.querySelector('#devis-form .form-error')?.textContent ?? ''`)).includes('nom'))
    await ev(put('name', 'Jean Test')); await ev(put('email', 'pas-un-email')); await ev(put('phone', '+509 3700 0000'))
    await ev(put('service', 'Création de site internet', 'HTMLSelectElement')); await ev(put('message', 'Un site vitrine de test.', 'HTMLTextAreaElement'))
    await ev(send1); await sleep(300)
    check(`Devis (${path}) e-mail invalide : refusé`, (await ev(`document.querySelector('#devis-form .form-error')?.textContent ?? ''`)).includes('e-mail') && !opened)
    await ev(put('email', 'jean@example.com')); await ev(send1); await sleep(1500)
    const text = decodeURIComponent(opened.split('text=')[1] ?? '')
    check(`Devis (${path}) valide : demande WhatsApp complète`, ['devis', 'Jean Test', 'jean@example.com', '+509 3700 0000', 'Création de site internet', 'Un site vitrine'].every(t => text.includes(t)))
  }
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false })
  await go('/affiliation', 3000)
  await ev(`document.querySelector('.nav-services button').click()`); await sleep(300)
  check('Menu Services : 4 catégories', (await ev(`document.querySelectorAll('.services-menu a').length`)) === 4)
  await ev(`document.querySelector('.services-menu a[href="/services/marketing"]').click()`); await sleep(3000)
  check('Menu Services : ouvre la bonne catégorie', await ev(`location.pathname === '/services/marketing' && !document.querySelector('.services-menu') && Math.abs(document.getElementById('marketing').getBoundingClientRect().top) < 200`))

  console.log(results.join('\n'))
  console.log(errors.length ? 'Erreurs JS : ' + errors.join(' | ') : 'Aucune erreur JavaScript')
  ws.close()
} finally { proc.kill() }
