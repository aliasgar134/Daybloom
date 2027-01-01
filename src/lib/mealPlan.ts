// Meal planning, recipes and the grocery list. The shapes follow the parts of
// GymMane's nutrition model that are not about gym training: a reusable recipe
// whose portions come from a cooked yield, a planned meal per slot, a grocery
// list built from what is planned, and a water target. Every nutrient stays
// attached to the food record it came from, so an unknown value is never
// written as zero.
import type { Food, Meal, MealEntry, Nutrition } from './food.ts'
import { meals, precision, scale, sumNutrition } from './food.ts'

export type RecipePart = { code: string; grams: number }
export type Recipe = {
  id: string
  name: string
  parts: RecipePart[]
  // What the parts add up to before cooking, in grams.
  rawGrams: number
  // What the dish weighs once cooked. Missing means "same as raw".
  cookedGrams?: number
  // How many portions that cooked weight makes.
  portions: number
  created: string
}
export type PlanSlot = { meal: Meal; recipeId?: string; code?: string; grams?: number; portions?: number }
export type MealPlanDay = { day: string; slots: PlanSlot[] }
export type GroceryItem = { code: string; name: string; grams: number; unit: string; from: string[] }
export type WaterLog = { ml: number; at?: string }
export type MealPlan = {
  recipes: Recipe[]
  plan: MealPlanDay[]
  checked: string[]
  water: Record<string, number>
}

export function freshMealPlan(): MealPlan {
  return { recipes: [], plan: [], checked: [], water: {} }
}

// ------------------------------------------------------------- recipes ---
/** Cooked weight per gram of raw, e.g. 0.4 for a dal that halves as it cooks. */
export function cookedYield(recipe: Recipe) {
  if (!recipe.cookedGrams || recipe.rawGrams <= 0) return 1
  return recipe.cookedGrams / recipe.rawGrams
}
export function cookedGrams(recipe: Recipe) {
  return recipe.cookedGrams && recipe.cookedGrams > 0 ? recipe.cookedGrams : recipe.rawGrams
}
/** Grams of one portion of the cooked dish. */
export function portionGrams(recipe: Recipe) {
  return cookedGrams(recipe) / Math.max(1, recipe.portions)
}
/** The recipe's own nutrients per 100 g of the cooked dish. Unknown stays unknown. */
export function recipeNutrients(recipe: Recipe, byCode: Map<string, Food>): { nut: Nutrition; partial: Set<string> } {
  const parts = recipe.parts
    .map((p) => {
      const food = byCode.get(p.code)
      return food ? scale(food.nut, p.grams) : undefined
    })
    .filter((n): n is Nutrition => !!n)
  const { totals, partial } = sumNutrition(parts)
  const weight = cookedGrams(recipe)
  const out: Nutrition = { kcal: 0 }
  for (const [key, value] of Object.entries(totals)) {
    if (key === 'kcal') continue
    out[key as keyof Nutrition] = precision(((value as number) * 100) / weight, 2)
  }
  out.kcal = precision((totals.kcal * 100) / weight, 1)
  for (const key of partial) delete out[key as keyof Nutrition]
  return { nut: out, partial }
}
/** One portion of the recipe as a food record that can be logged or planned. */
export function recipeAsFood(recipe: Recipe, byCode: Map<string, Food>): Food | undefined {
  if (!recipe.parts.length || recipe.rawGrams <= 0) return undefined
  const { nut } = recipeNutrients(recipe, byCode)
  const gram = precision(portionGrams(recipe), 2)
  const details = recipe.parts
    .map((p) => `${precision(p.grams, 1)} g ${byCode.get(p.code)?.name ?? p.code}`)
    .join(' · ')
    .slice(0, 900)
  return {
    code: 'recipe-' + recipe.id,
    name: recipe.name.slice(0, 85),
    group: -3,
    nut,
    portions: [['1 portion', gram]],
    recipe: details + ` · makes ${recipe.portions} portion${recipe.portions === 1 ? '' : 's'} of ${precision(cookedGrams(recipe), 0)} g`,
  }
}

// ---------------------------------------------------------- grocery list ---
/** Every ingredient the plan needs between two dates, summed by food code. */
export function groceryList(plan: MealPlanDay[], recipes: Recipe[], byCode: Map<string, Food>): GroceryItem[] {
  const totals = new Map<string, GroceryItem>()
  for (const day of plan) {
    for (const slot of day.slots) {
      if (slot.recipeId) {
        const recipe = recipes.find((r) => r.id === slot.recipeId)
        if (!recipe) continue
        const portions = Math.max(1, slot.portions ?? 1)
        for (const part of recipe.parts) {
          const food = byCode.get(part.code)
          const key = part.code
          const prev = totals.get(key)
          const add = (part.grams * portions) / Math.max(1, recipe.portions)
          totals.set(key, {
            code: key,
            name: food?.name ?? prev?.name ?? key,
            grams: (prev?.grams ?? 0) + add,
            unit: 'g',
            from: [...new Set([...(prev?.from ?? []), slot.recipeId ? 'recipe' : 'plan'])],
          })
        }
      } else if (slot.code && slot.grams) {
        const food = byCode.get(slot.code)
        const prev = totals.get(slot.code)
        totals.set(slot.code, {
          code: slot.code,
          name: food?.name ?? prev?.name ?? slot.code,
          grams: (prev?.grams ?? 0) + slot.grams,
          unit: 'g',
          from: [...new Set([...(prev?.from ?? []), 'plan'])],
        })
      }
    }
  }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name))
}

// -------------------------------------------------------------- water ---
export function waterFor(plan: MealPlan, day: string) {
  return plan.water[day] ?? 0
}
export function addWater(plan: MealPlan, day: string, ml: number): MealPlan {
  const next = Math.max(0, Math.min(30000, waterFor(plan, day) + ml))
  return { ...plan, water: { ...plan.water, [day]: next } }
}

// ------------------------------------------------------------ validation ---
const dayOk = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s)
export function validRecipe(r: unknown): r is Recipe {
  if (!r || typeof r !== 'object') return false
  const x = r as Recipe
  return (
    typeof x.id === 'string' && x.id.length > 0 && x.id.length <= 100 &&
    typeof x.name === 'string' && x.name.trim().length > 0 && x.name.length <= 120 &&
    Array.isArray(x.parts) && x.parts.length >= 1 && x.parts.length <= 40 &&
    x.parts.every(
      (p) => p && typeof p.code === 'string' && p.code.length <= 80 && typeof p.grams === 'number' && p.grams > 0 && p.grams <= 5000,
    ) &&
    typeof x.rawGrams === 'number' && x.rawGrams > 0 && x.rawGrams <= 50000 &&
    (x.cookedGrams === undefined || (typeof x.cookedGrams === 'number' && x.cookedGrams > 0 && x.cookedGrams <= 50000)) &&
    Number.isInteger(x.portions) && x.portions >= 1 && x.portions <= 40 &&
    dayOk(x.created)
  )
}
export function validMealPlan(p: unknown): p is MealPlan {
  if (!p || typeof p !== 'object') return false
  const x = p as MealPlan
  return (
    Array.isArray(x.recipes) && x.recipes.length <= 500 && x.recipes.every(validRecipe) &&
    new Set(x.recipes.map((r) => r.id)).size === x.recipes.length &&
    Array.isArray(x.plan) && x.plan.length <= 400 &&
    x.plan.every(
      (d) =>
        d && dayOk(d.day) && Array.isArray(d.slots) && d.slots.length <= 12 &&
        d.slots.every(
          (s) => s && meals.includes(s.meal) && (s.recipeId !== undefined || s.code !== undefined),
        ),
    ) &&
    Array.isArray(x.checked) && x.checked.length <= 500 && x.checked.every((c) => typeof c === 'string' && c.length <= 200) &&
    !!x.water && typeof x.water === 'object' &&
    Object.entries(x.water).every(([d, ml]) => dayOk(d) && typeof ml === 'number' && ml >= 0 && ml <= 30000)
  )
}

/** Log one planned slot as a diary entry so the plan and the diary agree. */
export function planSlotEntry(slot: PlanSlot, day: string, recipe: Recipe | undefined, byCode: Map<string, Food>): Omit<MealEntry, 'id'> | undefined {
  if (slot.recipeId) {
    if (!recipe) return undefined
    const food = recipeAsFood(recipe, byCode)
    if (!food) return undefined
    const portions = Math.max(1, slot.portions ?? 1)
    return { day, meal: slot.meal, code: food.code, grams: precision(food.portions[0][1] * portions, 2), portion: 0 }
  }
  if (!slot.code || !slot.grams) return undefined
  return { day, meal: slot.meal, code: slot.code, grams: slot.grams }
}
