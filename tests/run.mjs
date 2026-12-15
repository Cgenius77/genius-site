// Test runner. Usage (from the project root):
//   node tests/run.mjs rules   -> security tests of the Firestore rules (real project, throwaway data, cleaned up)
//   node tests/run.mjs ui      -> pages × widths + forms on the production build (run `npm run build` first)
//   node tests/run.mjs all
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { preview } from 'vite'

const mode = process.argv[2] ?? 'all'
const run = (file, args = []) => new Promise(resolve => {
  console.log(`\n=== ${file}`)
  const child = spawn(process.execPath, [file, ...args], { stdio: ['ignore', 'pipe', 'inherit'] })
  let out = ''
  child.stdout.on('data', chunk => { out += chunk; process.stdout.write(chunk) })
  child.on('close', code => resolve({ file, ok: code === 0 && !/^FAIL/m.test(out) && !/LEFTOVER/.test(out) }))
})

const results = []
if (mode === 'rules' || mode === 'all') {
  for (const f of ['rules-v2', 'wallet', 'deposits', 'promotions', 'meru', 'withdrawals', 'images', 'progress', 'academy', 'content', 'exams', 'notify']) results.push(await run(`tests/security/${f}.mjs`))
  results.push(await run('tests/calculator/engine.mjs'))
  results.push(await run('tests/users/handler.mjs'))
  results.push(await run('tests/moncash/handler.mjs'))
  results.push(await run('tests/otp/handler.mjs'))
  results.push(await run('tests/bunny/handler.mjs'))
  results.push(await run('tests/academy/handler.mjs'))
  results.push(await run('tests/academy/exams.mjs'))
  results.push(await run('tests/academy/notify.mjs'))
}
if (mode === 'ui' || mode === 'all') {
  if (!existsSync('dist/index.html')) { console.error('dist/ absent : lancez « npm run build » avant les tests UI.'); process.exit(1) }
  const server = await preview({ preview: { port: 4198, strictPort: true, open: false }, logLevel: 'silent' })
  const base = 'http://localhost:4198'
  results.push(await run('tests/ui/forms.mjs', [base]))
  // A fresh browser per width: one very long headless session can freeze.
  for (const width of ['320', '375', '768', '1024', '1280', '1920']) results.push(await run('tests/ui/pages.mjs', [base, width]))
  await server.close()
}
console.log('\n=== Résumé')
for (const r of results) console.log(`${r.ok ? 'OK  ' : 'ÉCHEC'} ${r.file}`)
process.exit(results.every(r => r.ok) ? 0 : 1)
