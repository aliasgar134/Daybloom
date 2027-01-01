import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  freshDiet,
  diary,
  validDiet,
  logFood,
  searchFoods,
  precision,
  scale,
  references,
  dishes,
  popular,
  validProfile,
  composeFood,
  type NutritionProfile,
} from '../src/lib/food.ts'
import { parseRecords } from '../src/lib/records.ts'
import { emptyData } from '../src/lib/model.ts'
import { readFileSync } from 'node:fs'
const day = '2027-01-01'
const egg = popular.find((f) => f.code === '173424')!
const banana = popular.find((f) => f.code === '173944')!

test('recipe totals use the full ingredient weights, split servings, and preserve unknown values', () => {
  let d = logFood(freshDiet(), egg, { day, grams: 100, code: egg.code, meal: 'Breakfast', id: '1' })
  d = logFood(
    d,
    { name: 'Paneer', code: 'custom', group: -2, nut: { kcal: 200 }, portions: [] },
    { id: '2', meal: 'Breakfast', day, grams: 50, code: 'custom' },
  )
  const { items } = diary(d, day)
  const recipe = composeFood(items, 'mine', 'Eggs and paneer', 2)
  assert.equal(recipe.portions[0][1], 75)
  assert.ok(Math.abs(scale(recipe.nut, 75).kcal - 127.5) < 1e-8)
  assert.ok(!('protein' in recipe.nut))
  assert.throws(() => composeFood(items, 'bad', 'Unsafe', 0))
  assert.throws(() => composeFood([], 'bad', 'Empty', 1))
})
test('USDA weights scale before rounding and missing results are distinguishable from zero', () => {
  assert.deepEqual(egg.portions[0], ['1 large', 50])
  assert.equal(scale(egg.nut, 100).protein, 12.58)
  assert.equal(Math.round(scale(banana.nut, 118).kcal), 105)
  let d = logFood(freshDiet(), egg, { day, grams: 100, code: egg.code, meal: 'Breakfast', id: '1' })
  d = logFood(d, banana, { day, grams: 118, code: banana.code, meal: 'Snack', id: '2' })
  const today = diary(d, day)
  assert.equal(Math.round(today.totals.kcal), 260)
  assert.equal(today.partial.size, 0)
  d = logFood(
    d,
    { name: 'Paneer', code: 'custom', group: -2, nut: { kcal: 200 }, portions: [] },
    { id: '3', meal: 'Lunch', day, grams: 50, code: 'custom' },
  )
  assert.equal(diary(d, day).partial.has('protein'), true)
  assert.equal(diary(d, day).totals.fiber, today.totals.fiber)
  assert.equal(Math.round(diary(d, day).totals.kcal), 360)
  d = logFood(d, egg, { day, grams: 50, code: egg.code, meal: 'Breakfast', id: '1' })
  assert.equal(d.entries.length, 3)
  assert.equal(d.foods.length, 3)
  assert.equal(Math.round(diary(d, day).totals.kcal), 283)
  assert.equal(diary(d, '2026-12-31').items.length, 0)
  assert.ok(validDiet(d, (x) => x === day))
  assert.ok(!validDiet({ ...d, foods: [] }, () => true))
})
test('full catalog coverage, unique identifiers and photo-free offline lookups', () => {
  const catalog = JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8'))
  const foods = [...popular, ...catalog]
  assert.equal(foods.length - dishes.length, 7448)
  assert.equal(
    validDiet({ ...freshDiet(), foods }, () => true),
    true,
  )
  for (const [q, name] of [
    ['eggs', 'Egg, hard-boiled'],
    ['curd', 'Curd rice'],
    ['chana', 'Chana salad'],
    ['rotis', 'Chapati or roti, plain'],
    ['tomatoes', 'Tomatoes, raw'],
    ['173944', 'Banana'],
  ]) {
    assert.equal(searchFoods(q, freshDiet(), catalog)[0].name, name)
  }
  assert.ok(searchFoods('papaya', freshDiet(), catalog).length)
  const chai = dishes.find((f) => f.code === 'chai')!
  assert.equal(precision(scale(chai.nut, 185).kcal, 2), 69.15)
})
test('adult EER and daily comparisons use reference units and age cutoffs', () => {
  const p: NutritionProfile = { sex: 'F', age: 25, weight: 61, height: 168, level: 1 }
  assert.equal(references(p)?.reference.kcal, 2250)
  assert.equal(references(p)?.reference.protein, 48.8)
  assert.equal(references(p)?.reference.iron, 18)
  assert.equal(references({ ...p, age: 51 })?.reference.calcium, 1200)
  assert.equal(references({ ...p, age: 51 })?.reference.iron, 8)
  const man: NutritionProfile = { sex: 'M', age: 35, weight: 70, height: 176, level: 0 }
  assert.equal(references(man)?.reference.kcal, Math.round(753.07 - 10.83 * 35 + 6.5 * 176 + 14.1 * 70))
  assert.equal(references({ ...man, age: 71 })?.reference.calcium, 1200)
  assert.equal(references({ ...p, age: 18 }), undefined)
  assert.equal(validProfile({ ...p, height: -1 }), false)
  assert.equal(references(), undefined)
})
test('old journals upgrade and unsafe serving sizes fail to import', () => {
  const old: Partial<ReturnType<typeof emptyData>> = emptyData()
  delete old.diet
  const updated = parseRecords(JSON.stringify(old))
  assert.deepEqual(updated.diet, freshDiet())
  updated.diet = logFood(updated.diet, egg, {
    day,
    grams: 100,
    code: egg.code,
    meal: 'Breakfast',
    id: '1',
    portion: 10000,
  })
  assert.throws(() => parseRecords(JSON.stringify(updated)))
  updated.diet.entries[0].portion = 0
  assert.doesNotThrow(() => parseRecords(JSON.stringify(updated)))
  updated.diet.entries[0].grams = -12
  assert.throws(() => parseRecords(JSON.stringify(updated)))
})
