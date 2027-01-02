import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { freshDiet, popular } from '../src/lib/food.ts'
import { undoMeal } from '../src/lib/foodChanges.ts'
import { freshMealPlan, validMealPlan, type PlanSlot, type Recipe } from '../src/lib/mealPlan.ts'
import {
  addToPlan,
  describeSlot,
  menuFor,
  plannedOn,
  planWrite,
  putRecipe,
  recipeInUse,
  reviseSlot,
  shopping,
  stillNeed,
  shoppingWeight,
} from '../src/lib/foodPlanning.ts'
import {
  available,
  freshKitchen,
  newSupply,
  prepareBatch,
  remaining,
  reverseSupply,
  setStock,
  takeBatch,
  useSupply,
} from '../src/lib/foodKitchen.ts'

const day = '2027-01-02',
  tomorrow = '2027-01-03'
const menu = menuFor(popular, freshDiet())
const code = '172421'
const recipe: Recipe = {
  id: 'bowl',
  name: 'Lentil bowl',
  parts: [{ grams: 300, code }],
  rawGrams: 300,
  cookedGrams: 450,
  portions: 3,
  created: day,
}
const half: PlanSlot = { meal: 'Lunch', recipeId: recipe.id, portions: 0.5 }
const dish = () => putRecipe(freshMealPlan(), recipe, menu)!

test('a half serving uses cooked weight for logging and ingredient weight for shopping', () => {
  const planned = addToPlan(dish(), day, [half])!
  assert.equal(recipeInUse(planned, recipe.id), true)
  assert.equal(describeSlot(planned, day, half, menu)?.entry.grams, 75)
  assert.deepEqual(
    shopping(planned, [day, day], menu).items.map((i) => [i.code, i.grams]),
    [[code, 50]],
  )
  const repeated = addToPlan(planned, tomorrow, [half, { meal: 'Dinner', code, grams: 60.75 }])!
  assert.equal(shopping(repeated, [tomorrow, day], menu).items[0].grams, 160.75)
  assert.equal(shopping(repeated, [tomorrow], new Map()).missing.length, 2)
  assert.equal(validMealPlan(repeated), true)
  assert.equal(plannedOn(planned, tomorrow).length, 0)
  assert.equal(putRecipe(planned, { ...recipe, rawGrams: 100 }, menu, recipe), undefined)
  assert.equal(
    putRecipe(planned, { ...recipe, parts: [{ code: 'missing', grams: 300 }] }, menu, recipe),
    undefined,
  )
  assert.equal(putRecipe(planned, recipe, menu), undefined)
  assert.equal(putRecipe(planned, recipe, menu, { ...recipe }), undefined)
  const large = addToPlan(planned, day, [{ ...half, portions: 25 }])!
  assert.equal(putRecipe(large, { ...recipe, cookedGrams: 1800 }, menu, recipe), undefined)
})

test('duplicate-looking planned entries are individually addressable, with bounded whole-day copies', () => {
  const plan = addToPlan(dish(), day, [half, half])!
  const [a, b] = plannedOn(plan, day)
  assert.notEqual(a.slot, b.slot)
  assert.equal(reviseSlot(plan, 0, 1, a.slot), undefined)
  const edited = reviseSlot(plan, 0, 1, b.slot, { ...half, portions: 2 })!
  assert.equal(edited.plan[0].slots[0], a.slot)
  assert.equal(edited.plan[0].slots[1].portions, 2)
  assert.equal(reviseSlot(edited, 0, 1, b.slot), undefined)
  const removed = reviseSlot(edited, 0, 0, a.slot)!
  assert.deepEqual(removed.plan[0].slots, [{ ...half, portions: 2 }])
  const withExtraRow = { ...plan, plan: [...plan.plan, ...removed.plan] }
  assert.equal(plannedOn(withExtraRow, day).length, 3)
  assert.equal(addToPlan(withExtraRow, day, Array(10).fill(half)), undefined)
  assert.equal(addToPlan(plan, '2027-02-29', [half]), undefined)
  assert.equal(addToPlan(plan, day, [{ ...half, portions: 0 }]), undefined)
})

test('applying or undoing a plan preserves independent edits and a restored journal round-trips', () => {
  const data = emptyData()
  const base = data.life!.mealPlan
  const saved = addToPlan(putRecipe(base, recipe, menu)!, day, [half])!
  const op = planWrite(base, saved)!
  const result = op.apply(data)
  assert.equal(op.apply(result), result)
  const check = planWrite(saved, { ...saved, checked: [code] })!
  const checked = check.apply(result)
  assert.deepEqual(
    parseRecords(JSON.stringify(parseRecords(JSON.stringify(checked)))).life?.mealPlan,
    checked.life?.mealPlan,
  )
  const withWater = {
    ...checked,
    life: { ...checked.life!, mealPlan: { ...checked.life!.mealPlan, water: { [day]: 350 } } },
  }
  assert.deepEqual(op.undo(withWater).life?.mealPlan, { ...base, checked: [code], water: { [day]: 350 } })
  const further = planWrite(saved, addToPlan(saved, tomorrow, [half]))!.apply(result)
  assert.equal(op.undo(further), further)
  assert.equal(planWrite(base, { ...base, water: { [day]: 600 } }), undefined)
  assert.equal(planWrite(base, base), undefined)
  assert.equal(result.diet, data.diet)
})

test('pantry quantities use the same unit with bounded precision and an explicit zero reset', () => {
  const { pantry } = freshKitchen()
  const next = setStock(pantry, code, 19.754)!
  assert.equal(stillNeed(50, next.get(code)!), 30.246)
  assert.equal(stillNeed(10, next.get(code)!), 0)
  assert.equal(shoppingWeight(175 / 6), '≈ 29.2 g')
  assert.equal(shoppingWeight(stillNeed(0.000025, 0)), '<0.001 g')
  assert.equal(shopping(addToPlan(dish(), day, [half])!, [day], new Map()).items.length, 0)
  assert.equal(setStock(next, code, 0)?.size, 0)
  assert.equal(pantry.size, 0)
  for (const n of [-1, 50001, Infinity, NaN, 0.0001]) assert.equal(setStock(next, code, n), undefined)
})
test('batch debits reflect exact diary edits, deletions and undo, independently of the current recipe', () => {
  const diet = freshDiet()
  assert.equal(prepareBatch(recipe, menu, day, day, 451, 'batch'), undefined)
  assert.equal(prepareBatch(recipe, menu, tomorrow, day, 100, 'batch'), undefined)
  const batch = prepareBatch(recipe, menu, day, day, 180, 'batch')!
  assert.equal(takeBatch(batch, diet, day, day, 'Dinner', 181, 'a'), undefined)
  assert.equal(takeBatch(batch, diet, tomorrow, day, 'Dinner', 100, 'a'), undefined)
  const first = takeBatch(batch, diet, day, day, 'Dinner', 60, 'a')!
  const second = takeBatch(first.batch, first.diet, day, day, 'Dinner', 60, 'b')!
  assert.equal(remaining(second.batch, second.diet), 60)
  const revised = {
    ...second.diet,
    entries: second.diet.entries.map((e) => (e.id === 'a' ? { ...e, grams: 148 } : e)),
  }
  assert.equal(remaining(second.batch, revised), -28)
  assert.equal(takeBatch(second.batch, revised, day, day, 'Dinner', 1, 'c'), undefined)
  assert.equal(remaining(second.batch, undoMeal(revised, second.entry)), 32)
  assert.equal(remaining(second.batch, undoMeal(first.diet, first.entry)), 180)
  assert.equal(remaining(second.batch, diet), 180)
  assert.equal(remaining(first.batch, first.diet), 120)
})
test('optional label log only accepts explicitly entered quantities and times and reverses one use', () => {
  const supply = newSupply('item', 'Example label', 'units', 'As printed', 3.5)!
  assert.equal(supply.uses.length, 0)
  const first = useSupply(supply, 'a', day, day, 0.25, '08:35')!
  const second = useSupply(first, 'b', day, day, 0.25)!
  assert.equal(available(second), 3)
  assert.deepEqual(reverseSupply(second, 'b'), first)
  assert.deepEqual(second.uses[1], { id: 'b', day, amount: 0.25 })
  assert.equal(useSupply(first, 'a', day, day, 0.25), undefined)
  assert.equal(useSupply(first, 'b', tomorrow, day, 0.25), undefined)
  assert.equal(useSupply(first, 'b', day, day, 0.25, '24:59'), undefined)
  for (const n of [4, 0.0001, -1, 0, Infinity, NaN])
    assert.equal(useSupply(first, 'b', day, day, n), undefined)
  assert.equal(newSupply('x', '', 'units', '', 5), undefined)
})
