import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify } from '../src/lib/intent.ts'
import { answer } from '../src/lib/assistant.ts'
import { localDate, offset, hhmm, clock, minsOf, duration, waterAmount, lastDays } from '../src/lib/dates.ts'
import { dailyTasks, emptyData, makeTask, type Day } from '../src/lib/model.ts'
import { sampleData } from '../src/lib/samples.ts'
import { lowEnergy, planDay, recommendations, preference } from '../src/lib/coach.ts'
import { averageHealth, phoneStats } from '../src/lib/stats.ts'
import { parseRecords } from '../src/lib/records.ts'

const stamp = '2026-12-31'
function demo(): Day {
  return { stamp, data: sampleData(stamp), now: new Date(stamp + 'T10:30:00') }
}
test('dates use local calendar days even on year and leap-day boundaries', () => {
  assert.equal(offset(stamp, 1), '2027-01-01')
  assert.equal(offset('2024-03-01', -1), '2024-02-29')
  assert.equal(localDate(new Date(2026, 5, 15, 23, 59)), '2026-06-15')
  assert.equal(lastDays('2026-03-09', 7)[5], '2026-03-08')
  assert.equal(clock(hhmm(0)), '12:00 AM')
  assert.equal(clock(hhmm(720)), '12:00 PM')
  assert.equal(clock('13:01'), '1:01 PM')
  assert.equal(duration(0), '0m')
  assert.equal(duration(123), '2h 3m')
  assert.equal(waterAmount(1750), '1.75 L')
})
test('usage totals match both hourly and app breakdowns', () => {
  const { data } = demo()
  for (const u of Object.values(data.usage)) {
    assert.equal(
      u.minutes,
      u.hourly?.reduce((a, b) => a + b, 0),
    )
    assert.equal(
      u.minutes,
      u.apps.reduce((a, b) => a + b.minutes, 0),
    )
  }
  const stats = phoneStats(data, stamp, false)
  assert.equal(stats.count, 1)
  assert.equal(stats.change, -18)
  assert.equal(stats.apps[0].name, 'Instagram')
  assert.equal(stats.minutes, 154)
  assert.equal(dailyTasks(data, stamp).filter((t) => t.done).length, 2)
})
test('a missing day is different from an observed zero', () => {
  const d = emptyData()
  assert.equal(averageHealth(d, stamp, 'steps'), undefined)
  d.health[stamp] = { steps: 500 }
  d.health[offset(stamp, -1)] = { steps: 0 }
  assert.equal(averageHealth(d, stamp, 'steps'), 250)
  d.usage[stamp] = { minutes: 10, source: 'manual', apps: [] }
  assert.equal(phoneStats(d, stamp, true).minutes, 10)
  assert.equal(phoneStats(d, stamp, true).count, 1)
  d.usage[offset(stamp, -1)] = { minutes: 0, source: 'manual', apps: [] }
  assert.equal(phoneStats(d, stamp, true).minutes, 5)
  assert.equal(phoneStats(d, stamp, false).change, undefined)
})
test('adaptive tips respond to feedback and energy without inferring missing metrics', () => {
  const x = demo()
  assert.equal(recommendations(x)[0].kind, 'movement')
  const tip = recommendations(x)[0]
  const like = { kind: tip.kind, context: tip.context, liked: true }
  assert.ok(preference('movement', tip.context, [like]) > 0)
  assert.ok(preference('movement', tip.context, [{ ...like, liked: false }]) < 0)
  assert.equal(preference('water', tip.context, [like]), 0)
  x.data.health[stamp] = { energy: 1 }
  assert.equal(lowEnergy(x), true)
  assert.equal(recommendations(x)[0].kind, 'slow')
  assert.equal(
    recommendations(x).some((t) => t.kind === 'movement'),
    false,
  )
  x.data.health[stamp] = {}
  assert.equal(lowEnergy(x), false)
  assert.equal(recommendations(x)[0].kind, 'checkin')
})
test('a plan preserves completed tasks, flags and existing slots and previews changes', () => {
  const x = demo()
  x.data.tasks.push(makeTask({ title: 'Conflict', time: '15:00', duration: 15 }, stamp))
  const original = JSON.stringify(x.data.tasks)
  const plan = planDay(x)
  assert.equal(plan.plans.length, 4)
  assert.equal(plan.plans.find((p) => p.task.title === 'Finish presentation')?.time, '15:00')
  assert.ok(plan.plans.every((p) => !p.task.done && p.day === stamp))
  assert.equal(plan.changes.length, 1)
  for (let i = 1; i < plan.plans.length; i++) {
    const prev = plan.plans[i - 1]
    assert.ok(minsOf(plan.plans[i].time) >= minsOf(prev.time) + prev.task.duration + plan.rest)
  }
  x.data.health[stamp].mood = 1
  assert.ok(planDay(x).changes.some((p) => p.day === offset(stamp, 1)))
  assert.equal(JSON.stringify(x.data.tasks), original)
  x.now = new Date(stamp + 'T23:30:00')
  assert.ok(planDay(x).plans.every((p) => p.day === offset(stamp, 1)))
})
const examples = {
  'How much time did I spend on my phone?': 'screen',
  'I feel drained': 'light',
  'Make today easier': 'light',
  'What should I do next?': 'next',
  'Reduce my screen time': 'cut',
  'Help me cut down on screen time': 'cut',
  'Organize my tasks': 'plan',
  'How did I sleep?': 'sleep',
  'Which app did I use most?': 'screen',
  'How much water did I drink?': 'water',
  'What is my step count?': 'steps',
  'Review my week': 'week',
  'How are my phone habits?': 'screen',
  'Start a 25-minute timer': 'focus',
  'How do I make a pie?': 'unknown',
  'I’m tired. Make today easier.': 'light',
  'What’s next?': 'next',
}
for (const [q, intent] of Object.entries(examples))
  test('intent · ' + q, () => assert.equal(classify(q), intent))
test('assistant drafts are explicit and never mutate the journal', () => {
  const d = demo(),
    original = JSON.stringify(d)
  const add = answer('Add a task to buy groceries tomorrow at 5:30 pm for 20 minutes', d).action
  assert.ok(add?.kind === 'task')
  assert.equal(add.draft.time, '17:30')
  assert.equal(add.draft.day, '2027-01-01')
  assert.equal(add.draft.duration, 20)
  assert.equal(add.draft.title, 'Buy groceries')
  const move = answer('Move my walk to tomorrow at 9 am', d).action
  assert.ok(move?.kind === 'task')
  assert.equal(move.draft.title, 'Take a walk outside')
  assert.equal(move.draft.day, '2027-01-01')
  assert.equal(move.draft.time, '09:00')
  const done = answer('Mark Read 10 pages as done', d).action
  assert.ok(done?.kind === 'task')
  assert.equal(done.draft.done, true)
  const water = answer('I drank 250 ml', d).action
  assert.ok(water?.kind === 'log')
  assert.equal(water.changes.water, 1750)
  const sleep = answer('I slept 6h 20m', d).action
  assert.ok(sleep?.kind === 'log')
  assert.equal(sleep.changes.sleep, 380)
  assert.equal(JSON.stringify(d), original)
})
test('assistant uses recorded measurements, not generic screen time advice', () => {
  const reply = answer('How much time did I spend on my phone?', demo())
  assert.match(reply.text, /2h 34m/)
  assert.match(reply.text, /34m less than yesterday/)
  assert.match(reply.text, /Instagram/)
  const fresh = { ...demo(), data: emptyData() }
  assert.match(answer('What was my screen time?', fresh).text, /no screen time/i)
  assert.match(answer('do I need medication?', fresh).text, /health professional/i)
})
test('journal backups are validated and portable', () => {
  const x = demo()
  x.data.timer = { remaining: 60, seconds: 60, endsAt: Date.now() }
  x.data.reminders = true
  const serialized = JSON.stringify(x.data)
  assert.deepEqual(parseRecords(serialized, true), x.data)
  const restored = parseRecords(serialized)
  assert.equal(restored.timer, undefined)
  assert.equal(restored.reminders, false)
  assert.throws(() => parseRecords('{"version":1}'))
  assert.throws(() => parseRecords(serialized.replace('"steps":8000', '"steps":-99')))
  assert.throws(() => parseRecords(serialized.replace('"07:00"', '"25:06"')))
  assert.throws(() => parseRecords(serialized.replace('"mood":4', '"mood":6')))
})

test('task dates and commands keep scheduling separate from completion', () => {
  const d = demo()
  const move = answer('Move Finish presentation to tomorrow at 4 pm', d).action
  assert.ok(move?.kind === 'task')
  assert.equal(move.draft.title, 'Finish presentation')
  assert.equal(move.draft.done, false)
  assert.equal(move.draft.day, '2027-01-01')
  assert.equal(move.draft.time, '16:00')
  const postpone = answer('Postpone Read 10 pages', d).action
  assert.ok(postpone?.kind === 'task')
  assert.equal(postpone.draft.day, '2027-01-01')
  const done = answer('Mark Finish presentation as done', d).action
  assert.ok(done?.kind === 'task')
  assert.equal(done.draft.done, true)
  const empty = answer('Add a task', d).action
  assert.ok(empty?.kind === 'task')
  assert.equal(empty.draft.title, undefined)
  const week = answer('Add yoga on Monday at 9 am for 1 hour 15 minutes', d).action
  assert.ok(week?.kind === 'task')
  assert.equal(week.draft.title, 'Yoga')
  assert.equal(week.draft.duration, 75)
  assert.equal(week.draft.day, '2027-01-04')
  const dated = answer('Remind me to buy groceries on 2027-01-12 at noon', d).action
  assert.ok(dated?.kind === 'task')
  assert.equal(dated.draft.day, '2027-01-12')
  assert.equal(dated.draft.time, '12:00')
  assert.equal(dated.draft.title, 'Buy groceries')
})
test('health related reminders are drafts and never count as drinks', () => {
  const d = demo()
  const remind = answer('Add a task to drink 250 ml of water at 3 pm', d).action
  assert.ok(remind?.kind === 'task')
  assert.equal(remind.draft.title, 'Drink 250 ml of water')
  const glass = answer('I drank 1 glass of water', d).action
  assert.ok(glass?.kind === 'log')
  assert.equal(glass.changes.water, 1750)
  assert.notEqual(answer('I drank -300 ml', d).action?.kind, 'log')
})
