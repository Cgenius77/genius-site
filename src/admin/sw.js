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

// ---------- Push notifications (new requests to handle), sent by functions/admin-push.js ----------
self.addEventListener('push', event => {
  let msg = {}
  try { msg = event.data ? event.data.json() : {} } catch { msg = { body: event.data ? event.data.text() : '' } }
  const title = String(msg.title || 'Genius Admin').slice(0, 120)
  event.waitUntil(self.registration.showNotification(title, {
    body: String(msg.body || '').slice(0, 300),
    icon: '/icon-192.png?v=2',
    badge: '/icon-192.png?v=2',
    tag: String(msg.tag || ''),
    renotify: Boolean(msg.tag),
    data: { url: typeof msg.url === 'string' && msg.url.startsWith('/') ? msg.url : '/' },
  }))
})

// Tap on the notification: open the right section of the admin (reuse the open app if there is one).
self.addEventListener('notificationclick', event => {
  event.notification.close()
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const win = wins.find(w => new URL(w.url).origin === self.location.origin)
    if (win) { await win.focus(); if (win.url !== target) await win.navigate(target).catch(() => {}); return }
    await self.clients.openWindow(target)
  })())
})
