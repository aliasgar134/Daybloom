import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import {
  filterFoods,
  groupOf,
  picturedIds,
  foodGroups,
  preparation,
  foodArtPath,
  thumbPageSize,
  examplePlate,
  foodSource,
} from '../src/lib/foodPresentation.ts'
import { freshDiet, popular, searchFoods, validFood, type Food } from '../src/lib/food.ts'
import { putMeal, undoMeal, restoreMeal, validFoodDay } from '../src/lib/foodChanges.ts'

const foods: Food[] = [
  ...popular,
  ...JSON.parse(readFileSync(new URL('../src/data/catalog.json', import.meta.url), 'utf8')),
]
const get = (code: string) => foods.find((f) => f.code === code)!
const day = '2027-01-01'
const root = new URL('../public/illustrations/', import.meta.url)
test('all 7,448 SR Legacy rows and 20 recipe examples are valid, unique and have illustration or fallback', () => {
  assert.equal(foods.filter((f) => f.group >= 0).length, 7448)
  assert.equal(foods.filter((f) => f.group === -1).length, 20)
  assert.equal(foods.length, new Set(foods.map((f) => f.code)).size)
  for (const food of foods) {
    assert.ok(validFood(food), food.code)
    assert.ok(foodGroups[groupOf(food)])
    const image = foodArtPath(food)
    if (image) assert.match(image, /^\/illustrations\/food-[a-z0-9-]+\.webp$/)
  }
  assert.equal(foods.filter((f) => foodArtPath(f)).length, 32)
  assert.equal(groupOf({ group: 98 }), 'other')
  assert.deepEqual(
    examplePlate(get('milk-smoothie')).map((f) => f.code),
    ['173944', '171265', '170162'],
  )
})
test('source, pixel size, hash, metadata and byte budgets agree with the register', () => {
  const register = readFileSync(new URL('../docs/food-wellness/Artwork.md', import.meta.url), 'utf8')
  const files = readdirSync(root)
    .filter((name) => name.startsWith('food-'))
    .sort()
  assert.deepEqual(files, picturedIds.map((id) => 'food-' + id + '.webp').sort())
  let total = 0
  for (const id of picturedIds) {
    const food = get(id)
    const path = foodArtPath(food)!
    assert.equal(path, '/illustrations/food-' + id + '.webp')
    const bytes = readFileSync(new URL('food-' + id + '.webp', root))
    const row = register.split('\n').find((line) => line.startsWith('| ' + id + ' | '))!
    assert.ok(row.includes(food.name))
    assert.ok(row.includes(createHash('sha256').update(bytes).digest('hex')))
    assert.ok(row.includes('DB | ' + bytes.length + ' |'))
    assert.equal(bytes.toString('ascii', 8, 16), 'WEBPVP8X')
    assert.equal(bytes.readUIntLE(24, 3) + 1, 184)
    assert.equal(bytes.readUIntLE(27, 3) + 1, 184)
    assert.equal(bytes[20] & (0x20 | 0x08 | 0x04 | 0x02), 0, 'no ICC, EXIF, XMP or animation')
    assert.ok(bytes.length < 16 * 1024)
    total += bytes.length
  }
  assert.ok(total < 300 * 1024)
  assert.ok(thumbPageSize * 184 * 184 * 4 < 1.6 * 1024 * 1024)
})
test('unknown and conflicting IDs never point to a local or remote illustration', () => {
  const egg = get('173424')
  for (const code of [
    'https://invalid.test/x',
    '../../notes',
    'constructor',
    '__proto__',
    '173424/../171844',
  ]) {
    const food = { ...egg, code, group: -2 }
    assert.equal(foodArtPath(food), undefined)
    assert.doesNotThrow(() => searchFoods('egg', freshDiet(), [food]))
  }
  assert.equal(foodArtPath({ ...egg, name: 'Unrelated label' }), undefined)
  assert.equal(foodArtPath({ ...egg, group: -2 }), undefined)
  assert.equal(foodArtPath(get('tadka')), '/illustrations/food-tadka.webp')
  assert.equal(foodArtPath(get('172421')), undefined)
})
test('preparation filters reflect actual labels and keep the precise ID', () => {
  assert.deepEqual(
    filterFoods([get('168878'), get('171844')], 'grains', 'Cooked').map((f) => f.code),
    ['168878'],
  )
  assert.deepEqual(preparation(get('168409')), ['Raw'])
  assert.ok(!preparation({ ...get('171477'), name: 'Cooked with dry heat' }).includes('Dried'))
  assert.ok(!preparation({ ...get('171477'), name: 'Uncooked' }).includes('Cooked'))
  assert.match(foodSource(get('168878')), /FDC 168878 · Cooked/)
  assert.equal(searchFoods('dal-chawal', freshDiet(), foods)[0].code, 'dal-chawal')
  assert.equal(
    searchFoods('paneer', freshDiet(), foods).some((f) => f.code === '168409'),
    false,
  )
})
test('undo survives equal entries, protects later edits, and never revives a deleted source', () => {
  const egg = get('173424')
  const a = { id: 'a', code: egg.code, grams: 50, day, meal: 'Breakfast', portion: 0 } as const
  const b = { ...a, id: 'b' }
  const first = putMeal(freshDiet(), egg, a, day)
  const pair = putMeal(first, egg, b, day)
  const edit = { ...b, grams: 75 }
  const changed = putMeal(pair, egg, edit, day, b)
  assert.equal(undoMeal(changed, b), changed)
  assert.deepEqual(undoMeal(changed, edit, b), pair)
  assert.deepEqual(undoMeal(pair, b), first)
  assert.deepEqual(restoreMeal(undoMeal(pair, a), a, 0), pair)
  assert.deepEqual(restoreMeal(freshDiet(), a, 0), freshDiet())
  assert.equal(restoreMeal(first, a, 0), first)
  for (const draft of [
    { ...b, grams: Infinity },
    { ...b, day: '2027-01-02' },
    { ...b, portion: 100 },
    { ...b, id: 'a' },
  ])
    assert.equal(putMeal(first, egg, draft, day), first)
  assert.equal(validFoodDay('2027-02-29'), false)
})
