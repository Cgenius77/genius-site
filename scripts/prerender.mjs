// Build step: server-render the home page into dist/index.html so the first paint does not
// wait for the JavaScript (mobile performance). React then hydrates this markup (reuses it) on start.
//  - Firebase requests are blocked during the snapshot: no live data, no session, no user content.
//  - An inline script hides the snapshot on any other path (index.html is served for every URL).
//  - If Microsoft Edge / Chrome is not available, the build continues without prerendering.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { preview } from 'vite'

const browsers = [
  process.env.CHROME_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
].filter(Boolean)
const browser = browsers.find(p => existsSync(p))
const file = 'dist/index.html'
const MARK = '<div id="root"></div>'
const sleep = ms => new Promise(r => setTimeout(r, ms))

if (!browser) { console.warn('[prerender] no browser found, skipped'); process.exit(0) }
let html = readFileSync(file, 'utf8')
if (!html.includes(MARK)) { console.warn('[prerender] already prerendered or root not found, skipped'); process.exit(0) }

const server = await preview({ preview: { port: 4199, strictPort: true, open: false }, logLevel: 'silent' })
const port = 9700 + Math.floor(Math.random() * 200)
const profile = mkdtempSync(join(tmpdir(), 'prerender-'))
const proc = spawn(browser, ['--headless=new', '--inprivate', '--incognito', '--disable-sync', '--disable-gpu', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' })

let markup = ''
try {
  let target
  for (let i = 0; i < 60 && !target; i++) {
    await sleep(250)
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page') } catch { /* starting */ }
  }
  if (!target) throw new Error('browser did not start')
  const ws = new WebSocket(target.webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r))
  let id = 0; const pending = new Map()
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); pending.delete(m.id) })
  const send = (method, params = {}) => new Promise(r => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })) })
  await send('Network.enable')
  // No Firebase traffic: no live data in the snapshot (sections fed by Firestore stay hidden),
  // and __PRERENDER__ keeps the session in its neutral "loading" state.
  await send('Network.setBlockedURLs', { urls: ['*googleapis.com*', '*firebaseio.com*', '*firebaseapp.com*'] })
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__PRERENDER__ = true' })
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true })
  await send('Page.enable')
  await send('Page.navigate', { url: `http://localhost:4199/` })
  // main.tsx renders the app with React's server renderer (renderToReadableStream) and leaves the
  // HTML in window.__SSR_HTML__: it carries the markers hydrateRoot needs to reuse it in the browser.
  for (let i = 0; i < 60 && !markup; i++) {
    await sleep(250)
    const res = await send('Runtime.evaluate', { expression: `window.__SSR_HTML__ || ''` })
    markup = res.result?.result?.value ?? ''
  }
  if (!markup.includes('id="titre-principal"')) throw new Error('server rendering did not produce the home page')
  ws.close()
} catch (e) {
  console.warn('[prerender] failed, build kept without prerendering:', e.message)
} finally {
  proc.kill()
  await server.close()
  try { rmSync(profile, { recursive: true, force: true }) } catch { /* locked by the browser */ }
}

if (markup) {
  // Only the home page shows the snapshot; other paths start empty as before.
  // Before #root: hide the snapshot on other paths (nothing painted). After #root: remove it there
  // and lift the hiding, so React renders the requested page normally.
  const home = `(location.pathname==='/'||location.pathname==='/index.html')&&location.hash.indexOf('#/')!==0`
  const before = `<style>.no-prerender #root{visibility:hidden}</style><script>if(!(${home}))document.documentElement.classList.add('no-prerender')</script>`
  const after = `<script>if(!(${home})){var r=document.getElementById('root');r.replaceChildren();r.removeAttribute('data-ssr');document.documentElement.classList.remove('no-prerender')}</script>`
  // Paint the HTML first, then start the app: the entry script is downloaded right away
  // (modulepreload) but executed just after the first frame.
  const entry = html.match(/<script type="module" crossorigin src="([^"]+)"><\/script>/)
  // React puts its image preloads first in the markup: they belong in <head>, outside the hydrated root.
  const preloads = markup.match(/^(<link [^>]*>)+/)?.[0] ?? ''
  markup = markup.slice(preloads.length)
  if (/<template|<script|<!--\$[?!]-->/.test(markup)) { console.warn('[prerender] unexpected streaming markers, build kept without prerendering'); process.exit(0) }
  html = html.replace('</head>', `${preloads}</head>`)
  let out = html.replace(MARK, `${before}<div id="root" data-ssr>${markup}</div>${after}`)
  if (entry) {
    out = out.replace(entry[0], `<link rel="modulepreload" crossorigin href="${entry[1]}">`)
      .replace('</body>', `<script type="module">requestAnimationFrame(()=>setTimeout(()=>import('${entry[1]}')))</script></body>`)
  }
  // Preload the two Latin variable fonts so the first paint already uses them (no swap shift).
  const fonts = readdirSync('dist/assets').filter(f => /^(inter|plus-jakarta-sans)-latin-wght-normal-.*\.woff2$/.test(f))
  out = out.replace('</head>', `${fonts.map(f => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/assets/${f}">`).join('')}</head>`)
  writeFileSync(file, out)
  console.log(`[prerender] home page snapshot added (${Math.round(markup.length / 1024)} KB)`)
}
