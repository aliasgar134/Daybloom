import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { everyDay, goalOn, habitStats, isScheduled, logHabit, mark, runs, setGoal, type Habit } from '../src/lib/growth.ts'
import { addProgress, quantBuckets, quantTotals, setStep, strength, toggleToday, weekTallies } from '../src/lib/streak.ts'
import { applyHabitEdits, avoidBreakdown, habitRewards, historyMonth, restEdits } from '../src/lib/productHabits.ts'

const day = '2027-01-02'
function habit(overrides: Partial<Habit> = {}): Habit {
  return { id: 'routine', name: 'Get ready', kind: 'build', target: 1, unit: '', days: [...everyDay],
    start: '2026-12-20', entries: {}, pauses: [], reason: '', ...overrides }
}
function roundTrip(h: Habit, version = 2) {
  const data = emptyData()
  data.growth.habits = [h]
  const restored = parseRecords(JSON.stringify({ ...data, version }), true)
  assert.deepEqual(restored.ledger, data.ledger)
  return parseRecords(JSON.stringify(restored), true).growth.habits[0]
}

test('partial and completed checklists survive v1 and v2 reloads with time, cost and notes intact', () => {
  const log = { at: '07:05', cost: 12.5, note: 'Outside' }
  const h = habit({ steps: [{ id: 'a', title: 'Shirt' }, { id: 'b', title: 'Bag' }], entries: { [day]: log } })
  for (const version of [1, 2]) {
    const partial = roundTrip(setStep(h, day, 'a', true), version)
    assert.deepEqual(partial.entries[day], { ...log, steps: ['a'] })
    assert.equal(mark(partial, day), 'part')
    const done = roundTrip(setStep(partial, day, 'b', true), version)
    assert.deepEqual(done.entries[day], { ...log, steps: ['a', 'b'], value: 1 })
    assert.equal(mark(done, day), 'done')
    const cleared = roundTrip(toggleToday(done, day), version)
    assert.deepEqual(cleared.entries[day], { cost: log.cost, note: log.note })
    assert.equal(mark(cleared, day), 'open')
    assert.equal(roundTrip(toggleToday(h, day)).entries[day].value, 1)
  }
})
test('monthly intervals preserve month ends, including leap years and the new year', () => {
  const h = habit({ start: '2027-12-31', schedule: { unit: 'months', interval: 2 } })
  for (const date of ['2027-12-31', '2028-02-29', '2028-04-30', '2028-10-31', '2029-02-28'])
    assert.ok(isScheduled(h, date), date)
  for (const date of ['2027-12-24', '2028-01-31', '2028-02-28', '2028-03-31'])
    assert.ok(!isScheduled(h, date), date)
  assert.equal(historyMonth(h, '2028-02', '2028-02-12').length, 29)
  assert.equal(historyMonth(h, '2028-02', '2028-02-12').at(-1)?.future, true)
})
test('rolling intervals re-anchor on the last completion and re-evaluate corrections', () => {
  let h = habit({ start: day, schedule: { unit: 'days', interval: 3, fromLastDone: true } })
  assert.equal(mark(h, '2027-01-03'), 'open')
  h = logHabit(h, '2027-01-03', { value: 1 })
  assert.equal(mark(h, '2027-01-05'), 'off')
  assert.equal(mark(h, '2027-01-06'), 'open')
  h = logHabit(h, '2027-01-06', { rest: true })
  assert.equal(mark(h, '2027-01-07'), 'open')
  h = logHabit(h, '2027-01-03', {})
  assert.equal(mark(h, '2027-01-05'), 'open')
})
test('backdated targets, same-day edits and explicit zero under a cap survive reload', () => {
  const base = habit({ kind: 'count', unit: 'pages', target: 3,
    entries: { '2026-12-22': { value: 3 }, '2027-01-01': { value: 4 }, [day]: { value: 0 }, '2027-01-03': { value: 99 } } })
  let h = setGoal(base, day, 12)
  h = setGoal(setGoal(h, '2026-12-25', 5), day, 8)
  h = roundTrip(h)
  assert.equal(h.goalHistory?.length, 3)
  assert.equal(goalOn(h, day).target, 8)
  assert.equal(mark(h, '2026-12-22'), 'done')
  assert.equal(mark(h, '2027-01-01'), 'part')
  const capped = { ...h, atMost: true }
  assert.equal(mark(capped, day), 'done')
  assert.equal(mark(addProgress(capped, day, 9), day), 'miss')
  assert.equal(quantTotals(capped, day).goalDays, 3)
  assert.equal(quantTotals(capped, day).total, 7)
  assert.equal(quantBuckets(capped, day, 'year')[0].value, 4)
  assert.equal(habitStats(capped, day).total, 7)
  assert.equal(quantBuckets(capped, day, 'month')[2].future, true)
  assert.equal(mark(habit({ ...capped, entries: {} }), day), 'open')
})
test('a break skips existing logs, notes, costs, archived, unscheduled and paused days', () => {
  const h = habit({ entries: { '2027-01-01': { value: 1 }, '2027-01-03': { note: 'A' }, '2027-01-04': { cost: 0 } } })
  const list = [h, habit({ id: 'a', archived: true }), habit({ id: 'b', pauses: [{ start: day }] }),
    habit({ id: 'c', days: [5] })]
  const edits = restEdits(list, day, 3)
  assert.deepEqual(edits.map(e => e.id), ['routine'])
  const changed = applyHabitEdits(list, edits)
  assert.equal(roundTrip(changed[0]).entries[day].rest, true)
  assert.equal(runs(changed[0], day).current, 1)
  assert.equal(weekTallies(changed, day)[0].scheduled, 0)
  assert.deepEqual(applyHabitEdits(changed, edits, true), list)
  assert.deepEqual(applyHabitEdits(changed, restEdits(changed, day, 1, true)), list)
  const edited = logHabit({ ...changed[0], name: 'Edited' }, day, { value: 1 })
  assert.equal(applyHabitEdits([edited], edits, true)[0], edited)
  assert.deepEqual(restEdits(list, day, 32), [])
})
test('only explicit completions earn petals and a corrected day reduces the total', () => {
  const h = habit({ kind: 'avoid', entries: { '2026-12-27': { value: 1 }, '2026-12-31': { value: 0 }, '2027-01-01': { rest: true } } })
  assert.deepEqual(avoidBreakdown(h, '2026-12-31', day), { kept: 0, slips: 1, open: 1 })
  assert.equal(strength(habit({ kind: 'avoid' }), day), 0)
  const done = logHabit(h, day, { value: 1 })
  const all = Array.from({ length: 7 }, (_, i) => ({ ...done, id: String(i) }))
  assert.deepEqual(habitRewards(all, day), { today: 7, week: 7, petals: 0, blooms: 1 })
  assert.equal(habitRewards([...all.slice(1), h], day).week, 6)
  assert.equal(habitRewards(all, '2027-01-04').week, 0)
})
