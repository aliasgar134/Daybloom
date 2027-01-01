import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  balance,
  canTransact,
  daysToSave,
  freshLedger,
  minor,
  money,
  monthBudget,
  periodKey,
  periodTitle,
  shiftPeriod,
  statement,
  validMoney,
  type Ledger,
  type MoneyEntry,
} from '../src/lib/money.ts'
const today = '2027-01-01'
const game: MoneyEntry = {
  id: 'spent',
  kind: 'expense',
  category: 'Games',
  day: today,
  method: 'Card',
  amount: 1234567,
  note: '',
}
const goal = {
  id: 'laptop',
  title: 'Save for a laptop',
  target: 5520000,
  date: '2027-03-31',
  note: '',
  done: false,
}
const put: MoneyEntry = {
  ...game,
  id: 'in',
  kind: 'saving',
  category: 'Savings',
  amount: 75000,
  goalId: 'laptop',
}
const take: MoneyEntry = { ...put, id: 'out', kind: 'withdrawal', amount: 5000 }
const ledger: Ledger = {
  ...freshLedger(),
  budget: 2000000,
  games: 0,
  goals: [goal],
  entries: [
    game,
    put,
    take,
    { ...game, id: 'yesterday', day: '2026-12-31' },
    { ...game, id: 'two', day: '2027-01-02', amount: 3000, category: 'Food' },
    { ...game, id: 'three', day: '2027-02-01', amount: 100, category: 'Travel' },
    { ...game, id: 'income', amount: 3000000, kind: 'income', category: 'Pay' },
  ],
}
test('store paise, accept Indian currency grouping, reject ambiguous input', () => {
  assert.equal(freshLedger().currency, 'INR')
  assert.equal(minor('₹1,23,456.08'), 12345608)
  assert.equal(minor('Rs. 3.9'), 390)
  assert.equal(minor('0'), 0)
  assert.equal(money(12345678), '₹1,23,456.78')
  assert.equal(money(100), '₹1')
  for (const invalid of ['-500', '1.009', '2 3', '1,3,44', '1,00.0', '2e4', 'NaN', ''])
    assert.equal(minor(invalid), null)
})
test('calendar ranges include only applicable expenses while savings stay separate', () => {
  const d = statement(ledger, today, 'day')
  assert.equal(d.spent, 1234567)
  assert.equal(d.saved, 70000)
  assert.equal(d.income, 3000000)
  assert.equal(d.net, 1765433)
  assert.equal(statement(ledger, today, 'month').spent, 1237567)
  const y = statement(ledger, today, 'year')
  assert.equal(y.spent, 1237667)
  assert.equal(y.months.length, 12)
  assert.equal(y.months[1].amount, 100)
  assert.equal(y.byCategory.Games, 1234567)
  assert.equal(shiftPeriod('2027-03-31', 'month', -1), '2027-02-01')
  assert.equal(shiftPeriod(today, 'month', -1), '2026-12-01')
  assert.equal(daysToSave('2028-02-27', '2028-03-01'), 4)
  assert.equal(monthBudget(ledger, today).gamesLeft, -game.amount)
  assert.equal(monthBudget(ledger, today).daily, Math.floor((2000000 - 1237567) / 31))
})
test('weekly totals include Monday through Sunday even across a year boundary', () => {
  assert.equal(periodKey(today, 'week'), '2026-12-28')
  assert.equal(periodKey('2027-01-03', 'week'), '2026-12-28')
  assert.equal(periodKey('2027-01-04', 'week'), '2027-01-04')
  assert.equal(shiftPeriod(today, 'week', -1), '2026-12-25')
  assert.equal(periodTitle(today, 'week'), 'Dec 28 – Jan 3, 2027')
  assert.equal(statement(ledger, today, 'week').spent, 2 * game.amount + 3000)
  assert.equal(statement(ledger, '2027-01-04', 'week').spent, 0)
})
test('savings edits and imports cannot overdraw a goal or rewrite earlier balances', () => {
  assert.equal(balance(ledger, goal.id), 70000)
  assert.equal(canTransact(ledger, undefined, put.id), false)
  assert.equal(canTransact(ledger, { ...put, day: '2027-02-01' }, put.id), false)
  assert.equal(canTransact(ledger, undefined, take.id), true)
  assert.equal(
    validMoney(ledger, () => true),
    true,
  )
  assert.equal(
    validMoney({ ...ledger, goals: [] }, () => true),
    false,
  )
  assert.equal(
    validMoney({ ...ledger, entries: [{ ...game, amount: 0.1 }] }, () => true),
    false,
  )
  assert.equal(
    validMoney({ ...ledger, entries: [game, game] }, () => true),
    false,
  )
})
