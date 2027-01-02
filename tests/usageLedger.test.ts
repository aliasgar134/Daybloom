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

const { createLedger } = await import('../src/lib/usageLedger.ts')

test('incremental finish then an event at the same moment does not double count (the Java regression)', () => {
  // Same shape as LedgerTest.unprotectedBootTest, which expects 13 minutes.
  const base = at(7)
  const events = [
    { t: base, kind: 'startup' as const },
    { t: base + 60_000, kind: 'on' as const },
    { t: base + 2 * 60_000, kind: 'resume' as const, pkg: 'reader', cls: 'main' },
    { t: base + 9 * 60_000, kind: 'off' as const },
    { t: base + 15 * 60_000, kind: 'on' as const },
  ]
  const opts = { from: base, to: base + 30 * 60_000, secureAtBoot: false }
  const ledger = createLedger(opts)
  for (const e of events) ledger.event(e)
  ledger.finish(base + 18 * 60_000)
  ledger.event({ t: base + 18 * 60_000, kind: 'lock' })
  ledger.event({ t: base + 20 * 60_000, kind: 'resume', pkg: 'reader', cls: 'another' })
  ledger.event({ t: base + 23 * 60_000, kind: 'unlock' })
  ledger.finish(base + 26 * 60_000)
  const incremental = ledger.days()['2027-01-01']
  assert.equal(minutesOf(incremental.deviceMs), 13)
  assert.equal(incremental.pickups, 1)
})

test('incremental finishing equals one-shot replay, at every split point', () => {
  const t0 = at(8)
  const events = [
    { t: t0, kind: 'resume' as const, pkg: 'a', cls: 'A' },
    { t: t0 + 7 * 60_000, kind: 'resume' as const, pkg: 'b', cls: 'B' },
    { t: t0 + 12 * 60_000, kind: 'off' as const },
    { t: t0 + 20 * 60_000, kind: 'on' as const },
    { t: t0 + 25 * 60_000, kind: 'pause' as const, pkg: 'a', cls: 'A' },
    { t: t0 + 40 * 60_000, kind: 'stop' as const, pkg: 'b', cls: 'B' },
  ]
  const opts = { from: t0, to: t0 + 60 * 60_000 }
  const oneShot = replayUsage(events, opts)
  for (let split = 0; split <= events.length; split++) {
    const ledger = createLedger(opts)
    for (let i = 0; i < events.length; i++) {
      ledger.event(events[i])
      if (i === split - 1) ledger.finish(events[i].t)
    }
    ledger.finish(opts.to)
    assert.deepEqual(ledger.days(), oneShot, `split after event ${split}`)
  }
})

test('repeated finish at the same moment adds nothing', () => {
  const t0 = at(9)
  const ledger = createLedger({ from: t0, to: t0 + 60 * 60_000 })
  ledger.event({ t: t0, kind: 'resume', pkg: 'a', cls: 'A' })
  ledger.finish(t0 + 10 * 60_000)
  ledger.finish(t0 + 10 * 60_000)
  ledger.finish(t0 + 10 * 60_000)
  ledger.finish(t0 + 30 * 60_000)
  assert.equal(minutesOf(ledger.days()[DAY].deviceMs), 30)
})

test('a backwards timestamp after finish is ignored and never subtracts time', () => {
  const t0 = at(9)
  const ledger = createLedger({ from: t0, to: t0 + 60 * 60_000 })
  ledger.event({ t: t0, kind: 'resume', pkg: 'a', cls: 'A' })
  ledger.finish(t0 + 20 * 60_000)
  ledger.event({ t: t0 + 5 * 60_000, kind: 'pause', pkg: 'a', cls: 'A' }) // earlier: ignored
  ledger.finish(t0 + 10 * 60_000) // earlier: ignored
  ledger.finish(t0 + 30 * 60_000)
  assert.equal(minutesOf(ledger.days()[DAY].deviceMs), 30)
  assert.equal(ledger.days()[DAY].apps['a'].opens, 1)
})

test('hourly buckets keep parity across a finish that lands inside an hour', () => {
  const t0 = at(9, 30)
  const split = createLedger({ from: t0, to: at(11) })
  split.event({ t: t0, kind: 'resume', pkg: 'a', cls: 'A' })
  split.finish(at(9, 50))
  split.finish(at(10, 10))
  split.event({ t: at(10, 40), kind: 'pause', pkg: 'a', cls: 'A' })
  split.finish(at(11))
  const once = replayUsage([{ t: t0, kind: 'resume', pkg: 'a', cls: 'A' }, { t: at(10, 40), kind: 'pause', pkg: 'a', cls: 'A' }], {
    from: t0,
    to: at(11),
  })
  assert.deepEqual(split.days(), once)
  assert.equal(minutesOf(split.days()[DAY].hourlyMs[9]), 30)
  assert.equal(minutesOf(split.days()[DAY].hourlyMs[10]), 40)
})

test('a lost pause expires independently of a second package, leaving clocks partial',()=>{
  const days=replayUsage([
    {t:at(8),kind:'resume',pkg:'one'},
    {t:at(10,30),kind:'resume',pkg:'two'},
    {t:at(12),kind:'pause',pkg:'two'},
  ],window(at(8),at(14)))
  assert.equal(minutesOf(days[DAY].deviceMs),240)
  assert.equal(minutesOf(days[DAY].apps.one.ms),180)
  assert.equal(minutesOf(days[DAY].apps.two.ms),90)
  assert.equal(days[DAY].partial,true)
})
test('a quick same-app activity handoff does not manufacture another open',()=>{
  const t=at(8)
  const day=replayUsage([
    {t,kind:'resume',pkg:'one',cls:'A'},
    {t:t+500,kind:'pause',pkg:'one',cls:'A'},
    {t:t+600,kind:'resume',pkg:'one',cls:'B'},
    {t:t+800,kind:'stop',pkg:'one',cls:'B'},
    {t:t+1200,kind:'resume',pkg:'one',cls:'B'},
  ],window(t,t+2000))[DAY]
  assert.equal(day.apps.one.opens,2)
  assert.equal(day.apps.one.ms,1500)
})
test('per-activity expiration survives incremental finish and resume before the next day',()=>{
  const opts=window(at(21),at(2,0,1))
  const ledger=createLedger(opts)
  ledger.event({t:at(21),kind:'resume',pkg:'one'})
  ledger.finish(at(23))
  ledger.finish(at(1,0,1))
  ledger.event({t:at(1,0,1),kind:'resume',pkg:'one'})
  ledger.finish(opts.to)
  assert.equal(minutesOf(ledger.days()[DAY].deviceMs),180)
  const next=ledger.days()['2027-01-02']
  assert.equal(next.partial,true)
  assert.equal(minutesOf(next.apps.one.ms),60)
  assert.equal(next.apps.one.opens,1)
})
test('package strings cannot alter the ledger prototype and NUL separators are rejected',()=>{
  const day=replayUsage([
    {t:at(9),kind:'resume',pkg:'constructor'},
    {t:at(9),kind:'resume',pkg:'a\0b'},
  ],window(at(9),at(10)))[DAY]
  assert.equal(day.apps['constructor'].ms,3600000)
  assert.equal(Object.hasOwn(day.apps,'a\0b'),false)
  assert.equal(Object.hasOwn(Object,'ms'),false)
})
