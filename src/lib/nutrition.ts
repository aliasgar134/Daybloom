// Indian dish knowledge, natural portion units and water goals.
// Every nutrient number comes from the USDA FoodData Central (CC0) rows
// already shipped in src/data; nothing here invents a nutrient value.
import { dateOf, offset } from './dates.ts'
import { dishes, precision, type Food, type Meal } from './food.ts'

// Resolve a stated unit against this food's own labelled serving. For example
// 0.5 cup is 52 g for FDC 168409. A cup is 104 g, never a default 100 g.
export const units = [
  { id: 'cup', match: ['cup', 'cups', 'katori', 'katoris', 'bowl', 'bowls'] },
  { id: 'piece', match: ['piece', 'pieces', 'pc', 'pcs'] },
  { id: 'slice', match: ['slice', 'slices'] },
  { id: 'glass', match: ['glass', 'glasses'] },
  { id: 'tbsp', match: ['tbsp', 'tablespoon', 'tablespoons'] },
  { id: 'tsp', match: ['tsp', 'teaspoon', 'teaspoons'] },
  { id: 'g', match: ['g', 'gm', 'gms', 'gram', 'grams'] },
  { id: 'kg', match: ['kg', 'kgs', 'kilogram', 'kilograms'] },
  { id: 'ml', match: ['ml', 'millilitre', 'millilitres', 'milliliter', 'milliliters'] },
  { id: 'oz', match: ['oz', 'ounce', 'ounces'] },
].map((unit) => ({ ...unit, label: unit.id }))

// Everyday Indian names mapped to the USDA FoodData Central rows shipped in
// the app. Portions stay in grams; no nutrient value is invented here.
export const indianAliases: { match: string[]; code: string }[] = [
  { match: ['dal', 'daal', 'dhal'], code: '172421' },
  { match: ['dal tadka', 'tadka dal'], code: 'tadka' },
  { match: ['chawal', 'rice'], code: '168878' },
  { match: ['roti', 'chapati', 'chapatti', 'phulka', 'rotis'], code: '171844' },
  { match: ['paratha', 'parantha', 'parotta'], code: '174076' },
  { match: ['curd', 'dahi', 'yoghurt', 'yogurt'], code: '171284' },
  { match: ['tea', 'black tea'], code: '173227' },
  { match: ['chai', 'milk tea'], code: 'chai' },
  { match: ['peanut butter'], code: '172470' },
  { match: ['bread', 'wheat bread'], code: '172688' },
  { match: ['apple', 'apples'], code: '171688' },
  { match: ['coffee', 'black coffee'], code: '171890' },
  { match: ['oats', 'rolled oats'], code: '173904' },
  { match: ['cooked rice', 'white rice', 'cooked white rice'], code: '168878' },
  { match: ['rice and dal', 'dal chawal'], code: 'dal-chawal' },
  { match: ['lassi'], code: 'lassi' },
  { match: ['khichdi'], code: 'khichdi' },
  { match: ['moong dal khichdi'], code: 'khichdi' },
  { match: ['egg roll'], code: 'roll' },
  { match: ['doodh', 'milk'], code: '171265' },
  { match: ['chana', 'chole', 'chickpea'], code: '173757' },
  { match: ['rajma', 'kidney beans'], code: '175194' },
  { match: ['moong dal', 'moong'], code: '174257' },
  { match: ['aloo', 'potato'], code: '170438' },
  { match: ['matar', 'peas'], code: '170420' },
  // paneer has no USDA match in the bundled catalogue; it is left unmatched so the
  // user can select a label or provide a custom record first.
  { match: ['kela', 'banana', 'bananas'], code: '173944' },
  {
    match: ['anda', 'egg', 'eggs', 'boiled egg', 'boiled eggs', 'hard boiled egg', 'hard boiled eggs'],
    code: '173424',
  },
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
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const measureId = (unit: string) => units.find((u) => u.match.includes(norm(unit)))?.id
export function gramMultiplier(unit: string, food?: Food): number {
  switch (measureId(unit)) {
    case 'g':
      return 1
    case 'kg':
      return 1000
    case 'oz':
      return 28.349523125
  }
  return food ? (measuredPortion(food, unit)?.grams ?? 0) : 0
}

function measuredPortion(food: Food, unit: string): NaturalPortion | undefined {
  const wanted = measureId(unit)
  if (!wanted) return
  const per = new Map<number, NaturalPortion>()
  const household = /^(katoris?|bowls?)$/i.test(unit)
  for (const [i, [label, grams]] of food.portions.entries()) {
    const parsed = label.toLowerCase().match(/^(\d+(?:\.\d+)?|\.\d+)\s+([a-z]+)/)
    if (!parsed || !(Number(parsed[1]) > 0) || measureId(parsed[2]) !== wanted) continue
    const weight = grams / Number(parsed[1])
    if (weight <= 0 || !Number.isFinite(weight)) continue
    const title = household && parsed[2] === 'cup' ? unit + ' (estimated as 1 cup)' : wanted
    per.set(precision(weight, 4), { unit: title, grams: weight, portion: i })
  }
  // Two preparations with different edible weights need an explicit choice.
  if (per.size === 1) return [...per.values()][0]
}

const pieces = new Set([
  '171844',
  '173424',
  '173944',
  '171688',
  '171845',
  '174076',
  '169097',
  '170093',
  '168191',
])
export function naturalPortion(food: Food, unit: string): NaturalPortion | undefined {
  const u = norm(unit)
  const id = measureId(u)
  if (id === 'g' || id === 'kg' || id === 'oz') return { unit: id, grams: gramMultiplier(id) }
  const count = !u || id === 'piece' || /^(rotis?|eggs?|chapatis?)$/.test(u)
  if (count && food.portions[0] && (pieces.has(food.code) || food.group < 0)) {
    const [label, grams] = food.portions[0]
    if (/^1\s+/.test(label)) return { unit: label.replace(/^1\s+/, ''), grams, portion: 0 }
  }
  // Millilitres are deliberately not grams. Only a source-labelled ml
  // serving provides a conversion. There is no universal water density rule.
  return measuredPortion(food, u)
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

const captureNames = new WeakMap<Food, string>()
function findName(q: string, catalogue: Food[]) {
  let found: Food | undefined
  for (const f of catalogue) {
    let name = captureNames.get(f)
    if (name === undefined) {
      name = norm(f.name)
      captureNames.set(f, name)
    }
    if (name !== q) continue
    if (found && found.code !== f.code) return
    found = f
  }
  return found
}
// Capture accepts exact local names and reviewed aliases.
// Search is broader than capture. The first loose search result must never
// silently become the nutrient source for an unknown food.
export function parseFoodItems(phrase: string, catalogue: Food[]): ParsedFoodItem[] {
  if (!phrase.trim() || phrase.length > 1600) return []
  const parts = phrase
    .split(/\s*(?:,|\band\b|\bplus\b|\bwith\b|\+|&)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length > 30) return []
  return parts.map((part): ParsedFoodItem => {
    const match = part.match(/^((?:\d+\.?\d*|\.\d+)(?:\/\d+)?)\s*(.*)$/)
    const [numerator, denominator = 1] = (match?.[1] ?? '1').split('/').map(Number)
    const quantity = numerator / denominator
    const words = (match?.[2] ?? part).trim()
    const first = words.match(/^([a-z]+)(?:\s+of)?\s+(.+)$/i)
    const unit = first && measureId(first[1]) ? first[1].toLowerCase() : ''
    const q = norm(unit && first ? first[2] : words)
    const missing = {
      text: part,
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unit,
      grams: 0,
      matched: false,
    }
    if (
      !q ||
      !(quantity > 0) ||
      !Number.isFinite(quantity) ||
      /^[-+]/.test(part) ||
      /[^\x00-\x7f]/.test(words)
    )
      return missing
    const alias = indianAliases.find((a) => a.match.includes(q))
    const food = alias ? catalogue.find((f) => f.code === alias.code) : findName(q, catalogue)
    if (!food) return missing
    const identified = { ...missing, foodId: food.code, foodName: food.name }
    const p = naturalPortion(food, unit)
    if (!p || (!match && !unit && ambiguousWords[q])) {
      const options = portionOptions(food).filter(
        (o) => o.grams * quantity <= 10000 && o.grams * quantity >= 0.001,
      )
      if (!options.length) return missing
      return { ...identified, unit: unit || ambiguousWords[q]?.label || 'serving', ambiguous: true, options }
    }
    const grams = precision(p.grams * quantity, 4)
    if (!Number.isFinite(grams) || grams < 0.001 || grams > 10000) return missing
    return { ...identified, unit: p.unit, grams, matched: true }
  })
}

// Every option carries a weight from this exact FDC or saved label. If none
// exists, asking for grams is safer than offering a guessed portion.
export function portionOptions(food: Food): NaturalPortion[] {
  return food.portions
    .flatMap(([unit, grams], portion) =>
      Number.isFinite(grams) && grams > 0 ? [{ unit, grams, portion }] : [],
    )
    .slice(0, 6)
}

// Water goal from body weight (ml/kg) is a common general guideline. It is
// shown with its source and always editable; no medical claim is made.
export const waterGuideline = {
  mlPerKg: 35,
  source: 'General adult hydration guideline (35 ml per kg), not medical advice',
}
export function waterGoalFor(weightKg?: number) {
  if (!weightKg || weightKg < 30 || weightKg > 250) return undefined
  return Math.round((weightKg * waterGuideline.mlPerKg) / 50) * 50
}

// A simple weekly meal plan skeleton: it only suggests foods and a portion,
// never fills in a log and never claims a diet is medically right.
export type PlanMeal = { meal: Meal; dish: string; reason: string }
export function suggestMeals(proteinTarget?: number) {
  const pool: PlanMeal[] = [
    {
      meal: 'Breakfast',
      dish: 'Banana oats with milk',
      reason: 'Slow carbs and some protein to start the day',
    },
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
  return (
    dishes.find((d) => norm(d.name) === norm(name)) || dishes.find((d) => norm(d.name).includes(norm(name)))
  )
}
export function planWeek(start: string) {
  const ideas = [
    'Dal chawal',
    'Rajma chawal',
    'Moong dal khichdi',
    'Aloo matar',
    'Curd rice',
    'Millet and vegetable upma',
    'Egg roti roll',
  ]
  const days = Array.from({ length: 7 }, (_, i) => ({
    day: offset(start, i),
    title: [
      'Balanced plate',
      'Colour on the plate',
      'Warm and simple',
      'Protein and greens',
      'Light dinner',
      'Slow morning',
      'Cook once',
    ][i],
    foods: [dishes.find((d) => d.name === ideas[i])?.name || ideas[i]],
  }))
  return days
}
export function weekStart(day: string) {
  return offset(day, -((dateOf(day).getDay() + 6) % 7))
}
