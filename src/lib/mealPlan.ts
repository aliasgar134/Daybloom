// Meal planning, recipes and the grocery list. The shapes follow the parts of
// GymMane's nutrition model that are not about gym training: a reusable recipe
// whose portions come from a cooked yield, a planned meal per slot, a grocery
// list built from what is planned, and a water target. Every nutrient stays
// attached to the food record it came from, so an unknown value is never
// written as zero.
import type { Diet, Food, Meal, MealEntry, Nutrition } from './food.ts'
import { keys, logFood, meals, precision, scale, sumNutrition, validFood } from './food.ts'
import { dateOf, localDate } from './dates.ts'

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
/** Missing ingredients invalidate the estimate. An unavailable micronutrient
 * removes that field only. Scale before rounding, including cooked water loss. */
function recipeValues(recipe: Recipe, byCode: Map<string, Food>) {
  const inputs: Nutrition[] = []
  for (const part of recipe.parts) {
    const source = byCode.get(part.code)
    if (!source) return undefined
    inputs.push(scale(source.nut, part.grams))
  }
  const weight = cookedGrams(recipe)
  if (!inputs.length || !Number.isFinite(weight) || weight <= 0) return undefined
  const { totals, partial } = sumNutrition(inputs)
  const exact = scale(totals, 10000 / weight)
  for (const key of partial) delete exact[key]
  return { exact, partial }
}

/** Per 100 g preview used by the editor. The stored food uses full precision. */
export function recipeNutrients(recipe: Recipe, byCode: Map<string, Food>) {
  const preview = recipePreview(recipe, byCode)
  if (preview.missing) throw new Error('Check the ingredients and cooked weight before estimating nutrition.')
  return preview
}
export function recipePreview(recipe: Recipe, byCode: Map<string, Food>) {
  const result = recipeValues(recipe, byCode)
  if (!result) return { nut: undefined, partial: new Set(keys), missing: true } as const
  const { exact, partial } = result
  const nut: Nutrition = { kcal: precision(exact.kcal, 1) }
  for (const key of keys) if (key !== 'kcal' && exact[key] !== undefined) nut[key] = precision(exact[key], 2)
  return { nut, partial, missing: false } as const
}

/** A prepared recipe becomes a dated diary snapshot on first use. */
export function recipeAsFood(recipe: Recipe, byCode: Map<string, Food>): Food | undefined {
  if (!validRecipe(recipe)) return undefined
  const result = recipeValues(recipe, byCode)
  if (!result) return undefined
  const gram = precision(portionGrams(recipe), 4)
  const details = recipe.parts
    .map((p) => `${precision(p.grams, 3)} g ${byCode.get(p.code)?.name}`)
    .join(' · ')
  const item: Food = {
    code: 'recipe-' + recipe.id.slice(0, 73),
    name: recipe.name,
    group: -3,
    nut: result.exact,
    portions: [['1 portion', gram]],
    recipe:
      (details.length > 900 ? details.slice(0, 895) + '…' : details) +
      ` · ${precision(cookedGrams(recipe), 3)} g total · ${recipe.portions} portion${recipe.portions === 1 ? '' : 's'}`,
  }
  return validFood(item) ? item : undefined
}

/** Historical entries point at their original food version. Reuse a snapshot
 * only if the values still agree, even for a recipe with the same title. */
export function snapshotFor(diet: Diet, food: Food): Food {
  const byCode = new Map(diet.foods.map((item) => [item.code, item]))
  let candidate = food.code
  let revision = 1
  for (;;) {
    const stored = byCode.get(candidate)
    if (!stored) return candidate === food.code ? food : { ...food, code: candidate }
    if (
      stored.name === food.name &&
      stored.recipe === food.recipe &&
      stored.group === food.group &&
      stored.portions.length === food.portions.length &&
      stored.portions.every(
        ([label, weight], i) => food.portions[i][0] === label && food.portions[i][1] === weight,
      ) &&
      keys.every((k) => stored.nut[k] === food.nut[k])
    )
      return stored
    const suffix = '-v' + ++revision
    candidate = food.code.slice(0, 80 - suffix.length) + suffix
  }
}

export function logPlanned(
  diet: Diet,
  day: string,
  slot: PlanSlot,
  recipe: Recipe | undefined,
  byCode: Map<string, Food>,
  id: string,
) {
  const draft = planSlotEntry(slot, day, recipe, byCode)
  if (
    !draft ||
    !id.trim() ||
    id.length > 100 ||
    diet.entries.length >= 90000 ||
    diet.entries.some((e) => e.id === id)
  )
    return
  const source = slot.recipeId && recipe ? recipeAsFood(recipe, byCode) : byCode.get(draft.code)
  if (!source || !validFood(source)) return
  const food = snapshotFor(diet, source)
  if (diet.foods.length >= 15000 && !diet.foods.some((f) => f.code === food.code)) return
  const entry = { ...draft, id, code: food.code }
  return { diet: logFood(diet, food, entry), entry, food }
}

// ---------------------------------------------------------- grocery list ---
/** Every ingredient the plan needs between two dates, summed by food code. */
export function groceryList(
  plan: MealPlanDay[],
  recipes: Recipe[],
  byCode: Map<string, Food>,
): GroceryItem[] {
  const totals = new Map<string, GroceryItem>()
  for (const day of plan) {
    for (const slot of day.slots) {
      if (slot.recipeId) {
        const recipe = recipes.find((r) => r.id === slot.recipeId)
        if (!recipe) continue
        const portions = slot.portions ?? 1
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
  if (!dayOk(day) || !Number.isInteger(ml)) return plan
  const next = Math.max(0, Math.min(30000, waterFor(plan, day) + ml))
  return { ...plan, water: { ...plan.water, [day]: next } }
}

// ------------------------------------------------------------ validation ---
const dayOk = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && localDate(dateOf(s)) === s
const validAmount = (n: unknown, max: number) =>
  typeof n === 'number' && Number.isFinite(n) && n >= 0.001 && n <= max
export function validSlot(s: PlanSlot) {
  if (!s || !meals.includes(s.meal)) return false
  if (s.recipeId !== undefined)
    return (
      typeof s.recipeId === 'string' &&
      !!s.recipeId.trim() &&
      s.recipeId.length <= 100 &&
      s.code === undefined &&
      s.grams === undefined &&
      (s.portions === undefined || validAmount(s.portions, 10000))
    )
  return (
    typeof s.code === 'string' &&
    !!s.code.trim() &&
    s.code.length <= 80 &&
    validAmount(s.grams, 10000) &&
    s.portions === undefined
  )
}
export function validRecipe(r: unknown): r is Recipe {
  if (!r || typeof r !== 'object') return false
  const x = r as Recipe
  return (
    typeof x.id === 'string' &&
    x.id.length > 0 &&
    x.id.length <= 100 &&
    typeof x.name === 'string' &&
    x.name.trim().length > 0 &&
    x.name.length <= 120 &&
    Array.isArray(x.parts) &&
    x.parts.length >= 1 &&
    x.parts.length <= 40 &&
    x.parts.every(
      (p) =>
        p &&
        typeof p.code === 'string' &&
        !!p.code.trim() &&
        p.code.length <= 80 &&
        validAmount(p.grams, 5000),
    ) &&
    typeof x.rawGrams === 'number' &&
    x.rawGrams > 0 &&
    x.rawGrams <= 50000 &&
    (x.cookedGrams === undefined ||
      (typeof x.cookedGrams === 'number' && x.cookedGrams > 0 && x.cookedGrams <= 50000)) &&
    Number.isInteger(x.portions) &&
    x.portions >= 1 &&
    x.portions <= 40 &&
    dayOk(x.created)
  )
}
export function validMealPlan(p: unknown): p is MealPlan {
  if (!p || typeof p !== 'object') return false
  const x = p as MealPlan
  return (
    Array.isArray(x.recipes) &&
    x.recipes.length <= 500 &&
    x.recipes.every(validRecipe) &&
    new Set(x.recipes.map((r) => r.id)).size === x.recipes.length &&
    Array.isArray(x.plan) &&
    x.plan.length <= 400 &&
    x.plan.every(
      (d) => d && dayOk(d.day) && Array.isArray(d.slots) && d.slots.length <= 12 && d.slots.every(validSlot),
    ) &&
    Array.isArray(x.checked) &&
    x.checked.length <= 500 &&
    x.checked.every((c) => typeof c === 'string' && c.length <= 200) &&
    !!x.water &&
    typeof x.water === 'object' &&
    !Array.isArray(x.water) &&
    Object.keys(x.water).length <= 50000 &&
    Object.entries(x.water).every(
      ([d, ml]) => dayOk(d) && typeof ml === 'number' && Number.isInteger(ml) && ml >= 0 && ml <= 30000,
    )
  )
}

/** Log one planned slot as a diary entry so the plan and the diary agree. */
export function planSlotEntry(
  slot: PlanSlot,
  day: string,
  recipe: Recipe | undefined,
  byCode: Map<string, Food>,
): Omit<MealEntry, 'id'> | undefined {
  if (!validSlot(slot) || !dayOk(day)) return undefined
  if (slot.recipeId) {
    if (!recipe || recipe.id !== slot.recipeId) return undefined
    const food = recipeAsFood(recipe, byCode)
    if (!food) return undefined
    const grams = precision(portionGrams(recipe) * (slot.portions ?? 1), 4)
    if (!validAmount(grams, 10000)) return undefined
    return { day, meal: slot.meal, code: food.code, grams, portion: 0 }
  }
  if (!slot.code || !slot.grams || !byCode.has(slot.code)) return undefined
  return { day, meal: slot.meal, code: slot.code, grams: slot.grams }
}
