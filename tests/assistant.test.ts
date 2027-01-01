import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyPlan,
  clauseSplit,
  confirmationIdFor,
  findConfirmation,
  planIdFor,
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
  // "tomorrow I want to study ... and work on the website" keeps tomorrow for
  // both planned items; a day token stays in force for its sentence.
  const taskDays = plan.events.filter((e) => e.kind === 'task').map((e) => e.day)
  assert.deepEqual([...new Set(taskDays)].sort(), ['2027-01-02'])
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

test('applying the same confirmation twice never duplicates records and undo removes them', () => {
  const plan = resolvePlan(parsePlan('ate two rotis and 1 katori dal, spent 150 rupees on lunch', today), catalog, emptyData())
  assert.equal(plan.questions.length, 0, 'both parts of the meal are known amounts')
  const before = emptyData()
  // The browser creates one confirmation id per tap; a double tap carries the same one.
  const confirmation = confirmationIdFor(plan)
  const first = applyPlan(before, plan, today, catalog, new Date('2027-01-01T10:00:00'), confirmation)
  assert.ok(first.receipts.length >= 2)
  const rotiReceipts = first.receipts.filter((r) => r.label.startsWith('Chapati'))
  assert.equal(rotiReceipts.length, 1, 'the roti is logged once')
  assert.equal(first.data.diet.entries.length, 2, 'roti and dal both resolved')
  assert.equal(first.data.diet.entries.find((e) => e.code === '171844')!.grams, 136)
  assert.equal(first.data.ledger.entries.length, 1)
  // Put the receipts in the transcript, as the UI does, then replay them.
  const withReceipts = {
    ...first.data,
    life: {
      ...first.data.life!,
      transcript: [{ id: 't1', day: today, at: 1, text: 'x', role: 'bloom' as const, confirmationId: confirmation, actions: first.receipts }],
    },
  }
  const replay = applyPlan(withReceipts, plan, today, catalog, new Date('2027-01-01T10:01:00'), confirmation)
  assert.equal(replay.receipts.length, first.receipts.length, 'the replay points at the records already saved')
  assert.equal(replay.data.diet.entries.length, 2, 'nothing was written a second time')
  assert.equal(replay.data.ledger.entries.length, 1)
  assert.match(replay.message, /already saved/i)
  // Undo removes exactly what this confirmation created.
  const undone = undoReceipts(first.data, first.receipts)
  assert.equal(undone.diet.entries.length, 0)
  assert.equal(undone.ledger.entries.length, 0)
  assert.equal(undone.tasks.length, first.data.tasks.length)
})

test('a reload between the tap and the retry still cannot save the plan twice', () => {
  const plan = resolvePlan(parsePlan('ate two rotis and 1 katori dal', today), catalog, emptyData())
  const confirmation = confirmationIdFor(plan)
  const first = applyPlan(emptyData(), plan, today, catalog, new Date('2027-01-01T10:00:00'), confirmation)
  // Survive a round trip through JSON, as a real reload does.
  const stored = {
    ...first.data,
    life: {
      ...first.data.life!,
      transcript: [{ id: 't1', day: today, at: 1, text: 'x', role: 'bloom' as const, confirmationId: confirmation, actions: first.receipts }],
    },
  }
  const reloaded = JSON.parse(JSON.stringify(stored))
  const retry = applyPlan(reloaded, plan, today, catalog, new Date('2027-01-01T12:00:00'), confirmation)
  assert.equal(retry.data.diet.entries.length, 2)
  assert.equal(retry.data.diet.entries.filter((e) => e.code === '171844').length, 1)
  const found = findConfirmation(reloaded, confirmation)
  assert.equal(found?.length, first.receipts.length, 'a second tap finds the saved confirmation')
})

test('two deliberate identical expenses on the same day both get logged and undo is precise', () => {
  const plan = resolvePlan(parsePlan('spent 50 rupees on auto', today), catalog, emptyData())
  const one = applyPlan(emptyData(), plan, today, catalog, new Date('2027-01-01T09:00:00'), confirmationIdFor(plan))
  assert.equal(one.data.ledger.entries.length, 1)
  // Second confirmation of the same sentence: a separate id, intended as a second spend.
  const two = applyPlan(one.data, plan, today, catalog, new Date('2027-01-01T13:00:00'), confirmationIdFor(plan))
  assert.equal(two.data.ledger.entries.length, 2, 'the same ₹50 twice on one day is allowed')
  assert.notEqual(one.receipts[0].id, two.receipts[0].id)
  assert.notEqual(one.receipts[0].target, two.receipts[0].target)
  // Undo the first batch only: the second spend stays.
  const afterUndo = undoReceipts(two.data, one.receipts)
  assert.equal(afterUndo.ledger.entries.length, 1)
  assert.equal(afterUndo.ledger.entries[0].id, two.data.ledger.entries[1].id)
})

test('two deliberate identical meals on the same day both get logged', () => {
  const plan = resolvePlan(parsePlan('ate two rotis and 1 katori dal', today), catalog, emptyData())
  const one = applyPlan(emptyData(), plan, today, catalog, new Date('2027-01-01T12:00:00'), confirmationIdFor(plan))
  const two = applyPlan(one.data, plan, today, catalog, new Date('2027-01-01T20:00:00'), confirmationIdFor(plan))
  assert.equal(two.data.diet.entries.filter((e) => e.code === '171844').length, 2)
  assert.equal(two.data.diet.entries.length, 4)
  const undone = undoReceipts(two.data, two.receipts)
  assert.equal(undone.diet.entries.length, 2, 'undo removes only the second meal')
})

test('a bare dal is a portion question, never beef and never a guessed amount', () => {
  const plan = resolvePlan(parsePlan('ate two rotis and dal', today), catalog, emptyData())
  const food = plan.events.find((e) => e.kind === 'food')!
  assert.equal(food.uncertain, true)
  assert.equal(food.question, 'portion')
  assert.ok(plan.questions.some((q) => q.includes('dal')), 'asks how much dal')
  const options = food.portionOptions ?? []
  assert.ok(options.length >= 2, 'real options to pick from')
  assert.ok(options.every((o) => o.foodId === '172421'), 'dal resolves to lentils, not beef')
  assert.ok(options.every((o) => o.foodName.toLowerCase().includes('lentil')))
  assert.ok(options.some((o) => o.grams === 198), 'one cup from USDA')
  assert.ok(options.every((o) => o.grams > 0), 'no zero-gram option')
  // The ambiguous dish is not saved on its own.
  const applied = applyPlan(emptyData(), plan, today, catalog, new Date('2027-01-01T12:00:00'), confirmationIdFor(plan))
  assert.equal(applied.receipts.length, 0, 'nothing from an unresolved dish is written')
  assert.equal(applied.data.diet.entries.length, 0)
  // After the user picks a real portion, it saves the chosen grams exactly.
  const picked = {
    ...plan,
    events: plan.events.map((e) =>
      e.kind === 'food'
        ? { ...e, uncertain: false, question: undefined, portionOptions: undefined, foodItems: [...(e.foodItems ?? []), options[0]] }
        : e,
    ),
  }
  const saved = applyPlan(emptyData(), picked, today, catalog, new Date('2027-01-01T12:01:00'), confirmationIdFor(picked))
  assert.equal(saved.data.diet.entries.find((e) => e.code === '172421')?.grams, options[0].grams)
})

test('an ambiguous hour asks which time instead of assuming an evening', () => {
  const plan = resolvePlan(parsePlan('tomorrow I want to study at 10', today), catalog, emptyData())
  const task = plan.events.find((e) => e.kind === 'task')!
  assert.equal(task.ambiguousTime, true)
  assert.deepEqual(task.timeOptions, ['10:00', '22:00'])
  assert.ok(plan.questions.some((q) => q.includes('10:00 or 22:00')))
  const applied = applyPlan(emptyData(), plan, today, catalog, new Date('2027-01-01T10:00:00'), confirmationIdFor(plan))
  assert.equal(applied.receipts.length, 0, 'an ambiguous time is not saved on its own')
  // With am/pm there is nothing to ask.
  const clear = resolvePlan(parsePlan('tomorrow I want to study at 10am', today), catalog, emptyData())
  const clearTask = clear.events.find((e) => e.kind === 'task')!
  assert.equal(clearTask.ambiguousTime, undefined)
  assert.equal(clearTask.time, '10:00')
  assert.equal(clear.questions.length, 0)
})

test('the real multi-event sentence saves every part exactly once with stable ids', () => {
  const text =
    'Today I woke up at eight, studied for one hour, ate two rotis and 1 katori dal, spent 150 rupees on lunch, and tomorrow I want to study at 10am and work on the website at four pm.'
  const plan = resolvePlan(parsePlan(text, today), catalog, emptyData())
  assert.equal(plan.questions.length, 0, `no questions expected, got ${JSON.stringify(plan.questions)}`)
  assert.ok(plan.planId && plan.planId.length > 4)
  // The same sentence re-parsed, as after a reload, yields the same plan id.
  assert.equal(planIdFor(text, today), plan.planId)
  assert.equal(resolvePlan(parsePlan(text, today), catalog, emptyData()).planId, plan.planId)
  const day = '2027-01-01'
  const confirmation = confirmationIdFor(plan)
  const applied = applyPlan(emptyData(), plan, day, catalog, new Date('2027-01-01T10:00:00'), confirmation)
  const kinds = applied.receipts.map((r) => r.kind).sort()
  assert.ok(kinds.includes('food'))
  assert.ok(kinds.includes('expense'))
  assert.ok(kinds.includes('task'))
  assert.ok(kinds.includes('checkin'))
  assert.equal(applied.data.diet.entries.length, 2)
  assert.equal(applied.data.ledger.entries.length, 1)
  assert.equal(applied.data.ledger.entries[0].amount, 15000)
  assert.equal(applied.data.tasks.filter((t) => t.day === '2027-01-02').length, 2)
  // Every receipt id is unique inside the batch.
  assert.equal(new Set(applied.receipts.map((r) => r.id)).size, applied.receipts.length)
  // Replay with the same confirmation writes nothing.
  const replay = applyPlan(applied.data, plan, day, catalog, new Date('2027-01-01T10:02:00'), confirmation)
  assert.equal(replay.data.diet.entries.length, 2)
  assert.equal(replay.data.tasks.length, applied.data.tasks.length)
  const undone = undoReceipts(applied.data, applied.receipts)
  assert.equal(undone.diet.entries.length, 0)
  assert.equal(undone.ledger.entries.length, 0)
  assert.equal(undone.tasks.length, 0, 'both planned tasks are removed')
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

test('undo restores the earlier check-in and habit values instead of only deleting', () => {
  const data = emptyData()
  data.health[today] = { steps: 900 }
  data.growth.habits.push({
    id: 'h2', name: 'Walk every evening', kind: 'build', start: '2026-12-01', days: [0, 1, 2, 3, 4, 5, 6],
    target: 1, unit: '', reason: '', entries: { [today]: { value: 0 } }, pauses: [],
  })
  const plan = resolvePlan(parsePlan('I walked for 30 minutes and feel great', today), catalog, data)
  const applied = applyPlan(data, plan, today, catalog, new Date('2027-01-01T18:00:00'), confirmationIdFor(plan))
  assert.equal(applied.data.health[today].mood, 5, 'the check-in sets the mood')
  assert.equal(applied.data.health[today].steps, 900, 'steps untouched')
  assert.ok((applied.data.growth.habits[0].entries[today]?.value ?? 0) >= 1, 'habit tick applied')
  const undone = undoReceipts(applied.data, applied.receipts)
  assert.equal(undone.health[today].mood, undefined, 'the mood added by this batch is removed')
  assert.equal(undone.health[today].steps, 900)
  assert.equal(undone.growth.habits[0].entries[today]?.value, 0, 'the earlier habit value is put back')
  // A check-in that changes nothing must not produce a receipt at all.
  const noop = resolvePlan(parsePlan('woke up at 08:00', today), catalog, emptyData())
  const once = applyPlan(emptyData(), noop, today, catalog, new Date('2027-01-01T08:00:00'), confirmationIdFor(noop))
  assert.equal(once.receipts.filter((r) => r.kind === 'checkin').length, 1)
  const again = applyPlan(once.data, noop, today, catalog, new Date('2027-01-01T09:00:00'), confirmationIdFor(noop))
  assert.equal(again.receipts.filter((r) => r.kind === 'checkin').length, 0, 'the same wake time writes nothing')
})
