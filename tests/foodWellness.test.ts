import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { diary, freshDiet, logFood, popular, scale, type Food } from '../src/lib/food.ts'
import { parseFoodItems, gramMultiplier } from '../src/lib/nutrition.ts'
import {
  addWater,
  freshMealPlan,
  groceryList,
  logPlanned,
  recipeAsFood,
  recipePreview,
  validMealPlan,
  type Recipe,
} from '../src/lib/mealPlan.ts'
import {
  adultBmi,
  detailedAmount,
  kiloJoules,
  nutritionDays,
  nutritionCoverage,
  nutritionSummary,
} from '../src/lib/foodReport.ts'

const day = '2027-01-02'
const other = '2027-01-03'
const catalog: Food[] = JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8'))
const foods = [...catalog, ...popular]
const byCode = new Map(foods.map((f) => [f.code, f]))
const meal = 'Lunch'
const recipe: Recipe = {
  id: 'dal1',
  name: 'Home lentils',
  parts: [
    { code: '172421', grams: 215 },
    { code: '171314', grams: 5 },
  ],
  rawGrams: 220,
  cookedGrams: 389,
  portions: 3,
  created: day,
}
const slot = { meal, recipeId: recipe.id, portions: 1 } as const

test('known portions and an unresolved dish stay separate in one sentence', () => {
  const [roti, dal] = parseFoodItems('2 rotis and dal', foods)
  assert.deepEqual([roti.foodId, roti.grams, roti.matched], ['171844', 136, true])
  assert.equal(dal.ambiguous, true)
  assert.equal(dal.grams, 0)
  assert.equal(dal.foodId, '172421')
  assert.ok(dal.options?.some((o) => o.grams === 198))
})
test('FDC portion labels count fractions, plurals and multiple tablespoons', () => {
  for (const [name, id, grams] of [
    ['2 pieces of roti', '171844', 136],
    ['2 eggs', '173424', 100],
    ['1 cup cucumber', '168409', 104],
    ['1/2 cup cucumber', '168409', 52],
    ['2 cups rice', '168878', 316],
    ['2 kg rice', '168878', 2000],
    ['1 tbsp peanut butter', '172470', 16],
    ['250g dal', '172421', 250],
    ['0.5 cup milk', '171265', 122],
    ['2 katori dal', '172421', 396],
    ['1 banana', '173944', 118],
    ['1 cup chai', 'chai', 185],
  ] as const) {
    const item = parseFoodItems(name, foods)[0]
    assert.deepEqual([item.foodId, item.grams, item.matched], [id, grams, true], name)
  }
  assert.equal(gramMultiplier('g', byCode.get('173424')), 1)
  assert.equal(gramMultiplier('ml', byCode.get('171265')), 0)
})
test('capture refuses ambiguous preparation, unsupported volume and loose word hits', () => {
  for (const item of [
    'paneer',
    '100 g paneer',
    '100g paneer roti',
    '2 cups paneer curry',
    'banana paneer',
    'raw rice',
    '3 glasses of milk',
    '100 ml oil',
    '1 cup banana',
    '0 egg',
    '-2 rotis',
    '10001 g dal',
    '3 slices of dal',
    '1/0 cup rice',
    '1 g salt water',
  ]) {
    const parsed = parseFoodItems(item, foods)
    assert.ok(!parsed.some((p) => p.matched), item)
  }
  assert.ok(parseFoodItems('1 cup banana', foods)[0].options?.some((o) => o.unit.includes('mashed')))
  const custom: Food = { code: 'mycheese', name: 'Paneer', group: -2, nut: { kcal: 150 }, portions: [] }
  assert.equal(parseFoodItems('100g paneer', [custom, ...foods])[0].foodId, 'mycheese')
  assert.equal(
    parseFoodItems('100g paneer', [custom, { ...custom, code: 'other' }, ...foods])[0].matched,
    false,
  )
})
test('cooked yield preserves unrounded ingredient totals, historical revisions and duplicates', () => {
  const r1 = logPlanned(freshDiet(), day, slot, recipe, byCode, 'one')!
  const r2 = logPlanned(r1.diet, day, slot, recipe, byCode, 'two')!
  assert.equal(r2.diet.entries.length, 2)
  assert.equal(r2.diet.foods.length, 1)
  assert.equal(logPlanned(r2.diet, day, slot, recipe, byCode, 'one'), undefined)
  const expected = recipe.parts.reduce((total, p) => total + scale(byCode.get(p.code)!.nut, p.grams).kcal, 0)
  assert.ok(Math.abs(scale(r1.food.nut, 389).kcal - expected) < 1e-9)
  const old = diary(r2.diet, day).totals
  const next = logPlanned(r2.diet, other, slot, { ...recipe, cookedGrams: 515 }, byCode, 'three')!
  assert.notEqual(next.entry.code, r1.entry.code)
  assert.deepEqual(diary(next.diet, day).totals, old)
  const removed = { ...next.diet, entries: next.diet.entries.filter((e) => e.id !== 'one') }
  assert.deepEqual(
    removed.entries.map((e) => e.id),
    ['two', 'three'],
  )
  assert.equal(diary(removed, day).totals.kcal, old.kcal / 2)
})
test('a missing ingredient cannot silently give a zero-calorie serving', () => {
  const missing = { ...recipe, parts: [...recipe.parts, { code: 'not-here', grams: 30 }] }
  assert.equal(recipeAsFood(missing, byCode), undefined)
  assert.equal(recipePreview(missing, byCode).missing, true)
  assert.equal(logPlanned(freshDiet(), day, slot, missing, byCode, 'bad'), undefined)
  assert.equal(
    logPlanned(freshDiet(), day, { meal, code: 'absent', grams: 15 }, undefined, byCode, 'other'),
    undefined,
  )
})
test('v1 and v2 backups restore cooked snapshots and preserve older empty shapes on repeated imports', () => {
  const saved = logPlanned(freshDiet(), day, slot, recipe, byCode, 'one')!
  const data = emptyData()
  data.diet = saved.diet
  data.life!.mealPlan.recipes = [recipe]
  data.life!.mealPlan.plan = [{ day, slots: [slot] }]
  for (const version of [1, 2]) {
    const input = JSON.stringify({ ...data, version })
    const restored = parseRecords(input)
    const twice = parseRecords(JSON.stringify(restored))
    assert.equal(twice.version, 2)
    assert.deepEqual(twice.diet.entries, restored.diet.entries)
    assert.equal(twice.diet.entries.length, 1)
    assert.equal(diary(twice.diet, day).totals.kcal, diary(data.diet, day).totals.kcal)
    assert.ok(parseRecords(JSON.stringify({ ...data, version, life: undefined })).life?.mealPlan)
  }
  const { diet } = data
  assert.throws(() =>
    parseRecords(JSON.stringify({ ...data, diet: { ...diet, entries: [...diet.entries, ...diet.entries] } })),
  )
})
test('invalid dates, negative portions and double sources fail before persistence', () => {
  const p = freshMealPlan()
  for (const s of [
    { ...slot, portions: 0 },
    { ...slot, portions: Infinity },
    { ...slot, code: '172421', grams: 25 },
    { meal, code: '172421', grams: -1 },
    { meal, code: '' },
  ])
    assert.equal(validMealPlan({ ...p, plan: [{ day, slots: [s] }] }), false)
  assert.equal(validMealPlan({ ...p, water: { '2027-02-29': 100 } }), false)
  assert.equal(validMealPlan({ ...p, recipes: [recipe, recipe] }), false)
  assert.equal(addWater(p, day, Number.NaN), p)
})
test('half portions give half the grocery weight and keep plan and meals independent', () => {
  const list = groceryList(
    [
      {
        day,
        slots: [
          { ...slot, portions: 0.5 },
          { meal, code: '172421', grams: 20 },
        ],
      },
    ],
    [recipe],
    byCode,
  )
  assert.equal(list.find((x) => x.code === '172421')!.grams, 215 / 6 + 20)
  assert.equal(list.find((x) => x.code === '171314')!.grams, 5 / 6)
})
test('daily and yearly reports keep recorded zero, missing and partial distinct', () => {
  const data = emptyData()
  data.health[day] = { water: 0 }
  data.health[other] = { water: 500 }
  data.life!.mealPlan.water[day] = 1200
  const custom: Food = {
    code: 'label',
    name: 'Sample',
    nut: { kcal: 100, protein: 0 },
    group: -2,
    portions: [],
  }
  data.diet = logFood(data.diet, custom, { id: 'a', code: 'label', grams: 50, meal, day })
  assert.equal(nutritionSummary(data, day).nutrients.protein.value, 0)
  assert.equal(nutritionSummary(data, day).nutrients.fat.state, 'missing')
  assert.equal(nutritionSummary(data, day).waterMl, 0)
  data.diet = logFood(data.diet, byCode.get('173424')!, { id: 'b', code: '173424', grams: 100, meal, day })
  const summary = nutritionSummary(data, day)
  assert.equal(summary.nutrients.kcal.value, 205)
  assert.equal(summary.nutrients.fat.state, 'partial')
  assert.equal(summary.nutrients.fat.known, 1)
  assert.equal(summary.nutrients.protein.state, 'complete')
  assert.equal(nutritionDays(data, [day, other])[1].nutrients.kcal.value, undefined)
  const week = nutritionCoverage(data, [day, day, other, '2027-01-04'])
  assert.deepEqual([week.waterMl, week.loggedDays, week.waterDays, week.entries], [500, 1, 2, 2])
  assert.equal(week.totals.fat.state, 'partial')
  assert.equal(week.totals.kcal.value, 205)
  assert.ok(!JSON.stringify(week).includes('Sample'))
})
test('unit conversions preserve missing values and BMI is optional for adults only', () => {
  assert.ok(Math.abs(kiloJoules(100) - 418.4) < 1e-9)
  assert.equal(detailedAmount({ iron: 0.005 }, 'iron'), '5 µg')
  assert.equal(detailedAmount({}, 'iron'), 'Unknown')
  assert.equal(detailedAmount({ kcal: 0 }, 'kcal'), '0 kcal · 0 kJ')
  assert.equal(adultBmi(17, 168, 58), undefined)
  assert.equal(adultBmi(20, 200, 80), 20)
})
