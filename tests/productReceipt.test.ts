import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyData, makeTask, type Usage } from '../src/lib/model.ts'
import { dailyReceipt, nextAction, receiptSpend, screenHours } from '../src/lib/productReceipt.ts'

const day = '2027-01-02'
const now = new Date(2027, 0, 2, 14, 25)
const times = Array<number>(24).fill(0)
times[8] = 7
times[12] = 14
times[14] = 1
const device: Usage = { source: 'device', minutes: 22, updatedAt: now.getTime(), apps: [], hourly: times }

test('only complete hours through the actual device update count, including earlier dates and midnight', () => {
  const measured = screenHours(device, day, now)
  assert.deepEqual([measured.zero, measured.observed], [12, 14])
  assert.equal(measured.hours[14], 'unknown')
  assert.equal(measured.hours[12], 'used')
  const late = new Date(2027, 0, 2, 20)
  assert.equal(screenHours(device, day, late).observed, 14)
  assert.equal(screenHours(device, '2027-01-01', now).zero, 21)
  const midnight = new Date(2027, 0, 2, 0, 10)
  const start = { ...device, hourly: Array<number>(24).fill(0), minutes: 0, updatedAt: midnight.getTime() }
  assert.equal(screenHours(start, day, midnight).observed, 0)
  assert.equal(screenHours(start, '2027-01-01', midnight).zero, 24)
})
test('manual, partial, missing and contradictory snapshots never create screen-free progress', () => {
  const cases: (Usage | undefined)[] = [undefined, { ...device, partial: true }, { ...device, source: 'manual' },
    { ...device, source: 'sample' }, { ...device, hourly: undefined }, { ...device, hourly: times.slice(1) },
    { ...device, minutes: 999 }, { ...device, hourly: [...times].reverse() }, { ...device, updatedAt: undefined },
    { ...device, updatedAt: now.getTime() + 60_000 }, { ...device, updatedAt: new Date(2027, 0, 2, 14, 0).getTime() }]
  for (const record of cases) {
    const result = screenHours(record, day, now)
    assert.equal(result.observed, 0)
    assert.ok(result.reason)
    assert.ok(result.hours.every(h => h === 'unknown'))
  }
})
test('a repeated or skipped local hour cannot inflate coverage', () => {
  const prior = process.env.TZ
  try {
    process.env.TZ = 'America/New_York'
    const after = new Date(2027, 11, 1)
    const update = { ...device, updatedAt: after.getTime() }
    for (const date of ['2027-03-14', '2027-11-07']) {
      assert.match(screenHours(update, date, after).reason, /clock changed/)
    }
    assert.equal(screenHours(update, '2027-11-08', after).observed, 24)
  } finally {
    if (prior == null) delete process.env.TZ
    else process.env.TZ = prior
  }
})
test('day totals exclude templates and future sessions, never include content and leave money untouched', () => {
  const data = emptyData()
  data.tasks = [makeTask({ title: 'Sentinel', notes: 'Hidden', done: true }, day), makeTask({ title: 'Template', template: true }, day)]
  data.sessions = [{ day, minutes: 12, task: 'Sentinel', finished: now.getTime() }, { day, minutes: 40, finished: now.getTime() + 1 }]
  data.usage[day] = device
  data.ledger.entries = [{ id: 'a', day, kind: 'expense', amount: 1005, method: 'UPI', note: 'Hidden', category: 'Other' },
    { id: 'b', day, kind: 'income', amount: 120000, method: 'Cash', note: 'Hidden', category: 'Pay' }]
  const before = JSON.stringify(data)
  const report = dailyReceipt(data, day, now)
  assert.deepEqual(report.tasks, { count: 1, done: 1 })
  assert.equal(report.focus, 12)
  assert.doesNotMatch(JSON.stringify(report), /Sentinel|Hidden|1005|120000/)
  assert.equal(receiptSpend(data, day), 1005)
  assert.equal(receiptSpend(data, '2027-01-01'), null)
  assert.equal(dailyReceipt(data, '2027-01-01', now).screen, null)
  assert.equal(JSON.stringify(data), before)
})
test('next actions respect blockers, waiting, ongoing work, later times and breaks', () => {
  const data = emptyData()
  const waiting = makeTask({ id: 'a', title: 'Pending', status: 'waiting', pinned: true }, day)
  const blocked = makeTask({ id: 'b', title: 'Wait', important: true, dependsOn: ['a'] }, day)
  const future = makeTask({ id: 'c', title: 'Later', time: '18:00', pinned: true }, day)
  const current = makeTask({ id: 'd', title: 'Ready', status: 'doing' }, day)
  data.tasks = [waiting, blocked, future, current]
  assert.deepEqual(nextAction(data, day, now), { kind: 'task', task: current, later: false })
  data.tasks.pop()
  assert.deepEqual(nextAction(data, day, now), { kind: 'task', task: future, later: true })
  data.growth.habits.push({ id: 'h', name: 'Draw', start: day, days: [6], reason: '', target: 1, kind: 'build', unit: '', entries: {}, pauses: [] })
  assert.equal(nextAction(data, day, now).kind, 'habit')
  data.growth.habits[0].entries[day] = { rest: true }
  data.tasks.pop()
  assert.deepEqual(nextAction(data, day, now), { kind: 'clear' })
  data.tasks.push(makeTask({ title: 'Yesterday' }, '2027-01-01'))
  assert.deepEqual(nextAction(data, day, now), { kind: 'review', count: 1 })
  data.timer = { endsAt: null, remaining: 600, seconds: 600 }
  assert.deepEqual(nextAction(data, day, now), { kind: 'timer' })
})
