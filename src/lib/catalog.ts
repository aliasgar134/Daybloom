import type { Food } from './food.ts'

// Both the meal picker and Bloom share one decoded copy. Keep the full
// catalogue out of the initial screen, especially on older WebViews.
let catalogue: Promise<Food[]> | undefined
export function loadCatalogue() {
  if (!catalogue) {
    catalogue = import('../data/catalog.json?raw')
      .then((module) => JSON.parse(module.default) as Food[])
      .catch((error) => {
        catalogue = undefined
        throw error
      })
  }
  return catalogue
}
