import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

// Installable admin app (PWA): icons from admin-pwa/, a web manifest and a service worker
// whose content changes on every build, so each deploy is picked up by installed phones.
function adminPwa(): Plugin {
  return {
    name: 'admin-pwa',
    apply: 'build',
    generateBundle() {
      for (const file of readdirSync('admin-pwa')) this.emitFile({ type: 'asset', fileName: file, source: readFileSync(join('admin-pwa', file)) })
      const manifest = {
        name: 'Genius Administrateur',
        short_name: 'Genius Admin',
        description: 'Application de gestion de Genius Agency HT',
        // Resolves to https://genius-agency-admin.web.app/ : unique, and kept as is so phones that
        // already installed the admin keep the same app (a new id would create a second icon).
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        lang: 'fr',
        background_color: '#020818',
        theme_color: '#020818',
        icons: [
          { src: '/icon-192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-maskable-192.png?v=2', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: '/icon-maskable-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      }
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest, null, 2) })
      const version = new Date().toISOString()
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('src/admin/sw.js', 'utf8').replace('__BUILD_VERSION__', version) })
    },
  }
}

// Separate build for the admin site: admin.html -> dist-admin/, dev server on port 5174.
// The public site keeps the default config (index.html -> dist/, port 5173).
export default defineConfig({
  plugins: [adminPwa()],
  server: { port: 5174 },
  preview: { port: 5174 },
  build: {
    outDir: 'dist-admin',
    emptyOutDir: true,
    rollupOptions: { input: 'admin.html' },
  },
})
