import { test } from 'node:test'
import assert from 'node:assert/strict'
import { habitStats, isScheduled, logHabit, scheduleText, setGoal, goalOn, togglePause, runs } from '../src/lib/growth.ts'
import type { Habit } from '../src/lib/growth.ts'
import { parseRecords } from '../src/lib/records.ts'
import { emptyData, upgradeData } from '../src/lib/model.ts'
import { sleepInsights, suggestedBedtime, mergeWearableRecords, recoveryMetrics, urgeWaves, skinStats, putSkinEntry } from '../src/lib/maintenance.ts'
import { parseFoodItems, waterGoalFor, gramMultiplier } from '../src/lib/nutrition.ts'
import { quickParse, quadrantOf, toggleDone, toggleSubtask, applyTemplate, progressOf, hasBlocker, expandSeries, reorderTask, taskRank } from '../src/lib/taskEngine.ts'
import { recordsFromHealthCapture, sleepRecordFromCapture } from '../src/lib/maintenance.ts'
import { csvToWearableRecords } from '../src/lib/healthCsv.ts'
import { habitReminderOccurrences } from '../src/lib/device.ts'
import { wearableDaily } from '../src/lib/maintenance.ts'
import { limitActiveAt, limitDecision, scheduleText as limitScheduleText, validLimits } from '../src/lib/limits.ts'
import { precision, scale } from '../src/lib/food.ts'
import { addProgress, avoidMonth, checkedSteps, consistency, costIn, hasSteps, quantBuckets, quantProgress, quantTotals, setStep, stepsDone, stepsNeeded, strength, toggleToday, yearHeat, type HabitX } from '../src/lib/streak.ts'
import { freshGrowth, validGrowth } from '../src/lib/growth.ts'
import { mark, type HabitLog } from '../src/lib/growth.ts'
import { lastDays } from '../src/lib/maintenance.ts'
import { offset as offsetDay } from '../src/lib/dates.ts'
import { addWater, cookedYield, freshMealPlan, groceryList, portionGrams, recipeAsFood, recipeNutrients, validMealPlan, validRecipe, waterFor } from '../src/lib/mealPlan.ts'
import { applyPlan, confirmationIdFor, parsePlan, resolvePlan, undoReceipts } from '../src/lib/assistantBrain.ts'
import { habitsFromCsv, habitsFromJson } from '../src/lib/habitCsv.ts'
import { createSeries } from '../src/lib/repetition.ts'
import { expandIcs, exportIcs, MAX_ICS_CHARS, MAX_ICS_EVENTS, MAX_ICS_OCCURRENCES, nthWeekday, parseIcs, parseIcsDate } from '../src/lib/ics.ts'
import { applyIcsImport, PLACEHOLDER_NOTE, planIcsImport, stableId } from '../src/lib/icsImport.ts'
import { backlinkIndex, linkNoteTask, noteTitleLinks, outlineOf, parseInline, parseNote, parseTable, plainText, safeHref, setNoteTaskDone, splitCells, uniqueTitle } from '../src/lib/noteHtml.ts'
import { makeTask, type Task } from '../src/lib/model.ts'
import * as validators from '../src/lib/life.ts'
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

// ------------------------------------------------------------- sleep data ---
test('a duration-only capture never gets an invented bedtime or wake time', () => {
  const night = sleepRecordFromCapture('2027-01-01', { sleep: 430 })
  assert.ok(night)
  assert.equal(night.minutes, 430)
  assert.equal(night.start, undefined, 'no start time is invented')
  assert.equal(night.end, undefined, 'no end time is invented')
  assert.equal(night.source, 'device')
  // One timestamp without the other is not a measured night either.
  const half = sleepRecordFromCapture('2027-01-01', { sleep: 430, sleepEnd: '2027-01-01T06:20:00' })
  assert.equal(half?.start, undefined)
  assert.equal(half?.end, undefined)
  // An out-of-order pair is rejected as a window, not silently swapped.
  const backwards = sleepRecordFromCapture('2027-01-01', {
    sleep: 430,
    sleepStart: '2027-01-01T06:20:00',
    sleepEnd: '2026-12-31T23:10:00',
  })
  assert.equal(backwards?.start, undefined)
  assert.equal(backwards?.end, undefined)
  // Measured start and end are kept, and only then are stages attached.
  const measured = sleepRecordFromCapture('2027-01-01', {
    sleep: 430,
    sleepStart: '2026-12-31T23:10:00',
    sleepEnd: '2027-01-01T06:20:00',
    sleepStages: { deep: 90, light: 220, rem: 100, awake: 20 },
  })
  assert.equal(measured?.start, '2026-12-31T23:10:00')
  assert.equal(measured?.end, '2027-01-01T06:20:00')
  assert.deepEqual(measured?.stages, { deep: 90, light: 220, rem: 100, awake: 20 })
  const stagesWithoutWindow = sleepRecordFromCapture('2027-01-01', {
    sleep: 430,
    sleepStages: { deep: 90, light: 220, rem: 100, awake: 20 },
  })
  assert.equal(stagesWithoutWindow?.stages, undefined, 'stage minutes need a measured window')
  // A night that crosses New Year keeps its own two days.
  const newYear = sleepRecordFromCapture('2027-01-01', {
    sleep: 400,
    sleepStart: '2026-12-31T23:00:00',
    sleepEnd: '2027-01-01T06:00:00',
  })
  assert.equal(newYear?.start?.slice(0, 10), '2026-12-31')
  assert.equal(newYear?.end?.slice(0, 10), '2027-01-01')
})

test('bedtime and regularity use measured nights only, and say how many were left out', () => {
  const timed = (id: string, day: string, start: string, end: string, minutes: number): SleepRecord => ({
    id,
    day,
    start,
    end,
    minutes,
    source: 'manual',
  })
  const sleep: Record<string, SleepRecord[]> = {
    '2026-12-30': [timed('a', '2026-12-30', '2026-12-29T23:00:00', '2026-12-30T07:00:00', 480)],
    '2026-12-31': [timed('b', '2026-12-31', '2026-12-30T23:30:00', '2026-12-31T06:30:00', 420)],
    '2027-01-01': [{ id: 'c', day: '2027-01-01', minutes: 300, source: 'device' }],
  }
  const insights = sleepInsights(sleep)
  assert.equal(insights.nights.length, 3)
  assert.equal(insights.average, (480 + 420 + 300) / 3, 'the duration-only night still counts in the average')
  assert.equal(insights.timedNights, 2)
  assert.equal(insights.untimedNights, 1)
  // Bedtime is the mean of the two real bedtimes (23:00 and 23:30), not pulled
  // towards midnight by a record that had no bedtime at all.
  assert.equal(insights.bedAvg, 23 * 60 + 15)
  assert.equal(insights.spread, 30)
  const noTimes = sleepInsights({ '2027-01-01': [{ id: 'd', day: '2027-01-01', minutes: 300, source: 'device' }] })
  assert.equal(noTimes.average, 300)
  assert.equal(noTimes.bedAvg, undefined, 'no measured bedtime means no bedtime figure')
  assert.equal(noTimes.consistency, undefined)
  assert.equal(noTimes.untimedNights, 1)
})

test('duration-only sleep records survive storage validation and partial timestamps do not', () => {
  const data = emptyData()
  data.life = data.life ?? emptyData().life!
  data.life.sleep = {
    '2027-01-01': [
      { id: 'd1', day: '2027-01-01', minutes: 430, source: 'device' },
      { id: 'd2', day: '2027-01-01', start: '2026-12-31T23:10', end: '2027-01-01T06:20', minutes: 430, source: 'device' },
    ],
  }
  const round = parseRecords(JSON.stringify(data), true)
  assert.ok(round)
  assert.equal(round.life?.sleep['2027-01-01'].length, 2)
  const broken = emptyData()
  broken.life = broken.life ?? emptyData().life!
  broken.life.sleep = {
    '2027-01-01': [{ id: 'd3', day: '2027-01-01', start: '2026-12-31T23:10', minutes: 430, source: 'device' } as never],
  }
  // A lone start timestamp is rejected outright, so it can never be stored and
  // then read back as if it were a measured bedtime.
  assert.throws(() => parseRecords(JSON.stringify(broken), true), /valid Daybloom backup/)
})

test('wearable totals carry no invented measurement window and merge safely', () => {
  const records = recordsFromHealthCapture('2027-01-01', { steps: 4200, distance: 3100, activeCalories: 310, oxygen: 97 })
  const steps = records.find((r) => r.metric === 'steps')
  assert.equal(steps?.end, undefined, 'a day total has no measurement end time')
  assert.equal(steps?.start, '2027-01-01T00:00:00')
  const spo2 = records.find((r) => r.metric === 'spo2')
  assert.equal(spo2?.unit, 'percent')
  assert.equal(spo2?.value, 97)
  assert.equal(records.find((r) => r.metric === 'sleep'), undefined, 'no sleep reply means no sleep record, not zero')
  // A watch that reported only a sleep duration still gets a record, with the
  // source kept and no window invented.
  const sleepOnly = recordsFromHealthCapture('2027-01-01', { sleep: 430 })
  const sleep = sleepOnly.find((r) => r.metric === 'sleep')
  assert.equal(sleep?.value, 430)
  assert.equal(sleep?.end, undefined)
  // The same capture read twice replaces the record in place.
  const twice = mergeWearableRecords(records, recordsFromHealthCapture('2027-01-01', { steps: 4200, distance: 3100, activeCalories: 310, oxygen: 97 }))
  assert.equal(twice.records.filter((r) => r.metric === 'steps').length, 1)
  assert.equal(twice.skipped, records.length)
  // A higher-priority source wins on a day total; the loser is not added on top.
  const watch = { id: 'honor:2027-01-01:steps', source: 'honor', metric: 'steps', day: '2027-01-01', start: '2027-01-01T00:00:00', value: 4700, unit: 'steps', device: 'HONOR Watch' }
  const merged = mergeWearableRecords(records, [watch])
  assert.equal(merged.records.filter((r) => r.metric === 'steps').length, 1)
  assert.equal(merged.records.find((r) => r.metric === 'steps')?.value, 4700)
  assert.equal(merged.records.find((r) => r.metric === 'steps')?.source, 'honor')
  // Two different sources reporting a real overlapping *window* keeps one.
  const windowA = { id: 'a', source: 'redmi', metric: 'steps', day: '2027-01-01', start: '2027-01-01T09:00:00', end: '2027-01-01T10:00:00', value: 800, unit: 'steps' }
  const windowB = { id: 'b', source: 'honor', metric: 'steps', day: '2027-01-01', start: '2027-01-01T09:30:00', end: '2027-01-01T10:30:00', value: 830, unit: 'steps' }
  const winMerge = mergeWearableRecords([windowA], [windowB])
  assert.equal(winMerge.records.length, 1)
  assert.equal(winMerge.records[0].source, 'honor')
  // A missing metric is unavailable, never zero.
  const partial = recordsFromHealthCapture('2027-01-01', { steps: 0 })
  assert.equal(partial.length, 1, 'a reported zero is kept as a real zero')
  assert.equal(partial[0].value, 0)
  assert.equal(recordsFromHealthCapture('2027-01-01', {}).length, 0, 'a missing metric produces nothing at all')
})

test('canvas boards validate, downgrade safely and keep every card and link', () => {
  const { freshBoard, validBoard, validLifeData } = validators
  const board = {
    ...freshBoard('Study plan', '2027-01-01'),
    id: 'b1',
    cards: [
      { id: 'c1', title: 'Read chapter 4', x: 40, y: 60, w: 210, h: 120, color: 2 },
      { id: 'c2', title: 'Make flashcards', x: 300, y: 120, w: 200, h: 110, color: 3, noteId: 'n1' },
    ],
    links: [{ from: 'c1', to: 'c2' }],
    zoom: 1.2,
    panX: -40,
    panY: 25,
  }
  assert.equal(validBoard(board), true)
  assert.equal(validBoard({ ...board, zoom: 9 }), false, 'an impossible zoom is rejected')
  assert.equal(validBoard({ ...board, links: [{ from: 'c1', to: 'c1' }] }), false, 'a self link is rejected')
  assert.equal(validBoard({ ...board, cards: [{ ...board.cards[0], w: 5 }] }), false, 'an unusable card width is rejected')
  // A journal saved before boards existed still validates and upgrades.
  const data = emptyData()
  const legacy = JSON.parse(JSON.stringify(data)) as Record<string, unknown>
  const life = (legacy.life ?? {}) as Record<string, unknown>
  delete life.boards
  assert.equal(validLifeData(life), true)
  const parsed = parseRecords(JSON.stringify(legacy), true)
  assert.deepEqual(parsed.life?.boards, [], 'older journals gain an empty board list')
  // A board saved to storage round-trips with its layout and links intact.
  data.life!.boards = [board as never]
  const round = parseRecords(JSON.stringify(data), true)
  assert.equal(round.life?.boards[0].cards.length, 2)
  assert.deepEqual(round.life?.boards[0].links, [{ from: 'c1', to: 'c2' }])
  assert.equal(round.life?.boards[0].cards[1].x, 300)
})

test('habit costs are user-typed, summed only where entered, and kept through check-ins', () => {
  let h: Habit = base({ kind: 'build' })
  h = logHabit(h, '2027-01-02', { value: 1, cost: 12.5 })
  h = logHabit(h, '2027-01-03', { value: 1 }) // done, no cost entered
  h = logHabit(h, '2027-01-04', { cost: 7.25 }) // cost alone keeps the day
  assert.equal(h.entries['2027-01-04'].cost, 7.25)
  const spent = costIn(h as HabitX, '2027-01-01', '2027-01-31')
  assert.equal(spent.total, 19.75)
  assert.equal(spent.entries, 2, 'days without a cost are not counted')
  assert.equal(costIn(h as HabitX, '2027-02-01', '2027-02-28').entries, 0)
  // A check-in that sets no value still keeps the cost.
  const toggled = toggleToday(h as HabitX, '2027-01-02', new Date(2027, 0, 2, 10, 5))
  assert.equal(toggled.entries['2027-01-02'].cost, 12.5, 'a tap on the ring does not erase the cost')
  // The schema rejects negative, absurd and over-precise costs.
  const valid = (cost: unknown) =>
    validGrowth({ ...freshGrowth(), habits: [{ ...h, entries: { '2027-01-02': { value: 1, cost: cost as number } } }] }, (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x))
  assert.equal(valid(12.5), true)
  assert.equal(valid(-1), false)
  assert.equal(valid(10000001), false)
  assert.equal(valid(1.005), false)
  assert.equal(valid(Number.NaN), false)
  assert.equal(valid('12' as unknown as number), false)
})

test('the year heatmap covers a full 52 weeks ending on the current week', () => {
  const h = base({ entries: { '2026-12-31': { value: 1 } } }) as HabitX
  const weeks = yearHeat(h, '2027-01-01', 52)
  assert.equal(weeks.length, 52)
  assert.equal(weeks.flat().length, 364)
  const cells = weeks.flat()
  assert.equal(cells.filter((c) => c.day === '2027-01-01').length, 1)
  assert.equal(cells.find((c) => c.day === '2026-12-31')?.level, 4)
  // The oldest week starts 51 weeks before this one.
  assert.equal(weeks[0][0].day < '2026-02-01', true)
})

test('habit import reads a CSV with schedules and reminders and skips bad rows', () => {
  const csv = [
    'name,kind,start,days,target,unit,reason,schedule,reminder,snooze',
    'Drink water,build,2026-12-01,1 3 5,8,glasses,stay hydrated,,,',
    'Read,minutes,2026-12-01,,20,pages,,weeks:2,07:30,15',
    ',build,2026-12-01,1,1,,,not-a-schedule,soon,99',
  ].join('\n')
  const result = habitsFromCsv(csv)
  assert.equal(result.error, undefined)
  assert.equal(result.habits.length, 2, 'the nameless row is skipped')
  const water = result.habits[0]
  assert.equal(water.days.join(','), '1,3,5')
  assert.equal(water.reminder, undefined, 'an empty reminder is no reminder')
  const read = result.habits[1]
  assert.equal(read.kind, 'build', 'an unknown kind falls back to build rather than failing the import')
  assert.deepEqual(read.schedule, { unit: 'weeks', interval: 2 })
  assert.deepEqual(read.reminder, { time: '07:30', snooze: 15 })
  assert.equal(read.target, 20)
  assert.equal(water.start, '2026-12-01')
  assert.equal(habitsFromCsv('steps,heart rate\n1,2').error, 'The file needs a column called name.')
  const bad = habitsFromCsv('name,start\n,2026-12-01\n')
  assert.ok(bad.error, 'no usable row is reported, not silently saved')
})

test('habit import reads JSON and never keeps a bad reminder time', () => {
  const json = JSON.stringify([
    { name: 'Stretch', kind: 'build', start: '2026-12-01', days: [1, 2, 3, 4, 5], target: 1 },
    { name: 'Sleep early', kind: 'avoid', reminder: { time: '25:99' } },
    { kind: 'build' },
  ])
  const result = habitsFromJson(json)
  assert.equal(result.habits.length, 2)
  assert.equal(result.skipped, 1, 'the nameless item is skipped')
  assert.equal(result.habits[1].reminder, undefined, 'an impossible time is dropped, not stored')
  assert.equal(result.habits[1].days.length, 7, 'a missing schedule means every day')
  assert.equal(habitsFromJson('{"nope":1}').error, 'The file needs a list of habits.')
  assert.equal(habitsFromJson('not json').error, 'That file is not valid JSON.')
})

test('recurring series report their next dates from any day', () => {
  const first = makeTask({ title: 'Review Tally', day: '2027-01-03', time: '19:00' }, '2027-01-03')
  const series = createSeries(first, { rule: 'weekly', count: 4 })
  assert.equal(series.length, 4)
  const dates = series.map((t) => t.day)
  assert.deepEqual(dates, ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24'])
  // Looking from the 12th, only the later dates remain.
  const later = dates.filter((d) => d >= '2027-01-12')
  assert.deepEqual(later, ['2027-01-17', '2027-01-24'])
})

test('undo leaves later edits and newer records alone', () => {
  const data = emptyData()
  data.health[today] = { steps: 900 }
  data.growth.habits.push({
    id: 'h3', name: 'Walk', kind: 'build', start: '2026-12-01', days: [0, 1, 2, 3, 4, 5, 6],
    target: 1, unit: '', reason: '', entries: {}, pauses: [],
  })
  // Batch 1: a check-in that sets the mood and ticks the habit.
  const plan = resolvePlan(parsePlan('I walked for 20 minutes and feel great', today), catalog(), data)
  const applied = applyPlan(data, plan, today, catalog(), new Date('2027-01-01T18:00:00'), confirmationIdFor(plan))
  assert.equal(applied.data.health[today].mood, 5)
  assert.ok((applied.data.growth.habits[0].entries[today]?.value ?? 0) >= 1)
  const receipt = applied.receipts.find((r) => r.kind === 'checkin')
  assert.ok(receipt?.after, 'the receipt remembers what it wrote')

  // The user then edits the check-in by hand (a manual mood change) and adds a
  // second habit tick after the batch.
  const edited = {
    ...applied.data,
    health: { ...applied.data.health, [today]: { ...applied.data.health[today], mood: 2 } },
  }
  const undone = undoReceipts(edited, applied.receipts)
  assert.equal(undone.health[today].mood, 2, 'the later manual mood is never overwritten')
  assert.equal(undone.health[today].steps, 900)

  // A batch whose value is untouched still restores exactly as before.
  const clean = undoReceipts(applied.data, applied.receipts)
  assert.equal(clean.health[today].mood, undefined, 'an untouched check-in is restored')
  assert.equal(clean.growth.habits[0].entries[today], undefined, 'an untouched habit tick is restored')
})

test('undo of an earlier receipt cannot remove a newer record', () => {
  const data = emptyData()
  const plan = resolvePlan(parsePlan('spent 50 rupees on auto', today), catalog(), data)
  const first = applyPlan(data, plan, today, catalog(), new Date('2027-01-01T18:00:00'), confirmationIdFor(plan))
  assert.equal(first.receipts.length, 1)
  const second = applyPlan(first.data, plan, today, catalog(), new Date('2027-01-01T18:05:00'), confirmationIdFor(plan))
  assert.equal(second.data.ledger.entries.length, 2, 'two deliberate expenses are both kept')
  // Undoing only the first must leave the second expense untouched.
  const undone = undoReceipts(second.data, first.receipts)
  assert.equal(undone.ledger.entries.length, 1)
  assert.equal(undone.ledger.entries[0].id, second.data.ledger.entries[1].id, 'the newer expense is the survivor')
})

test('wearable totals use source priority and never sum beats per minute', () => {
  const watch = { id: 'w1', source: 'honor', metric: 'steps', day: '2027-01-01', start: '2027-01-01T08:00:00', end: '2027-01-01T09:00:00', value: 4000, unit: 'steps' }
  const phone = { id: 'p1', source: 'health-connect', metric: 'steps', day: '2027-01-01', start: '2027-01-01T08:00:00', end: '2027-01-01T09:00:00', value: 3800, unit: 'steps' }
  const evening = { id: 'w2', source: 'honor', metric: 'steps', day: '2027-01-01', start: '2027-01-01T18:00:00', end: '2027-01-01T19:00:00', value: 1500, unit: 'steps' }
  const day = wearableDaily([phone, watch, evening], 'steps', '2027-01-01')!
  assert.equal(day.value, 5500, 'the watch window wins over the phone for the overlapping hour, then the evening adds')
  assert.deepEqual(day.sources, ['honor'])
  assert.deepEqual(day.heldBack, ['health-connect'])
  assert.equal(day.missing, false)

  const hrvA = { id: 'a', source: 'honor', metric: 'heart-rate', day: '2027-01-01', start: '2027-01-01T08:00:00', end: '2027-01-01T08:01:00', value: 72, unit: 'bpm' }
  const hrvB = { id: 'b', source: 'honor', metric: 'heart-rate', day: '2027-01-01', start: '2027-01-01T08:00:00', end: '2027-01-01T09:01:00', value: 70, unit: 'bpm' }
  const bpm = wearableDaily([hrvA, hrvB], 'heart-rate', '2027-01-01')!
  assert.equal(bpm.value, 72, 'a heart rate is a reading, not 142 bpm')
  assert.equal(wearableDaily([], 'steps', '2027-01-01'), undefined, 'no data stays missing, never zero')
  const zero = wearableDaily([{ ...watch, value: 0, id: 'z' }], 'steps', '2027-01-01')!
  assert.equal(zero.value, 0)
  assert.equal(zero.missing, false, 'a real zero is not treated as missing')
  const untimed = wearableDaily([{ id: 'u', source: 'honor', metric: 'steps', day: '2027-01-01', start: '2027-01-01T00:00:00', value: 1200, unit: 'steps' }], 'steps', '2027-01-01')!
  assert.equal(untimed.untimed, true, 'a day total with no end time is flagged as untimed')
})

test('a limit schedule only applies on its own days and hours', () => {
  const limit = {
    id: 'l1', name: 'Instagram', pkg: 'com.instagram.android', minutes: 30,
    days: [1, 2, 3, 4, 5], windows: [{ from: 9 * 60, to: 18 * 60 }], rule: 'block' as const,
  }
  assert.equal(limitActiveAt(limit, new Date('2027-01-04T10:00:00')), true, 'Monday 10:00 is inside')
  assert.equal(limitActiveAt(limit, new Date('2027-01-04T19:00:00')), false, 'Monday evening is outside')
  assert.equal(limitActiveAt(limit, new Date('2027-01-03T10:00:00')), false, 'Sunday is not a selected day')
  const overnight = { ...limit, windows: [{ from: 22 * 60, to: 1440 }] }
  assert.equal(limitActiveAt(overnight, new Date('2027-01-04T23:30:00')), true)
  assert.equal(limitActiveAt(overnight, new Date('2027-01-04T21:59:00')), false)
  const everyDay = { id: 'l2', name: 'YouTube', minutes: 20 }
  assert.equal(limitActiveAt(everyDay, new Date('2027-01-03T03:00:00')), true, 'no schedule means always')
  assert.equal(limitScheduleText(everyDay), 'Every day · All day')
})

test('a rule never claims more than the phone can enforce', () => {
  const limit = { id: 'l1', name: 'Instagram', pkg: 'com.instagram.android', minutes: 30, rule: 'block' as const }
  const usage = { minutes: 45, source: 'device' as const, apps: [{ name: 'Instagram', pkg: 'com.instagram.android', minutes: 45 }] }
  const unsupported = limitDecision(limit, usage, { block: false, nudge: false }, Date.parse('2027-01-04T12:00:00'))
  assert.equal(unsupported.enforced, 'remind', 'the block is shown as a warning when it cannot run')
  assert.equal(unsupported.degraded, true)
  assert.equal(unsupported.state, 'over')
  const supported = limitDecision(limit, usage, { block: true, nudge: true }, Date.parse('2027-01-04T12:00:00'))
  assert.equal(supported.enforced, 'block')
  assert.equal(supported.degraded, false)
  // Outside the schedule nothing fires even when over the limit.
  const scheduledLimit = { ...limit, windows: [{ from: 18 * 60, to: 22 * 60 }] }
  const outside = limitDecision(scheduledLimit, usage, { block: true, nudge: true }, Date.parse('2027-01-04T12:00:00'))
  assert.equal(outside.state, 'off')
})

test('an owner release expires by itself and a cooldown sticks after passing the limit', () => {
  const now = Date.parse('2027-01-04T12:00:00')
  const limit = { id: 'l1', name: 'Instagram', pkg: 'com.instagram.android', minutes: 30, rule: 'block' as const, cooldownMinutes: 15 }
  const usage = { minutes: 45, source: 'device' as const, apps: [{ name: 'Instagram', pkg: 'com.instagram.android', minutes: 45 }] }
  const support = { block: true, nudge: true }
  const released = limitDecision({ ...limit, releasedUntil: now + 5 * 60_000 }, usage, support, now)
  assert.equal(released.state, 'released')
  const after = limitDecision({ ...limit, releasedUntil: now - 1 }, usage, support, now)
  assert.notEqual(after.state, 'released', 'a release ends on its own and the rule returns')
  const fresh = { ...usage, updatedAt: now - 2 * 60_000 }
  assert.equal(limitDecision(limit, fresh, support, now).state, 'cooldown', 'a cooldown holds right after the limit')
  const settled = { ...usage, updatedAt: now - 40 * 60_000 }
  assert.equal(limitDecision(limit, settled, support, now).state, 'over')
})

test('limit schema rejects unknown rules and impossible windows', () => {
  const base = { id: 'l1', name: 'Instagram', pkg: 'com.instagram.android', minutes: 30 }
  assert.equal(validLimits([base]), true)
  assert.equal(validLimits([{ ...base, rule: 'hide' as never }]), false)
  assert.equal(validLimits([{ ...base, windows: [{ from: 600, to: 600 }] }]), false)
  assert.equal(validLimits([{ ...base, windows: [{ from: 0, to: 1441 }] }]), false)
  assert.equal(validLimits([{ ...base, days: [7] }]), false)
  assert.equal(validLimits([{ ...base, cooldownMinutes: 999 }]), false)
  assert.equal(validLimits([{ ...base, releasedUntil: -5 }]), false)
  assert.equal(validLimits([{ ...base, releasedUntil: 1735689600000 }]), true)
})

test('a recipe prices its portions from the cooked yield, not the raw weight', () => {
  const foods = new Map([
    ['dal', { code: 'dal', name: 'Lentils', group: 1, nut: { kcal: 116, protein: 9 }, portions: [['1 cup', 198]] }],
    ['ghee', { code: 'ghee', name: 'Ghee', group: 1, nut: { kcal: 900 }, portions: [['1 tsp', 5]] }],
  ]) as never
  const recipe = {
    id: 'r1', name: 'Dal', parts: [{ code: 'dal', grams: 200 }, { code: 'ghee', grams: 10 }],
    rawGrams: 210, cookedGrams: 630, portions: 3, created: '2027-01-01',
  }
  assert.equal(cookedYield(recipe), 3, 'the dal tripled in weight as it cooked')
  assert.equal(portionGrams(recipe), 210, 'each of three portions is 210 g of the cooked dish')
  const { nut } = recipeNutrients(recipe, foods)
  // 200 g dal = 232 kcal, 10 g ghee = 90 kcal → 322 kcal over 630 g cooked = 51.1 kcal/100 g.
  assert.equal(nut.kcal, 51.1)
  const food = recipeAsFood(recipe, foods)!
  assert.equal(food.code, 'recipe-r1')
  assert.deepEqual(food.portions[0], ['1 portion', 210])
  assert.equal(precision(scale(food.nut, 210).kcal, 1), 107.3, 'one portion is about 107 kcal')
  // Without a cooked weight the portion is the raw weight and the yield is 1.
  const raw = { ...recipe, cookedGrams: undefined }
  assert.equal(cookedYield(raw), 1)
  assert.equal(portionGrams(raw), 70)
  // Unknown nutrients stay unknown: a recipe with no ghee data has no fat figure.
  const missing = new Map([['dal', { code: 'dal', name: 'Lentils', group: 1, nut: { kcal: 116 }, portions: [] }]])
  assert.equal(recipeNutrients({ ...recipe, parts: [{ code: 'dal', grams: 200 }], rawGrams: 200 }, missing as never).nut.protein, undefined)
})

test('the grocery list adds every planned recipe’s ingredients', () => {
  const foods = new Map([
    ['dal', { code: 'dal', name: 'Lentils', group: 1, nut: { kcal: 116 }, portions: [] }],
    ['ghee', { code: 'ghee', name: 'Ghee', group: 1, nut: { kcal: 900 }, portions: [] }],
  ]) as never
  const recipe = { id: 'r1', name: 'Dal', parts: [{ code: 'dal', grams: 200 }, { code: 'ghee', grams: 10 }], rawGrams: 210, cookedGrams: 630, portions: 3, created: '2027-01-01' }
  const plan = [{ day: '2027-01-01', slots: [{ meal: 'Lunch' as const, recipeId: 'r1', portions: 3 }] }]
  const list = groceryList(plan, [recipe], foods)
  const dal = list.find((i) => i.code === 'dal')!
  assert.equal(dal.grams, 200, 'three portions of a three-portion recipe need the full batch of raw dal')
  assert.equal(dal.from.includes('recipe'), true)
  // Two portions of the same recipe is two thirds of the batch.
  const half = groceryList([{ day: '2027-01-01', slots: [{ meal: 'Lunch' as const, recipeId: 'r1', portions: 2 }] }], [recipe], foods)
  assert.equal(Math.round(half.find((i) => i.code === 'dal')!.grams), 133)
})

test('meal plan validation rejects impossible recipes and keeps optional fields', () => {
  const fresh = freshMealPlan()
  assert.equal(validMealPlan(fresh), true)
  const recipe = { id: 'r1', name: 'Dal', parts: [{ code: 'dal', grams: 200 }], rawGrams: 200, portions: 2, created: '2027-01-01' }
  assert.equal(validRecipe(recipe), true)
  assert.equal(validRecipe({ ...recipe, portions: 0 }), false)
  assert.equal(validRecipe({ ...recipe, parts: [] }), false)
  assert.equal(validRecipe({ ...recipe, parts: [{ code: 'dal', grams: 0 }] }), false)
  assert.equal(validRecipe({ ...recipe, cookedGrams: -5 }), false)
  const full = { ...fresh, recipes: [recipe], plan: [{ day: '2027-01-01', slots: [{ meal: 'Lunch' as const, recipeId: 'r1' }] }], water: { '2027-01-01': 1500 } }
  assert.equal(validMealPlan(full), true)
  assert.equal(validMealPlan({ ...full, water: { '2027-01-01': 999999 } }), false)
  assert.equal(validMealPlan({ ...full, plan: [{ day: 'bad', slots: [] }] }), false)
  assert.equal(waterFor(addWater(full, '2027-01-02', 500), '2027-01-02'), 500)
  assert.equal(waterFor(addWater(full, '2027-01-02', -900), '2027-01-02'), 0, 'water never goes below zero')
})

test('habit strength is a 90-day half-life weighted score, not a plain ratio', () => {
  const habit = {
    id: 'h1', name: 'Walk', kind: 'build' as const, start: '2026-10-01', days: [0, 1, 2, 3, 4, 5, 6],
    target: 1, unit: '', reason: '', entries: {} as Record<string, HabitLog>, pauses: [],
  }
  const today = '2027-01-01'
  // Nothing logged at all: strength is zero.
  assert.equal(consistency(habit as never, today), 0)
  // A perfect last week scores high; the same number of days long ago scores lower.
  const recent = { ...habit, entries: Object.fromEntries(lastDays(today, 7).map((d) => [d, { value: 1 }])) }
  const old = { ...habit, entries: Object.fromEntries(lastDays(offsetDay(today, -60), 7).map((d) => [d, { value: 1 }])) }
  const recentScore = strength(recent as never, today)
  const oldScore = strength(old as never, today)
  assert.ok(recentScore > oldScore, `a recent week beats the same week two months back (${recentScore} vs ${oldScore})`)
  assert.ok(recentScore > 0.2 && recentScore <= 1, `a perfect recent week is a high score (${recentScore})`)
  // A pause and an off-schedule day are not counted against the habit.
  const paused = { ...recent, pauses: [{ start: lastDays(today, 3)[0] }] }
  assert.ok(Math.abs(strength(paused as never, today) - recentScore) < 0.25)
})

test('a checklist habit completes only when its needed steps are checked', () => {
  const habit = {
    id: 'h1', name: 'Morning routine', kind: 'build' as const, start: '2026-12-01', days: [0, 1, 2, 3, 4, 5, 6],
    target: 1, unit: '', reason: '', entries: {}, pauses: [],
    steps: [{ id: 'a', title: 'Water' }, { id: 'b', title: 'Stretch' }, { id: 'c', title: 'Journal' }],
    stepsNeeded: 2,
  }
  const today = '2027-01-01'
  assert.equal(hasSteps(habit as never), true)
  assert.equal(stepsNeeded(habit as never), 2)
  assert.equal(mark(habit as never, today), 'open')
  let next = setStep(habit as never, today, 'a', true) as never as typeof habit
  assert.deepEqual(checkedSteps(next as never, today), ['a'])
  assert.equal(mark(next as never, today), 'part', 'one of two needed steps is partial')
  next = setStep(next as never, today, 'b', true) as never as typeof habit
  assert.equal(stepsDone(next as never, today), true)
  assert.equal(mark(next as never, today), 'done', 'two steps reaches the goal')
  // Clearing a step drops the day back to partial.
  next = setStep(next as never, today, 'b', false) as never as typeof habit
  assert.equal(mark(next as never, today), 'part')
  // A toggle on a checklist habit checks every step at once, and unchecks them.
  const all = toggleToday(habit as never, today) as never as typeof habit
  assert.equal(stepsDone(all as never, today), true)
  const cleared = toggleToday(all as never, today) as never as typeof habit
  assert.equal(mark(cleared as never, today), 'open')
})

test('positive, avoid and quantitative habits toggle the way Streak does', () => {
  const today = '2027-01-01'
  const base = { id: 'x', name: 'H', start: '2026-12-01', days: [0, 1, 2, 3, 4, 5, 6], unit: '', reason: '', pauses: [] }
  type E = Record<string, { value?: number; at?: string; steps?: string[] }>
  const positive: typeof base & { kind: 'build'; target: number; entries: E } = { ...base, kind: 'build', target: 1, entries: {} }
  const done = toggleToday(positive as never, today) as never as typeof positive
  if (!done) throw new Error('no result')
  assert.equal(done.entries[today].value, 1)
  assert.ok(/^\d{2}:\d{2}$/.test(done.entries[today].at || ''), 'the time of the check-in is recorded')
  assert.equal(mark(done as never, today), 'done')
  const undone = toggleToday(done as never, today) as never as typeof positive
  assert.equal(mark(undone as never, today), 'open', 'toggling a completed day clears it')

  const avoid: typeof base & { kind: 'avoid'; target: number; entries: E } = { ...base, kind: 'avoid', target: 1, entries: {} }
  const cleanDay = mark(avoid as never, today)
  assert.equal(cleanDay, 'open')
  const slip = toggleToday(avoid as never, today) as never as typeof avoid
  assert.equal(mark(slip as never, today), 'miss', 'a slip is a miss for an avoid habit')
  const cleared = toggleToday(slip as never, today) as never as typeof avoid
  assert.equal(mark(cleared as never, today), 'open', 'tapping a slip again clears it')

  const quant: typeof base & { kind: 'count'; target: number; entries: E } = { ...base, kind: 'count', target: 8, entries: {} }
  const filled = toggleToday(quant as never, today) as never as typeof quant
  assert.equal(filled.entries[today].value, 8, 'a quantitative tap fills the goal')
  const partial = addProgress(quant as never, today, 3) as never as typeof quant
  assert.equal(mark(partial as never, today), 'part')
  assert.equal(addProgress(partial as never, today, 5).entries[today].value, 8)
  assert.equal(addProgress(quant as never, today, -5).entries[today], undefined, 'progress never goes below zero')
})

test('streak periods, totals and the year heatmap count date boundaries correctly', () => {
  const habit = {
    id: 'q', name: 'Read', kind: 'count' as const, start: '2026-12-01', days: [0, 1, 2, 3, 4, 5, 6],
    target: 10, unit: 'pages', reason: '', pauses: [],
    entries: { '2026-12-31': { value: 12 }, '2027-01-01': { value: 4 }, '2027-01-02': { value: 10 } },
  }
  const today = '2027-01-02'
  const week = quantBuckets(habit as never, today, 'week')
  assert.equal(week.length, 7)
  assert.equal(week[week.length - 1].day, '2027-01-03', 'the week still has seven columns')
  assert.equal(week[week.length - 1].future, true, 'future days are flagged, not counted')
  assert.equal(week.find((b) => b.day === '2027-01-02')?.value, 10)
  assert.equal(week.find((b) => b.day === '2027-01-01')?.value, 4, 'a value on the first of the month is not lost')
  const month = quantBuckets(habit as never, today, 'month')
  assert.equal(month.length, 31)
  assert.equal(month[0].day, '2027-01-01')
  const year = quantBuckets(habit as never, today, 'year')
  assert.equal(year.length, 12)
  assert.equal(year[0].value, 14, 'January sums both logged days')
  const totals = quantTotals(habit as never, today)
  assert.equal(totals.total, 26)
  assert.equal(totals.goalDays, 2, 'only the two days that reached the goal of 10 count')
  assert.equal(totals.best, 12)
  // A day before the habit started is never scheduled/off.
  assert.equal(mark(habit as never, '2026-11-30'), 'off')
  assert.equal(mark(habit as never, '2026-12-01'), 'open')
  const heat = yearHeat(habit as never, today, 4)
  assert.equal(heat.length, 4)
  assert.equal(heat[0].length, 7)
  const cellToday = heat.flat().find((c) => c.day === today)
  assert.equal(cellToday?.status, 'done', 'today is in the last week column')
  assert.equal(heat.flat().find((c) => c.day === '2027-01-03')?.future, true, 'future days are flagged and never counted')
})

test('avoid-month clean days and slips respect the habit start and today', () => {
  const habit = {
    id: 'a', name: 'No sugar', kind: 'avoid' as const, start: '2026-12-20', days: [0, 1, 2, 3, 4, 5, 6],
    target: 1, unit: '', reason: '', pauses: [],
    entries: { '2026-12-22': { value: 0 }, '2027-01-02': { value: 0 } },
  }
  const december = avoidMonth(habit as never, '2027-01-02', '2026-12')
  assert.equal(december.from, '2026-12-20', 'days before the habit start are not counted')
  assert.equal(december.to, '2026-12-31')
  assert.equal(december.slips, 1)
  assert.equal(december.clean, 11)
  const january = avoidMonth(habit as never, '2027-01-02', '2027-01')
  assert.equal(january.to, '2027-01-02', 'a future day inside the month is not counted')
  assert.equal(january.slips, 1)
  assert.equal(january.clean, 1)
})

test('quantitative progress reports laps and the fraction of the next goal', () => {
  assert.deepEqual(quantProgress(0, 8), { laps: 0, fraction: 0, reached: false, exceeded: false })
  assert.equal(quantProgress(4, 8).fraction, 0.5)
  const twoLaps = quantProgress(20, 8)
  assert.equal(twoLaps.laps, 2)
  assert.equal(twoLaps.fraction, 0.5)
  assert.equal(twoLaps.exceeded, true)
  const exact = quantProgress(16, 8)
  assert.equal(exact.laps, 2)
  assert.equal(exact.exceeded, false, 'exactly on the goal is not "exceeded"')
})

// --- Calendar interchange (Tiqo's ics.dart port) ---------------------------

const icsFeed = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Test//EN',
  'BEGIN:VEVENT',
  'UID:weekly-1',
  'SUMMARY:Physics class',
  'DTSTART:20270105T093000',
  'DTEND:20270105T110000',
  'LOCATION:Room 4',
  'DESCRIPTION:Chapter 3\\, problems 1-8',
  'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=5',
  'EXDATE:20270107T093000',
  'BEGIN:VALARM',
  'TRIGGER:-PT15M',
  'ABSTRACT:ignored inside a sub-block',
  'END:VALARM',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:monthly-1',
  'SUMMARY:Rent',
  'DTSTART;VALUE=DATE:20270131',
  'RRULE:FREQ=MONTHLY',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:folded-1',
  'SUMMARY:A very long title that is',
  '  folded across two lines',
  'DTSTART:20270110T120000',
  'DURATION:PT1H30M',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'UID:gone-1',
  'SUMMARY:Cancelled thing',
  'DTSTART:20270111T080000',
  'STATUS:CANCELLED',
  'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n')

test('parseIcs unfolds lines, reads dates, skips sub-blocks and cancelled events', () => {
  const events = parseIcs(icsFeed)
  assert.equal(events.length, 3, 'the cancelled event is dropped and VALARM lines are skipped')
  const weekly = events.find((e) => e.uid === 'weekly-1')!
  assert.equal(weekly.title, 'Physics class')
  assert.equal(weekly.startDay, '2027-01-05')
  assert.equal(weekly.startTime, '09:30')
  assert.equal(weekly.endTime, '11:00')
  assert.equal(weekly.location, 'Room 4')
  assert.equal(weekly.notes, 'Chapter 3, problems 1-8')
  assert.equal(weekly.rrule.BYDAY, 'TU,TH')
  const folded = events.find((e) => e.uid === 'folded-1')!
  assert.equal(folded.title, 'A very long title that is folded across two lines')
  assert.equal(folded.spanDays, 1)
  assert.equal(folded.endTime, '13:30', 'DURATION advances the end time')
  const monthly = events.find((e) => e.uid === 'monthly-1')!
  assert.equal(monthly.allDay, true)
  assert.equal(monthly.startTime, '')
  // Plain date parsing and UTC conversion.
  assert.deepEqual(parseIcsDate('20270105'), { day: '2027-01-05', time: '', allDay: true })
  assert.equal(parseIcsDate('20270105T0930')?.time, '09:30')
  assert.equal(parseIcsDate('nonsense'), null)
  const zulu = parseIcsDate('20270105T093000Z')!
  assert.match(zulu.day + 'T' + zulu.time, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Z is converted to local wall clock')
})

test('expandIcs repeats weekly by weekday, honours EXDATE, COUNT and month ends', () => {
  const events = parseIcs(icsFeed)
  const weekly = events.filter((e) => e.uid === 'weekly-1')
  const occ = expandIcs(weekly, '2027-01-01', '2027-03-01')
  assert.deepEqual(
    occ.map((o) => o.day),
    ['2027-01-05', '2027-01-12', '2027-01-14', '2027-01-19'],
    'the excluded Thursday is skipped, and like RFC 5545 it still counts toward COUNT=5',
  )
  const monthly = events.filter((e) => e.uid === 'monthly-1')
  const rent = expandIcs(monthly, '2027-01-01', '2027-04-30')
  assert.deepEqual(
    rent.map((o) => o.day),
    ['2027-01-31', '2027-03-31'],
    'February and April have no day 31, so those months are skipped',
  )
  // Monthly on the last Friday and on the second Tuesday.
  assert.equal(nthWeekday(2027, 1, -1, 5), 29)
  assert.equal(nthWeekday(2027, 1, 2, 2), 12)
  assert.equal(nthWeekday(2027, 2, 5, 1), 0, 'a fifth Monday that does not exist returns 0')
  // Daily with an until date and an interval.
  const daily = parseIcs(
    ['BEGIN:VEVENT', 'UID:d1', 'SUMMARY:Walk', 'DTSTART:20270101T070000', 'RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20270107T235959', 'END:VEVENT'].join('\r\n'),
  )
  assert.deepEqual(
    expandIcs(daily, '2027-01-01', '2027-01-31').map((o) => o.day),
    ['2027-01-01', '2027-01-03', '2027-01-05', '2027-01-07'],
  )
  // A moved instance (RECURRENCE-ID) is excluded from the original slot.
  const moved = parseIcs(
    [
      'BEGIN:VEVENT',
      'UID:m1',
      'SUMMARY:Standup',
      'DTSTART:20270104T100000',
      'RRULE:FREQ=DAILY;COUNT=3',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:m1',
      'RECURRENCE-ID:20270105T100000',
      'SUMMARY:Standup',
      'DTSTART:20270105T150000',
      'END:VEVENT',
    ].join('\r\n'),
  )
  assert.deepEqual(
    expandIcs(moved, '2027-01-01', '2027-01-31').map((o) => o.day + ' ' + o.time),
    ['2027-01-04 10:00', '2027-01-05 15:00', '2027-01-06 10:00'],
  )
})

test('exportIcs writes tasks that parse back to the same days and times', () => {
  const tasks = [
    { id: 't1', title: 'Dentist, check-up', day: '2027-01-09', time: '14:00', duration: 45, notes: 'Bring card', done: false },
    { id: 't2', title: 'Rest day', day: '2027-01-10', time: '', duration: 30, notes: '', done: true },
  ]
  const out = exportIcs(tasks, new Date(Date.UTC(2027, 0, 1, 9, 0, 0)))
  assert.match(out, /^BEGIN:VCALENDAR\r\n/)
  assert.match(out, /SUMMARY:Dentist\\, check-up/)
  assert.match(out, /STATUS:COMPLETED/)
  const back = parseIcs(out)
  assert.equal(back.length, 2)
  const dentist = back.find((e) => e.title === 'Dentist, check-up')!
  assert.equal(dentist.startDay, '2027-01-09')
  assert.equal(dentist.startTime, '14:00')
  assert.equal(dentist.endTime, '14:45')
  assert.equal(dentist.notes, 'Bring card')
  const rest = back.find((e) => e.title === 'Rest day')!
  assert.equal(rest.allDay, true)
  assert.equal(rest.startDay, '2027-01-10')
})

test('planIcsImport previews real tasks and skips duplicates on a second import', () => {
  const raw = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:lab-1',
    'SUMMARY:Physics lab',
    'DTSTART:20270106T090000',
    'DTEND:20270106T103000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:far-1',
    'SUMMARY:Next year',
    'DTSTART:20271215T090000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const plan = planIcsImport(raw, [], today, { days: 30, pastDays: 0 })
  assert.equal(plan.events, 2)
  assert.equal(plan.add.length, 1, 'the December event is outside the window')
  assert.equal(plan.outsideWindow, 1)
  assert.equal(plan.add[0].day, '2027-01-06')
  assert.equal(plan.add[0].time, '09:00')
  assert.equal(plan.add[0].duration, 90)
  assert.equal(plan.add[0].category, 'Personal')
  assert.equal(plan.first, '2027-01-06')
  const saved = applyIcsImport([], plan)
  assert.equal(saved.length, 1)
  // Importing the same file again adds nothing.
  const again = planIcsImport(raw, saved, today, { days: 30, pastDays: 0 })
  assert.equal(again.add.length, 0)
  assert.equal(again.duplicates, 1)
  assert.equal(applyIcsImport(saved, again).length, 1)
  // With a UID, identity is the UID, not the title: a hand-typed task with the
  // same title and time is a different task and is not overwritten or skipped.
  const manual = [{ ...saved[0], id: 'manual-1' }]
  const third = planIcsImport(raw, manual, today, { days: 30, pastDays: 0 })
  assert.equal(third.duplicates, 0)
  assert.equal(third.add.length, 1)
  // Ids are stable for the same event.
  assert.equal(stableId('abc'), stableId('abc'))
  assert.notEqual(stableId('abc'), stableId('abd'))
})

test('TZID and offset times are converted, never read as device-local', () => {
  // 09:00 in New York is 14:00 UTC in January; compare against Date so the test
  // holds in any device time zone.
  const ny = parseIcsDate('20270105T090000', ';TZID=America/New_York')!
  const expectNy = new Date(Date.UTC(2027, 0, 5, 14, 0))
  assert.equal(ny.time, `${String(expectNy.getHours()).padStart(2, '0')}:${String(expectNy.getMinutes()).padStart(2, '0')}`)
  assert.equal(ny.day, `${expectNy.getFullYear()}-${String(expectNy.getMonth() + 1).padStart(2, '0')}-${String(expectNy.getDate()).padStart(2, '0')}`)
  // +0530 is 03:30 UTC.
  const offsetStamp = parseIcsDate('20270105T090000+0530')!
  const expectOff = new Date(Date.UTC(2027, 0, 5, 3, 30))
  assert.equal(offsetStamp.time, `${String(expectOff.getHours()).padStart(2, '0')}:${String(expectOff.getMinutes()).padStart(2, '0')}`)
  // A zone the runtime does not know is reported, not guessed.
  const bogus = parseIcsDate('20270105T090000', ';TZID=Mars/Base')!
  assert.equal(bogus.unresolved, 'Mars/Base')
  assert.equal(bogus.day, '')
  // A floating time is the reader's local clock (RFC 5545).
  assert.equal(parseIcsDate('20270105T090000')?.time, '09:00')
  // Quoted TZIDs are accepted.
  assert.equal(parseIcsDate('20270105T090000', ';TZID="Europe/Paris"')?.unresolved, undefined)
})

test('an unknown time zone skips the event and says so in the preview', () => {
  const raw = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:mars-1',
    'SUMMARY:Standup on Mars',
    'DTSTART;TZID=Mars/Base:20270106T090000',
    'DTEND;TZID=Mars/Base:20270106T093000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:paris-1',
    'SUMMARY:Paris call',
    'DTSTART;TZID=Europe/Paris:20270106T090000',
    'DTEND;TZID=Europe/Paris:20270106T100000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const plan = planIcsImport(raw, [], today, { days: 30, pastDays: 0 })
  assert.equal(plan.unresolved, 1)
  assert.equal(plan.add.length, 1, 'only the event with a known zone is imported')
  assert.equal(plan.add[0].title, 'Paris call')
  assert.equal(plan.add[0].duration, 60)
  assert.equal(parseIcs(raw).find((e) => e.uid === 'mars-1')!.problems[0].includes('Mars/Base'), true)
})

test('a timed event with no end is reported as unknown duration, not a made-up length', () => {
  const events = parseIcs(
    ['BEGIN:VEVENT', 'UID:nodur-1', 'SUMMARY:Open end', 'DTSTART:20270106T090000', 'END:VEVENT'].join('\r\n'),
  )
  assert.equal(events[0].durationKnown, false)
  assert.equal(events[0].endTime, '')
  const plan = planIcsImport(
    ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'UID:nodur-1', 'SUMMARY:Open end', 'DTSTART:20270106T090000', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n'),
    [],
    today,
    { days: 30, pastDays: 0 },
  )
  assert.equal(plan.unknownDuration, 1)
  assert.equal(plan.add[0].duration, 30)
  assert.ok(plan.add[0].notes.includes(PLACEHOLDER_NOTE), 'the placeholder is written into the task notes')
  // An all-day event is one day by definition, so its length is known.
  const allDay = parseIcs(['BEGIN:VEVENT', 'UID:ad', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20270106', 'END:VEVENT'].join('\r\n'))
  assert.equal(allDay[0].durationKnown, true)
  // An end before the start is a problem, not a negative duration.
  const backwards = parseIcs(
    ['BEGIN:VEVENT', 'UID:bw', 'SUMMARY:Backwards', 'DTSTART:20270106T100000', 'DTEND:20270106T090000', 'END:VEVENT'].join('\r\n'),
  )
  assert.equal(backwards[0].durationKnown, false)
  assert.ok(backwards[0].problems.includes('end is before start'))
})

test('distinct events with the same title and time both import, and a re-import adds nothing', () => {
  const raw = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:standup-room-a',
    'SUMMARY:Standup',
    'DTSTART:20270106T090000',
    'DTEND:20270106T091500',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:standup-room-b',
    'SUMMARY:Standup',
    'DTSTART:20270106T090000',
    'DTEND:20270106T091500',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const first = planIcsImport(raw, [], today, { days: 30, pastDays: 0 })
  assert.equal(first.add.length, 2, 'two UIDs are two events, not one duplicate')
  const saved = applyIcsImport([], first)
  assert.equal(saved.length, 2)
  assert.notEqual(saved[0].id, saved[1].id)
  const again = planIcsImport(raw, saved, today, { days: 30, pastDays: 0 })
  assert.equal(again.add.length, 0)
  assert.equal(again.duplicates, 2)
  // Without a UID, the title is the only identity, so a repeat is still a duplicate.
  const noUid = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'SUMMARY:Bin day',
    'DTSTART:20270106T090000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const manual = [{ id: 'hand-1', title: 'Bin day', day: '2027-01-06', time: '09:00', duration: 30, notes: '', category: 'Personal', done: false } as unknown as Task]
  const noUidPlan = planIcsImport(noUid, manual, today, { days: 30, pastDays: 0 })
  assert.equal(noUidPlan.add.length, 0)
  assert.equal(noUidPlan.withoutUid, 1)
})

test('calendar input is bounded and malformed input never throws', () => {
  const many = Array.from({ length: MAX_ICS_EVENTS + 50 }, (_, i) =>
    ['BEGIN:VEVENT', `UID:bulk-${i}`, 'SUMMARY:Bulk', 'DTSTART:20270106T090000', 'DTEND:20270106T100000', 'END:VEVENT'].join('\r\n'),
  ).join('\r\n')
  const parsed = parseIcs(`BEGIN:VCALENDAR\r\n${many}\r\nEND:VCALENDAR`)
  assert.equal(parsed.length, MAX_ICS_EVENTS, 'events are capped')
  // An effectively unbounded repeat is limited to the window and the occurrence cap.
  const endless = parseIcs(
    ['BEGIN:VEVENT', 'UID:forever', 'SUMMARY:Forever', 'DTSTART:20270101T090000', 'RRULE:FREQ=DAILY;COUNT=1000000000', 'END:VEVENT'].join('\r\n'),
  )
  const occ = expandIcs(endless, '2027-01-01', '2027-12-31')
  assert.equal(occ.length, 365)
  const huge = expandIcs(
    parseIcs(['BEGIN:VEVENT', 'UID:h', 'SUMMARY:H', 'DTSTART:19000101T090000', 'RRULE:FREQ=DAILY', 'END:VEVENT'].join('\r\n')),
    '2027-01-01',
    '2027-01-31',
  )
  assert.equal(huge.length, 31)
  // Unknown frequencies emit the start once; garbage lines and unclosed blocks are ignored.
  const odd = parseIcs(
    [
      'BEGIN:VEVENT',
      'UID:odd',
      'SUMMARY:Odd',
      'DTSTART:20270106T090000',
      'RRULE:FREQ=SECONDLY',
      'BEGIN:VALARM',
      'TRIGGER:-PT5M',
      'END:VALARM',
      'END:VEVENT',
      'not a property line',
      ':::',
    ].join('\r\n'),
  )
  assert.equal(expandIcs(odd, '2027-01-01', '2027-01-31').length, 1)
  // Impossible dates and out-of-range clocks are rejected, not rolled over.
  assert.equal(parseIcsDate('20270230T090000'), null)
  assert.equal(parseIcsDate('20270106T250000'), null)
  assert.equal(parseIcsDate('20271301'), null)
  // Oversized files are refused with a message, and start-less events are counted as unresolved.
  const big = 'x'.repeat(MAX_ICS_CHARS + 1)
  assert.match(planIcsImport(big, [], today).error ?? '', /too large/)
  const noStart = planIcsImport('BEGIN:VEVENT\r\nUID:ns\r\nSUMMARY:No start\r\nEND:VEVENT', [], today)
  assert.equal(noStart.unresolved, 1)
  assert.equal(noStart.add.length, 0)
  // A cancelled event is dropped, and an absurd recurrence finishes quickly.
  const t0 = Date.now()
  const busy = Array.from({ length: 2000 }, (_, i) =>
    ['BEGIN:VEVENT', `UID:rep-${i}`, 'SUMMARY:Repeat', 'DTSTART:20000101T090000', 'RRULE:FREQ=DAILY', 'END:VEVENT'].join('\r\n'),
  ).join('\r\n')
  const busyOcc = expandIcs(parseIcs(busy), '2027-01-01', '2027-01-31')
  assert.ok(busyOcc.length <= MAX_ICS_OCCURRENCES)
  assert.ok(Date.now() - t0 < 10000, 'bulk recurrence stays within a few seconds')
})

test('note links accept only http, https and mailto, whatever the casing or spacing', () => {
  assert.equal(safeHref('https://example.com/a?b=1'), 'https://example.com/a?b=1')
  assert.equal(safeHref('HTTP://example.com'), 'HTTP://example.com')
  assert.equal(safeHref('mailto:a@example.com'), 'mailto:a@example.com')
  for (const bad of [
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'vbscript:msgbox(1)',
    'file:///etc/passwd',
    '//evil.example/x',
    '/relative',
    '',
  ]) {
    assert.equal(safeHref(bad), null, `rejects ${JSON.stringify(bad)}`)
  }
  for (const md of ['[x](javascript:alert(1))', '[x](data:text/html,hi)', '[x](vbscript:run)']) {
    const inlines = parseInline(md)
    assert.ok(
      inlines.every((n) => n.kind !== 'link' || n.link === 'wiki' || (n.href && /^(https?:|mailto:)/i.test(n.href))),
      `no unsafe link from ${md}`,
    )
  }
  // The parser keeps the text of a refused link rather than dropping it.
  assert.ok(parseInline('[click](javascript:alert(1))').map((n) => ('text' in n ? n.text : '')).join('').includes('click'))
})

test('note checklist lines link to Plan tasks by block id, and ticking one syncs the note text', () => {
  const body = ['# Errands', '- [ ] Buy milk ^t-3f9a1c0b2d4e', '- [x] Post letter', '- [ ] Call the bank ^t-9', '- [ ] Book train'].join('\n')
  const blocks = parseNote(body)
  const tasks = blocks.find((b) => b.type === 'tasks')!
  assert.equal(tasks.type === 'tasks' && tasks.items[0].taskId, '3f9a1c0b2d4e', 'the block id is read')
  assert.equal(tasks.type === 'tasks' && tasks.items[0].text, 'Buy milk', 'the id is not shown as text')
  assert.equal(tasks.type === 'tasks' && tasks.items[2].taskId, undefined, 'an id too short to be valid is plain text')
  assert.equal(tasks.type === 'tasks' && tasks.items[1].line, 2, 'items remember their source line')
  // Ticking a line changes only that line.
  const ticked = setNoteTaskDone(body, 1, true)
  assert.equal(ticked.split('\n')[1], '- [x] Buy milk ^t-3f9a1c0b2d4e')
  assert.equal(ticked.split('\n')[2], body.split('\n')[2])
  assert.equal(setNoteTaskDone(ticked, 1, false).split('\n')[1], '- [ ] Buy milk ^t-3f9a1c0b2d4e')
  assert.equal(setNoteTaskDone(body, 0, true), body, 'a heading is not a checklist line and is left alone')
  // Linking appends one id, once, to a checklist line only.
  const linked = linkNoteTask(body, 4, 'abc123def456')
  assert.equal(linked.split('\n')[4], '- [ ] Book train ^t-abc123def456')
  assert.equal(linkNoteTask(linked, 4, 'zzz999yyy888'), linked, 'an already linked line keeps its id')
  assert.equal(linkNoteTask(body, 0, 'abc123def456'), body)
  assert.equal(linkNoteTask(body, 4, 'bad id with spaces'), body, 'an id outside the safe alphabet is refused')
  // Injection-looking text stays text.
  const hostile = '- [ ] <img src=x onerror=alert(1)> ^t-abc123def456'
  const item = parseNote(hostile)[0]
  assert.equal(item.type === 'tasks' && item.items[0].text, '<img src=x onerror=alert(1)>')
  assert.equal(item.type === 'tasks' && item.items[0].taskId, 'abc123def456')
})

test('very long and pathological notes parse in bounded time', () => {
  const para = 'A line with **bold**, *em*, ==mark==, {{gap}}, `code` and [[Link]].\n'
  const big = Array.from({ length: 4000 }, (_, i) => (i % 50 === 0 ? `## Section ${i}` : para)).join('')
  assert.ok(big.length > 200_000, 'the fixture is large')
  const t0 = Date.now()
  const blocks = parseNote(big)
  assert.ok(blocks.length > 0)
  assert.ok(Date.now() - t0 < 4000, `a 200 kB note parses in under 4 s (took ${Date.now() - t0} ms)`)
  // Markers that never close must not hang the inline parser.
  const hostile = ['[['.repeat(20000), '**'.repeat(20000), '`'.repeat(20000), '[a](' .repeat(5000), '==' .repeat(20000), '!['.repeat(20000)]
  for (const text of hostile) {
    const t1 = Date.now()
    parseInline(text)
    parseNote(text)
    assert.ok(Date.now() - t1 < 4000, 'hostile input finishes quickly')
  }
  // Every mark in a long paragraph is still found.
  const marks = parseInline('==a== '.repeat(3000)).filter((n) => n.kind === 'mark')
  assert.equal(marks.length, 3000)
})

// --- Note Markdown (Tiqo's note_html, note_table and note_refs port) -------

test('parseNote reads headings, lists, tasks, fences, callouts and tables', () => {
  const body = [
    '# Physics',
    '',
    'A paragraph with **bold**, *italic*, ==mark==, {{gap}} and `code`.',
    '',
    '- one',
    '- two',
    '',
    '1. first',
    '2. second',
    '',
    '- [x] done thing',
    '- [ ] open thing',
    '',
    '> [!tip] Remember',
    '> [[Ohm law]] covers this',
    '',
    '| Term | Unit |',
    '| :--- | ---: |',
    '| Voltage | V |',
    '| Current | A |',
    '',
    '```js',
    'const v = 1',
    '```',
    '',
    '![[Ohm law]]',
    '---',
  ].join('\n')
  const blocks = parseNote(body)
  const types = blocks.map((b) => b.type)
  assert.deepEqual(types, ['heading', 'paragraph', 'list', 'list', 'tasks', 'quote', 'table', 'code', 'embed', 'hr'])
  const heading = blocks[0] as { type: 'heading'; level: number; text: string }
  assert.equal(heading.level, 1)
  assert.equal(heading.text, 'Physics')
  const tasks = blocks[4] as { type: 'tasks'; items: { text: string; done: boolean }[] }
  assert.deepEqual(
    tasks.items.map((i) => ({ text: i.text, done: i.done })),
    [
    { text: 'done thing', done: true },
    { text: 'open thing', done: false },
    ],
  )
  const quote = blocks[5] as { type: 'quote'; callout: string; text: string }
  assert.equal(quote.callout, 'tip')
  assert.equal(quote.text, 'Remember\n[[Ohm law]] covers this')
  const table = blocks[6] as { type: 'table'; head: string[]; aligns: string[]; rows: string[][] }
  assert.deepEqual(table.head, ['Term', 'Unit'])
  assert.deepEqual(table.aligns, ['left', 'right'])
  assert.deepEqual(table.rows, [
    ['Voltage', 'V'],
    ['Current', 'A'],
  ])
  const code = blocks[7] as { type: 'code'; lang: string; text: string }
  assert.equal(code.lang, 'js')
  assert.equal(code.text, 'const v = 1')
  assert.equal((blocks[8] as { type: 'embed'; title: string }).title, 'Ohm law')
})

test('parseTable rejects a marker row with the wrong width and pads short rows', () => {
  assert.equal(parseTable(['a | b', '--- | --- | ---']), null)
  assert.equal(parseTable(['only one line']), null)
  const t = parseTable(['a | b | c', ':---: | --- | ---:', '1 | 2'])!
  assert.deepEqual(t.aligns, ['center', 'none', 'right'])
  assert.deepEqual(t.rows, [['1', '2', '']], 'a short row is padded to the header width')
  assert.deepEqual(splitCells('| a \\| b | c |'), ['a | b', 'c'])
})

test('parseInline handles marks, code, gaps, wikilinks and safe links only', () => {
  const parts = parseInline('See [[Ohm law|the law]] and [[Missing]] at [site](https://example.com) or [bad](javascript:alert(1))', [
    'Ohm law',
  ])
  const links = parts.filter((p) => p.kind === 'link') as { text: string; href: string; link: string; exists?: boolean }[]
  assert.equal(links.length, 3, 'the javascript: link is dropped, not rendered')
  assert.equal(links[0].text, 'the law')
  assert.equal(links[0].link, 'wiki')
  assert.equal(links[0].exists, true)
  assert.equal(links[1].text, 'Missing')
  assert.equal(links[1].exists, false)
  assert.equal(links[2].href, 'https://example.com')
  assert.equal(links[2].link, 'external')
  assert.ok(links.every((l) => !l.href.startsWith('javascript:')), 'no unsafe href reaches a link')
  assert.ok(parts.some((p) => p.kind === 'text' && p.text.includes('[bad](javascript:alert(1))')), 'it stays visible as plain text')
  const missing = parseInline('[[Nope]]').find((p) => p.kind === 'link') as { exists: boolean }
  assert.equal(missing.exists, false)
  assert.equal(safeHref('javascript:alert(1)'), null)
  assert.equal(safeHref('data:text/html,x'), null)
  assert.equal(safeHref('mailto:a@b.c'), 'mailto:a@b.c')
  const kinds = parseInline('**b** *i* ~~s~~ ==m== {{g}} `c`').map((p) => p.kind)
  assert.deepEqual(kinds, ['strong', 'text', 'em', 'text', 'strike', 'text', 'mark', 'text', 'gap', 'text', 'code'])
  assert.equal(plainText('**bold** and {{gap}}'), 'bold and gap')
  assert.equal(plainText('2 * 3 and == not a mark =='), '2 * 3 and == not a mark ==')
})

test('outline, title links, backlinks and unique titles', () => {
  const notes = [
    { id: 'a', title: 'Ohm law', body: '# Ohm law\n[[Voltage]]' },
    { id: 'b', title: 'Circuits', body: 'Uses [[Ohm law]] and ![[Ohm law]] and [[Circuits]].' },
    { id: 'c', title: 'Blank', body: 'See [[Ohm law|the law]].' },
  ]
  assert.deepEqual(outlineOf(notes[0].body), [{ level: 1, text: 'Ohm law', line: 0 }])
  assert.deepEqual(noteTitleLinks(notes[1].body), ['Ohm law', 'Circuits'])
  const index = backlinkIndex(notes)
  assert.deepEqual(index.get('Ohm law')?.map((n) => n.id), ['b', 'c'])
  assert.equal(index.get('Circuits'), undefined, 'a self-link is not a backlink')
  assert.equal(uniqueTitle('Ohm law', ['Ohm law', 'Ohm law 2']), 'Ohm law 3')
  assert.equal(uniqueTitle('  ', []), 'Untitled note')
})

test('reorderTask moves one task within its section and keeps other sections alone', () => {
  const mk = (id: string, section?: string, rank?: number, day = '2027-01-01') => ({ ...makeTask({ title: id, day }, day), id, section, rank })
  const tasks = [mk('a', 'Home'), mk('b', 'Home'), mk('c', 'Work'), mk('d', 'Home')]
  const moved = reorderTask(tasks, 'd', -1)
  const home = moved.filter((t) => t.section === 'Home').sort(taskRank).map((t) => t.id)
  assert.deepEqual(home, ['a', 'd', 'b'])
  assert.deepEqual(moved.filter((t) => t.section === 'Work').map((t) => t.id), ['c'])
  // Moving past the ends is a no-op rather than an error.
  const first = moved.filter((t) => t.section === 'Home').sort(taskRank)[0]
  assert.deepEqual(reorderTask(moved, first.id, -1), moved)
  const last = moved.filter((t) => t.section === 'Home').sort(taskRank).slice(-1)[0]
  assert.deepEqual(reorderTask(moved, last.id, 1), moved)
  // An unknown id leaves the list untouched.
  assert.equal(reorderTask(tasks, 'nope', 1), tasks)
  // Ranks are stored so the order survives a reload.
  assert.ok(moved.every((t) => t.rank === undefined || Number.isInteger(t.rank)))
  assert.deepEqual(reorderTask([], 'x', 1), [])
})

test('a stored rank survives the journal validator, and a bad rank is rejected', () => {
  const data = emptyData()
  const task = { ...makeTask({ title: 'Ordered', day: '2027-01-01' }, '2027-01-01'), rank: 20 }
  const saved = JSON.stringify({ ...data, tasks: [task], timer: undefined, reminders: false, limitReminders: false })
  const back = parseRecords(saved)
  assert.equal(back.tasks[0].rank, 20)
  const bad = JSON.stringify({ ...data, tasks: [{ ...task, rank: -5 }], timer: undefined, reminders: false, limitReminders: false })
  assert.throws(() => parseRecords(bad), /valid Daybloom backup/)
})

test('a cancelled single instance removes its slot from the series but is not shown', () => {
  const raw = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:series-cancel',
    'SUMMARY:Standup',
    'DTSTART:20270105T090000',
    'DTEND:20270105T091500',
    'RRULE:FREQ=DAILY;COUNT=3',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:series-cancel',
    'RECURRENCE-ID:20270106T090000',
    'SUMMARY:Standup',
    'DTSTART:20270106T090000',
    'STATUS:CANCELLED',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const occ = expandIcs(parseIcs(raw), '2027-01-01', '2027-01-10')
  assert.deepEqual(occ.map((o) => o.day), ['2027-01-05', '2027-01-07'], 'the cancelled 6 January instance is removed')
})

test('an imported event without an end is marked as an estimated length, a measured one is not', () => {
  const raw = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:no-end-1',
    'SUMMARY:Open-ended',
    'DTSTART:20270105T100000',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:measured-1',
    'SUMMARY:Measured',
    'DTSTART:20270105T140000',
    'DTEND:20270105T150000',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
  const saved = applyIcsImport([], planIcsImport(raw, [], '2027-01-01', { days: 30, pastDays: 0 }))
  const open = saved.find((t) => t.title === 'Open-ended')!
  const measured = saved.find((t) => t.title === 'Measured')!
  assert.equal(open.durationEstimated, true)
  assert.equal(open.duration, 30)
  assert.ok(!measured.durationEstimated, 'a measured length is not flagged')
  assert.equal(measured.duration, 60)
})
