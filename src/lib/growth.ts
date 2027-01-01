import { dateOf, offset } from './dates.ts'
export const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const everyDay = [1, 2, 3, 4, 5, 6, 0]
export type HabitKind = 'build' | 'avoid' | 'count'
export type HabitLog = { value?: number; rest?: boolean; note?: string }
export type Habit = {
  id: string
  name: string
  kind: HabitKind
  start: string
  days: number[]
  target: number
  unit: string
  reason: string
  entries: Record<string, HabitLog>
  pauses: { start: string; end?: string }[]
}
export type Step = { id: string; title: string; done: boolean }
export type Resolution = {
  id: string
  year: string
  title: string
  reason: string
  date: string
  steps: Step[]
}
export type Review = { keep: string; release: string; try: string }
export type Growth = {
  habits: Habit[]
  plans: Resolution[]
  notes: Record<string, string>
  reviews: Record<string, Review>
}
export function freshGrowth(): Growth {
  return { habits: [], plans: [], notes: {}, reviews: {} }
}
export const suggestions = [
  {
    title: 'Spend less on games',
    reason: 'Keep money for the things I care about.',
    steps: [
      'Decide on a monthly Games limit',
      'Switch on purchase verification',
      'Review my spending every Sunday',
    ],
    habit: 'Skip in-game purchases',
    kind: 'avoid',
  },
  {
    title: 'Protect my sleep',
    reason: 'Wake up feeling more rested.',
    steps: ['Choose a regular bedtime', 'Charge my phone away from bed', 'Review my sleep after a week'],
    habit: 'Put my phone away before bed',
    kind: 'build',
  },
  {
    title: 'Get more time offline',
    reason: 'Make space for people I care about.',
    steps: ['Choose one app to use less', 'Set a daily limit', 'Try a screen-free dinner'],
    habit: 'Have a screen-free dinner',
    kind: 'build',
  },
  {
    title: 'Read more',
    reason: 'Spend a little time learning each day.',
    steps: ['Pick my next book', 'Set aside 15 minutes after dinner', 'Finish the first chapter'],
    habit: 'Read',
    kind: 'count',
    target: 10,
    unit: 'pages',
  },
  {
    title: 'Make studying easier',
    reason: 'Start small enough to keep going.',
    steps: ['Choose one subject', 'Schedule a short focus session', 'Review what I learned on Friday'],
    habit: 'Study without my phone',
    kind: 'count',
    target: 20,
    unit: 'minutes',
  },
  {
    title: 'Eat more home-cooked meals',
    reason: 'Understand what goes into my meals.',
    steps: ['Pick a favourite meal', 'Plan the ingredients', 'Cook and record a serving'],
    habit: 'Make a meal at home',
    kind: 'build',
  },
] as const
export function paused(habit: Habit) {
  return habit.pauses.some((p) => !p.end)
}
export function togglePause(habit: Habit, today: string): Habit {
  const current = habit.pauses.find((p) => !p.end)
  if (!current) return { ...habit, pauses: [...habit.pauses, { start: today }] }
  const pauses = habit.pauses.filter((p) => p.end)
  if (current.start < today) pauses.push({ start: current.start, end: offset(today, -1) })
  return { ...habit, pauses }
}
export function isScheduled(h: Habit, day: string) {
  return day >= h.start && h.days.includes(dateOf(day).getDay())
}
export function mark(h: Habit, day: string) {
  if (!isScheduled(h, day)) return 'off'
  const l = h.entries[day]
  if (l?.rest) return 'rest'
  if (l?.value != null) return l.value >= h.target ? 'done' : l.value === 0 ? 'miss' : 'part'
  if (h.pauses.some((p) => p.start <= day && (!p.end || day <= p.end))) return 'pause'
  return 'open'
}
export function logHabit(h: Habit, day: string, log: HabitLog) {
  const entries = { ...h.entries }
  if (!log.rest && !log.note && log.value == null) delete entries[day]
  else entries[day] = log
  return { ...h, entries }
}
// A missed scheduled day breaks a run. Rest days, off days and pauses
// do not, and an unfinished check-in today can still be completed.
export function runs(h: Habit, today: string) {
  const entries = Object.keys(h.entries)
    .filter((k) => k <= today)
    .sort()
  let current = 0,
    best = 0,
    done = 0
  if (entries.length)
    for (let d = entries[0]; d <= today; d = offset(d, 1)) {
      const m = mark(h, d)
      if (m === 'done') {
        current++
        done++
        best = Math.max(best, current)
      } else if (m === 'miss' || (d !== today && (m === 'open' || m === 'part'))) current = 0
    }
  return { current, best, done }
}
export function dailyHabits(growth: Growth, day: string) {
  const list = growth.habits.filter((h) => !['off', 'pause', 'rest'].includes(mark(h, day)))
  return { list, count: list.length, done: list.filter((h) => mark(h, day) === 'done').length }
}
export function complete(plan: Resolution) {
  return plan.steps.length > 0 && plan.steps.every((s) => s.done)
}
export function putHabit(g: Growth, h: Habit) {
  return {
    ...g,
    habits: g.habits.some((i) => i.id === h.id)
      ? g.habits.map((i) => (i.id === h.id ? h : i))
      : [...g.habits, h],
  }
}
export function putPlan(g: Growth, p: Resolution) {
  return {
    ...g,
    plans: g.plans.some((i) => i.id === p.id) ? g.plans.map((i) => (i.id === p.id ? p : i)) : [...g.plans, p],
  }
}
export function monthCells(day: string) {
  const start = day.slice(0, 8) + '01'
  const monday = offset(start, -((dateOf(start).getDay() + 6) % 7))
  const size = offset(monday, 35).slice(0, 7) === day.slice(0, 7) ? 42 : 35
  return Array.from({ length: size }, (_, i) => offset(monday, i))
}
export function monthShift(day: string, amount: number) {
  const d = dateOf(day.slice(0, 8) + '01')
  d.setMonth(d.getMonth() + amount)
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  d.setDate(Math.min(last, dateOf(day).getDate()))
  return [
    String(d.getFullYear()),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function plain(v: unknown) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}
function text(v: unknown, max: number, required = false) {
  return typeof v === 'string' && v.length <= max && (!required || v.trim().length > 0)
}
function count(v: unknown, max: number) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max
}
function ids<T extends { id: string }>(v: T[], max: number) {
  return (
    Array.isArray(v) &&
    v.length <= max &&
    v.every((i) => i && text(i.id, 100, true)) &&
    new Set(v.map((i) => i.id)).size === v.length
  )
}
export function validGrowth(g: Growth, validDate: (x: unknown) => boolean) {
  const day = (d: string) => validDate(d) && d >= '2000-01-01' && d <= '2099-12-31'
  const year = (y: string) => typeof y === 'string' && /^20\d\d$/.test(y)
  return (
    plain(g) &&
    plain(g.notes) &&
    Object.entries(g.notes).every(([d, n]) => day(d) && text(n, 3000)) &&
    plain(g.reviews) &&
    Object.entries(g.reviews).every(
      ([y, r]) => year(y) && plain(r) && text(r.keep, 700) && text(r.release, 700) && text(r.try, 700),
    ) &&
    ids(g.plans, 5000) &&
    g.plans.every(
      (p) =>
        year(p.year) &&
        text(p.title, 100, true) &&
        text(p.reason, 600) &&
        (p.date === '' || (day(p.date) && p.date.startsWith(p.year))) &&
        ids(p.steps, 20) &&
        p.steps.length > 0 &&
        p.steps.every((s) => text(s.title, 140, true) && typeof s.done === 'boolean'),
    ) &&
    ids(g.habits, 500) &&
    g.habits.every(
      (h) =>
        text(h.name, 100, true) &&
        ['build', 'avoid', 'count'].includes(h.kind) &&
        day(h.start) &&
        count(h.target, 1000000) &&
        h.target >= 1 &&
        (h.kind === 'count' || h.target === 1) &&
        text(h.unit, 20, h.kind === 'count') &&
        text(h.reason, 500) &&
        Array.isArray(h.days) &&
        h.days.length >= 1 &&
        h.days.length <= 7 &&
        new Set(h.days).size === h.days.length &&
        h.days.every((n) => count(n, 6)) &&
        Array.isArray(h.pauses) &&
        h.pauses.every(
          (p) => p && day(p.start) && (p.end === undefined || (day(p.end) && p.end >= p.start)),
        ) &&
        plain(h.entries) &&
        Object.entries(h.entries).every(
          ([d, l]) =>
            day(d) &&
            plain(l) &&
            (l.value === undefined || count(l.value, h.kind === 'count' ? 10000000 : 1)) &&
            (l.rest === undefined || typeof l.rest === 'boolean') &&
            (l.note === undefined || text(l.note, 500)),
        ),
    )
  )
}
