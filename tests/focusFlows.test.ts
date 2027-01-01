import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as F from '../src/lib/focusRules.ts'
import { limitStats, type AppLimit } from '../src/lib/limits.ts'
import { emptyData, type Usage } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'

// Each flow runs the real transitions and a JSON round trip, the way the app stores
// state between reloads. Times are local, in the runner’s zone.
const at = (h: number, m = 0, s = 0, day = 1) => new Date(2027, 0, day, h, m, s).getTime()
const reload = (s: F.FocusState): F.FocusState => JSON.parse(JSON.stringify(s))
const must = (r: F.Result) => {
  if (!r.ok) throw new Error(r.reason)
  return r.state
}
const quizFor = (now: number) => F.makeQuiz(Math.floor(now / 1000))

test('flow: ask, wait, answer, reload mid-break, expiry returns to guarded', () => {
  const t0 = at(9)
  let s = reload(must(F.askBreak(F.initialFocus(), t0, 5)))
  assert.equal(F.confirmBreak(s, t0 + 19_000, quizFor(t0).answer).ok, false) // still waiting
  s = reload(must(F.confirmBreak(s, t0 + 20_000, quizFor(t0).answer)))
  assert.equal(s.mode, 'break')
  s = reload(s) // reload mid-break
  assert.equal(F.resolveFocus(s, at(9, 4)).mode, 'break')
  const after = F.resolveFocus(reload(s), at(9, 5, 20))
  assert.equal(after.mode, 'guarded')
})

test('flow: wait completion happens at exactly the confirm time, not a second earlier', () => {
  const t0 = at(10)
  const s = must(F.askBreak(F.initialFocus(), t0, 10))
  assert.equal(F.confirmBreak(s, s.confirmAt! - 1, s.quiz!.answer).ok, false)
  assert.equal(F.confirmBreak(s, s.confirmAt!, s.quiz!.answer).ok, true)
})

test('flow: extensions are limited, and an override is separate and timed', () => {
  const t0 = at(11)
  let s = must(F.confirmBreak(must(F.askBreak(F.initialFocus(), t0, 10)), t0 + 20_000, quizFor(t0).answer))
  s = reload(must(F.extendBreak(s, t0 + 60_000, 5)))
  s = reload(must(F.extendBreak(s, t0 + 120_000, 5)))
  assert.equal(F.extendBreak(s, t0 + 130_000, 5).ok, false) // two extensions used
  const o = reload(F.override(s, t0 + 200_000, 'essential'))
  assert.equal(o.mode, 'override')
  assert.equal(F.resolveFocus(o, t0 + 200_000 + 9 * 60_000).mode, 'override')
  assert.equal(F.resolveFocus(o, t0 + 200_000 + 10 * 60_000).mode, 'guarded')
  assert.equal(o.breaksToday, 1) // the override did not use up a break
})

test('flow: race, two confirms at the same moment, only one break starts', () => {
  const t0 = at(12)
  const asked = must(F.askBreak(F.initialFocus(), t0, 5))
  const first = must(F.confirmBreak(asked, asked.confirmAt!, asked.quiz!.answer))
  const second = F.confirmBreak(first, asked.confirmAt!, asked.quiz!.answer)
  assert.equal(second.ok, false)
  assert.equal(first.breaksToday, 1)
})

test('flow: race, an ask made while a break runs is refused', () => {
  const t0 = at(12, 30)
  const brk = must(F.confirmBreak(must(F.askBreak(F.initialFocus(), t0, 10)), t0 + 20_000, quizFor(t0).answer))
  assert.equal(F.askBreak(brk, t0 + 60_000, 5).ok, false)
})

test('flow: hour boundary. A break crossing the hour ends at its exact minute, and the next hour is guarded', () => {
  const t0 = at(9, 55)
  const brk = must(F.confirmBreak(must(F.askBreak(F.initialFocus(), t0, 10)), t0 + 20_000, quizFor(t0).answer))
  // The break runs from the confirmation (09:55:20) for 10 minutes, so it ends at 10:05:20.
  assert.equal(brk.endsAt, at(10, 5, 20))
  assert.equal(F.resolveFocus(reload(brk), at(10, 5, 19)).mode, 'break')
  assert.equal(F.resolveFocus(reload(brk), at(10, 5, 20)).mode, 'guarded')
})

test('flow: day boundary resets the daily break count at local midnight, not before', () => {
  let s = F.initialFocus()
  for (let i = 0; i < F.maxBreaksPerDay; i++) {
    const t = at(23, 50 + i)
    const asked = must(F.askBreak(s, t, 5))
    s = F.endBreak(must(F.confirmBreak(asked, t + 20_000, asked.quiz!.answer)), t + 60_000)
  }
  assert.equal(F.askBreak(s, at(23, 59), 5).ok, false)
  assert.equal(F.askBreak(s, at(0, 1, 0, 2), 5).ok, true)
})

test('flow: partial usage does not fire an hourly or opens limit, and is labelled', () => {
  const partial: Usage = {
    minutes: 10,
    source: 'device',
    partial: true,
    apps: [{ name: 'Reels', pkg: 'com.v', minutes: 10, opens: 3 }], // no hourly data
  }
  const l: AppLimit = { id: 'x', name: 'Reels', pkg: 'com.v', minutes: 60, hourMinutes: 5, opens: 20 }
  const s = limitStats(l, partial)
  assert.equal(s.hourKnown, false)
  assert.equal(s.reached, false)
  const parsed = parseRecords(JSON.stringify({ ...emptyData('P'), version: 2, usage: { '2027-01-01': partial } }))
  assert.equal(parsed.usage['2027-01-01'].partial, true)
})

test('flow: a rule edit. Tightening is immediate, loosening waits, the wait is undoable, and a queued change applies once', () => {
  const t0 = at(8)
  const current: AppLimit = { id: 'l', name: 'Reels', pkg: 'com.v', minutes: 30 }
  assert.equal(F.classifyChange(current, { ...current, minutes: 15 }), 'stronger') // apply now
  const loosen: AppLimit = { ...current, minutes: 90 }
  assert.equal(F.classifyChange(current, loosen), 'weaker')
  let s = reload(must(F.queueWeaken(F.initialFocus(), t0, { limitId: 'l', next: loosen }, 60, 'edit-1')))
  // A second edit while the first waits is refused, so two edits cannot race.
  assert.equal(F.queueWeaken(s, t0 + 1000, { limitId: 'l', next: null }, 60, 'edit-2').ok, false)
  // Undo before the wait ends keeps the original.
  const undone = reload(F.undoPending(s, 'edit-1'))
  assert.equal(F.applyDue(undone, t0 + 61 * 60_000, [current]).limits[0].minutes, 30)
  // Without undo, the change applies once at the wait’s end.
  const due = F.applyDue(s, t0 + 60 * 60_000, [current])
  assert.equal(due.limits[0].minutes, 90)
  assert.equal(F.applyDue(due.state, t0 + 61 * 60_000, due.limits).limits[0].minutes, 90)
})
