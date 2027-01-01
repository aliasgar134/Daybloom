import { popular, type Food } from './food.ts'

// Only curated catalogue IDs can refer to a local file. An imported name,
// code or URL never becomes a path. The licence register lists each crop.
export const picturedIds = [
  '171844',
  '168878',
  'tadka',
  '173424',
  '173944',
  '171688',
  '171265',
  '171284',
  'oats',
  'chai',
  '172688',
  '175194',
  '173757',
  '169910',
  '170567',
  '171477',
  'dal-chawal',
  'curd-rice',
  'chana',
  'khichdi',
  'lassi',
  'jeera',
  'rajma',
  'raita',
  'mango-lassi',
  'aloo-matar',
  'koshimbir',
  'chaat',
  'millet-upma',
  'roll',
  'egg-toast',
  'chutney-toast',
] as const
const trusted = new Map(popular.map((item) => [item.code, item]))
const paths = new Map<string, string>(picturedIds.map((id) => [id, '/illustrations/food-' + id + '.webp']))
export const thumbPageSize = 12
export function foodArtPath(food: Pick<Food, 'code' | 'name' | 'group'>) {
  const source = trusted.get(food.code)
  return source && source.group === food.group && source.name === food.name
    ? paths.get(source.code)
    : undefined
}
export function examplePlate(food: Food) {
  if (food.code === 'milk-smoothie' && food.name === trusted.get(food.code)?.name && food.group === -1)
    return ['173944', '171265', '170162'].flatMap((code) => trusted.get(code) ?? [])
  return [food]
}
export const foodGroups = {
  dairy: 'Dairy & eggs',
  grains: 'Grains & breads',
  beans: 'Pulses',
  fruit: 'Fruit',
  vegetables: 'Vegetables',
  nuts: 'Nuts & seeds',
  protein: 'Meat & fish',
  drinks: 'Drinks',
  flavour: 'Oils & spices',
  dishes: 'Prepared dishes',
  snacks: 'Snacks & sweets',
  recipes: 'Daybloom recipes',
  personal: 'Your foods',
  other: 'Other foods',
} as const
export type FoodGroup = keyof typeof foodGroups
const groups: Partial<Record<number, FoodGroup>> = {
  1: 'dairy',
  2: 'flavour',
  3: 'other',
  4: 'flavour',
  5: 'protein',
  6: 'dishes',
  7: 'protein',
  8: 'grains',
  9: 'fruit',
  10: 'protein',
  11: 'vegetables',
  12: 'nuts',
  13: 'protein',
  14: 'drinks',
  15: 'protein',
  16: 'beans',
  17: 'protein',
  18: 'grains',
  19: 'snacks',
  20: 'grains',
  21: 'dishes',
  22: 'dishes',
  23: 'snacks',
  24: 'other',
  25: 'dishes',
  [-1]: 'recipes',
  [-2]: 'personal',
  [-3]: 'personal',
}
export function groupOf(food: Pick<Food, 'group'>): FoodGroup {
  return groups[food.group] ?? 'other'
}
export const preparations = ['Raw', 'Cooked', 'Dried', 'Frozen', 'Canned'] as const
export type Preparation = (typeof preparations)[number]
const states: Record<Preparation, RegExp> = {
  Raw: /\b(raw|uncooked)\b/i,
  Cooked: /\b(cooked|roasted|braised|grilled|baked|fried|steamed|boiled|broiled|poached|stewed|brewed)\b/i,
  Dried: /\b(dry|dried|dehydrated)\b/i,
  Frozen: /\bfrozen\b/i,
  Canned: /\bcanned\b/i,
}
export function preparation(food: Food) {
  // "Dry heat" does not mean dehydrated. Only use states in the source label.
  const name = food.name.replace(/\bdry heat\b/gi, '')
  return food.group < 0 ? [] : preparations.filter((k) => states[k].test(name))
}
export function foodSource(food: Food) {
  if (food.group === -3) return 'Your recipe · cooked weight'
  if (food.group === -2) return food.recipe ? 'Your recipe' : 'From your label'
  if (food.group === -1) return 'Example recipe · ingredient estimate'
  if (!/^\d+$/.test(food.code)) return 'Saved food'
  const state = preparation(food)
  return ['USDA · FDC ' + food.code, ...state].join(' · ')
}
export function filterFoods(foods: Food[], group: FoodGroup | '', prepared: Preparation | '') {
  return group || prepared
    ? foods.filter(
        (f) => (!group || groupOf(f) === group) && (!prepared || preparation(f).includes(prepared)),
      )
    : foods
}
