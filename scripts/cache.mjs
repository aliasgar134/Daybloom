import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const files = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== 'sw.js')
  .map((f) => f.parentPath.slice(4) + '/' + f.name)
  .sort()
const hash = createHash('sha256')
files.forEach((f) => hash.update(readFileSync('dist' + f)))
const template = readFileSync('scripts/offline-worker.js', 'utf8')
hash.update(template)
writeFileSync(
  'dist/sw.js',
  template
    .replace('__FILES__', JSON.stringify(files))
    .replace('__VERSION__', hash.digest('hex').slice(0, 12)),
)
