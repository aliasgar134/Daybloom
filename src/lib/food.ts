import basics from '../data/common.json' with { type: 'json' }

export const nutrients = {
  kcal: ['Energy', 'kcal'],
  protein: ['Protein', 'g'],
  carb: ['Carbs', 'g'],
  fat: ['Fat', 'g'],
  fiber: ['Fibre', 'g'],
  calcium: ['Calcium', 'mg'],
  iron: ['Iron', 'mg'],
  potassium: ['Potassium', 'mg'],
  vitaminC: ['Vitamin C', 'mg'],
  sodium: ['Sodium', 'mg'],
} as const
export type Nutrient = keyof typeof nutrients
export const keys = Object.keys(nutrients) as Nutrient[]
export type Nutrition = Partial<Record<Nutrient, number>> & { kcal: number }
export type Food = {
  code: string
  name: string
  group: number
  nut: Nutrition
  portions: [string, number][]
  recipe?: string
}
export const meals = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const
export type Meal = (typeof meals)[number]
export type MealEntry = { id: string; day: string; meal: Meal; code: string; grams: number; portion?: number }
export const levels = ['Inactive', 'Low active', 'Active', 'Very active'] as const
export type NutritionProfile = {
  age: number
  height: number
  weight: number
  sex: 'M' | 'F'
  level: 0 | 1 | 2 | 3
}
export type Diet = { entries: MealEntry[]; foods: Food[]; favorites: string[]; profile?: NutritionProfile }
export function freshDiet(): Diet {
  return { entries: [], foods: [], favorites: [] }
}
export function mealNow(date: Date): Meal {
  const h = date.getHours()
  return h < 5 ? 'Snack' : h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 18 ? 'Snack' : 'Dinner'
}
export const precision = (number: number, places = 1) => +number.toFixed(places)
export function numberText(n: number) {
  return precision(n).toLocaleString('en-IN')
}
export function scale(per: Nutrition, grams: number): Nutrition {
  const out: Nutrition = { kcal: 0 }
  for (const key of keys) {
    const amount = per[key]
    if (amount !== undefined) out[key] = (amount * grams) / 100
  }
  return out
}
export function sumNutrition(list: Nutrition[]) {
  const totals: Nutrition = { kcal: 0 },
    partial = new Set<Nutrient>()
  for (const nut of list)
    for (const key of keys) {
      if (nut[key] == null) partial.add(key)
      else totals[key] = (totals[key] ?? 0) + nut[key]!
    }
  return { totals, partial }
}
export function labelNut(nut: Partial<Nutrition>, key: Nutrient) {
  const value = nut[key]
  return value === undefined
    ? '—'
    : (key === 'kcal' ? Math.round(value).toLocaleString('en-IN') : numberText(value)) +
        ' ' +
        nutrients[key][1]
}
const common = basics as Food[]
// Recipe examples use cooked or ready-to-eat weights. Only ingredients
// listed in the description contribute to the estimate.
function dish(code: string, name: string, pairs: [string, number][], label = '1 bowl'): Food {
  const ingredients = pairs.map(([id, grams]) => ({ food: common.find((f) => f.code === id)!, grams }))
  const weight = ingredients.reduce((a, i) => a + i.grams, 0)
  const { totals, partial } = sumNutrition(ingredients.map((i) => scale(i.food.nut, i.grams)))
  for (const key of partial) delete totals[key]
  return {
    name,
    code,
    group: -1,
    portions: [[label, weight]],
    nut: scale(totals, 10000 / weight),
    recipe: ingredients.map(({ food, grams }) => grams + ' g ' + food.name.toLowerCase()).join(' · '),
  }
}
export const dishes = [
  dish('dal-chawal', 'Dal chawal', [
    ['168878', 150],
    ['172421', 125],
    ['171314', 5],
    ['170923', 1],
  ]),
  dish(
    'chai',
    'Chai with milk & sugar',
    [
      ['173227', 100],
      ['171265', 80],
      ['169655', 5],
    ],
    '1 cup',
  ),
  dish('curd-rice', 'Curd rice', [
    ['168878', 150],
    ['171284', 100],
  ]),
  dish('chana', 'Chana salad', [
    ['173757', 120],
    ['170457', 60],
    ['170000', 25],
    ['169997', 4],
  ]),
  dish('khichdi', 'Moong dal khichdi', [
    ['168878', 130],
    ['174257', 110],
    ['171314', 4],
    ['170923', 1],
  ]),
  dish(
    'lassi',
    'Sweet lassi',
    [
      ['171284', 200],
      ['171265', 50],
      ['169655', 10],
    ],
    '1 glass',
  ),
  dish('jeera', 'Jeera rice', [
    ['168878', 155],
    ['171314', 5],
    ['170923', 2],
  ]),
  dish('oats', 'Banana oats with milk', [
    ['173904', 40],
    ['173944', 80],
    ['171265', 150],
  ]),
  dish('rajma', 'Rajma chawal', [
    ['175194', 135],
    ['168878', 150],
    ['170457', 50],
    ['170000', 25],
    ['171314', 5],
    ['170923', 1],
  ]),
  dish('raita', 'Cucumber raita', [
    ['171284', 120],
    ['168409', 55],
    ['170923', 1],
    ['169997', 2],
  ]),
  dish(
    'mango-lassi',
    'Mango lassi',
    [
      ['171284', 130],
      ['169910', 90],
      ['171265', 50],
      ['169655', 6],
    ],
    '1 glass',
  ),
  dish('aloo-matar', 'Aloo matar', [
    ['170438', 110],
    ['170420', 70],
    ['170457', 60],
    ['170000', 20],
    ['171314', 5],
    ['170923', 1],
  ]),
  dish('koshimbir', 'Kachumber salad', [
    ['168409', 80],
    ['170457', 60],
    ['170000', 25],
    ['168156', 10],
    ['169997', 3],
  ]),
  dish('chaat', 'Aloo chana chaat', [
    ['173757', 80],
    ['170438', 75],
    ['170000', 20],
    ['170457', 30],
    ['168156', 10],
    ['169997', 2],
  ]),
  dish('millet-upma', 'Millet and vegetable upma', [
    ['168871', 155],
    ['170420', 35],
    ['170000', 15],
    ['173806', 10],
    ['171314', 4],
    ['170923', 1],
  ]),
  dish('tadka', 'Dal tadka', [
    ['172421', 165],
    ['170457', 35],
    ['170000', 15],
    ['171314', 5],
    ['170923', 1],
    ['169997', 2],
  ]),
  dish(
    'roll',
    'Egg roti roll',
    [
      ['171844', 68],
      ['173424', 50],
      ['170000', 15],
      ['168409', 25],
      ['169997', 2],
    ],
    '1 roll',
  ),
  dish(
    'egg-toast',
    'Egg and toast',
    [
      ['173424', 50],
      ['172688', 32],
    ],
    '1 plate',
  ),
  dish(
    'chutney-toast',
    'Peanut butter and banana toast',
    [
      ['172688', 32],
      ['172470', 16],
      ['173944', 60],
    ],
    '1 slice',
  ),
  dish(
    'milk-smoothie',
    'Banana milkshake',
    [
      ['171265', 220],
      ['173944', 100],
      ['170162', 10],
    ],
    '1 glass',
  ),
]
export const popular = [
  ...common.slice(0, 6),
  ...dishes.slice(0, 3),
  ...common.slice(6, 16),
  ...dishes.slice(3),
  ...common.slice(16),
]
const aliases: Record<string, string> = {
  '171844': 'roti chapati chapathi chapatti phulka rotis',
  '174076': 'parantha parotta paratha',
  '171284': 'curd dahi yoghurt',
  '170894': 'greek yoghurt',
  '172421': 'dal daal dhal masoor dal lentil',
  '168878': 'chawal boiled rice steamed rice',
  '173757': 'chana chole chickpea kabuli chana',
  '174257': 'moong dal green gram',
  '170923': 'jeera',
  '173944': 'kela bananas',
  '173424': 'boiled eggs anda',
  '171265': 'doodh',
  '175194': 'rajma kidney beans',
  '170438': 'aloo potato',
  '168409': 'kheera kakdi',
  '170420': 'matar peas',
  '170162': 'kaju',
  '173806': 'moongphali groundnuts',
  '171314': 'clarified butter',
  '174852': 'coke soft drink',
  '170187': 'akhrot',
  '170567': 'badam',
  '170093': 'aloo',
  '170000': 'pyaz',
  '169997': 'dhaniya cilantro',
}
const norm = (v: string) =>
  v
    .toLowerCase()
    .replace(/[-_,.()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
function unique<T extends { code: string }>(items: T[]) {
  const byId = new Map<string, T>()
  for (const item of items) if (!byId.has(item.code)) byId.set(item.code, item)
  return [...byId.values()]
}
// Immutable snapshots and catalogue objects can be reused for each keystroke.
// Don't keep removed personal foods alive in a global string index.
const searchNames = new WeakMap<Food, string>()
function foodName(food: Food) {
  const cached = searchNames.get(food)
  if (cached !== undefined) return cached
  const name = norm(food.name)
  searchNames.set(food, name)
  return name
}
export function searchFoods(
  query: string,
  diet: Diet,
  extra: Food[] = [],
  filter: 'all' | 'favorites' | 'recent' | 'custom' = 'all',
) {
  const saved = new Map(diet.foods.map((f) => [f.code, f]))
  const recent = unique(
    diet.entries
      .slice()
      .reverse()
      .map((e) => saved.get(e.code)!),
  )
  const faves = diet.favorites.map((id) => saved.get(id)!)
  const custom = diet.foods.filter((f) => f.group === -2 || f.group === -3)
  const q = norm(query)
  const pool =
    filter === 'favorites'
      ? faves
      : filter === 'recent'
        ? recent
        : filter === 'custom'
          ? custom
          : [...recent.slice(0, 4), ...faves, ...custom, ...popular, ...diet.foods, ...extra]
  if (!q) return unique(pool)
  const words = q.split(' ').map((w) => (w.length > 3 ? w.replace(/s$/, '') : w))
  const results = [] as { food: Food; rank: number }[]
  for (const food of pool) {
    const name = foodName(food)
    const alt = Object.prototype.hasOwnProperty.call(aliases, food.code) ? aliases[food.code] : ''
    if (query.trim() === food.code) {
      results.push({ food, rank: -1 })
      continue
    }
    if (!words.every((w) => name.includes(w) || alt.includes(w))) continue
    results.push({
      food,
      rank:
        name === q
          ? 0
          : name === q + ' raw' || name === q + 's raw'
            ? 0.75
            : name.startsWith(q) || alt.startsWith(q) || alt.split(' ').includes(q)
              ? 1
              : words.every((w) => (' ' + name + ' ' + alt).includes(' ' + w))
                ? 2
                : 3,
    })
  }
  return unique(results.sort((a, b) => a.rank - b.rank).map((m) => m.food))
}
export function rememberFood(diet: Diet, food: Food): Diet {
  return diet.foods.some((f) => f.code === food.code) ? diet : { ...diet, foods: [...diet.foods, food] }
}
export function logFood(diet: Diet, food: Food, item: MealEntry): Diet {
  const entries = diet.entries.some((i) => i.id === item.id)
    ? diet.entries.map((i) => (i.id === item.id ? item : i))
    : [...diet.entries, item]
  return { ...rememberFood(diet, food), entries }
}
export function diary(diet: Diet, day: string) {
  const menu = new Map(diet.foods.map((f) => [f.code, f]))
  const items = diet.entries
    .filter((e) => e.day === day)
    .map((entry) => {
      const food = menu.get(entry.code)!
      return { entry, food, nut: scale(food.nut, entry.grams) }
    })
  return { ...sumNutrition(items.map((x) => x.nut)), items }
}
export function servingLabel(e: MealEntry, food: Food) {
  const portion = e.portion === undefined ? null : food.portions[e.portion]
  const grams = precision(e.grams, 2) + ' g'
  if (!portion) return grams
  const n = precision(e.grams / portion[1], 3)
  return (n === 1 ? '' : n + ' × ') + portion[0] + ' · ' + grams
}

const finite = (n: unknown, lo: number, hi: number) =>
  typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
export function validProfile(p: NutritionProfile) {
  return (
    !!p &&
    Number.isInteger(p.age) &&
    finite(p.age, 19, 120) &&
    finite(p.height, 100, 250) &&
    finite(p.weight, 25, 350) &&
    (p.sex === 'M' || p.sex === 'F') &&
    Number.isInteger(p.level) &&
    finite(p.level, 0, 3)
  )
}
// 2023 US/Canada adult EER, height in cm and body mass in kg. These
// equations are for energy balance, never prescribed weight changes.
const equations = {
  M: [
    [753.07, 6.5, 14.1],
    [581.47, 8.3, 14.94],
    [1004.82, 6.52, 15.91],
    [-517.88, 15.61, 19.11],
  ],
  F: [
    [584.9, 5.72, 11.71],
    [575.77, 6.6, 12.14],
    [710.25, 6.54, 12.34],
    [511.83, 9.07, 12.56],
  ],
}
export function references(p?: NutritionProfile) {
  if (!p || !validProfile(p)) return
  const { age, height, weight, sex, level } = p
  const male = sex === 'M'
  const [base, h, w] = equations[sex][level]
  const kcal = Math.round(base - (male ? 10.83 : 7.01) * age + h * height + w * weight)
  if (kcal < 1) return
  const reference: Required<Nutrition> = {
    kcal,
    protein: precision(0.8 * weight),
    carb: Math.round((0.45 * kcal) / 4),
    fat: Math.round((0.2 * kcal) / 9),
    fiber: male ? (age <= 50 ? 38 : 30) : age <= 50 ? 25 : 21,
    calcium: age >= 71 || (!male && age >= 51) ? 1200 : 1000,
    iron: !male && age <= 50 ? 18 : 8,
    potassium: male ? 3400 : 2600,
    vitaminC: male ? 90 : 75,
    sodium: 2300,
  }
  return { reference, high: { carb: Math.round((0.65 * kcal) / 4), fat: Math.round((0.35 * kcal) / 9) } }
}

const short = (v: unknown, length: number) =>
  typeof v === 'string' && v.trim().length > 0 && v.length <= length
export function validFood(f: Food) {
  return (
    f &&
    short(f.code, 80) &&
    short(f.name, 180) &&
    Number.isInteger(f.group) &&
    (f.group >= -2 || (f.group === -3 && f.code.startsWith('recipe-') && !!f.recipe)) &&
    f.group <= 100 &&
    f.nut &&
    typeof f.nut === 'object' &&
    !Array.isArray(f.nut) &&
    finite(f.nut.kcal, 0, 10000) &&
    Object.entries(f.nut).every(([key, num]) => keys.includes(key as Nutrient) && finite(num, 0, 1000000)) &&
    Array.isArray(f.portions) &&
    f.portions.length <= 30 &&
    f.portions.every((p) => Array.isArray(p) && short(p[0], 120) && finite(p[1], 0.001, 5000)) &&
    (f.recipe === undefined || short(f.recipe, 1000))
  )
}
export function validDiet(d: Diet, date: (s: unknown) => boolean) {
  if (!d || !Array.isArray(d.foods) || d.foods.length > 15000 || !d.foods.every(validFood)) return false
  const foods = new Map(d.foods.map((f) => [f.code, f]))
  return (
    foods.size === d.foods.length &&
    (d.profile === undefined || validProfile(d.profile)) &&
    Array.isArray(d.favorites) &&
    d.favorites.length <= d.foods.length &&
    d.favorites.every((id) => foods.has(id)) &&
    new Set(d.favorites).size === d.favorites.length &&
    Array.isArray(d.entries) &&
    d.entries.length <= 90000 &&
    d.entries.every(
      (e) =>
        e &&
        short(e.id, 100) &&
        date(e.day) &&
        meals.includes(e.meal) &&
        foods.has(e.code) &&
        finite(e.grams, 0.001, 10000) &&
        (e.portion === undefined ||
          (Number.isInteger(e.portion) && e.portion >= 0 && e.portion < foods.get(e.code)!.portions.length)),
    ) &&
    new Set(d.entries.map((e) => e.id)).size === d.entries.length
  )
}

/** Combine a selection of already weighed foods, keeping the source diary
 * entries independent. An incomplete nutrient stays unknown in the recipe. */
export function composeFood(
  ingredients: ReturnType<typeof diary>['items'],
  code: string,
  name: string,
  servings: number,
): Food {
  const { totals, partial } = sumNutrition(ingredients.map((i) => i.nut))
  const weight = ingredients.reduce((n, i) => n + i.entry.grams, 0)
  if (
    !ingredients.length ||
    !name.trim() ||
    !Number.isInteger(servings) ||
    servings < 1 ||
    servings > 100 ||
    weight / servings < 0.1 ||
    weight / servings > 5000 ||
    !Number.isFinite(weight)
  )
    throw new Error('Choose the ingredients and a serving from 0.1 to 5,000 g.')
  const details = ingredients.map((i) => precision(i.entry.grams, 2) + ' g ' + i.food.name).join(' · ')
  if (details.length > 900) throw new Error('Choose fewer ingredients or use shorter food names.')
  for (const k of partial) delete totals[k]
  return {
    code,
    group: -2,
    name: name.trim().slice(0, 85),
    nut: scale(totals, 10000 / weight),
    portions: [['1 serving', precision(weight / servings, 4)]],
    recipe: details + (servings > 1 ? ` · Makes ${servings} servings` : ''),
  }
}
