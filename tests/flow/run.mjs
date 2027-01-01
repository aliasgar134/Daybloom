// Builds the app bundle into a temp directory, then runs every *.flow.mjs here.
// Usage: node tests/flow/run.mjs [name-filter]
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const out = process.env.DAYBLOOM_FLOW_OUT || path.join(process.env.TMPDIR || os.tmpdir(), 'daybloom-flow')
process.env.DAYBLOOM_FLOW_OUT = out
const filter = process.argv[2] ?? ''
execFileSync(path.join(root, 'node_modules/.bin/vite'), ['build', '--config', path.join(here, 'vite.config.mjs')], { cwd: root, stdio: 'inherit' })
const files = fs.readdirSync(here).filter((f) => f.endsWith('.flow.mjs') && f.includes(filter)).sort()
let failed = 0
for (const f of files) {
  console.log(`\n== ${f} (jsdom, not visual QA)`)
  const r = spawnSync(process.execPath, ['--experimental-strip-types', path.join(here, f)], { cwd: root, stdio: 'inherit', env: process.env, timeout: 240000 })
  if (r.status !== 0) failed++
}
console.log(`\n${files.length - failed}/${files.length} flow files passed`)
process.exit(failed ? 1 : 0)
