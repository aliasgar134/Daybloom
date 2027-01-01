import { dateOf, formatDate, localDate, offset } from './dates.ts'

export const spendKinds = [
  'Food',
  'Travel',
  'Games',
  'Shopping',
  'Bills',
  'Health',
  'Study',
  'Entertainment',
  'Home',
  'Other',
] as const
export const incomeKinds = ['Allowance', 'Pay', 'Gift', 'Cashback', 'Other'] as const
export const paymentMethods = ['UPI', 'Cash', 'Card', 'Bank', 'Wallet'] as const
export type SpendKind = (typeof spendKinds)[number]
export type EntryKind = 'expense' | 'income' | 'saving' | 'withdrawal'
export type Period = 'day' | 'week' | 'month' | 'year'
export type Currency = 'INR' | 'USD' | 'EUR' | 'GBP' | 'PKR'
export type MoneyEntry = {
  id: string
  day: string
  kind: EntryKind
  amount: number
  category: SpendKind | (typeof incomeKinds)[number] | 'Savings'
  method: (typeof paymentMethods)[number]
  note: string
  goalId?: string
  review?: boolean
}
export type SavingGoal = {
  id: string
  title: string
  target: number
  date: string
  note: string
  done: boolean
}
export interface Ledger {
  currency: Currency
  entries: MoneyEntry[]
  goals: SavingGoal[]
  budget?: number
  games?: number
}
export function freshLedger(): Ledger {
  return { currency: 'INR', entries: [], goals: [] }
}
export function money(amount: number, currency: Currency = 'INR') {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: amount % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount / 100)
}
export function minor(input: string): number | null {
  // Decimal parsing and all sums stay in integer paise, including on import.
  const raw = input
    .trim()
    .replace(/^(?:₹|rs\.?\s*|inr\s*)/i, '')
    .trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(raw)) return null
  const [i, f = ''] = raw.replace(/,/g, '').split('.')
  const n = Number(i) * 100 + Number(f.padEnd(2, '0'))
  return Number.isSafeInteger(n) && n <= 100000000000 ? n : null
}
export function decimal(value?: number) {
  return value === undefined ? '' : String(value / 100)
}
export function periodTitle(stamp: string, period: Period) {
  if (period === 'week') {
    const start = periodKey(stamp, period),
      end = offset(start, 6)
    const short = { month: 'short', day: 'numeric' } as const
    return formatDate(start, short) + ' – ' + formatDate(end, { ...short, year: 'numeric' })
  }
  return period === 'year'
    ? stamp.slice(0, 4)
    : formatDate(
        stamp,
        period === 'month'
          ? { month: 'long', year: 'numeric' }
          : { month: 'short', day: 'numeric', year: 'numeric' },
      )
}
export function shiftPeriod(stamp: string, period: Period, step: number) {
  if (period === 'day') return offset(stamp, step)
  if (period === 'week') return offset(stamp, 7 * step)
  const d = dateOf(stamp)
  d.setDate(1)
  if (period === 'month') d.setMonth(d.getMonth() + step)
  else d.setFullYear(d.getFullYear() + step, 0, 1)
  return localDate(d)
}
export function periodKey(stamp: string, period: Period) {
  if (period === 'week') return offset(stamp, -((dateOf(stamp).getDay() + 6) % 7))
  return stamp.slice(0, period === 'day' ? 10 : period === 'month' ? 7 : 4)
}
export function balance(ledger: Ledger, id: string, ignore?: string) {
  return ledger.entries.reduce(
    (sum, t) =>
      t.id !== ignore && t.goalId === id ? sum + (t.kind === 'withdrawal' ? -t.amount : t.amount) : sum,
    0,
  )
}
export function canTransact(ledger: Ledger, entry?: MoneyEntry, ignore?: string) {
  const balances = new Map<string, number>()
  const entries = ledger.entries.filter((t) => t.id !== ignore)
  if (entry) entries.push(entry)
  entries.sort(
    (a, b) => a.day.localeCompare(b.day) || Number(a.kind === 'withdrawal') - Number(b.kind === 'withdrawal'),
  )
  for (const tx of entries) {
    if (!tx.goalId) continue
    const next = (balances.get(tx.goalId) || 0) + (tx.kind === 'withdrawal' ? -tx.amount : tx.amount)
    if (next < 0) return false
    balances.set(tx.goalId, next)
  }
  return true
}
export function daysToSave(stamp: string, target: string) {
  const days = (s: string) => Date.parse(s + 'T00:00:00Z') / 86400000
  return target && target >= stamp ? days(target) - days(stamp) + 1 : 0
}
export function statement(ledger: Ledger, stamp: string, period: Period) {
  const key = periodKey(stamp, period)
  const through = period === 'week' ? offset(key, 6) : ''
  const entries = ledger.entries
    .filter((e) => (through ? e.day >= key && e.day <= through : e.day.startsWith(key)))
    .sort((a, b) => b.day.localeCompare(a.day))
  let income = 0,
    spent = 0,
    saved = 0
  const byCategory: Partial<Record<SpendKind, number>> = {}
  for (const e of entries) {
    if (e.kind === 'expense') {
      const c = e.category as SpendKind
      byCategory[c] = (byCategory[c] || 0) + e.amount
      spent += e.amount
    } else if (e.kind === 'income') income += e.amount
    else saved += e.kind === 'saving' ? e.amount : -e.amount
  }
  const categories = Object.entries(byCategory).sort((a, b) => b[1] - a[1]) as [SpendKind, number][]
  const months =
    period === 'year'
      ? Array.from({ length: 12 }, (_, i) => {
          const month = key + '-' + String(i + 1).padStart(2, '0')
          return {
            month,
            label: formatDate(month + '-01', { month: 'short' }),
            amount: entries.reduce(
              (s, e) => (e.kind === 'expense' && e.day.startsWith(month) ? s + e.amount : s),
              0,
            ),
          }
        })
      : []
  return { spent, saved, income, net: income - spent, entries, byCategory, categories, months }
}
export function monthBudget(ledger: Ledger, today: string) {
  const { spent, byCategory } = statement(ledger, today, 'month')
  const d = dateOf(today)
  const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() - d.getDate() + 1
  const remaining = ledger.budget == null ? undefined : ledger.budget - spent
  const games = byCategory.Games || 0
  return {
    spent,
    games,
    remaining,
    daily: remaining == null ? undefined : Math.floor(Math.max(0, remaining) / days),
    gamesLeft: ledger.games == null ? undefined : ledger.games - games,
    days,
  }
}
export function validMoney(l: Ledger, day: (s: unknown) => boolean) {
  const safe = (n: unknown, zero = false) =>
    typeof n === 'number' && Number.isSafeInteger(n) && n >= (zero ? 0 : 1) && n <= 100000000000
  const id = (s: unknown) => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(s)
  const note = (s: unknown) => typeof s === 'string' && s.length <= 400
  if (
    !l ||
    !['INR', 'USD', 'EUR', 'GBP', 'PKR'].includes(l.currency) ||
    !Array.isArray(l.entries) ||
    l.entries.length > 40000 ||
    !Array.isArray(l.goals) ||
    l.goals.length > 1000 ||
    (l.budget !== undefined && !safe(l.budget)) ||
    (l.games !== undefined && !safe(l.games, true))
  )
    return false
  if (
    !l.entries.every((t) => t && typeof t === 'object') ||
    !l.goals.every((g) => g && typeof g === 'object')
  )
    return false
  const ids = new Set(l.goals.map((g) => g.id))
  if (
    ids.size !== l.goals.length ||
    !l.goals.every(
      (g) =>
        id(g.id) &&
        typeof g.title === 'string' &&
        !!g.title.trim() &&
        g.title.length <= 100 &&
        note(g.note) &&
        safe(g.target) &&
        (g.date === '' || day(g.date)) &&
        typeof g.done === 'boolean',
    )
  )
    return false
  if (new Set(l.entries.map((t) => t.id)).size !== l.entries.length) return false
  return (
    l.entries.every(
      (t) =>
        id(t.id) &&
        day(t.day) &&
        note(t.note) &&
        safe(t.amount) &&
        (t.review === undefined || (t.kind === 'expense' && typeof t.review === 'boolean')) &&
        paymentMethods.includes(t.method) &&
        (t.kind === 'expense' || t.kind === 'income'
          ? t.goalId === undefined &&
            (t.kind === 'expense'
              ? (spendKinds as readonly string[]).includes(t.category)
              : (incomeKinds as readonly string[]).includes(t.category))
          : (t.kind === 'saving' || t.kind === 'withdrawal') &&
            t.category === 'Savings' &&
            !!t.goalId &&
            ids.has(t.goalId)),
    ) && canTransact(l)
  )
}

/** Spreadsheet-safe, human-readable export. Entries retain positive
    amounts and an explicit kind to avoid mixing withdrawals and expenses. */
export function transactionsCSV(ledger: Ledger, entries = ledger.entries) {
  const titles = new Map(ledger.goals.map((g) => [g.id, g.title]))
  const quote = (s: string) => {
    const normalized = s.replace(/\r\n?/g, '\n')
    const safe = /^\s*[=+\-@]/.test(normalized) ? "'" + normalized : normalized
    return '"' + safe.replace(/"/g, '""') + '"'
  }
  const lines = ['Date,Type,Category,Method,Amount,Currency,Goal,Note,Needs review']
  for (const tx of [...entries].sort((a, b) => b.day.localeCompare(a.day))) {
    lines.push(
      [
        tx.day,
        tx.kind,
        tx.category,
        tx.method,
        (tx.amount / 100).toFixed(2),
        ledger.currency,
        quote(titles.get(tx.goalId || '') || ''),
        quote(tx.note),
        tx.review ? 'Yes' : 'No',
      ].join(','),
    )
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
