import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSeries, followingTasks, repeatDates } from '../src/lib/repetition.ts'
import { answer } from '../src/lib/assistant.ts'
import { emptyData, makeTask } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'

test('repeat rules use local days, skip weekends and anchor short months to the requested day', () => {
  assert.deepEqual(repeatDates('2028-01-31', { rule: 'monthly', count: 4 }), [
    '2028-01-31',
    '2028-02-29',
    '2028-03-31',
    '2028-04-30',
  ])
  assert.deepEqual(repeatDates('2027-01-31', { rule: 'monthly', count: 3 }), [
    '2027-01-31',
    '2027-02-28',
    '2027-03-31',
  ])
  assert.deepEqual(repeatDates('2027-01-01', { rule: 'weekdays', count: 3 }), [
    '2027-01-01',
    '2027-01-04',
    '2027-01-05',
  ])
  assert.deepEqual(repeatDates('2027-01-02', { rule: 'weekdays', count: 2 }), ['2027-01-04', '2027-01-05'])
  assert.deepEqual(repeatDates('2026-12-26', { rule: 'fortnightly', count: 2 }), ['2026-12-26', '2027-01-09'])
  assert.deepEqual(repeatDates('2027-03-13', { rule: 'daily', count: 3 }), [
    '2027-03-13',
    '2027-03-14',
    '2027-03-15',
  ])
  assert.deepEqual(repeatDates('2099-12-31', { rule: 'weekly', count: 2 }), [])
  assert.deepEqual(repeatDates('2027-02-29', { rule: 'monthly', count: 2 }), [])
  assert.deepEqual(repeatDates('2027-01-01', { rule: 'monthly', count: 1e9 }), [])
})

test('series changes can target only later unfinished dates and survive a full restore', () => {
  const day = '2027-01-01'
  const first = makeTask({ title: 'Review receipts', time: '18:00' }, day)
  const data = emptyData()
  data.tasks = createSeries(first, { rule: 'weekly', count: 5 })
  data.tasks[3].done = true
  const restored = parseRecords(JSON.stringify(data))
  assert.equal(new Set(restored.tasks.map((t) => t.id)).size, 5)
  assert.equal(new Set(restored.tasks.map((t) => t.series!.id)).size, 1)
  assert.deepEqual(
    followingTasks(restored.tasks, restored.tasks[0], '2027-01-15').map((t) => t.day),
    ['2027-01-15', '2027-01-29'],
  )
  assert.deepEqual(createSeries(restored.tasks[0], { rule: 'daily', count: 4 }), [])
  assert.deepEqual(
    createSeries({ ...first, planStep: { goal: 'read', step: '1' } }, { rule: 'daily', count: 4 }),
    [],
  )
  assert.throws(() => parseRecords(JSON.stringify(data).replace('"weekly"', '"__proto__"')))
})

test('Bloom handles weekly reviews and weekday plans without logging a transaction', () => {
  const stamp = '2027-01-03'
  const day = { data: emptyData(), stamp, now: new Date(stamp + 'T12:00:00') }
  const r = answer('Remind me to review Tally every Sunday at 7 pm for 6 weeks', day)
  assert.ok(r.action?.kind === 'task')
  assert.deepEqual(r.action.draft.repeat, { rule: 'weekly', count: 6 })
  assert.equal(r.action.draft.day, stamp)
  assert.equal(r.action.draft.title, 'Review Tally')
  assert.equal(r.action.draft.time, '19:00')
  const earlier = answer('Remind me to review Tally every Sunday at 9 am', day)
  assert.ok(earlier.action?.kind === 'task')
  assert.equal(earlier.action.draft.day, '2027-01-10')
  const next = answer('Schedule a walk every weekday at 8 am', day)
  assert.ok(next.action?.kind === 'task')
  assert.equal(next.action.draft.day, '2027-01-04')
  assert.equal(next.action.draft.repeat?.count, 5)
  assert.deepEqual(day.data.ledger.entries, [])
  assert.deepEqual(day.data.tasks, [])
})
