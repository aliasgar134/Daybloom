import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { nutritionSummary } from '../src/lib/foodReport.ts'
import { waterChange } from '../src/lib/foodWater.ts'
import { allowedInterval, intervalChange, mealInterval } from '../src/lib/foodIntervals.ts'
import { popular } from '../src/lib/food.ts'

const day = '2027-01-02'
const previous = '2027-01-01'
test('health water adds are reversible without losing another check-in or turning missing into zero', () => {
  const input = emptyData()
  const change = waterChange(input, day, day, { kind: 'add', ml: 250 })!
  const logged = change.apply(input)
  assert.equal(nutritionSummary(logged, day).waterMl, 250)
  assert.equal(change.apply(logged), logged)
  logged.health[day].mood = 3
  assert.deepEqual(change.undo(logged).health[day], { mood: 3 })
  assert.equal(nutritionSummary(change.undo(logged), day).waterMl, undefined)
  const zero = waterChange(logged, day, day, { kind: 'set', ml: 0 })!.apply(logged)
  assert.equal(nutritionSummary(zero, day).waterMl, 0)
  assert.equal(change.undo(zero), zero)
  assert.equal(waterChange(zero, day, day, { kind: 'clear' })!.apply(zero).health[day].water, undefined)
})
test('pending planner water only moves on request, exactly once, with bounds and undo', () => {
  const input = emptyData()
  input.life!.mealPlan.water[previous] = 500
  input.health[previous] = { water: 200, steps: 5000 }
  assert.equal(nutritionSummary(input, previous).waterMl, 200)
  const change = waterChange(input, previous, day, { kind: 'move' })!
  const after = change.apply(input)
  assert.equal(nutritionSummary(after, previous).waterMl, 700)
  assert.equal(waterChange(after, previous, day, { kind: 'move' }), undefined)
  assert.deepEqual(change.undo(after), input)
  assert.equal(parseRecords(JSON.stringify(after)).health[previous].water, 700)
  const discard = waterChange(input, previous, day, { kind: 'discard' })!
  assert.equal(discard.apply(input).health[previous].water, 200)
  assert.deepEqual(discard.undo(discard.apply(input)), input)
  input.health[previous].water = 29600
  assert.equal(waterChange(input, previous, day, { kind: 'move' }), undefined)
  for (const ml of [0, -100, 99.5, Infinity, NaN, 401])
    assert.equal(waterChange(input, previous, day, { kind: 'add', ml }), undefined)
  assert.equal(waterChange(input, day, previous, { kind: 'add', ml: 100 }), undefined)
})
test('existing meal blocks restore with their exact entry and preserve unrelated plans', () => {
  const input = emptyData()
  input.diet.foods = [popular[0]]
  const meal = { id: 'm', day, meal: 'Breakfast', code: popular[0].code, grams: 123 } as const
  input.diet.entries = [meal]
  const block = {
    id: 'b',
    day,
    kind: 'meal',
    title: 'Breakfast',
    start: '09:10',
    end: '09:25',
    refId: meal.id,
  } as const
  input.life!.blocks = [{ ...block, id: 'unrelated', kind: 'task' }]
  assert.equal(mealInterval(input, meal), undefined)
  const edit = intervalChange(input, undefined, block)!
  const saved = edit.apply(input)
  const reloaded = parseRecords(JSON.stringify(saved))
  assert.deepEqual(mealInterval(reloaded, meal), block)
  assert.deepEqual(edit.undo(saved), input)
  const move = intervalChange(saved, block, { ...block, day: previous })!
  assert.deepEqual(move.undo(move.apply(saved)), saved)
  const clear = intervalChange(saved, block, undefined)!
  assert.deepEqual(clear.apply(saved).life!.blocks, input.life!.blocks)
  assert.deepEqual(clear.undo(clear.apply(saved)), saved)
  assert.equal(intervalChange(saved, undefined, block), undefined)
  assert.equal(intervalChange(input, undefined, { ...block, end: '05:55' }), undefined)
  for (const [a, b] of [
    ['', ''],
    ['08:00', '08:00'],
    ['23:00', '00:00'],
    ['24:00', '25:01'],
    ['08:62', '09:02'],
  ])
    assert.ok(!allowedInterval(a, b))
})
