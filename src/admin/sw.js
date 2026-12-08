// Service worker of the installable admin app. Copied as /sw.js by vite.admin.config.ts;
// the version below is replaced on every build, which is how phones notice a new deploy.
const VERSION = '__BUILD_VERSION__'
const CACHE = 'ga-admin-' + VERSION
const SHELL = '/admin.html'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key)
  await self.clients.claim()
})()))

self.addEventListener('fetch', event => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return // Firebase, fonts, YouTube… go straight to the network

  // Pages: always the newest version from the network; the cached copy only when offline.
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(SHELL, copy)) }
      return res
    }).catch(async () => (await caches.match(SHELL)) || Response.error()))
    return
  }

  // Built files have a unique name per version, so a cached copy is always right.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)) }
      return res
    })))
  }
})
