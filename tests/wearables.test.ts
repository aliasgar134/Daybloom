import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { csvToWearableRecords } from '../src/lib/healthCsv.ts'
import { readCapture, planImport, undoImport, manualSteps } from '../src/lib/healthReview.ts'

const day = '2027-01-01',
  now = Date.parse('2027-01-01T21:00:00Z')
const permissions = ['STEPS', 'SLEEP', 'HEART_RATE', 'HYDRATION', 'EXERCISE', 'DISTANCE']
const sample = {
  date: day,
  sleep: 390,
  sleepStart: '2026-12-31T22:20:00',
  sleepEnd: day + 'T05:00:00',
  steps: 22,
  water: 1100,
  heartRate: 69,
  exerciseMinutes: 41,
  distance: 100,
}
test('wearable review requires a real grant for each measurement, rejects wrong dates and preserves zero', () => {
  assert.deepEqual(readCapture(day, sample, []).records, [])
  assert.deepEqual(readCapture(day, { ...sample, error: 'permission' }, permissions).records, [])
  assert.deepEqual(readCapture(day, { ...sample, date: '2026-12-31' }, permissions).records, [])
  const held = readCapture(
    day,
    { ...sample, error: 'unavailable', unavailableMetrics: ['HEART_RATE'], steps: 0 },
    ['STEPS', 'HEART_RATE'],
  )
  assert.deepEqual(
    held.records.map((r) => [r.metric, r.value]),
    [['steps', 0]],
  )
  assert.equal(held.water, undefined)
  const invalid = readCapture(
    day,
    { date: day, steps: 999999, water: -1, heartRate: 1, sleep: 1441, sleepStages: 'bad' },
    permissions,
  )
  assert.deepEqual(invalid.records, [])
})
test('duration-only, DST and fragmented sleep cannot become a fabricated bedtime or stage total', () => {
  for (const patch of [
    { sleepStart: undefined, sleepEnd: undefined },
    { sleepStart: '2026-02-30T23:00:00' },
    { sleepStart: '2026-12-31T23:00:00', sleepEnd: '2026-12-31T23:17:00' },
    { evidence: { SLEEP: { periods: 2 } } },
    { evidence: { SLEEP: { durationOnly: true } } },
  ]) {
    const capture = readCapture(day, { ...sample, ...patch }, permissions)
    assert.equal(capture.night?.minutes, 390)
    assert.equal(capture.night?.start, undefined)
    assert.equal(capture.records.find((r) => r.metric === 'sleep')?.end, undefined)
  }
  const known = readCapture(
    day,
    { ...sample, sleepStages: { deep: 90, light: 260, rem: 40, awake: 10 } },
    permissions,
  )
  assert.equal(known.night?.start, sample.sleepStart)
  assert.equal(known.night?.stages?.deep, 90)
  assert.equal(
    known.records.some((r) => r.metric === 'sleep-stages'),
    false,
  )
})
test('reviewed imports fill empty fields only, round-trip and undo without rolling back later changes', () => {
  const base = emptyData()
  base.health[day] = { mood: 2, steps: 19 }
  const capture = readCapture(day, sample, permissions)
  const result = planImport(base, capture, now)
  assert.equal(result.data.health[day].steps, 19)
  assert.equal(result.data.health[day].water, 1100)
  assert.equal(result.data.health[day].sleep, 390)
  assert.equal(result.data.life?.sleep[day]?.length, 1)
  assert.equal(result.data.life?.wearables.connections.length, 1)
  assert.equal(result.data.life?.wearables.connections[0].kind, 'health-connect')
  const restored = parseRecords(JSON.stringify(result.data))
  assert.equal(planImport(restored, capture, now + 5000).added, 0)
  assert.deepEqual(undoImport(result.data, result), base)
  const later = { ...result.data, health: { ...result.data.health, [day]: { steps: 5000 } } }
  assert.equal(undoImport(later, result), later)
  const legacy = parseRecords(JSON.stringify({ ...emptyData(), version: 1, life: undefined }))
  assert.ok(planImport(legacy, capture, now).added > 0)
})
test('manual data survives competing providers, duplicate imports and malformed input', () => {
  const base = emptyData()
  const one = manualSteps(day, '100')
  assert.ok(one)
  const manual = planImport(base, one, now)
  const fromFile = csvToWearableRecords('day,steps\n2027-01-01,544').records
  assert.equal(planImport(manual.data, { records: fromFile }, now).added, 0)
  assert.equal(planImport(manual.data, readCapture(day, { date: day, steps: 5 }, permissions), now).added, 0)
  assert.equal(manual.data.health[day].steps, 100)
  for (const raw of ['', '100.5', '1e4', '-3', '300001']) assert.equal(manualSteps(day, raw), undefined)
  const other = planImport(
    manual.data,
    { records: csvToWearableRecords('day,distance (m)\n2027-01-01,29').records },
    now,
  )
  assert.equal(undoImport(other.data, manual), other.data)
})

test('all eleven reads survive the native wire names, and exercise evidence stays separate from a day total', () => {
  const grants = [
    'STEPS',
    'SLEEP',
    'HYDRATION',
    'HEART_RATE',
    'RESTING_HEART_RATE',
    'HEART_RATE_VARIABILITY',
    'OXYGEN_SATURATION',
    'ACTIVE_CALORIES_BURNED',
    'TOTAL_CALORIES_BURNED',
    'DISTANCE',
    'EXERCISE',
  ]
  const capture = readCapture(
    day,
    {
      ...sample,
      restingHeartRate: 55,
      hrv: 57,
      oxygen: 98,
      activeCalories: 260,
      totalCalories: 1300,
      grantedMetrics: grants,
      workouts: [{ minutes: 41, title: 'private title', start: day + 'T17:00:00Z', end: day + 'T17:41:00Z' }],
      evidence: {
        EXERCISE: { periods: 1, origins: ['watch.a'] },
        HEART_RATE: { origin: 'watch.a', samples: 2 },
      },
      heartRateAvg: 73,
    },
    grants,
  )
  assert.equal(capture.permissions?.length, 11)
  assert.equal(capture.records.length, 10)
  assert.equal(capture.records.filter((r) => r.metric === 'movement').length, 1)
  assert.match(capture.notes?.join(' ') ?? '', /17:41/)
  assert.doesNotMatch(capture.notes?.join(' ') ?? '', /private title/)
  assert.match(capture.notes?.join(' ') ?? '', /average 73 bpm/)
  assert.equal(capture.records.find((r) => r.metric === 'heart-rate')?.value, 69)
  const imported = planImport(emptyData(), capture, now)
  const parsed = parseRecords(JSON.stringify(imported.data))
  assert.equal(parsed.life?.wearables.records.length, 10)
  assert.equal(parsed.health[day].water, 1100)
})
