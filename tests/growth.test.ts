import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  dailyHabits,
  everyDay,
  freshGrowth,
  logHabit,
  mark,
  monthCells,
  monthShift,
  paused,
  runs,
  togglePause,
  type Habit,
} from '../src/lib/growth.ts'
import { emptyData, makeTask, putTask } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
const sample: Habit = {
  id: 'walk',
  name: 'Walk',
  kind: 'build',
  target: 1,
  start: '2026-12-25',
  days: everyDay,
  reason: '',
  unit: '',
  pauses: [],
  entries: {},
}
const day = '2027-01-01'
test('streaks respect weekdays, partial progress, skipped days and backfills', () => {
  const h = {
    ...sample,
    kind: 'count' as const,
    target: 4,
    unit: 'minutes',
    days: [1, 3, 5],
    entries: { '2026-12-28': { value: 4 }, '2026-12-30': { value: 5 }, [day]: { value: 2 } },
  }
  assert.equal(mark(h, '2026-12-31'), 'off')
  assert.equal(mark(h, day), 'part')
  assert.equal(runs(h, day).current, 2)
  assert.equal(runs(h, '2027-01-02').current, 0)
  assert.equal(runs(h, '2027-01-02').best, 2)
  const completed = logHabit(h, day, { value: 4, note: 'A good start' })
  assert.equal(runs(completed, '2027-01-02').current, 3)
  const rest = logHabit(completed, day, { rest: true })
  assert.equal(mark(rest, day), 'rest')
  assert.equal(runs(rest, '2027-01-02').current, 2)
  assert.equal(dailyHabits({ ...freshGrowth(), habits: [rest] }, day).count, 0)
})
test('avoid habits require an explicit success. Slips never erase previous history', () => {
  const h = logHabit({ ...sample, kind: 'avoid' }, '2026-12-31', { value: 1 })
  assert.equal(runs(h, day).done, 1)
  assert.equal(mark(h, day), 'open')
  assert.equal(runs(h, '2027-01-02').current, 0)
  assert.equal(runs(logHabit(h, day, { value: 0 }), day).current, 0)
  const stopped = togglePause(h, day)
  assert.ok(paused(stopped))
  assert.equal(runs(stopped, '2027-02-12').current, 1)
  const resumed = togglePause(stopped, '2027-02-12')
  assert.equal(mark(resumed, '2027-02-11'), 'pause')
  assert.equal(mark(resumed, '2027-02-12'), 'open')
  assert.equal(runs(resumed, '2027-02-12').current, 1)
  assert.equal(togglePause(stopped, day).pauses.length, 0)
})
test('calendar covers all month lengths and clamps jumps across years', () => {
  assert.equal(monthCells('2027-01-08')[0], '2026-12-28')
  assert.equal(monthCells('2027-01-08').at(-1), '2027-01-31')
  assert.equal(monthCells('2027-05-08').length, 42)
  assert.equal(monthShift('2028-01-31', 1), '2028-02-29')
  assert.equal(monthShift('2028-01-31', -1), '2027-12-31')
})
test('checking off a linked task completes a step and journals reject corrupt schedule data', () => {
  const d = emptyData()
  d.growth.plans.push({
    id: 'p',
    title: 'Read',
    reason: '',
    year: '2027',
    date: '',
    steps: [{ id: 's', title: 'Select a book', done: false }],
  })
  const after = putTask(
    d,
    makeTask({ title: 'Select a book', done: true, planStep: { goal: 'p', step: 's' } }, day),
  )
  assert.equal(after.growth.plans[0].steps[0].done, true)
  assert.doesNotThrow(() => parseRecords(JSON.stringify(after)))
  after.growth.habits = [{ ...sample, days: [9] }]
  assert.throws(() => parseRecords(JSON.stringify(after)))
})
