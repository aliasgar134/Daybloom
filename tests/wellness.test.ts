import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { lastDays, offset } from '../src/lib/dates.ts'
import { parseRecords } from '../src/lib/records.ts'
import type { WearableRecord } from '../src/lib/life.ts'
import { checkinChange, pairedNights, readingsFor } from '../src/lib/wellness.ts'
import { waterChange } from '../src/lib/foodWater.ts'

const day = '2027-01-02'

test('undo changes only the fields touched, including an explicit zero', () => {
  const input = emptyData()
  const change = checkinChange(input, day, day, { steps: 0, sleep: 0, mood: 2 })!
  const next = change.apply(input)
  assert.deepEqual(parseRecords(JSON.stringify(next)).health[day], { sleep: 0, steps: 0, mood: 2 })
  const wet = waterChange(next, day, day, { kind: 'add', ml: 250 })!.apply(next)
  assert.deepEqual(change.undo(wet).health[day], { water: 250 })
  assert.equal(change.undo(next).health[day], undefined)
  const updated = checkinChange(wet, day, day, { ...wet.health[day], mood: 4 })!.apply(wet)
  assert.equal(change.undo(updated), updated)
  const cleared = checkinChange(updated, day, day, {})!
  assert.deepEqual(cleared.undo(cleared.apply(updated)), updated)
  for (const invalid of [
    { mood: 0 },
    { steps: -1 },
    { energy: 6 },
    { sleep: 1441 },
    { water: NaN },
    { water: 30001 },
    { steps: 0.5 },
  ])
    assert.equal(checkinChange(input, day, day, invalid), undefined)
  assert.equal(checkinChange(input, offset(day, 1), day, { steps: 10 }), undefined)
})

test('sleep comparison needs seven complete pairs, excludes partial, example and missing, and never splits ties', () => {
  const data = emptyData()
  const dates = lastDays(day, 8)
  for (const [i, date] of dates.entries()) {
    data.health[date] = { sleep: i < 4 ? 420 : 390 }
    data.usage[offset(date, -1)] = { source: 'manual', minutes: i < 4 ? 60 : 120, apps: [] }
  }
  const first = data.usage[offset(dates[0], -1)]
  const last = data.usage[offset(day, -1)]
  first.partial = true
  last.source = 'sample'
  assert.deepEqual(pairedNights(data, day), { count: 6 })
  first.partial = false
  const pair = pairedNights(data, day)
  assert.equal(pair.count, 7)
  assert.equal(pair.comparison?.cutoff, 60)
  assert.deepEqual(pair.comparison?.shorter, { sleep: 420, count: 4 })
  assert.deepEqual(pair.comparison?.longer, { sleep: 390, count: 3 })
  data.health[dates[1]] = {}
  assert.equal(pairedNights(data, day).comparison, undefined)
  data.health[dates[1]] = { sleep: 0 }
  assert.equal(pairedNights(data, day).comparison?.shorter.sleep, 315)
  for (const usage of Object.values(data.usage)) usage.minutes = 60
  assert.equal(pairedNights(data, day).comparison, undefined)
})
const row: WearableRecord = {
  day,
  id: 'a',
  start: day + 'T00:00:00',
  source: 'health-connect',
  metric: 'steps',
  unit: 'steps',
  value: 0,
}
test('a daily summary never absorbs its own component readings or a mismatched unit', () => {
  assert.deepEqual(readingsFor([row], offset(day, -1)), [])
  assert.equal(readingsFor([row], day)[0].reading?.value, 0)
  const interval = { ...row, id: 'b', start: day + 'T10:00:00', end: day + 'T11:00:00', value: 230 }
  for (const other of [
    row,
    { ...interval, unit: 'km' },
    { ...interval, id: 'c', end: day + 'T09:00:00' },
    interval,
  ]) {
    const result = readingsFor([interval, other], day)[0]
    assert.equal(result.reading, undefined)
    assert.ok(result.issue)
  }
  const [overlapping] = readingsFor([interval, { ...interval, id: 'c', value: 100, source: 'honor' }], day)
  assert.equal(overlapping.reading?.value, 100)
  assert.equal(overlapping.held, 1)
  assert.deepEqual(Array.from(overlapping.used), ['c'])
  const [separate] = readingsFor(
    [interval, { ...interval, id: 'c', start: day + 'T11:00:00', end: day + 'T12:00:00' }],
    day,
  )
  assert.equal(separate.reading?.value, 460)
  assert.equal(separate.held, 0)
})
test('individual sensor values do not get summed, even with many source records', () => {
  const hr = { ...row, unit: 'bpm', metric: 'heart-rate', value: 67 }
  const [one] = readingsFor([hr, { ...hr, id: 'b', value: 69, source: 'manual' }], day)
  assert.equal(one.reading?.value, 67)
  assert.equal(one.held, 1)
  const [huge] = readingsFor(
    Array.from({ length: 800 }, (_, i) => ({ ...hr, id: 'row-' + i })),
    day,
  )
  assert.equal(huge.reading, undefined)
  assert.equal(huge.rows.length, 800)
})
