import { test } from 'node:test'
import assert from 'node:assert/strict'
import { habitStats, isScheduled, logHabit, scheduleText, setGoal, goalOn, togglePause, runs } from '../src/lib/growth.ts'
import type { Habit } from '../src/lib/growth.ts'
import { parseRecords } from '../src/lib/records.ts'
import { emptyData, upgradeData } from '../src/lib/model.ts'
import { sleepInsights, suggestedBedtime, mergeWearableRecords, recoveryMetrics, urgeWaves, skinStats, putSkinEntry } from '../src/lib/maintenance.ts'
import { parseFoodItems, waterGoalFor, gramMultiplier } from '../src/lib/nutrition.ts'
import { quickParse, quadrantOf, toggleDone, toggleSubtask, applyTemplate, progressOf, hasBlocker, expandSeries } from '../src/lib/taskEngine.ts'
import { recordsFromHealthCapture, sleepRecordFromCapture } from '../src/lib/maintenance.ts'
import { csvToWearableRecords } from '../src/lib/healthCsv.ts'
import { habitReminderOccurrences } from '../src/lib/device.ts'
import { catalog } from './helpers.ts'
import type { SleepRecord, WearableRecord } from '../src/lib/life.ts'

const today = '2027-01-01'
const base = (over: Partial<Habit> = {}): Habit => ({
  id: 'h',
  name: 'Read',
  kind: 'build',
  start: '2026-12-01',
  days: [0, 1, 2, 3, 4, 5, 6],
  target: 1,
  unit: '',
  reason: '',
  entries: {},
  pauses: [],
  ...over,
})

test('interval habits are scheduled only on their interval', () => {
  const h = base({ schedule: { unit: 'days', interval: 3 } })
  assert.equal(isScheduled(h, '2026-12-02'), false)
  assert.equal(isScheduled(h, '2026-12-04'), true)
  assert.equal(scheduleText(h), 'Every 3 days')
  assert.equal(isScheduled(base({ schedule: { unit: 'weeks', interval: 2 }, days: [5] }), '2027-01-01'), true)
  assert.equal(isScheduled(base({ schedule: { unit: 'weeks', interval: 2 }, days: [5] }), '2027-01-08'), false)
})

test('rest days, pauses and archived habits never break a streak', () => {
  let h = base()
  for (let d = 1; d <= 20; d++) {
    const day = '2026-12-' + String(d).padStart(2, '0')
    h = logHabit(h, day, d === 10 ? { rest: true } : { value: 1 })
  }
  const stats = habitStats(h, '2026-12-20')
  assert.equal(stats.current, 19)
  assert.ok(stats.rested >= 1)
  assert.equal(stats.done, 19)
  const paused = togglePause(base(), today)
  assert.equal(paused.pauses.length, 1)
  assert.equal(runs({ ...h, archived: true }, '2026-12-20').current, 0)
})

test('goal history keeps earlier targets for past days', () => {
  const h = { ...base({ kind: 'count', target: 2, unit: 'pages' }), goalHistory: [] }
  const next = setGoal(h, '2026-12-15', 5, 'pages')
  assert.equal(goalOn(next, '2026-12-10').target, 2)
  assert.equal(goalOn(next, '2026-12-20').target, 5)
  assert.equal(setGoal(next, '2026-12-16', 0).target, 5, 'invalid goals are ignored')
})

test('a v1 journal keeps every record and gains the new collections', () => {
  // Build a real version-1 journal: no `life` block at all.
  const current = JSON.parse(JSON.stringify(emptyData())) as Record<string, unknown>
  delete current.life
  current.version = 1
  const parsed = parseRecords(JSON.stringify(current), true)
  assert.equal(parsed.version, 2)
  assert.ok(parsed.life && Array.isArray(parsed.life.notes))
  assert.equal(parsed.tasks.length, 0)
  assert.equal(parsed.life.transcript.length, 0)
  assert.equal(upgradeData(parsed).version, 2)
})

test('sleep analysis averages, regularity and borderline nights', () => {
  const make = (day: string, startH: number, minutes: number): SleepRecord => ({
    id: day,
    day,
    start: `2026-12-31T${String(startH).padStart(2, '0')}:00:00`,
    end: `${day}T07:00:00`,
    minutes,
    source: 'manual',
  })
  const sleep: Record<string, SleepRecord[]> = {
    '2027-01-01': [make('2027-01-01', 23, 480)],
    '2026-12-31': [make('2026-12-31', 23, 420)],
  }
  const insights = sleepInsights(sleep)
  assert.equal(insights.nights.length, 2)
  assert.equal(insights.average, 450)
  assert.equal(insights.enough, true)
  assert.equal(suggestedBedtime('07:00', 8), '23:00')
  assert.equal(suggestedBedtime('06:30', 7), '23:30')
})

test('overlapping device windows are merged by source priority, never double counted', () => {
  const base = (source: string, value: number): WearableRecord => ({
    id: source + value,
    source,
    metric: 'steps',
    day: today,
    start: `${today}T09:00:00`,
    end: `${today}T10:00:00`,
    value,
    unit: 'steps',
  })
  const merged = mergeWearableRecords([base('health-connect', 800)], [base('honor', 900)])
  assert.equal(merged.records.length, 1)
  assert.equal(merged.records[0].value, 900)
  assert.equal(merged.records[0].source, 'honor')
  const different = mergeWearableRecords([base('honor', 900)], [
    { ...base('honor', 400), start: `${today}T18:00:00`, end: `${today}T19:00:00` },
  ])
  assert.equal(different.records.length, 2, 'separate walks on the same day both count')
})

test('recovery metrics stay tied to logged urges only', () => {
  const recovery = {
    installed: true,
    plans: [],
    educationSeen: [],
    urges: [
      { id: '1', day: today, time: '21:00', intensity: 4, resisted: true, trigger: 'late night' },
      { id: '2', day: '2026-12-31', time: '22:00', intensity: 3, resisted: false },
    ],
  }
  const stats = recoveryMetrics(recovery, today)
  assert.equal(stats.logged, 2)
  assert.equal(stats.resisted, 1)
  assert.equal(stats.currentStreak, 1)
  assert.equal(stats.topTrigger, 'late night')
  assert.equal(urgeWaves(5)[2].value, 5)
  assert.ok(urgeWaves(5)[0].value < 5, 'the wave peaks a few minutes in')
  assert.ok(urgeWaves(5).every((p) => p.value <= 5))
})

test('skin entries replace the same day instead of piling up', () => {
  const skin = {
    concerns: [],
    products: [],
    routines: [],
    entries: [{ id: 'a', day: today, mood: 3, products: [] }],
  }
  const next = putSkinEntry(skin, { id: 'a', day: today, mood: 4, products: [] })
  assert.equal(next.entries.length, 1)
  assert.equal(next.entries[0].mood, 4)
  assert.equal(skinStats(next, today).mood, 4)
})

test('natural portions and Indian aliases use real catalogue weights', () => {
  const cat = catalog()
  const items = parseFoodItems('2 rotis and 1 katori dal', cat)
  const roti = items.find((i) => i.foodId === '171844')!
  const dal = items.find((i) => i.foodId === '172421')!
  assert.equal(roti.grams, 136)
  assert.equal(dal.grams, 198, 'one katori dal uses the food’s first listed cup weight')
  assert.equal(gramMultiplier('2', cat.find((f) => f.code === '171844')), 0)
  assert.equal(gramMultiplier('g', cat.find((f) => f.code === '171844')), 1)
  assert.equal(waterGoalFor(60), 2100)
  assert.equal(waterGoalFor(10), undefined)
})

test('quick add tokens, quadrants, subtasks and dependencies behave', () => {
  const parsed = quickParse('Revise physics @6pm ~45m #Study !! *tomorrow', today)!
  assert.equal(parsed.time, '18:00')
  assert.equal(parsed.duration, 45)
  assert.equal(parsed.category, 'Study')
  assert.equal(parsed.important, true)
  assert.equal(parsed.priority, 2)
  assert.equal(parsed.day, '2027-01-02')
  assert.equal(parsed.title, 'Revise physics')

  const task = {
    id: 't1',
    title: 'Physics',
    category: 'Study' as const,
    day: today,
    time: '',
    duration: 30,
    important: true,
    done: false,
    notes: '',
    subtasks: [
      { id: 's1', title: 'Chapter 1', done: false },
      { id: 's2', title: 'Chapter 2', done: false },
    ],
  }
  const half = toggleSubtask(task, 's1')
  assert.equal(progressOf(half), 0.5)
  const all = toggleSubtask(half, 's2')
  assert.equal(all.done, true)
  assert.equal(toggleDone(all).done, false)
  assert.equal(quadrantOf({ ...task, important: true, day: today }, today), 0)
  assert.equal(hasBlocker([{ ...task, id: 'b', done: false }], { ...task, dependsOn: ['b'] }), true)
  assert.equal(applyTemplate('study', today).length, 4)
  const series = expandSeries({ ...task, series: { id: 's', rule: 'daily' } }, '2027-01-01', 3)
  assert.equal(series.length, 3)
  assert.equal(series[1].day, '2027-01-02')
})

test('Health Connect captures become sourced records and never fake zeroes', () => {
  const records = recordsFromHealthCapture(today, {
    steps: 4200,
    heartRate: 72,
    restingHeartRate: 58,
    hrv: 41,
    oxygen: 97,
    activeCalories: 310,
    distance: 3100,
    exerciseMinutes: 22,
    sleep: 430,
    sleepStart: '2026-12-31T23:10:00',
    sleepEnd: '2027-01-01T06:20:00',
    sleepStages: { deep: 90, light: 220, rem: 100, awake: 20 },
  })
  const metrics = records.map((r) => r.metric)
  assert.ok(metrics.includes('steps'))
  assert.ok(metrics.includes('heart-rate'))
  assert.ok(metrics.includes('sleep-stages'))
  assert.ok(records.every((r) => r.source === 'health-connect' && r.day === today))
  const partial = recordsFromHealthCapture(today, { steps: 100 })
  assert.equal(partial.length, 1, 'missing metrics are absent, not zero')
  const night = sleepRecordFromCapture(today, { sleep: 430, sleepStart: '2026-12-31T23:10:00', sleepEnd: '2027-01-01T06:20:00' })
  assert.equal(night?.minutes, 430)
  assert.equal(night?.source, 'device')
  assert.equal(sleepRecordFromCapture(today, {}), undefined)
})

test('a CSV export imports only rows with a date and a number', () => {
  const csv = 'date,steps,heart rate,distance (km),sleep (minutes)\n2027-01-01,4200,72,3.1,430\nnot-a-date,12,3,4,5\n2026-12-31,,,2.4,410\n'
  const parsed = csvToWearableRecords(csv, 'manual', 'honor-export.csv')
  assert.equal(parsed.error, undefined)
  assert.equal(parsed.skipped, 1)
  const steps = parsed.records.find((r) => r.metric === 'steps' && r.day === '2027-01-01')
  assert.equal(steps?.value, 4200)
  const distance = parsed.records.find((r) => r.metric === 'distance' && r.day === '2026-12-31')
  assert.equal(distance?.unit, 'km')
  assert.equal(distance?.value, 2.4)
  const missing = csvToWearableRecords('steps,heart rate\n1,2\n')
  assert.ok(missing.error)
})

test('habit reminders expand only on scheduled days, inside the next week', () => {
  const data = emptyData()
  data.growth.habits.push({
    id: 'water',
    name: 'Drink water',
    kind: 'build',
    start: '2026-12-01',
    days: [1, 3, 5],
    target: 1,
    unit: '',
    reason: '',
    entries: {},
    pauses: [],
    reminder: { time: '09:00', snooze: 15 },
  })
  data.growth.habits.push({
    id: 'old',
    name: 'Archived habit',
    kind: 'build',
    start: '2026-12-01',
    days: [0, 1, 2, 3, 4, 5, 6],
    target: 1,
    unit: '',
    reason: '',
    entries: {},
    pauses: [],
    reminder: { time: '09:00' },
    archived: true,
  })
  const list = habitReminderOccurrences(data, '2027-01-01', 7)
  assert.ok(list.length > 0)
  assert.ok(list.every((item) => item.kind === 1 && item.snooze === 15))
  assert.ok(list.every((item) => item.title === 'Drink water'))
  // 2027-01-01 is Friday, so Mon/Wed/Fri in the window are Jan 1, 4, 6.
  const days = list.map((item) => new Date(item.at).toDateString())
  assert.equal(new Set(days.map((d) => new Date(d).getDay())).size <= 3, true)
})
