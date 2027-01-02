import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyData, makeTask } from '../src/lib/model.ts'
import { createSeries } from '../src/lib/repetition.ts'
import { calendarIndex, calendarKey, changeDailyNote, firstDate, lastDate, openAgenda, upcomingSeries } from '../src/lib/productCalendar.ts'

const today = '2027-01-02'

test('calendar keys move by local dates across months, years and the Monday boundary', () => {
  assert.equal(calendarKey(today, 'Home'), '2026-12-28')
  assert.equal(calendarKey(today, 'End'), '2027-01-03')
  assert.equal(calendarKey('2028-02-29', 'PageUp', true), '2027-02-28')
  assert.equal(calendarKey('2028-01-31', 'PageDown'), '2028-02-29')
  assert.equal(calendarKey('2027-03-14', 'ArrowRight'), '2027-03-15')
  assert.equal(calendarKey('2027-11-07', 'ArrowDown'), '2027-11-14')
  assert.equal(calendarKey(firstDate, 'ArrowUp'), firstDate)
  assert.equal(calendarKey(lastDate, 'End'), lastDate)
  assert.equal(calendarKey(lastDate, 'PageDown', true), lastDate)
  assert.equal(calendarKey(today, 'Tab'), null)
})

test('month, week, day and agenda share real occurrences and include goal tasks, excluding templates', () => {
  const base = makeTask({ title: 'Visit', time: '10:30' }, today)
  const repeats = createSeries(base, { rule: 'weekly', count: 3 })
  const linked = makeTask({ title: 'Goal', planStep: { goal: 'a', step: 'b' }, time: '09:15' }, today)
  const done = makeTask({ title: 'Done', done: true }, today)
  const template = makeTask({ title: 'Hidden', template: true }, today)
  const list = [done, repeats[1], template, linked, repeats[2], repeats[0]]
  const { days, series } = calendarIndex(list)
  assert.deepEqual(days.get(today), [linked, repeats[0], done])
  assert.deepEqual(openAgenda(days, today), [linked, ...repeats])
  assert.deepEqual(openAgenda(days, '2027-01-03'), repeats.slice(1))
  assert.equal(upcomingSeries(series, '2027-01-03')[0].first, repeats[1])
  assert.deepEqual(upcomingSeries(series, today)[0].next, repeats)
  assert.equal(list[0], done)
})

test('a daily note undo cannot erase an intervening edit or a note on a different day', () => {
  const data = emptyData()
  const a = changeDailyNote(data, today, undefined, 'Visit library')
  const b = changeDailyNote(a, '2027-01-03', undefined, 'Return book')
  const c = changeDailyNote(b, today, 'Visit library', 'Changed today')
  assert.equal(changeDailyNote(c, today, 'Visit library', undefined), c)
  assert.deepEqual(changeDailyNote(b, today, 'Visit library', undefined).growth.notes, { '2027-01-03': 'Return book' })
  assert.equal(changeDailyNote(c, '2027-02-29', undefined, 'Not a date'), c)
  assert.equal(changeDailyNote(c, '2027-02-01', undefined, 'x'.repeat(3001)), c)
  assert.deepEqual(data.growth.notes, {})
})
