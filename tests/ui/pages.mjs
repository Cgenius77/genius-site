// Phase 6 sweep: every public route × several widths on the production build (vite preview).
// Checks: JS exceptions, horizontal overflow, internal links to unknown pages, broken images,
// buttons/links without an accessible name, and the page <h1>.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const base = process.argv[2] ?? 'http://localhost:4173'
const edge = process.env.CHROME_PATH ?? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => existsSync(p))
const port = 9500 + Math.floor(Math.random() * 300)
const proc = spawn(edge, ['--headless=new', '--inprivate', '--incognito', '--disable-sync', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'sweep-'))}`, 'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
const routes = ['accueil', 'services', 'formations', 'affiliation', 'contact', 'devis', 'inscription', 'connexion', 'compte', 'paiement', 'mot-de-passe-oublie', 'reinitialiser', 'formation', 'cours', 'verification', 'depot', 'confidentialite', 'conditions', 'mentions-legales']

try {
  let target
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page') } catch { } }
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r))
  let id = 0; const pending = new Map(); let errors = []
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id) } if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] ?? m.params.exceptionDetails.text) })
  const send = (method, params = {}) => new Promise(r => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => { if (pending.has(n)) { pending.delete(n); r({ result: { result: { value: null } }, timeout: true }) } }, 10000) })
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }))?.result?.result?.value
  await send('Runtime.enable'); await send('Page.enable')

  // Real formation id for the detail / checkout / course pages.
  await send('Page.navigate', { url: `${base}/formations` }); await sleep(2000)
  for (let i = 0; i < 30 && !(await ev(`!!document.querySelector('a[href^="/formation/"]')`)); i++) await sleep(500)
  const fid = await ev(`(document.querySelector('a[href^="/formation/"]')?.getAttribute('href') ?? '/formation/x').split('/')[2]`)
  const paths = ['/', '/services', '/formations', `/formation/${fid}`, `/paiement/${fid}`, `/cours/${fid}`, '/affiliation', '/contact', '/devis', '/services/design', '/connexion', '/inscription', '/mot-de-passe-oublie', '/compte', '/depot', '/confidentialite', '/conditions', '/mentions-legales', '/page-inexistante']
  const widths = (process.argv[3] ?? '320,375,768,1024,1280,1920').split(',').map(Number)
  const problems = []; let checks = 0
  for (const w of widths) {
    console.log(`-- largeur ${w}px`)
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 768 })
    for (const p of paths) {
      errors = []
      await send('Page.navigate', { url: base + p }); await sleep(w === widths[0] ? 3500 : 2200)
      const r = await ev(`(() => {
        const routes = ${JSON.stringify(routes)}
        const de = document.documentElement
        const overflow = de.scrollWidth > window.innerWidth + 1 ? [...document.querySelectorAll('body *')].filter(el => { const b = el.getBoundingClientRect(); return b.right > window.innerWidth + 1 && b.width > 0 && getComputedStyle(el).position !== 'fixed' }).slice(0, 3).map(el => el.tagName.toLowerCase() + '.' + [...el.classList].join('.')) : []
        const badLinks = [...document.querySelectorAll('a[href]')].filter(a => a.origin === location.origin && !/\\.(xml|txt|png|jpg|svg|pdf)$/.test(a.pathname)).map(a => a.pathname).filter(pth => { const f = pth.replace(/^\\/+/, '').split('/')[0]; return f !== '' && !routes.includes(f) })
        const badImgs = [...document.images].filter(i => i.complete && i.naturalWidth === 0 && i.src).map(i => i.src.slice(0, 60))
        const unnamed = [...document.querySelectorAll('button, a[href]')].filter(el => { const st = getComputedStyle(el); if (st.display === 'none' || st.visibility === 'hidden') return false; const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || '').trim(); return !name && !el.closest('[aria-hidden="true"]') }).map(el => el.outerHTML.slice(0, 80))
        const menu = [...document.querySelectorAll('.desktop-nav a')].filter(a => a.offsetHeight > 46).map(a => a.textContent)
        const bar = document.querySelector('.navbar'); if (bar && bar.scrollWidth > bar.clientWidth + 1) menu.push('barre trop large')
        return { menu, overflow, badLinks: [...new Set(badLinks)], badImgs, unnamed, h1: document.querySelectorAll('h1').length, title: document.title }
      })()`)
      checks++
      if (!r) { console.log(`${w}px ${p} : délai dépassé`); problems.push(`FAIL ${w}px ${p} : délai dépassé`); continue }
      const issues = []
      if (errors.length) issues.push('JS: ' + errors.slice(0, 2).join(' | '))
      if (r.overflow.length) issues.push('débordement: ' + r.overflow.join(', '))
      if (r.badLinks.length) issues.push('liens: ' + r.badLinks.join(', '))
      if (r.badImgs.length) issues.push('images: ' + r.badImgs.join(', '))
      if (r.unnamed.length) issues.push('sans nom: ' + r.unnamed.slice(0, 2).join(' '))
      if (r.menu.length) issues.push('menu coupé: ' + r.menu.join(', '))
      if (r.h1 !== 1) issues.push(`h1 = ${r.h1}`)
      if (issues.length) console.log(`  ${w}px ${p} : ${issues.join(' ; ')}`)
      if (issues.length) problems.push(`FAIL ${String(w).padStart(4)}px ${p.padEnd(28)} ${issues.join(' ; ')}`)
    }
  }
  console.log(`${checks} pages vérifiées (${paths.length} adresses × ${widths.length} largeurs), formation testée : ${fid}`)
  console.log(problems.length ? problems.join('\n') : 'Aucun problème détecté')
  ws.close()
} finally { proc.kill() }
