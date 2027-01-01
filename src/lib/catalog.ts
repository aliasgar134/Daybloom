import type { Food } from './food.ts'

// Both the meal picker and Bloom share one decoded copy. Keep the full
// catalogue out of the initial screen, especially on older WebViews.
let catalogue: Promise<Food[]> | undefined
// The bundle ships two files: the USDA catalogue and the small set of common
// foods and home dishes. The assistant needs both, otherwise "dal" and "rotis"
// do not resolve in the browser even though they resolve in the tests.
export function loadCatalogue() {
  if (!catalogue) {
    catalogue = Promise.all([import('../data/catalog.json?raw'), import('../data/common.json?raw')])
      .then(([catalog, common]) => {
        const base = JSON.parse(catalog.default) as Food[]
        const extra = JSON.parse(common.default) as Food[]
        const seen = new Set(base.map((f) => f.code))
        return [...base, ...extra.filter((f) => !seen.has(f.code))]
      })
      .catch((error) => {
        catalogue = undefined
        throw error
      })
  }
  return catalogue
}
