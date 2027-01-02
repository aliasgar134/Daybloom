import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyData, makeTask, type Task } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { createSeries, followingTasks } from '../src/lib/repetition.ts'
import { effectiveStatus, quickParse, reorderTask, toggleSubtask } from '../src/lib/taskEngine.ts'
import {
  applyTaskEdits, carryForward, planGroups, restoreRemoved, seriesEdits, undoAdded, withStatus, wouldCycle,
} from '../src/lib/productPlan.ts'

const today = '2027-01-02'
const row = (id: string, fields: Partial<Task> = {}) => makeTask({ title: 'Read ' + id, id, ...fields }, today)
const reload = (tasks: Task[]) => parseRecords(JSON.stringify({ ...emptyData(), tasks }), true).tasks

test('quick add preserves punctuation, email and URL fragments and consumes whole time units', () => {
  const parsed = quickParse('Send a@5pm.test https://site.test/#demo now! @12:05 am ~2 hours *Monday #Study #notes !!!', today)!
  assert.equal(parsed.title, 'Send a@5pm.test https://site.test/#demo now!')
  assert.equal(parsed.time, '00:05')
  assert.equal(parsed.duration, 120)
  assert.equal(parsed.day, '2027-01-04')
  assert.equal(parsed.category, 'Study')
  assert.deepEqual(parsed.tags, ['notes'])
  assert.equal(parsed.priority, 3)
  assert.equal(quickParse('Read ~20 minutes @12pm *2028-02-29', today)?.time, '12:00')
  assert.equal(reload([makeTask(parsed, today)])[0].duration, 120)
})
test('ambiguous quick inputs, dates, quantities and oversized records never enter the journal', () => {
  for (const bad of ['#Study @9am', 'Read @26:10', 'Read @11:60', 'Read @14pm', 'Read ~0m',
    'Read ~13h', 'Read @11 @12', 'Read *2027-02-29', 'Read *tomorrow *sun', 'Read #Work #Study',
    'X'.repeat(161), 'X #' + 'a'.repeat(41), 'X ' + Array.from({ length: 21 }, (_, i) => '#' + i).join(' ')]) {
    assert.equal(quickParse(bad, today), null, bad)
  }
})
test('visible keyboard and drag order survives reload without moving hidden, pinned or other sections', () => {
  const rows = [row('a'), row('b', { done: true }), row('c'), row('d', { pinned: true }), row('e', { section: 'Home' }), row('f')]
  const visible = new Set(['a', 'c', 'd', 'e', 'f'])
  const moved = reorderTask(rows, 'c', -1, visible)
  for (const index of [1, 3, 4]) assert.equal(moved[index], rows[index])
  assert.deepEqual(planGroups(reload(moved).filter(t => visible.has(t.id)))[0][1].map(t => t.id), ['d', 'c', 'a', 'f'])
  assert.equal(reorderTask(moved, 'c', 'd', visible), moved)
  const dragged = reorderTask(moved, 'f', 'c', visible)
  assert.deepEqual(planGroups(dragged.filter(t => visible.has(t.id)))[0][1].map(t => t.id), ['d', 'f', 'c', 'a'])
})
test('linked yearly goals and task status follow completion and Undo without replacing later edits', () => {
  const data = emptyData()
  data.growth.plans.push({ id: 'plan', year: '2027', title: 'Read', date: '', reason: '',
    steps: [{ id: 'one', title: 'Choose', done: false }] })
  const task = row('a', { planStep: { goal: 'plan', step: 'one' } })
  data.tasks = [task]
  const edits = [{ before: task, after: withStatus(task, 'done') }]
  const done = applyTaskEdits(data, edits)
  assert.equal(done.growth.plans[0].steps[0].done, true)
  assert.equal(applyTaskEdits(done, edits, true).growth.plans[0].steps[0].done, false)
  done.tasks[0] = { ...done.tasks[0], title: 'Changed since' }
  assert.equal(applyTaskEdits(done, edits, true).tasks[0].title, 'Changed since')
  assert.equal(effectiveStatus({ ...done.tasks[0], done: false }), 'todo')
  assert.doesNotThrow(() => parseRecords(JSON.stringify(done)))
})
test('month-end series have independent steps and editing future titles keeps their other fields', () => {
  const series = createSeries(row('a', { day: '2027-01-31', subtasks: [{ id: 's', title: 'Choose', done: true }] }),
    { rule: 'monthly', count: 4 })
  assert.deepEqual(series.map(t => t.day), ['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30'])
  assert.equal(new Set(series.map(t => t.subtasks![0].id)).size, 4)
  assert.ok(series.every(t => !t.subtasks![0].done))
  series[1] = { ...series[1], time: '17:30', notes: 'Keep' }
  series[2] = toggleSubtask(series[2], series[2].subtasks![0].id)
  const later = followingTasks(series, series[0], today)
  const edits = seriesEdits(series[0], { ...series[0], title: 'Changed' }, later)
  const after = applyTaskEdits({ ...emptyData(), tasks: series }, edits)
  assert.equal(after.tasks[1].time, '17:30')
  assert.equal(after.tasks[1].notes, 'Keep')
  assert.equal(after.tasks[2].title, 'Read a')
  assert.equal(after.tasks[3].title, 'Changed')
  assert.equal(reload(after.tasks).length, 4)
  assert.deepEqual(applyTaskEdits(after, edits, true).tasks, series)
  assert.equal(toggleSubtask(series[2], series[2].subtasks![0].id).done, false)
})
test('rollover skips collisions, waiting, complete and future tasks, and Undo respects newer changes', () => {
  const series = createSeries(row('a', { day: '2026-12-31' }), { rule: 'daily', count: 3 })
  const day = '2026-12-20'
  const tasks = [...series, row('waiting', { day, status: 'waiting' }), row('open', { day }),
    row('done', { day, done: true }), row('future', { day: '2027-03-05' })]
  const ids = new Set(tasks.map(t => t.id))
  const edits = carryForward(tasks, ids, today, today)
  assert.deepEqual(edits.map(e => e.before.id), ['open'])
  assert.equal(carryForward(tasks, ids, today, '2027-01-03').length, 2)
  assert.deepEqual(carryForward(tasks, ids, today, '2027-02-29'), [])
  const data = applyTaskEdits({ ...emptyData(), tasks }, edits)
  assert.equal(data.tasks[4].day, today)
  assert.deepEqual(applyTaskEdits(data, edits, true).tasks, tasks)
  const changed = { ...tasks[0], title: 'Keep this' }
  assert.deepEqual(undoAdded([changed, ...tasks.slice(1)], tasks), [changed])
  assert.deepEqual(restoreRemoved(tasks.slice(2), tasks, tasks.slice(0, 2)), tasks)
  assert.equal(restoreRemoved([changed], tasks, [tasks[0]])[0], changed)
})
test('dependency checks handle long paths, pre-existing cycles and missing references', () => {
  const tasks = [row('a', { dependsOn: ['b'] }), row('b', { dependsOn: ['c'] }), row('c')]
  assert.ok(wouldCycle(tasks, 'c', ['a']))
  assert.ok(!wouldCycle(tasks, 'a', ['c', 'missing']))
  assert.ok(!wouldCycle([...tasks, row('x', { dependsOn: ['x'] })], 'a', ['x']))
})
