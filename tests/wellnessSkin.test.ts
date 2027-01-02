import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { freshSkin, type SkinEntry, type SkinRoutine } from '../src/lib/life.ts'
import {
  moveStep,
  recordSkin,
  removeProduct,
  saveProduct,
  setStep,
  skinReview,
  writeSkin,
} from '../src/lib/wellnessSkin.ts'
const today = '2027-01-02'
const cleanser = { id: 'a', name: 'A', kind: 'Cleanser' }
const item = { id: 'b', name: 'B', kind: 'Other' }
const shelf = saveProduct(saveProduct(freshSkin(), cleanser)!, item)!
const first: SkinRoutine = { id: 'step-1', slot: 'morning', productId: item.id }
const second: SkinRoutine = { id: 'step-2', slot: 'morning', productId: cleanser.id }
const night: SkinRoutine = { id: 'step-3', slot: 'evening', productId: item.id }
const setup = setStep(setStep(setStep(shelf, first)!, night)!, second)!
const observed: SkinEntry = { day: today, id: 'e', products: [item.id], note: 'Example', mood: 2 }

test('selecting products intentionally and moving a step only changes the matching routine', () => {
  assert.deepEqual(moveStep(setup, second, -1)?.routines, [second, night, first])
  assert.equal(moveStep(setup, first, -1), undefined)
  assert.equal(setStep(setup, { ...first, id: 'extra' }), undefined)
  assert.equal(setStep(setup, { ...second, productId: 'missing' }), undefined)
  assert.deepEqual(setStep(setup, undefined, first)?.routines, [night, second])
  assert.equal(saveProduct(setup, { ...item, id: 'new', name: ' ' }), undefined)
  assert.equal(setup.entries.length, 0)
})

test('unlinking a product is reversible and leaves historical check-ins intact', () => {
  const data = emptyData()
  const saved = recordSkin(setup, today, observed)!
  data.life!.skin = saved
  const op = writeSkin(saved, removeProduct(saved, item))!
  const after = op.apply(data)
  assert.deepEqual(after.life!.skin.products, [cleanser])
  assert.deepEqual(after.life!.skin.entries, [{ ...observed, products: [] }])
  assert.deepEqual(after.life!.skin.routines, [second])
  assert.deepEqual(op.undo(after), data)
  assert.deepEqual(parseRecords(JSON.stringify(op.undo(after))).life!.skin, saved)
  assert.equal(op.apply(after), after)
  assert.equal(writeSkin(saved, { ...saved, entries: [{ ...observed, note: 'x'.repeat(2001) }] }), undefined)
  assert.equal(removeProduct({ ...saved, products: [item, { ...item }] }, item), undefined)
})
test('same-day entries can be revised separately, with no implied routine, rating or products', () => {
  const initial = recordSkin(setup, today, observed)!
  const other = { ...observed, id: 'other', routineDone: true }
  const next = recordSkin(initial, today, other)!
  assert.equal(recordSkin(next, today, { ...other, day: '2027-01-03' }, other), undefined)
  assert.equal(recordSkin(next, today, { day: today, id: 'blank', products: [] }), undefined)
  assert.equal(recordSkin(next, today, { ...observed, products: ['anything'] }, observed), undefined)
  const updated = recordSkin(next, today, { ...other, mood: 4 }, other)!
  assert.equal(updated.entries[0], observed)
  assert.deepEqual(recordSkin(updated, today, undefined, updated.entries[1])?.entries, [observed])
  assert.equal(recordSkin(updated, today, undefined, other), undefined)
  const check = recordSkin(updated, today, {
    day: '2026-12-20',
    id: 'skip',
    products: [],
    routineDone: false,
  })!
  const days = skinReview(
    {
      ...check,
      entries: [...check.entries, { ...observed, day: '2026-12-19' }, { ...observed, day: '2027-02-01' }],
    },
    today,
  )
  assert.equal(days.days, 2)
  assert.equal(days.completed, 1)
  assert.equal(days.mean, 3)
  assert.equal(days.entries, 3)
})
