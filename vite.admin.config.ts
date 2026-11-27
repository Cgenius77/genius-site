import { defineConfig } from 'vite'

// Separate build for the admin site: admin.html -> dist-admin/, dev server on port 5174.
// The public site keeps the default config (index.html -> dist/, port 5173).
export default defineConfig({
  server: { port: 5174 },
  preview: { port: 5174 },
  build: {
    outDir: 'dist-admin',
    emptyOutDir: true,
    rollupOptions: { input: 'admin.html' },
  },
})
