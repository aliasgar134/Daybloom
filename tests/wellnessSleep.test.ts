import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import { minsOf, offset } from '../src/lib/dates.ts'
import {
  bedtimePlan,
  makeNight,
  nightChange,
  nightFor,
  nightWindow,
  sleepReview,
} from '../src/lib/wellnessSleep.ts'
const day = '2027-01-02'
const params = { kind: 'times', day, id: 'synthetic', bed: '23:30', wake: '07:30' } as const
const stages = { deep: 85, light: 270, rem: 95, awake: 30 }

test('a night needs actual times or duration and never defaults a rating, stages, time or note', () => {
  const duration = makeNight({ kind: 'duration', day, id: 'manual', minutes: 427 }, day)!
  for (const value of [duration.start, duration.end, duration.stages, duration.quality, duration.note])
    assert.equal(value, undefined)
  assert.equal(makeNight({ ...params, quality: 0 }, day), undefined)
  assert.equal(makeNight({ ...params, bed: '24:19' }, day), undefined)
  assert.equal(makeNight({ ...params, bed: '07:30' }, day), undefined)
  assert.equal(makeNight({ ...params, day: '2027-01-03' }, day), undefined)
  assert.equal(makeNight({ ...params, stages: { ...stages, awake: 0 } }, day), undefined)
  assert.equal(makeNight({ ...params, stages: { ...stages, rem: 97 } }, day), undefined)
  const night = makeNight({ ...params, stages }, day)!
  assert.equal(night.minutes, 450)
  assert.equal(night.start, '2027-01-01T23:30:00')
  assert.equal(night.end, day + 'T07:30:00')
  assert.equal(nightWindow('2024-03-01', '23:31', '06:48')?.start, '2024-02-29T23:31:00')
  assert.equal(nightWindow(day, '00:02', '05:09')?.minutes, 307)
})

test('all valid target durations remain whole minutes and preparation wraps independently', () => {
  for (const wake of ['00:00', '07:31', '23:59']) {
    for (let n = 1; n < 1440; n++) {
      const result = bedtimePlan(wake, n, 0)!
      assert.match(result.bed, /^([01]\d|2[0-3]):[0-5]\d$/)
      assert.equal((minsOf(result.bed) + n) % 1440, minsOf(wake))
    }
  }
  assert.deepEqual(bedtimePlan('08:00', 475, 20), {
    bed: '00:05',
    prepare: '23:45',
    earlier: false,
    startEarlier: true,
  })
  assert.equal(bedtimePlan('', 480, 30), undefined)
  assert.equal(bedtimePlan('05:53', 0, 10), undefined)
  assert.equal(bedtimePlan('05:53', 900, 181), undefined)
})

test('sleep review uses 14 calendar dates once each and excludes conflicting nights without losing records', () => {
  const data = emptyData()
  const at = (ago: number) => offset(day, -ago)
  const log = data.life!.sleep
  const night = makeNight({ ...params, stages }, day)!
  log[day] = [night]
  data.health[day] = { sleep: 450 }
  data.health[at(1)] = { sleep: 360 }
  data.health[at(2)] = { sleep: 0 }
  log[at(3)] = [{ source: 'watch', minutes: 600, day: at(3), id: 'watch' }]
  log[at(4)] = [
    { source: 'device', minutes: 470, day: at(4), id: 'one' },
    { source: 'manual', minutes: 471, day: at(4), id: 'two' },
  ]
  data.health[at(5)] = { sleep: 400 }
  log[at(5)] = [{ source: 'watch', minutes: 420, day: at(5), id: 'mismatch' }]
  data.health[at(14)] = { sleep: 1440 }
  const report = sleepReview(data, day)
  assert.equal(report.known, 4)
  assert.equal(report.average, 353)
  assert.equal(report.bedtime, '23:30')
  assert.equal(report.conflicts, 2)
  assert.equal(report.timed, 1)
  assert.equal(report.stageCount, 1)
  assert.deepEqual(report.stages, stages)
  assert.equal(nightFor(data, at(4)).rows.length, 2)
  assert.equal(nightFor(data, at(5)).minutes, undefined)
})

test('saving and undoing one manual night respects an independent check-in and later watch data', () => {
  const data = emptyData()
  data.health[day] = { water: 300, sleep: 360 }
  const initial = makeNight(params, day)!
  const first = nightChange(data, day, day, undefined, initial)!
  const stored = first.apply(data)
  assert.equal(stored.health[day].sleep, 360)
  assert.equal(nightFor(stored, day).ambiguous, true)
  const watch = { day, id: 'watch', source: 'watch', minutes: 489 } as const
  const withWatch = nightChange(stored, day, day, undefined, watch)
  assert.equal(withWatch, undefined)
  const update = makeNight({ ...params, bed: '23:15', quality: 4 }, day, initial)!
  const edit = nightChange(stored, day, day, initial, update, true)!
  const saved = edit.apply(stored)
  assert.equal(saved.health[day].sleep, 495)
  assert.deepEqual(edit.undo(saved), stored)
  const restored = parseRecords(JSON.stringify(saved))
  assert.equal(restored.life?.sleep[day][0].minutes, 495)
  assert.equal(restored.health[day].water, 300)
  const changed = { ...saved, life: { ...saved.life!, sleep: { [day]: [watch, update] } } }
  assert.equal(edit.undo(changed), changed)
  assert.equal(nightChange(changed, day, day, watch, update), undefined)
  const remove = nightChange(changed, day, day, update, undefined)!
  const left = remove.apply(changed)
  assert.deepEqual(left.life?.sleep[day], [watch])
  assert.deepEqual(left.health[day], { water: 300, sleep: 495 })
  assert.deepEqual(remove.undo(left), changed)
  assert.deepEqual(first.undo(stored), data)
})
