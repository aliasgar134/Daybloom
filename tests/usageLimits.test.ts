import { test } from 'node:test'
import assert from 'node:assert/strict'
import { limitStats, limitDecision, validLimits, hasTimeLimit, type AppLimit } from '../src/lib/limits.ts'
import { labelTotals, labelKey, labelOf } from '../src/lib/appLabels.ts'
import { emptyData, type Usage } from '../src/lib/model.ts'
import { parseRecords, validUsage } from '../src/lib/records.ts'

const device = (apps: Usage['apps'], extra: Partial<Usage> = {}): Usage => ({
  minutes: apps.reduce((n, a) => n + a.minutes, 0),
  apps,
  source: 'device',
  ...extra,
})
const limit = (over: Partial<AppLimit>): AppLimit => ({ id: 'l1', name: 'Reels', pkg: 'com.video', minutes: 30, ...over })

test('an opens limit fires from estimated opens, even when minutes are still under the time limit', () => {
  const usage = device([{ name: 'Reels', pkg: 'com.video', minutes: 5, opens: 12 }])
  const s = limitStats(limit({ minutes: 30, opens: 10 }), usage)
  assert.equal(s.opens, 12)
  assert.equal(s.reached, true)
  const under = limitStats(limit({ minutes: 30, opens: 20 }), usage)
  assert.equal(under.reached, false)
})

test('unknown opens never fire an opens limit', () => {
  const usage = device([{ name: 'Reels', pkg: 'com.video', minutes: 5 }]) // older record, no opens
  const s = limitStats(limit({ minutes: 60, opens: 1 }), usage)
  assert.equal(s.opensKnown, false)
  assert.equal(s.reached, false)
})

test('an opens-only limit (zero minutes) has no time check', () => {
  const l = limit({ minutes: 0, opens: 5 })
  assert.equal(hasTimeLimit(l), false)
  assert.equal(limitStats(l, device([{ name: 'Reels', pkg: 'com.video', minutes: 400, opens: 2 }])).reached, false)
  assert.equal(limitStats(l, device([{ name: 'Reels', pkg: 'com.video', minutes: 1, opens: 5 }])).reached, true)
})

test('a zero-minute limit without opens keeps its meaning: a day away from the app', () => {
  const l = limit({ minutes: 0 })
  assert.equal(hasTimeLimit(l), true)
  assert.equal(limitStats(l, device([{ name: 'Reels', pkg: 'com.video', minutes: 1 }])).reached, true)
  assert.equal(limitStats(l, device([{ name: 'Reels', pkg: 'com.video', minutes: 0 }])).reached, false)
})

test('the decision stays a warning on this phone for block, and never promises a block it cannot apply', () => {
  const usage = device([{ name: 'Reels', pkg: 'com.video', minutes: 40, opens: 3 }])
  const d = limitDecision(limit({ rule: 'block', minutes: 30 }), usage, { block: false, nudge: false })
  assert.equal(d.enforced, 'remind')
  assert.equal(d.degraded, true)
})

test('validLimits accepts a sane opens value and rejects out-of-range or non-integer opens', () => {
  assert.equal(validLimits([limit({ opens: 10 })]), true)
  assert.equal(validLimits([limit({ opens: 0 })]), true)
  assert.equal(validLimits([limit({ opens: 501 })]), false)
  assert.equal(validLimits([limit({ opens: 2.5 })]), false)
  assert.equal(validLimits([limit({ opens: -1 })]), false)
})

test('app labels are per app: package when known, name otherwise, and editable', () => {
  assert.equal(labelKey({ name: 'Reels', pkg: 'com.video' }), 'pkg:com.video')
  assert.equal(labelKey({ name: '  Notes ' }), 'name:notes')
  const labels = { 'pkg:com.video': 'distracted' as const, 'name:notes': 'productive' as const }
  const usage = device([
    { name: 'Reels', pkg: 'com.video', minutes: 20 },
    { name: 'Notes', minutes: 15 },
    { name: 'Maps', pkg: 'com.maps', minutes: 10 },
  ])
  assert.equal(labelOf(labels, { name: 'Reels', pkg: 'com.video' }), 'distracted')
  assert.deepEqual(labelTotals(usage, labels), { productive: 15, neutral: 0, distracted: 20, unlabelled: 10 })
  assert.deepEqual(labelTotals(undefined, labels), { productive: 0, neutral: 0, distracted: 0, unlabelled: 0 })
})

test('stored app labels and usage fields are validated, and bad ones are rejected', () => {
  const base = emptyData('Test')
  const withLabels = { ...base, appLabels: { 'pkg:com.video': 'distracted' } }
  assert.doesNotThrow(() => parseRecords(JSON.stringify({ ...withLabels, version: 2 })))
  const bad = { ...base, version: 2, appLabels: { 'pkg:com.video': 'surprising' } }
  assert.throws(() => parseRecords(JSON.stringify(bad)))
  assert.equal(validUsage({ minutes: 1, source: 'device', apps: [{ name: 'a', minutes: 1, opens: -1 }] } as Usage), false)
  assert.equal(validUsage({ minutes: 1, source: 'device', partial: true, apps: [{ name: 'a', minutes: 1, opens: 2 }] } as Usage), true)
  assert.equal(validUsage({ minutes: 1, source: 'device', partial: 'yes', apps: [] } as unknown as Usage), false)
})
