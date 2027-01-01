import { readFileSync } from 'node:fs'
import type { Food } from '../src/lib/food.ts'

let cached: Food[] | undefined
// The full USDA catalogue used by tests. Node reads the JSON once; the browser
// build loads the same file in chunks through lib/catalog.ts.
export function catalog(): Food[] {
  if (!cached) {
    const common = JSON.parse(readFileSync(new URL('../src/data/common.json', import.meta.url), 'utf8')) as Food[]
    const raw = JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8')) as Food[]
    cached = [...common, ...raw]
  }
  return cached!
}
