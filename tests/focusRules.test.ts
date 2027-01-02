import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as F from '../src/lib/focusRules.ts'
import type { AppLimit } from '../src/lib/limits.ts'

const T0 = new Date(2027, 0, 1, 9, 0).getTime()
const min = (n: number) => n * 60_000
const sec = (n: number) => n * 1000
const ok = (r: F.Result) => {
  if (!r.ok) throw new Error('expected ok: ' + r.reason)
  return r.state
}
const lim = (over: Partial<AppLimit> = {}): AppLimit => ({ id: 'l', name: 'Reels', pkg: 'com.v', minutes: 30, ...over })

function startBreak(now: number, minutes = 10) {
  let s = F.initialFocus()
  s = ok(F.askBreak(s, now, minutes))
  return s
}

test('default is guarded and a break is asked, not granted', () => {
  assert.equal(F.initialFocus().mode, 'guarded')
  const s = startBreak(T0)
  assert.equal(s.mode, 'asking')
  assert.equal(s.confirmAt, T0 + sec(20))
})

test('confirming before the wait ends is refused with the seconds left', () => {
  const s = startBreak(T0)
  const r = F.confirmBreak(s, T0 + sec(5), s.quiz!.answer)
  assert.equal(r.ok, false)
  assert.match(r.reason, /15 more seconds/)
})

test('a wrong quiz answer keeps the ask open; the right answer after the wait starts the break', () => {
  const s = startBreak(T0, 15)
  const wrong = F.confirmBreak(s, T0 + sec(25), s.quiz!.answer + 1)
  assert.equal(wrong.ok, false)
  assert.equal(wrong.state.mode, 'asking')
  const r = ok(F.confirmBreak(wrong.state, T0 + sec(30), s.quiz!.answer))
  assert.equal(r.mode, 'break')
  assert.equal(r.startedAt, T0 + sec(30))
  assert.equal(r.endsAt, T0 + sec(30) + min(15))
  assert.equal(r.breaksToday, 1)
})

test('a break returns to guarded by itself on expiry', () => {
  let s = ok(F.confirmBreak(startBreak(T0, 5), T0 + sec(20), F.makeQuiz(Math.floor(T0 / 1000)).answer))
  assert.equal(F.resolveFocus(s, T0 + sec(20) + min(5) - 1).mode, 'break')
  assert.equal(F.resolveFocus(s, T0 + sec(20) + min(5)).mode, 'guarded')
})

test('a clock moved backwards ends a break instead of extending it', () => {
  const s = ok(F.confirmBreak(startBreak(T0, 5), T0 + sec(20), F.makeQuiz(Math.floor(T0 / 1000)).answer))
  const back = F.resolveFocus(s, T0 - min(30))
  assert.equal(back.mode, 'guarded')
})

test('a stale ask expires after its window', () => {
  const s = startBreak(T0, 10)
  assert.equal(F.resolveFocus(s, T0 + min(11)).mode, 'guarded')
})

test('extensions are limited per break and bounded in size', () => {
  let s = ok(F.confirmBreak(startBreak(T0, 10), T0 + sec(20), F.makeQuiz(Math.floor(T0 / 1000)).answer))
  s = ok(F.extendBreak(s, T0 + min(1), 5))
  s = ok(F.extendBreak(s, T0 + min(2), 10))
  const third = F.extendBreak(s, T0 + min(3), 5)
  assert.equal(third.ok, false)
  assert.match(third.reason, /no extensions left/)
  assert.equal(F.extendBreak(ok(F.confirmBreak(startBreak(T0, 10), T0 + sec(20), F.makeQuiz(Math.floor(T0 / 1000)).answer)), T0 + min(1), 30).ok, false)
})

test('the daily break count caps asks and resets at the local day boundary', () => {
  let s = F.initialFocus()
  const late = new Date(2027, 0, 1, 22, 0).getTime()
  for (let i = 0; i < F.maxBreaksPerDay; i++) {
    const asked = ok(F.askBreak(s, late + i * min(1), 5))
    s = ok(F.confirmBreak(asked, late + i * min(1) + sec(20), asked.quiz!.answer))
    s = F.endBreak(s, late + i * min(1) + sec(30))
  }
  assert.equal(F.askBreak(s, late + min(10), 5).ok, false)
  // A new local day: the count resets.
  const nextDay = new Date(2027, 0, 2, 0, 5).getTime()
  assert.equal(F.askBreak(s, nextDay, 5).ok, true)
})

test('cancel returns to guarded without starting a break', () => {
  const s = F.cancelAsk(startBreak(T0), T0 + sec(3))
  assert.equal(s.mode, 'guarded')
  assert.equal(s.breaksToday, 0)
})

test('asks for durations outside the bounded list are refused', () => {
  assert.equal(F.askBreak(F.initialFocus(), T0, 0).ok, false)
  assert.equal(F.askBreak(F.initialFocus(), T0, 90).ok, false)
  assert.equal(F.askBreak(F.initialFocus(), T0, 7).ok, false)
})

test('an override is timed, logged, and does not count as a break', () => {
  const s = F.override(F.initialFocus(), T0, 'emergency')
  assert.equal(s.mode, 'override')
  assert.equal(s.breaksToday, 0)
  assert.deepEqual(s.overrides, [T0])
  assert.equal(F.resolveFocus(s, T0 + min(9)).mode, 'override')
  assert.equal(F.resolveFocus(s, T0 + min(10)).mode, 'guarded')
})

test('classifyChange: tightening is immediate, loosening is delayed', () => {
  const base = lim({ minutes: 30 })
  assert.equal(F.classifyChange(base, lim({ minutes: 20 })), 'stronger')
  assert.equal(F.classifyChange(base, lim({ minutes: 60 })), 'weaker')
  assert.equal(F.classifyChange(base, lim({ minutes: 30, opens: 5 })), 'stronger')
  assert.equal(F.classifyChange(lim({ minutes: 30, opens: 5 }), lim({ minutes: 30 })), 'weaker')
  assert.equal(F.classifyChange(base, lim({ minutes: 30, rule: 'block' })), 'stronger')
  assert.equal(F.classifyChange(lim({ rule: 'block' }), lim({ rule: 'remind' })), 'weaker')
  assert.equal(F.classifyChange(base, undefined), 'weaker')
  assert.equal(F.classifyChange(undefined, base), 'stronger')
  assert.equal(F.classifyChange(base, lim({ minutes: 30 })), 'same')
})

test('opens-only and day-away limits are distinct from a timed limit when loosened', () => {
  const opensOnly = lim({ minutes: 0, opens: 5 })
  // Turning an opens-only limit into a timed limit adds a check: stronger.
  assert.equal(F.classifyChange(opensOnly, lim({ minutes: 30, opens: 5 })), 'stronger')
  // Day away (0 minutes) relaxed to 10 minutes: loosening.
  assert.equal(F.classifyChange(lim({ minutes: 0 }), lim({ minutes: 10 })), 'weaker')
})

test('a loosening waits, can be undone, and applies exactly once when due', () => {
  const current = lim({ minutes: 30 })
  let s = ok(F.queueWeaken(F.initialFocus(), T0, { limitId: 'l', next: lim({ minutes: 90 }) }, 60, 'p1'))
  assert.equal(F.applyDue(s, T0 + min(59), [current]).limits[0].minutes, 30)
  const due = F.applyDue(s, T0 + min(60), [current])
  assert.equal(due.limits[0].minutes, 90)
  assert.equal(due.state.pending.length, 0)
  const again = F.applyDue(due.state, T0 + min(61), due.limits)
  assert.equal(again.limits[0].minutes, 90)
  const undone = F.undoPending(s, 'p1')
  assert.equal(F.applyDue(undone, T0 + min(60), [current]).limits[0].minutes, 30)
})

test('loosening delays are bounded and one change per limit is waiting at a time', () => {
  assert.equal(F.queueWeaken(F.initialFocus(), T0, { limitId: 'l', next: null }, 5, 'x').ok, false)
  assert.equal(F.queueWeaken(F.initialFocus(), T0, { limitId: 'l', next: null }, 13 * 60, 'x').ok, false)
  const s = ok(F.queueWeaken(F.initialFocus(), T0, { limitId: 'l', next: null }, 10, 'a'))
  assert.equal(F.queueWeaken(s, T0, { limitId: 'l', next: lim() }, 10, 'b').ok, false)
})

test('a due removal removes the limit; a due change for a deleted limit re-adds it', () => {
  const s = ok(F.queueWeaken(F.initialFocus(), T0, { limitId: 'l', next: null }, 10, 'r'))
  assert.equal(F.applyDue(s, T0 + min(10), [lim()]).limits.length, 0)
})

test('a break that is still running is unchanged by a due loosening', () => {
  const brk = ok(F.confirmBreak(startBreak(T0, 20), T0 + sec(20), F.makeQuiz(Math.floor(T0 / 1000)).answer))
  const waiting = ok(F.queueWeaken(brk, T0 + sec(20), { limitId: 'l', next: null }, 10, 'q'))
  const r = F.applyDue(waiting, T0 + min(11), [])
  assert.equal(r.state.mode, 'break')
})

test('moving, shrinking or dropping guarded hours is a loosening even if the new window is longer',()=>{
  const mon=lim({days:[1],windows:[{from:480,to:600}]})
  const moreDays={...mon,days:[1,2]}
  assert.equal(F.classifyChange(mon,moreDays),'stronger')
  assert.equal(F.classifyChange(moreDays,mon),'weaker')
  assert.equal(F.classifyChange(mon,{...mon,days:[2]}),'weaker')
  assert.equal(F.classifyChange(mon,{...mon,windows:[{from:540,to:720}]}),'weaker')
  assert.equal(F.classifyChange(mon,{...mon,windows:[{from:480,to:550},{from:520,to:600}]}),'same')
  assert.equal(F.classifyChange(mon,{...mon,windows:[{from:450,to:600}]}),'stronger')
})
