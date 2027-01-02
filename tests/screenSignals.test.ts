import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyData, type Usage } from '../src/lib/model.ts'
import {
  usableSignals,
  parseSignals,
  screenHours,
  focusReceipt,
  tagTotals,
  signalBursts,
} from '../src/lib/screenSignals.ts'
process.env.TZ = 'America/New_York'
const day = '2027-01-04'
const at = (time: string, date = day) => new Date(date + 'T' + time + ':00').getTime()
const minute = 60000
const record: Usage = {
  source: 'device',
  minutes: 25,
  updatedAt: at('12:43'),
  apps: [{ name: 'Reader', pkg: 'org.read', minutes: 25, opens: 2 }],
  hourly: [...Array(10).fill(0), 25, ...Array(13).fill(0)],
}
const events = [
  { at: at('07:50'), kind: 'off' },
  { at: at('10:05'), kind: 'on' },
  { at: at('10:06'), kind: 'unlock' },
  { at: at('10:08'), kind: 'lock' },
  { at: at('10:09'), kind: 'unlock' },
  { at: at('10:38'), kind: 'off' },
  { at: at('12:24'), kind: 'on' },
]
const raw = { zone: 'America/New_York', from: at('00:00'), until: at('12:43'), events, truncated: false }
const signals = parseSignals(raw, at('12:44'))
test('screen-free hours need explicit screen-off bounds, coverage and the user’s waking window', () => {
  assert.ok(signals)
  assert.equal(screenHours(day, record, signals, '', '').free, null)
  const result = screenHours(day, record, signals, '08:00', '18:00')
  assert.equal(result.free, 3)
  assert.deepEqual(
    result.hours.map((h) => [h.hour, h.state]),
    [
      [8, 'free'],
      [9, 'free'],
      [10, 'active'],
      [11, 'free'],
    ],
  )
  assert.equal(screenHours(day, record, signals, '08:01', '11:50').free, 1)
  assert.equal(screenHours(day, record, signals, '18:00', '08:00').free, null)
  assert.equal(screenHours(day, record, signals, '12:00', '17:00').free, null)
  assert.equal(screenHours(day, { ...record, partial: true }, signals, '08:00', '18:00').free, null)
  assert.equal(screenHours(day, { ...record, source: 'manual' }, signals, '08:00', '18:00').free, null)
  assert.equal(screenHours(day, { ...record, updatedAt: at('12:40') }, signals, '08:00', '18:00').free, null)
  assert.equal(screenHours(day, record, undefined, '08:00', '18:00').free, null)
})
test('an unclosed interval, reboot, conflicting totals or DST transition leave the total unknown', () => {
  for (const list of [
    events.slice(0, -1),
    [{ at: at('07:50'), kind: 'off' }, { at: at('08:25'), kind: 'startup' }, ...events.slice(1)],
  ]) {
    const incomplete = parseSignals({ ...raw, events: list }, raw.until)
    assert.equal(screenHours(day, record, incomplete, '08:00', '18:00').free, null)
  }
  const conflict = { ...record, hourly: [...Array(8).fill(0), 1, 0, 24, ...Array(13).fill(0)] }
  assert.equal(screenHours(day, conflict, signals, '08:00', '18:00').free, null)
  for (const dst of ['2027-03-14', '2027-11-07']) {
    const until = at('08:30', dst),
      from = at('00:00', dst)
    const evidence = parseSignals(
      {
        ...raw,
        from,
        until,
        events: [
          { at: from, kind: 'off' },
          { at: until - 5 * minute, kind: 'on' },
        ],
      },
      until,
    )
    assert.equal(screenHours(dst, { ...record, updatedAt: until }, evidence, '00:00', '04:00').free, null)
  }
})
test('reject malformed, oversized, out-of-order, clock-rollback and wrong-zone transport', () => {
  for (const patch of [
    { zone: 'UTC' },
    { events: [...events].reverse() },
    { events: [{ at: raw.until, kind: 'message' }] },
    { events: Array(1537).fill(events[0]) },
    { until: raw.until + minute },
    { from: raw.until + 1 },
  ])
    assert.equal(parseSignals({ ...raw, ...patch }, raw.until), undefined)
  assert.deepEqual(signalBursts(day, signals), [{ at: at('10:06'), end: at('10:09'), count: 2 }])
})
test('a private receipt uses actual completed sessions and does not assume intentions from packages', () => {
  const data = emptyData()
  data.usage[day] = record
  const empty = focusReceipt(data, day)
  assert.equal(empty.focusMinutes, null)
  assert.equal(empty.cleanHours, null)
  assert.equal(empty.distractedEstimate, null)
  data.sessions = [{ day, minutes: 18, finished: at('11:40'), task: 'never copied' }]
  data.appLabels = { 'pkg:org.read': 'productive' }
  const receipt = focusReceipt(data, day, signals, '08:00', '18:00')
  assert.equal(receipt.cleanHours, 3)
  assert.equal(receipt.focusMinutes, 18)
  assert.equal(receipt.screenMinutes, 25)
  assert.equal(receipt.source, 'device')
  assert.equal(receipt.day, day)
  assert.equal(receipt.appMinutes, 25)
  assert.equal(JSON.stringify(receipt).includes('never copied'), false)
  assert.equal(tagTotals(record, {}).unlabelled, 25)
  assert.equal(tagTotals(record, { 'pkg:org.read': 'learning' }).learning, 25)
  assert.equal(tagTotals(record, { 'pkg:org.read': 'passive' }).passive, 25)
  assert.equal(tagTotals(record, { 'pkg:org.read': 'work' }).work, 25)
  data.usage[day] = { ...record, partial: true }
  assert.equal(focusReceipt(data, day, signals, '08:00', '18:00').cleanHours, null)
  assert.equal(focusReceipt(data, day).coverage, 'partial')
})

test('screen snapshots expire on timezone changes and rollback, including the open timeline', () => {
  assert.ok(signals)
  assert.equal(usableSignals(signals, record, at('12:44')), true)
  assert.equal(usableSignals(signals, record, at('12:10')), false)
  assert.equal(usableSignals(signals, { ...record, source: 'manual' }, at('12:44')), false)
  assert.equal(usableSignals(signals, { ...record, updatedAt: at('11:00') }, at('12:44')), false)
  const old = process.env.TZ
  try {
    process.env.TZ = 'Asia/Kolkata'
    assert.equal(usableSignals(signals, record, signals.until), false)
  } finally {
    process.env.TZ = old
  }
})

test('duplicate unlocks cannot split a burst and reboot always ends the prior grouping', () => {
  assert.ok(signals)
  const at0 = at('09:00')
  const event = (m: number, kind: 'unlock' | 'startup' = 'unlock') => ({ at: at0 + minute * m, kind })
  const bursts = signalBursts(day, {
    ...signals,
    events: [event(0), event(1), event(1), event(2), event(3, 'startup'), event(4), event(5)],
  })
  assert.deepEqual(
    bursts.map((b) => b.count),
    [3, 2],
  )
})
