// Indian dish knowledge, natural portion units and water goals.
// Every nutrient number comes from the USDA FoodData Central (CC0) rows
// already shipped in src/data; nothing here invents a nutrient value.
import { dateOf, offset } from './dates.ts'
import { dishes, type Food, type Meal } from './food.ts'

// Cups / count / grams for common portions. `portion` indexes the real USDA
// portion table when available, otherwise grams are used directly.
export const units: { id: string; label: string; match: string[] }[] = [
  { id: 'cup', label: 'cup', match: ['cup', 'cups', 'katori', 'bowl'] },
  { id: 'piece', label: 'piece', match: ['piece', 'pieces', 'pcs', 'roti', 'rotis', 'slice', 'slices', 'egg', 'eggs', 'idli', 'dosa'] },
  { id: 'glass', label: 'glass', match: ['glass', 'glasses'] },
  { id: 'tbsp', label: 'tbsp', match: ['tbsp', 'spoon', 'spoons'] },
  { id: 'g', label: 'g', match: ['g', 'gm', 'grams', 'gram'] },
  { id: 'ml', label: 'ml', match: ['ml', 'millilitre', 'milliliter'] },
  { id: 'oz', label: 'oz', match: ['oz', 'ounce', 'ounces'] },
]
// Fixed, well-known edible weights for Indian pieces. These are portion
// weights (not nutrient values) and each is labelled in the UI.
export const indianPieces: { food: string; label: string; grams: number; match: string[] }[] = [
  { food: '171844', label: '1 roti', grams: 68, match: ['roti', 'rotis', 'chapati', 'chapatti', 'phulka', 'chapatis'] },
  { food: '168878', label: '1 katori rice', grams: 150, match: ['katori rice', 'katori chawal'] },
  { food: '172421', label: '1 katori dal', grams: 160, match: ['katori dal', 'katori daal'] },
  { food: '169655', label: '1 tsp sugar', grams: 4, match: ['sugar', 'cheeni'] },
]
// A katori (small bowl) is treated as the first listed cup portion of the
// food unless a food-specific piece weight exists above.
const katoriWords = ['katori', 'bowl']

// Everyday Indian names mapped to the USDA FoodData Central rows shipped in
// the app. Portions stay in grams; no nutrient value is invented here.
export const indianAliases: { match: string[]; code: string }[] = [
  { match: ['dal', 'daal', 'dhal'], code: '172421' },
  { match: ['dal tadka', 'tadka dal'], code: '172421' },
  { match: ['chawal', 'rice'], code: '168878' },
  { match: ['roti', 'chapati', 'chapatti', 'phulka', 'rotis'], code: '171844' },
  { match: ['paratha', 'parantha', 'parotta'], code: '174076' },
  { match: ['curd', 'dahi', 'yoghurt', 'yogurt'], code: '171284' },
  { match: ['chai', 'tea'], code: '173227' },
  { match: ['doodh', 'milk'], code: '171265' },
  { match: ['chana', 'chole', 'chickpea'], code: '173757' },
  { match: ['rajma', 'kidney beans'], code: '175194' },
  { match: ['moong dal', 'moong'], code: '174257' },
  { match: ['aloo', 'potato'], code: '170438' },
  { match: ['matar', 'peas'], code: '170420' },
  // paneer has no USDA match in the bundled catalogue; it is left unmatched so the
  // user is asked for an amount rather than logging cucumber.
  { match: ['kela', 'banana'], code: '173944' },
  { match: ['anda', 'egg', 'eggs', 'boiled egg'], code: '173424' },
  { match: ['ghee'], code: '171314' },
  { match: ['kheera', 'cucumber'], code: '168409' },
  { match: ['badam', 'almond', 'almonds'], code: '170567' },
  { match: ['akhrot', 'walnut', 'walnuts'], code: '170187' },
  { match: ['sugar', 'cheeni'], code: '169655' },
]
export function resolveAlias(text: string, catalogue: Food[]) {
  const q = norm(text)
  const hit = indianAliases.find((a) => a.match.includes(q))
  if (!hit) return undefined
  return catalogue.find((f) => f.code === hit.code)
}
export type NaturalPortion = { unit: string; grams: number; portion?: number }

function norm(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
}
export function gramMultiplier(unit: string, food?: Food): number {
  const u = norm(unit)
  if (!u) return 1
  if (['g', 'gm', 'gram', 'grams'].includes(u)) return 1
  if (u === 'ml' || u === 'millilitre') return 1
  if (u === 'oz' || u === 'ounce' || u === 'ounces') return 28.35
  const unitEntry = units.find((entry) => entry.match.includes(u))
  if (unitEntry && food) {
    const idx = food.portions.findIndex((p) => p[0].toLowerCase().includes(unitEntry.id))
    if (idx >= 0) return food.portions[idx][1]
  }
  const piece = indianPieces.find((p) => p.match.includes(u) && p.food === food?.code)
  if (piece) return piece.grams
  return 0
}
export function naturalPortion(food: Food, unit: string): NaturalPortion | undefined {
  const u = norm(unit)
  const idx = food.portions.findIndex((p) => p[0].toLowerCase().includes(u))
  if (idx >= 0) return { unit: food.portions[idx][0], grams: food.portions[idx][1], portion: idx }
  const piece = indianPieces.find((p) => p.food === food.code && p.match.includes(u))
  if (piece) return { unit: piece.label, grams: piece.grams }
  if (u === 'g' || u === 'gm' || u === 'grams') return { unit: 'g', grams: 1 }
  return undefined
}
export type ParsedFoodItem = {
  text: string
  foodId?: string
  foodName?: string
  quantity: number
  unit: string
  grams: number
  matched: boolean
  // True when the sentence named a dish without an amount; options holds the
  // real portions to choose from.
  ambiguous?: boolean
  options?: NaturalPortion[]
}
// Words that name a dish or a category rather than one measured food. A bare
// "dal" has no single portion a person means: this is a bowl, a katori or a cup
// depending on the kitchen. The amount has to be picked before anything is
// logged, and every option offered comes from the food's own USDA portions.
export const ambiguousWords: Record<string, { label: string; unitAliases: string[] }> = {
  dal: { label: 'dal', unitAliases: ['katori', 'bowl', 'cup', 'glass'] },
  daal: { label: 'dal', unitAliases: ['katori', 'bowl', 'cup', 'glass'] },
  dhal: { label: 'dal', unitAliases: ['katori', 'bowl', 'cup', 'glass'] },
  sabzi: { label: 'sabzi', unitAliases: ['katori', 'bowl', 'cup'] },
  sabji: { label: 'sabzi', unitAliases: ['katori', 'bowl', 'cup'] },
  curry: { label: 'curry', unitAliases: ['katori', 'bowl', 'cup'] },
  gravy: { label: 'gravy', unitAliases: ['katori', 'bowl', 'cup'] },
  chawal: { label: 'rice', unitAliases: ['katori', 'bowl', 'cup', 'plate'] },
  rice: { label: 'rice', unitAliases: ['katori', 'bowl', 'cup', 'plate'] },
  roti: { label: 'roti', unitAliases: ['piece'] },
  rotis: { label: 'roti', unitAliases: ['piece'] },
}

// Grams for the amounts a person actually uses for a home dish. These are
// labeled starting points, not measurements, and the review screen shows the
// grams for each one before anything is saved.
export const homePieces: { unit: string; label: string; grams: number; match: string[] }[] = [
  { unit: 'katori', label: '1 katori', grams: 160, match: ['katori', 'katoris'] },
  { unit: 'bowl', label: '1 bowl', grams: 200, match: ['bowl', 'bowls'] },
  { unit: 'cup', label: '1 cup', grams: 198, match: ['cup', 'cups'] },
  { unit: 'plate', label: '1 plate', grams: 300, match: ['plate', 'plates'] },
  { unit: 'piece', label: '1 piece', grams: 68, match: ['piece', 'pieces', 'roti', 'rotis'] },
]

// Turn "2 rotis and dal" into items. The returned grams are deterministic:
// a known portion uses the USDA weight, a home dish with no stated amount comes
// back unmatched with options to choose from, and nothing is guessed.
export function parseFoodItems(phrase: string, catalogue: Food[]): ParsedFoodItem[] {
  const parts = phrase
    .split(/\s*(?:,| and | plus | with | \+|&)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean)
  const items: ParsedFoodItem[] = []
  for (const part of parts) {
    const m = part.match(/^(\d+(?:\.\d+)?)\s*([a-zA-Z]+)?\s*(.*)$/)
    const quantity = m ? Number(m[1]) : 1
    const maybeUnit = m?.[2]?.toLowerCase() ?? ''
    // Letters right after the number are only a unit when they are a unit we
    // know; otherwise they belong to the food name.
    const isUnit = units.some((u) => u.match.includes(maybeUnit)) || katoriWords.includes(maybeUnit)
    const unit = isUnit ? (units.some((u) => u.match.includes(maybeUnit)) ? maybeUnit : '') : ''
    const text = isUnit
      ? (m?.[3] ?? '').trim()
      : (m ? [m[2], m[3]].filter(Boolean).join(' ') : part).trim()
    const query = norm(text || part)
    const piece = indianPieces.find((p) => p.match.some((x) => query === x || query.startsWith(x + ' ') || query.endsWith(' ' + x)))
    const food =
      resolveAlias(text, catalogue) ||
      (piece ? catalogue.find((f) => f.code === piece.food) : undefined) ||
      catalogue.find((f) => norm(f.name) === query) ||
      catalogue.find((f) => norm(f.name).split(/[ ,]+/).includes(query)) ||
      catalogue.find((f) => norm(f.name).startsWith(query + ' ')) ||
      catalogue.find((f) => norm(f.name).split(' ').some((w) => w === query))
    if (!food) {
      items.push({ text: part, quantity, unit: unit || 'g', grams: 0, matched: false })
      continue
    }
    // A dish word with no amount in the sentence is ambiguous. Offer every
    // real portion the food has and let the user pick one.
    const bareWord = query.split(' ').find((w) => ambiguousWords[w])
    const hasUnit = Boolean(unit) || katoriWords.some((k) => norm(part).includes(k))
    const isBareDish = Boolean(bareWord) && !hasUnit && !m
    if (isBareDish) {
      const options = portionOptions(food)
      items.push({
        text: part,
        foodId: food.code,
        foodName: food.name,
        quantity: 1,
        unit: ambiguousWords[bareWord!].label,
        grams: 0,
        matched: false,
        ambiguous: true,
        options,
      })
      continue
    }
    let grams = 0
    const portion = naturalPortion(food, unit)
    if (portion && portion.grams > 0) grams = portion.grams * quantity
    else if (piece && !unit) grams = piece.grams * quantity
    else if (katoriWords.some((k) => norm(part).includes(k)) && food.portions.length) grams = food.portions[0][1] * quantity
    else if (!unit && food.portions.length) grams = food.portions[0][1] * quantity
    items.push({
      text: part,
      foodId: food.code,
      foodName: food.name,
      quantity,
      unit: unit || (piece ? (indianPieces.find((p) => p.food === food.code)?.label.replace(/^1\s+/, '') ?? 'piece') : 'g'),
      grams,
      matched: grams > 0,
    })
  }
  return items
}

// Portion choices for one food, taken from its own USDA portions plus the
// common home measures. Grams are shown with each option so the choice is a
// real number from the food library, not a hidden default.
export function portionOptions(food: Food): NaturalPortion[] {
  const list: NaturalPortion[] = []
  // The food's own USDA portions come first: these are published weights.
  for (const [label, grams] of food.portions) {
    if (!Number.isFinite(grams) || grams <= 0) continue
    list.push({ unit: label, grams, portion: 1 })
  }
  // Home measures that apply to this dish. These are labeled as estimates in
  // the review screen because a katori or a bowl varies by kitchen.
  for (const piece of indianPieces) {
    if (piece.food !== food.code || !Number.isFinite(piece.grams) || piece.grams <= 0) continue
    const unit = piece.label.replace(/^1\s+/, '')
    if (list.some((p) => p.unit.toLowerCase() === unit.toLowerCase())) continue
    list.push({ unit, grams: piece.grams, portion: 1 })
  }
  if (!list.length) list.push({ unit: '100 g', grams: 100 })
  return list.slice(0, 6)
}

// Water goal from body weight (ml/kg) is a common general guideline. It is
// shown with its source and always editable; no medical claim is made.
export const waterGuideline = { mlPerKg: 35, source: 'General adult hydration guideline (35 ml per kg), not medical advice' }
export function waterGoalFor(weightKg?: number) {
  if (!weightKg || weightKg < 30 || weightKg > 250) return undefined
  return Math.round((weightKg * waterGuideline.mlPerKg) / 50) * 50
}

// A simple weekly meal plan skeleton: it only suggests foods and a portion,
// never fills in a log and never claims a diet is medically right.
export type PlanMeal = { meal: Meal; dish: string; reason: string }
export function suggestMeals(proteinTarget?: number) {
  const pool: PlanMeal[] = [
    { meal: 'Breakfast', dish: 'Banana oats with milk', reason: 'Slow carbs and some protein to start the day' },
    { meal: 'Breakfast', dish: 'Egg and toast', reason: 'A simple protein with whole-grain toast' },
    { meal: 'Lunch', dish: 'Dal chawal', reason: 'Lentils, rice and vegetables in one bowl' },
    { meal: 'Lunch', dish: 'Rajma chawal', reason: 'Beans bring fibre and plant protein' },
    { meal: 'Dinner', dish: 'Moong dal khichdi', reason: 'Easy to digest and quick to cook' },
    { meal: 'Dinner', dish: 'Aloo matar', reason: 'Vegetables with a little protein from peas' },
    { meal: 'Snack', dish: 'Chana salad', reason: 'Fibre and protein between meals' },
    { meal: 'Snack', dish: 'Sweet lassi', reason: 'A cooling drink with some protein' },
  ]
  return { meals: pool, proteinTarget }
}
export function dishByName(name: string) {
  return dishes.find((d) => norm(d.name) === norm(name)) || dishes.find((d) => norm(d.name).includes(norm(name)))
}
export function planWeek(start: string) {
  const ideas = ['Dal chawal', 'Rajma chawal', 'Moong dal khichdi', 'Aloo matar', 'Curd rice', 'Millet and vegetable upma', 'Egg roti roll']
  const days = Array.from({ length: 7 }, (_, i) => ({
    day: offset(start, i),
    title: ['Balanced plate', 'Colour on the plate', 'Warm and simple', 'Protein and greens', 'Light dinner', 'Slow morning', 'Cook once'][i],
    foods: [dishes.find((d) => d.name === ideas[i])?.name || ideas[i]],
  }))
  return days
}
export function weekStart(day: string) {
  return offset(day, -((dateOf(day).getDay() + 6) % 7))
}
