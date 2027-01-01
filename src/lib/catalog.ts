import { popular, type Food } from './food.ts'

// Both the meal picker and Bloom share one decoded copy. Keep the full
// catalogue out of the initial screen, especially on older WebViews.
let catalogue: Promise<Food[]> | undefined
// The bundle ships two files: the USDA catalogue and the small set of common
// foods and home dishes. The assistant needs both, otherwise "dal" and "rotis"
// do not resolve in the browser even though they resolve in the tests.
export function loadCatalogue() {
  if (!catalogue) {
    catalogue = import('../data/catalog.json?raw')
      .then((catalog) => {
        const base = JSON.parse(catalog.default) as Food[]
        const seen = new Set(base.map((f) => f.code))
        // Reuse the picker objects. The previous raw import omitted all
        // composite examples, so the chai alias failed in a real capture.
        return [...base, ...popular.filter((f) => !seen.has(f.code))]
      })
      .catch((error) => {
        catalogue = undefined
        throw error
      })
  }
  return catalogue
}
