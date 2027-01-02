import { precision, type Diet, type Food } from './food.ts'
import { validFoodDay } from './foodChanges.ts'
import {
  groceryList,
  planSlotEntry,
  recipeAsFood,
  validMealPlan,
  validSlot,
  type MealPlan,
  type PlanSlot,
  type Recipe,
} from './mealPlan.ts'
import type { Data } from './model.ts'

export function menuFor(catalogue: readonly Food[], diet: Diet) {
  const menu = new Map(catalogue.map((f) => [f.code, f]))
  for (const food of diet.foods) menu.set(food.code, food)
  return menu
}
export function plannedOn(plan: MealPlan, day: string) {
  return plan.plan.flatMap((p, row) =>
    p.day === day ? p.slots.map((slot, index) => ({ slot, row, index })) : [],
  )
}
export function addToPlan(plan: MealPlan, day: string, slots: PlanSlot[]) {
  if (
    !validFoodDay(day) ||
    !slots.length ||
    slots.length + plannedOn(plan, day).length > 12 ||
    !slots.every(validSlot)
  )
    return
  const index = plan.plan.findIndex((p) => p.day === day)
  if (index < 0 && plan.plan.length >= 400) return
  const list = [...plan.plan]
  const copies = slots.map((s) => ({ ...s }))
  if (index < 0) list.push({ day, slots: copies })
  else list[index] = { ...list[index], slots: [...list[index].slots, ...copies] }
  return { ...plan, plan: list }
}
export function reviseSlot(
  plan: MealPlan,
  row: number,
  index: number,
  expected: PlanSlot,
  replacement?: PlanSlot,
) {
  const original = plan.plan[row]
  if (!original || original.slots[index] !== expected || (replacement && !validSlot(replacement))) return
  const list = [...plan.plan]
  const slots = [...original.slots]
  if (replacement) slots[index] = replacement
  else slots.splice(index, 1)
  if (!slots.length) list.splice(row, 1)
  else list[row] = { ...original, slots }
  return { ...plan, plan: list }
}
export function describeSlot(plan: MealPlan, day: string, slot: PlanSlot, menu: Map<string, Food>) {
  const recipe = slot.recipeId ? plan.recipes.find((r) => r.id === slot.recipeId) : undefined
  const entry = planSlotEntry(slot, day, recipe, menu)
  if (!entry) return
  const food = recipe ? recipeAsFood(recipe, menu) : menu.get(entry.code)
  if (!food) return
  const ingredients = recipe ? recipe.parts.flatMap((item) => menu.get(item.code) ?? []) : [food]
  return { entry, recipe, food, ingredients }
}
export function recipeInUse(plan: MealPlan, id: string) {
  return plan.plan.some((p) => p.slots.some((s) => s.recipeId === id))
}
export function putRecipe(plan: MealPlan, recipe: Recipe, menu: Map<string, Food>, previous?: Recipe) {
  const old = plan.recipes.find((r) => r.id === recipe.id)
  if (
    old !== previous ||
    (previous && previous.id !== recipe.id) ||
    (!previous && plan.recipes.length >= 500)
  )
    return
  const sum = recipe.parts.reduce((n, p) => n + p.grams, 0)
  if (Math.abs(sum - recipe.rawGrams) > 0.0001 || !recipeAsFood(recipe, menu)) return
  // An edit must not invalidate an already scheduled amount.
  for (const p of plan.plan)
    for (const slot of p.slots) {
      if (slot.recipeId === recipe.id && !planSlotEntry(slot, p.day, recipe, menu)) return
    }
  return {
    ...plan,
    recipes: old ? plan.recipes.map((r) => (r === old ? recipe : r)) : [...plan.recipes, recipe],
  }
}
export function shopping(plan: MealPlan, days: readonly string[], menu: Map<string, Food>) {
  const include = new Set(days)
  const rows = plan.plan.filter((p) => include.has(p.day))
  const missing: { day: string; meal: PlanSlot['meal'] }[] = []
  const usable = rows.map((p) => ({
    ...p,
    slots: p.slots.filter((s) => {
      if (describeSlot(plan, p.day, s, menu)) return true
      missing.push({ day: p.day, meal: s.meal })
      return false
    }),
  }))
  return { items: groceryList(usable, plan.recipes, menu), plan, missing }
}
export function stillNeed(required: number, alreadyHave: number) {
  return precision(Math.max(0, required - alreadyHave), 10)
}
export function shoppingWeight(grams: number) {
  if (grams > 0 && grams < 0.001) return '<0.001 g'
  const n = precision(grams, grams >= 10 ? 1 : 3)
  return (Math.abs(grams - n) > 0.0000001 ? '≈ ' : '') + n + ' g'
}
// Replace only the relevant fields. If another operation changed those
// fields in the meantime, don't clobber its work or transfer any water.
export function planWrite(before: MealPlan, next?: MealPlan) {
  if (!next || !validMealPlan(next) || before.water !== next.water) return
  const targets = (['plan', 'recipes', 'checked'] as const).filter((k) => before[k] !== next[k])
  if (!targets.length) return
  function write(d: Data, from: MealPlan, to: MealPlan) {
    const current = d.life?.mealPlan
    if (!current || !d.life || targets.some((key) => current[key] !== from[key])) return d
    const mealPlan = {
      ...current,
      ...(targets.includes('plan') ? { plan: to.plan } : {}),
      ...(targets.includes('recipes') ? { recipes: to.recipes } : {}),
      ...(targets.includes('checked') ? { checked: to.checked } : {}),
    }
    return { ...d, life: { ...d.life, mealPlan } }
  }
  return { apply: (d: Data) => write(d, before, next), undo: (d: Data) => write(d, next, before) }
}
