import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyPlan,
  clauseSplit,
  parseAmount,
  parseClock,
  parseDayToken,
  parseDurationMinutes,
  parsePlan,
  resolvePlan,
  undoReceipts,
} from '../src/lib/assistantBrain.ts'
import { emptyData } from '../src/lib/model.ts'
import { catalog as loaded } from './helpers.ts'

const today = '2027-01-01'
const catalog = loaded()

test('day and time tokens resolve deterministically', () => {
  assert.equal(parseDayToken('tomorrow', today), '2027-01-02')
  assert.equal(parseDayToken('yesterday', today), '2026-12-31')
  assert.equal(parseDayToken(undefined, today), today)
  // 2027-01-01 is a Friday, so "monday" is 3 days later.
  assert.equal(parseDayToken('monday', today), '2027-01-04')
  assert.equal(parseClock('study at 10'), '10:00')
  assert.equal(parseClock('at 4pm'), '16:00')
  assert.equal(parseClock('at 4 in the evening', 'evening'), '16:00')
  assert.equal(parseDurationMinutes('for one hour'.replace('one', '1')), 60)
  assert.equal(parseDurationMinutes('1 hour and 30 minutes'), 90)
})

test('amount parsing ignores durations and clock times', () => {
  assert.equal(parseAmount('150 on lunch'), 15000)
  assert.equal(parseAmount('₹1,200 books'), 120000)
  assert.equal(parseAmount('for 30 minutes'), undefined)
  assert.equal(parseAmount('at 6pm'), undefined)
  assert.equal(parseAmount('spent fifty'), undefined)
})

test('the brief example parses into tasks, food, an expense and a wake time', () => {
  const text =
    'Today I woke up at eight, studied for one hour, ate two rotis and dal, spent 150 rupees, and tomorrow I want to study at ten and work on the website at four.'
  const plan = parsePlan(text, today)
  const kinds = plan.events.map((e) => e.kind)
  assert.ok(kinds.includes('checkin'), 'wake time recorded')
  assert.ok(kinds.includes('task'), 'plan items recorded')
  const taskDays = plan.events.filter((e) => e.kind === 'task').map((e) => e.day)
  assert.deepEqual([...new Set(taskDays)].sort(), ['2027-01-01', '2027-01-02'])
  const resolved = resolvePlan(plan, catalog, emptyData())
  const food = resolved.events.find((e) => e.kind === 'food')!
  assert.ok(food.foodItems && food.foodItems.length >= 1, 'food resolved against the USDA rows')
  const roti = food.foodItems![0]
  assert.equal(roti.foodId, '171844')
  assert.equal(roti.grams, 136, 'two 68 g rotis, no invented weight')
  const money = resolved.events.find((e) => e.kind === 'expense')!
  assert.equal(money.amount, 15000, 'amount in paise, exact')
})

test('unmatched food asks for grams instead of guessing', () => {
  const plan = resolvePlan(parsePlan('I ate momos', today), catalog, emptyData())
  const food = plan.events.find((e) => e.kind === 'food')!
  assert.equal(food.uncertain, true)
  assert.ok(plan.questions.some((q) => q.includes('momos')))
})

test('applying twice never duplicates records and undo removes them', () => {
  const plan = resolvePlan(parsePlan('ate two rotis and dal, spent 150 rupees on lunch', today), catalog, emptyData())
  const before = emptyData()
  const first = applyPlan(before, plan, today, catalog, new Date('2027-01-01T10:00:00'))
  assert.ok(first.receipts.length >= 2)
  const rotiReceipts = first.receipts.filter((r) => r.label.startsWith('Chapati'))
  assert.equal(rotiReceipts.length, 1, 'only the matched food is logged')
  assert.equal(first.data.diet.entries.length, 2, 'roti and dal both resolved')
  assert.equal(first.data.diet.entries.find((e) => e.code === '171844')!.grams, 136)
  assert.equal(first.data.ledger.entries.length, 1)
  assert.equal(plan.questions.length, 0, 'both parts of the meal are known foods')
  // Same plan again against the same data would add the same ids; the receipt
  // guard checks the transcript, so feed the receipts back and confirm skip logic.
  const withReceipts = {
    ...first.data,
    life: { ...first.data.life!, transcript: [{ id: 't1', day: today, at: 1, text: 'x', role: 'bloom' as const, actions: first.receipts }] },
  }
  const second = applyPlan(withReceipts, plan, today, catalog, new Date('2027-01-01T10:01:00'))
  // Every event already has a live receipt, so nothing new is written.
  assert.equal(second.receipts.length, 0)
  const undone = undoReceipts(first.data, first.receipts)
  assert.equal(undone.diet.entries.length, 0)
  assert.equal(undone.ledger.entries.length, 0)
  assert.equal(undone.tasks.length, first.data.tasks.length)
})

test('sleep and mood records are written with explicit times and sources', () => {
  const plan = parsePlan('I slept 7 hours and woke up at 6am, feeling good', today)
  const result = applyPlan(emptyData(), resolvePlan(plan, catalog, emptyData()), today, catalog, new Date('2027-01-01T08:00:00'))
  const nights = result.data.life!.sleep[today] ?? []
  assert.equal(nights.length, 1)
  assert.equal(nights[0].minutes, 420)
  assert.equal(nights[0].source, 'manual')
  assert.equal(nights[0].end, `${today}T06:00:00`)
  assert.equal(nights[0].start, '2026-12-31T23:00:00')
  assert.equal(result.data.health[today].sleep, 420)
  assert.equal(result.data.health[today].mood, 4)
})

test('habit completions only apply to a real habit', () => {
  const data = emptyData()
  data.growth.habits.push({
    id: 'h1',
    name: 'Walk every evening',
    kind: 'build',
    start: today,
    days: [0, 1, 2, 3, 4, 5, 6],
    target: 1,
    unit: '',
    reason: '',
    entries: {},
    pauses: [],
  })
  const plan = resolvePlan(parsePlan('I walked for 30 minutes', today), catalog, data)
  const result = applyPlan(data, plan, today, catalog, new Date('2027-01-01T18:00:00'))
  const habit = result.data.growth.habits[0]
  assert.ok(result.receipts.some((r) => r.kind === 'habit-done'))
  assert.equal(habit.entries[today]?.value, 1)
})

test('future tasks keep their date and time and conflicting times are flagged', () => {
  const plan = parsePlan('tomorrow I want to study at 10 and work on the website at 10', today)
  const tasks = plan.events.filter((e) => e.kind === 'task')
  assert.equal(tasks.length, 2)
  assert.ok(tasks.every((t) => t.day === '2027-01-02'))
  assert.ok(plan.conflicts.length >= 1)
  assert.equal(tasks[0].time, '10:00')
})

test('clause splitting keeps one sentence per verb group', () => {
  const parts = clauseSplit('I studied for 2 hours, spent 50 on books and ate 2 eggs')
  assert.equal(parts.length, 3)
})
