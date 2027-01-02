import { precision, type Diet, type Food, type Meal } from './food.ts'
import { validFoodDay, putMeal } from './foodChanges.ts'
import { cookedGrams, recipeAsFood, snapshotFor, type Recipe } from './mealPlan.ts'

// Memory-only workbench, owned by the Food route. These values have no
// journal serializer, localStorage keys, analytics or reminder side effects.
export type Pantry = ReadonlyMap<string, number>
export type Prepared = {
  id: string
  day: string
  food: Food
  ingredients: Food[]
  weight: number
  uses: { id: string; code: string }[]
}
export type Supply = {
  id: string
  name: string
  unit: string
  label: string
  initial: number
  uses: { id: string; day: string; time?: string; amount: number }[]
}
export type Kitchen = { pantry: Pantry; batches: Prepared[]; supplies: Supply[] }
export function freshKitchen(): Kitchen {
  return { pantry: new Map(), batches: [], supplies: [] }
}
export function validQuantity(n: number, max = 50000) {
  return Number.isFinite(n) && n >= 0.001 && n <= max && precision(n, 3) === n
}
export function setStock(pantry: Pantry, code: string, grams: number) {
  if (!code.trim() || code.length > 80 || (!validQuantity(grams) && grams !== 0)) return
  if (!pantry.has(code) && pantry.size >= 500 && grams > 0) return
  const next = new Map(pantry)
  if (!grams) next.delete(code)
  else next.set(code, grams)
  return next
}
export function prepareBatch(
  recipe: Recipe,
  menu: Map<string, Food>,
  day: string,
  today: string,
  weight: number,
  id: string,
): Prepared | undefined {
  const food = recipeAsFood(recipe, menu)
  if (!food || !validFoodDay(day) || day > today || !validQuantity(weight, cookedGrams(recipe)) || !id.trim())
    return
  return { id, day, weight, food, ingredients: recipe.parts.flatMap((p) => menu.get(p.code) ?? []), uses: [] }
}
// Recompute from the live diary so editing, removing or undoing a serving
// cannot leave a second stale weight in inventory.
export function remaining(batch: Prepared, diet: Diet) {
  const ids = new Map(batch.uses.map((x) => [x.id, x.code]))
  const used = diet.entries.reduce((n, e) => n + (ids.get(e.id) === e.code ? e.grams : 0), 0)
  return precision(batch.weight - used, 4)
}
export function takeBatch(
  batch: Prepared,
  diet: Diet,
  day: string,
  today: string,
  meal: Meal,
  grams: number,
  id: string,
) {
  if (
    day < batch.day ||
    !validQuantity(grams, 10000) ||
    grams > remaining(batch, diet) ||
    batch.uses.length >= 1000 ||
    batch.uses.some((u) => u.id === id)
  )
    return
  const food = snapshotFor(diet, batch.food)
  const entry = { id, day, meal, grams, code: food.code }
  const next = putMeal(diet, food, entry, today)
  if (next === diet) return
  return { diet: next, entry, food, batch: { ...batch, uses: [...batch.uses, { id, code: food.code }] } }
}
export function newSupply(
  id: string,
  name: string,
  unit: string,
  label: string,
  initial: number,
): Supply | undefined {
  if (
    !id.trim() ||
    !name.trim() ||
    name.length > 80 ||
    !unit.trim() ||
    unit.length > 24 ||
    label.length > 140 ||
    (!validQuantity(initial) && initial !== 0)
  )
    return
  return { id, name: name.trim(), label: label.trim(), unit: unit.trim(), initial, uses: [] }
}
export function available(s: Supply) {
  return precision(s.initial - s.uses.reduce((n, r) => n + r.amount, 0), 3)
}
export function useSupply(
  s: Supply,
  id: string,
  day: string,
  today: string,
  amount: number,
  time?: string,
): Supply | undefined {
  if (
    !validFoodDay(day) ||
    day > today ||
    !validQuantity(amount) ||
    amount > available(s) ||
    !id.trim() ||
    s.uses.some((r) => r.id === id) ||
    s.uses.length >= 120 ||
    (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
  )
    return
  return { ...s, uses: [...s.uses, { id, day, amount, ...(time ? { time } : {}) }] }
}
export function reverseSupply(s: Supply, id: string): Supply {
  return { ...s, uses: s.uses.filter((r) => r.id !== id) }
}
