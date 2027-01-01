import { test } from 'node:test'
import assert from 'node:assert/strict'

// Indian Standard Time (+05:30), so hour and day edges fall on half-hour offsets.
process.env.TZ = 'Asia/Kolkata'
const { replayUsage, minutesOf } = await import('../src/lib/usageLedger.ts')

const DAY = '2027-01-01'
const at = (h: number, m = 0, dayOffset = 0) => new Date(2027, 0, 1 + dayOffset, h, m).getTime()
const window = (from = at(0), to = at(0, 0, 1)) => ({ from, to })

test('split screen: two apps visible for the same hour is 60 device minutes, 60 each', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9), kind: 'resume', pkg: 'com.b', cls: 'B' },
      { t: at(10), kind: 'pause', pkg: 'com.a', cls: 'A' },
      { t: at(10), kind: 'stop', pkg: 'com.b', cls: 'B' },
    ],
    window(),
  )
  const d = days[DAY]
  assert.equal(minutesOf(d.deviceMs), 60)
  assert.equal(minutesOf(d.apps['com.a'].ms), 60)
  assert.equal(minutesOf(d.apps['com.b'].ms), 60)
  assert.equal(d.apps['com.a'].opens, 1)
  assert.equal(d.apps['com.b'].opens, 1)
})

test('two activities of one app overlap: app time is the union, opened once', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'main' },
      { t: at(9, 10), kind: 'resume', pkg: 'com.a', cls: 'detail' },
      { t: at(9, 20), kind: 'pause', pkg: 'com.a', cls: 'main' },
      { t: at(9, 30), kind: 'stop', pkg: 'com.a', cls: 'detail' },
    ],
    window(),
  )
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 30)
  assert.equal(minutesOf(days[DAY].deviceMs), 30)
  assert.equal(days[DAY].apps['com.a'].opens, 1)
})

test('repeated resume and pause transitions do not double count or reopen', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 5), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 10), kind: 'pause', pkg: 'com.a', cls: 'A' },
      { t: at(9, 11), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    window(),
  )
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 10)
  assert.equal(days[DAY].apps['com.a'].opens, 1)
})

test('switching between activities of one app is not a new open; returning is', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 5), kind: 'resume', pkg: 'com.a', cls: 'B' },
      { t: at(9, 6), kind: 'pause', pkg: 'com.a', cls: 'A' },
      { t: at(9, 7), kind: 'stop', pkg: 'com.a', cls: 'B' },
      { t: at(9, 20), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 25), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    window(),
  )
  assert.equal(days[DAY].apps['com.a'].opens, 2)
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 12)
})

test('screen off stops the clock; time resumes when the screen is back on', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 10), kind: 'off' },
      { t: at(9, 20), kind: 'on' },
      { t: at(9, 30), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    window(),
  )
  assert.equal(minutesOf(days[DAY].deviceMs), 20)
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 20)
})

test('a locked device counts nothing until unlock, and each unlock is one pickup', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9), kind: 'lock' },
      { t: at(9, 30), kind: 'unlock' },
      { t: at(9, 40), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    window(),
  )
  assert.equal(minutesOf(days[DAY].deviceMs), 10)
  assert.equal(days[DAY].pickups, 1)
})

test('unlock events while already unlocked are not counted twice', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'unlock' },
      { t: at(9, 1), kind: 'unlock' },
      { t: at(9, 2), kind: 'off' },
      { t: at(9, 3), kind: 'on' },
      { t: at(9, 4), kind: 'unlock' },
    ],
    window(),
  )
  assert.equal(days[DAY].pickups, 2)
})

test('an app running across local midnight is split between the two days', () => {
  const days = replayUsage(
    [
      { t: at(23), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(1, 0, 1), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    { from: at(0), to: at(0, 0, 2) },
  )
  assert.equal(minutesOf(days['2027-01-01'].apps['com.a'].ms), 60)
  assert.equal(minutesOf(days['2027-01-02'].apps['com.a'].ms), 60)
  assert.equal(days['2027-01-01'].apps['com.a'].opens, 1)
  assert.equal(days['2027-01-02'].apps['com.a'].opens, 0)
})

test('hourly buckets split at the local hour, including the half-hour offset', () => {
  const days = replayUsage(
    [
      { t: at(9, 30), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(10, 30), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    window(),
  )
  assert.equal(minutesOf(days[DAY].hourlyMs[9]), 30)
  assert.equal(minutesOf(days[DAY].hourlyMs[10]), 30)
})

test('per-app hourly buckets sum to each app total and split at the hour, per app', () => {
  const days = replayUsage(
    [
      { t: at(9, 30), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 40), kind: 'resume', pkg: 'com.b', cls: 'B' },
      { t: at(10, 10), kind: 'pause', pkg: 'com.a', cls: 'A' },
      { t: at(10, 20), kind: 'stop', pkg: 'com.b', cls: 'B' },
    ],
    window(),
  )
  const a = days[DAY].appHourlyMs['com.a']
  const b = days[DAY].appHourlyMs['com.b']
  assert.equal(minutesOf(a[9]), 30)
  assert.equal(minutesOf(a[10]), 10)
  assert.equal(minutesOf(b[9]), 20)
  assert.equal(minutesOf(b[10]), 20)
  assert.equal(a.reduce((n, v) => n + v, 0), days[DAY].apps['com.a'].ms)
  assert.equal(b.reduce((n, v) => n + v, 0), days[DAY].apps['com.b'].ms)
})

test('time outside the requested window is never counted', () => {
  const days = replayUsage(
    [
      { t: at(8), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(10), kind: 'pause', pkg: 'com.a', cls: 'A' },
      { t: at(12), kind: 'resume', pkg: 'com.b', cls: 'B' },
    ],
    { from: at(9), to: at(11) },
  )
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 60)
  assert.equal(days[DAY].apps['com.b'], undefined)
})

test('with no event before the window, the first day is marked partial and its state is unknown', () => {
  const days = replayUsage([{ t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' }], window(at(0), at(12)))
  assert.equal(days[DAY].partial, true)
  const covered = replayUsage(
    [
      { t: at(8), kind: 'on' },
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
    ],
    window(at(9), at(12)),
  )
  assert.equal(covered[DAY].partial, false)
})

test('reboot and shutdown end every resumed activity', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 10), kind: 'startup' },
      { t: at(9, 30), kind: 'resume', pkg: 'com.b', cls: 'B' },
      { t: at(9, 40), kind: 'shutdown' },
      { t: at(9, 50), kind: 'on' },
    ],
    { ...window(), secureAtBoot: false },
  )
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 10)
  assert.equal(minutesOf(days[DAY].apps['com.b'].ms), 10)
})

test('a locked boot with a credential counts nothing after reboot until unlock', () => {
  const days = replayUsage(
    [
      { t: at(9), kind: 'startup' },
      { t: at(9, 5), kind: 'resume', pkg: 'com.a', cls: 'A' },
      { t: at(9, 15), kind: 'unlock' },
      { t: at(9, 25), kind: 'pause', pkg: 'com.a', cls: 'A' },
    ],
    { ...window(), secureAtBoot: true },
  )
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 10)
})

test('events given out of order are replayed in time order', () => {
  const days = replayUsage(
    [
      { t: at(9, 10), kind: 'pause', pkg: 'com.a', cls: 'A' },
      { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' },
    ],
    window(),
  )
  assert.equal(minutesOf(days[DAY].apps['com.a'].ms), 10)
})

test('malformed events are ignored rather than crashing or inventing time', () => {
  const bad = [
    { t: Number.NaN, kind: 'resume', pkg: 'com.a' },
    { t: -5, kind: 'resume', pkg: 'com.a' },
    { t: at(9), kind: 'explode', pkg: 'com.a' },
    { t: at(9), kind: 'resume', pkg: 'x'.repeat(451) },
    { t: at(9), kind: 'resume', pkg: '' },
  ] as never[]
  const days = replayUsage([...bad, { t: at(9), kind: 'resume', pkg: 'com.a', cls: 'A' }, { t: at(9, 5), kind: 'pause', pkg: 'com.a', cls: 'A' }], window())
  assert.equal(minutesOf(days[DAY].deviceMs), 5)
  assert.equal(Object.keys(days[DAY].apps).length, 1)
})

test('a very long event list stays bounded to its window and finishes', () => {
  const events = []
  for (let i = 0; i < 20_000; i++) {
    events.push({ t: at(0) + i * 1000, kind: i % 2 ? 'pause' : 'resume', pkg: 'com.a', cls: 'A' } as const)
  }
  const started = Date.now()
  const days = replayUsage([...events], window(at(0), at(1)))
  assert.ok(Date.now() - started < 2000)
  assert.ok(days[DAY].deviceMs <= 3_600_000)
})
