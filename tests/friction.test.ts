import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as Fr from '../src/lib/friction.ts'
import type { Task } from '../src/lib/model.ts'

const task = (over: Partial<Task>): Task =>
  ({ id: 't', title: 'x', category: 'work', day: '2027-01-01', time: '09:00', duration: 30, important: false, done: false, notes: '', ...over }) as Task
const at = (h: number, m = 0, day = 1) => new Date(2027, 0, day, h, m).getTime()

test('priority task: important open tasks first, overdue counts, done ignored, future ignored', () => {
  const tasks = [
    task({ id: 'a', day: '2027-01-01', time: '10:00' }),
    task({ id: 'b', day: '2027-01-01', time: '08:00', important: true }),
    task({ id: 'c', day: '2026-12-30', important: false }),
    task({ id: 'd', day: '2027-01-01', important: true, done: true }),
    task({ id: 'e', day: '2027-01-09', important: true }),
  ]
  assert.equal(Fr.priorityTask(tasks, '2027-01-01')?.id, 'b')
  assert.equal(Fr.priorityTask([task({ id: 'x', day: '2027-01-09' })], '2027-01-01'), null)
  assert.equal(Fr.priorityTask([], '2027-01-01'), null)
})

test('water step adds a fixed amount, is capped, and keeps other fields', () => {
  const h = Fr.addWater({ '2027-01-01': { energy: 3, water: 1900 } }, '2027-01-01')
  assert.equal(h['2027-01-01'].water, 2150)
  assert.equal(h['2027-01-01'].energy, 3)
  const capped = Fr.addWater({ '2027-01-01': { water: 4990 } }, '2027-01-01')
  assert.equal(capped['2027-01-01'].water, Fr.maxWaterMl)
  assert.equal(Fr.addWater({}, '2027-01-02')['2027-01-02'].water, Fr.waterStepMl)
})

test('parking lot keeps links as plain text, bounds length and size, and never opens anything', () => {
  const r = Fr.parkNote([], '  read   https://example.com/x  later ', 1000, 'p1')
  assert.equal(r.ok, true)
  assert.equal(r.list[0].text, 'read https://example.com/x later')
  assert.equal(Fr.parkNote([], '   ', 1, 'p').ok, false)
  assert.equal(Fr.parkNote([], 'x'.repeat(Fr.maxParkedText + 1), 1, 'p').ok, false)
  const full = Array.from({ length: Fr.maxParked }, (_, i) => ({ id: String(i), text: 'a', at: i, reviewed: false }))
  assert.equal(Fr.parkNote(full, 'more', 1, 'p').ok, false)
  const reviewed = Fr.setParkedReviewed(r.list, 'p1', true)
  assert.equal(reviewed[0].reviewed, true)
})

test('wind-down: after 21:00, or after 18:00 only when energy is very low or low', () => {
  assert.equal(Fr.windDownActive(new Date(2027, 0, 1, 20, 59)), false)
  assert.equal(Fr.windDownActive(new Date(2027, 0, 1, 21, 0)), true)
  assert.equal(Fr.windDownActive(new Date(2027, 0, 1, 19, 0), 2), true)
  assert.equal(Fr.windDownActive(new Date(2027, 0, 1, 19, 0), 3), false)
  assert.equal(Fr.windDownActive(new Date(2027, 0, 1, 19, 0)), false) // no check-in: no guess
  assert.equal(Fr.windDownActive(new Date(2027, 0, 1, 17, 0), 1), false)
})

test("tomorrow's plan: tomorrow's tasks first, at most three, done tasks left out", () => {
  const tasks = [
    task({ id: 'a', day: '2027-01-02', time: '09:00' }),
    task({ id: 'b', day: '2027-01-05', important: true }),
    task({ id: 'c', day: '2027-01-02', done: true }),
    task({ id: 'd', day: '2027-01-02', time: '07:00' }),
    task({ id: 'e', day: '2027-01-06' }),
  ]
  const plan = Fr.tomorrowPlan(tasks, '2027-01-01')
  assert.deepEqual(plan.map((t) => t.id), ['d', 'a', 'b'])
})

test('intents: bounded, and the weekly summary shows counts, sample size, and never overclaims', () => {
  let list: Fr.Intent[] = []
  const now = at(21, 0, 8)
  for (let i = 0; i < 3; i++) list = Fr.recordIntent(list, 'boredom', at(21, i, 7))
  let s = Fr.weeklyIntentSummary(list, now)
  assert.equal(s.total, 3)
  assert.equal(s.enough, false)
  assert.match(Fr.summaryText(s), /Not enough tagged breaks yet: 3 of the 5 needed/)
  for (let i = 0; i < 4; i++) list = Fr.recordIntent(list, 'work', at(9, i, 6))
  s = Fr.weeklyIntentSummary(list, now)
  assert.equal(s.total, 7)
  assert.equal(s.enough, true)
  assert.equal(s.byTag.work, 4)
  const text = Fr.summaryText(s)
  assert.match(text, /not proof of cause/)
  assert.match(text, /Most common tag: work \(4\)/)
  assert.equal(Fr.weeklyIntentSummary(list, at(21, 0, 30)).total, 0) // older than seven days drops out
  assert.equal(Fr.recordIntent(Array.from({ length: Fr.maxIntents }, (_, i) => ({ t: i, tag: 'rest' as const })), 'rest', 1).length, Fr.maxIntents)
})
