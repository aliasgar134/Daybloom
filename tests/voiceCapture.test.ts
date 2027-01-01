// The voice-to-review-to-confirm path, on synthetic sentences only. Each test runs
// the real parser, resolver and writer, and checks what lands in the records.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyPlan,
  confirmationIdFor,
  parsePlan,
  resolvePlan,
  undoReceipts,
  explicitDate,
} from '../src/lib/assistantBrain.ts'
import { emptyData } from '../src/lib/model.ts'
import { catalog as loaded } from './helpers.ts'

const today = '2027-01-01' // a Friday
const catalog = loaded()
const now = new Date('2027-01-01T10:00:00')

test('mixed sentence: meal, expense, study task and a reminder are separate reviewable items', () => {
  const text = 'ate 2 rotis, spent ₹150 on auto, study physics at 7pm tomorrow for 45 min, remind me to call mom on friday at 6'
  const plan = resolvePlan(parsePlan(text, today), catalog, emptyData())
  const kinds = plan.events.map((e) => e.kind)
  assert.deepEqual(kinds, ['food', 'expense', 'task', 'task'])
  const expense = plan.events[1]
  assert.equal(expense.amount, 15000)
  assert.equal(expense.title, 'auto', 'the expense note does not swallow the task')
  const study = plan.events[2]
  assert.equal(study.title, 'Study physics')
  assert.equal(study.time, '19:00')
  assert.equal(study.duration, 45)
  assert.equal(study.day, '2027-01-02', 'tomorrow is the day after today')
  const call = plan.events[3]
  assert.equal(call.title, 'Call mom')
  assert.equal(call.day, '2027-01-08', 'the next Friday after 1 Jan 2027 is 8 Jan')
  assert.ok(call.ambiguousTime, 'a bare "at 6" is not assumed to be morning or evening')
  assert.deepEqual(call.timeOptions, ['06:00', '18:00'])
})

test('ambiguous unit: a weight with no known food asks how much, and is never matched to a wrong food', () => {
  const plan = resolvePlan(parsePlan('ate 500 g paneer', today), catalog, emptyData())
  const food = plan.events[0]
  assert.equal(food.kind, 'food')
  assert.equal(food.uncertain, true)
  assert.equal(food.foodItems, undefined, 'nothing is pre-filled from a guessed food')
  assert.ok(plan.questions.some((q) => /paneer/.test(q)), 'the user is asked about paneer')
})

test('ambiguous date: a written date is read; a numeric date like 3/1 is not guessed', () => {
  assert.deepEqual(explicitDate('paid 1200 for internet on 3 jan', today)?.day, '2027-01-03')
  assert.deepEqual(explicitDate('jan 3', today)?.day, '2027-01-03')
  assert.deepEqual(explicitDate('3rd january', today)?.day, '2027-01-03')
  assert.equal(explicitDate('31 feb', today), undefined, 'an impossible date is rejected')
  assert.equal(explicitDate('3/1 groceries', today), undefined, 'a numeric date is not read as day or month first')
  const plan = parsePlan('paid 1200 for internet on 3 jan', today)
  assert.equal(plan.events[0].day, '2027-01-03')
  assert.equal(plan.events[0].title, 'internet', 'the date is not left in the expense note')
})

test('real persistence: a mixed sentence saves once; a replay does not duplicate; undo is precise', () => {
  const text = 'ate two rotis and 1 katori dal, spent 150 rupees on lunch, study physics at 7pm tomorrow for 45 min'
  const plan = resolvePlan(parsePlan(text, today), catalog, emptyData())
  assert.equal(plan.questions.length, 0, 'every part has a known amount')
  const conf = confirmationIdFor(plan)
  const first = applyPlan(emptyData(), plan, today, catalog, now, conf)
  assert.equal(first.data.diet.entries.length, 2)
  assert.equal(first.data.ledger.entries.length, 1)
  assert.equal(first.data.tasks.length, 1, 'the study task is a real task record')
  assert.equal(first.data.tasks[0].day, '2027-01-02')
  assert.equal(first.data.tasks[0].time, '19:00')
  // The UI stores the receipts in the transcript; a replay then points at them.
  const journalled = {
    ...first.data,
    life: {
      ...first.data.life!,
      transcript: [{ id: 't1', day: today, at: 1, text, role: 'bloom' as const, confirmationId: conf, actions: first.receipts }],
    },
  }
  const replay = applyPlan(journalled, plan, today, catalog, now, conf)
  assert.equal(replay.data.diet.entries.length, 2, 'a replay writes nothing new')
  assert.equal(replay.data.tasks.length, 1)
  assert.match(replay.message, /already saved/i)
  const undone = undoReceipts(first.data, first.receipts)
  assert.equal(undone.diet.entries.length, 0)
  assert.equal(undone.ledger.entries.length, 0)
  assert.equal(undone.tasks.length, 0)
})

test('identical logs from two separate confirmations both survive, and undoing one leaves the other', () => {
  const plan = resolvePlan(parsePlan('spent 50 rupees on chai', today), catalog, emptyData())
  const a = applyPlan(emptyData(), plan, today, catalog, now, confirmationIdFor(plan))
  const b = applyPlan(a.data, plan, today, catalog, now, confirmationIdFor(plan))
  assert.equal(b.data.ledger.entries.length, 2, 'a second deliberate identical spend is a second record')
  const undone = undoReceipts(b.data, b.receipts)
  assert.equal(undone.ledger.entries.length, 1, 'undo removes only the second record')
  assert.equal(undone.ledger.entries[0].id, a.data.ledger.entries[0].id)
})

test('correction: an edited review item is what gets saved, not the parser’s first reading', () => {
  const plan = resolvePlan(parsePlan('spent 150 rupees on lunch', today), catalog, emptyData())
  const corrected = {
    ...plan,
    events: plan.events.map((e) => ({ ...e, amount: 12000, title: 'Lunch with team' })),
  }
  const result = applyPlan(emptyData(), corrected, today, catalog, now, confirmationIdFor(corrected))
  assert.equal(result.data.ledger.entries[0].amount, 12000)
  assert.equal(result.data.ledger.entries[0].note, 'Lunch with team', 'the ledger keeps the corrected note in its note field')
})

test('a later day word does not move earlier clauses: lunch stays today, the task goes tomorrow', () => {
  const plan = parsePlan('spent 150 rupees on lunch, study physics tomorrow at 7pm', today)
  const spend = plan.events.find((e) => e.kind === 'expense')!
  const task = plan.events.find((e) => e.kind === 'task')!
  assert.equal(spend.day, today, 'the earlier spend is not moved to tomorrow')
  assert.equal(task.day, '2027-01-02')
})

test('an opening day word still applies to the whole sentence', () => {
  const plan = parsePlan('tomorrow I want to study and work on the website', today)
  const tasks = plan.events.filter((e) => e.kind === 'task')
  assert.ok(tasks.length >= 1)
  assert.ok(tasks.every((t) => t.day === '2027-01-02'), 'both parts are tomorrow')
})
