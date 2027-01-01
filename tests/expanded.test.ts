import assert from 'node:assert/strict'
import { test } from 'node:test'
import { limitStats, matches, validLimits } from '../src/lib/limits.ts'
import { newSession, seal, unlock, type Reflection } from '../src/lib/private.ts'
import { sampleData } from '../src/lib/samples.ts'
import { emptyData } from '../src/lib/model.ts'
import { answer } from '../src/lib/assistant.ts'
const today = '2027-01-01'
const now = new Date(today + 'T10:00:00')
function ask(text: string, data = sampleData(today)) {
  return answer(text, { stamp: today, now, data })
}
test('Bloom distinguishes getting paid, paying and setting money aside without changing the ledger', () => {
  const d = emptyData()
  const income = ask('I got paid ₹8,500 yesterday', d)
  assert.deepEqual(income.action, {
    kind: 'draft',
    label: 'Review income',
    panel: { kind: 'transaction', entryKind: 'income', source: 'Pay', amount: 850000, day: '2026-12-31' },
  })
  assert.equal(ask('I paid ₹300 for snacks', d).action?.label, 'Review expense')
  assert.equal(ask('I spent 800 on gamse', d).action?.label, 'Review expense')
  assert.match(ask('Spent ₹399 on gaems', d).text, /Games/)
  assert.match(ask('How many calroies in 2 eggs?', d).text, /155 kcal/)
  assert.equal(ask('I saved ₹350 towards my new bike', d).action?.label, 'Set a goal')
  assert.equal(d.ledger.entries.length, 0)
  assert.equal(d.ledger.goals.length, 0)
})
test('app time matching uses stable Android package IDs and explicit name matches', () => {
  const limit = { id: 'video', name: 'Video', pkg: 'example.one', minutes: 30 }
  const usage = {
    source: 'device' as const,
    minutes: 49,
    apps: [
      { name: 'Video', pkg: 'example.two', minutes: 1 },
      { name: 'Rebranded', pkg: 'example.one', minutes: 48 },
    ],
  }
  assert.equal(validLimits([limit]), true)
  assert.equal(validLimits([limit, limit]), false)
  assert.equal(validLimits([{ ...limit, minutes: -1 }]), false)
  assert.equal(matches(limit, { name: ' video ' }), true)
  assert.deepEqual(limitStats(limit, usage), { minutes: 48, known: true, left: -18, opens: 0, opensKnown: false, hourKnown: false, hourPeak: undefined, reached: true })
  assert.equal(limitStats({ ...limit, minutes: 0 }, undefined).reached, false)
  assert.equal(limitStats({ ...limit, minutes: 0 }, { ...usage, apps: [] }).reached, false)
  assert.equal(limitStats({ ...limit, minutes: 0 }, usage).reached, true)
})
test('check-ins use Web Crypto, stay out of journal exports and require the correct passphrase', async () => {
  const session = await newSession('not a real password')
  const e: Reflection = { day: today, note: 'A private reflection', kind: 'Other', effects: ['Sleep'] }
  session.entries.push(e)
  const encrypted = await seal(session)
  assert.ok(!encrypted.includes(e.note))
  assert.notEqual(encrypted, await seal(session))
  assert.ok(!JSON.stringify(emptyData()).includes('private'))
  assert.deepEqual((await unlock('not a real password', encrypted)).entries, [e])
  await assert.rejects(unlock('not my password', encrypted))
})
test('Bloom interprets rupees, purchase date and Games while leaving money unchanged', () => {
  const data = emptyData()
  const result = ask('I spent ₹1,250 on games yesterday', data)
  assert.deepEqual(result.action, {
    kind: 'draft',
    panel: { kind: 'transaction', day: '2026-12-31', category: 'Games', amount: 125000 },
    label: 'Review expense',
  })
  assert.deepEqual(ask('I spent ₹1,250 on games on 2026-12-31', data).action, result.action)
  assert.match(ask('I paid -₹4000 on 2026-12-31', data).text, /exact purchase amount/)
  assert.equal(data.ledger.entries.length, 0)
  assert.match(ask('how much did I spend today?').text, /₹220/)
  assert.match(ask('How much did I spend on games last year?').text, /₹350/)
  assert.match(ask('How much have I saved this month?').text, /₹1,600/)
  assert.match(ask('Can I spend 5k on games?').text, /exceeds/)
  assert.match(ask('I paid Rs 64.75 for lunch').text, /₹64\.75/)
  assert.match(ask('what did i spend this year?', data).text, /No Tally/)
  assert.equal(ask('How much time did I spend on my phone?').action?.kind, 'screen')
  assert.equal(ask('Remind me to save money at 5 pm').action?.kind, 'task')
})
test('Bloom can use logged food, estimate portions, and refer to personal plans', () => {
  assert.match(ask('what did I eat today?').text, /1,000 kcal/)
  assert.match(ask('How much protein did I eat?').text, /45.6 g/)
  assert.match(ask('How many calories in 2 eggs?').text, /155 kcal/)
  assert.match(ask('what are my daily calorie needs?').text, /2,250/)
  assert.match(ask('How many calories does my body need?', emptyData()).text, /19 or older/)
  assert.deepEqual(ask('Log 2 eggs for breakfast').action, {
    kind: 'draft',
    panel: { kind: 'food', query: 'eggs', qty: 2, grams: false, meal: 'Breakfast', day: today },
    label: 'Review food',
  })
  assert.match(ask('What habits are left?').text, /1 of 3/)
  assert.match(ask('Plan my new year').text, /daily limit/)
  assert.equal(ask('I drank 2 cups of water').action?.kind, 'log')
  assert.equal(ask('How does porn affect me?').action?.kind, 'draft')
})
