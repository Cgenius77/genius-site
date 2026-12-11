// Build step (after prerender): one static HTML file per public page (dist/services.html, ...)
// with its own <title>, description, share preview (Open Graph) and canonical URL.
// Social networks and WhatsApp do not run JavaScript, so without this every shared link
// showed the home page's title. The texts come from src/seo-routes.json, also used by the app.
// firebase.json serves /services from services.html; the page is otherwise identical to index.html.
import { readFileSync, writeFileSync } from 'node:fs'

const SITE = 'https://geniusagency.net'
const seo = JSON.parse(readFileSync('src/seo-routes.json', 'utf8'))
const base = readFileSync('dist/index.html', 'utf8')
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function swap(html, re, value, label, route) {
  if (!re.test(html)) throw new Error(`[route-heads] ${label} not found in dist/index.html (${route})`)
  return html.replace(re, value)
}

let count = 0
for (const route of seo.staticPages) {
  const title = `${seo.titles[route]} | Genius Agency HT`
  const description = seo.descriptions[route]
  if (!seo.titles[route] || !description) throw new Error(`[route-heads] missing title or description for ${route}`)
  const url = `${SITE}/${route}`
  let html = base
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, 'title', route)
  html = swap(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(description)}" />`, 'description', route)
  html = swap(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${esc(title)}" />`, 'og:title', route)
  html = swap(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${esc(description)}" />`, 'og:description', route)
  html = swap(html, /<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${url}" />`, 'og:url', route)
  html = swap(html, /<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${url}" />`, 'canonical', route)
  writeFileSync(`dist/${route}.html`, html)
  count++
}
console.log(`[route-heads] ${count} pages written`)
