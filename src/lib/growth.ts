import { dateOf, offset } from './dates.ts'
export const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const everyDay = [1, 2, 3, 4, 5, 6, 0]
export type HabitKind = 'build' | 'avoid' | 'count'
// A habit cover is either one of the built-in original vector covers or a
// photo the user picked. Photos are stored as small PNG, JPEG or WebP data URLs.
export const habitArtIds = ['dawn', 'leaves', 'waves', 'grid'] as const
export type HabitArtId = (typeof habitArtIds)[number]
export type HabitCover = { kind: 'art'; id: HabitArtId } | { kind: 'photo'; src: string }
// Icon names a habit may use. Each name maps to one bundled icon in the UI.
export const habitIconNames = ['sprout', 'target', 'leaf', 'flame', 'dumbbell', 'book', 'droplet', 'moon', 'coffee', 'heart', 'star', 'sun'] as const
export const habitCoverMaxChars = 350_000
export type HabitLog = {
  value?: number
  rest?: boolean
  note?: string
  // Time of day the check-in was recorded, HH:MM, when it was logged today.
  at?: string
  // Streak checklist: ids of the substeps checked on this day.
  steps?: string[]
  // Money the user spent on this habit that day, typed in by hand. Never
  // estimated, and absent when nothing was entered.
  cost?: number
}
// Flexible schedule ported from Streak's ScheduleUnit (days/weeks/months)
// with interval support. `days` still carries the weekdays for weekly plans.
export type HabitSchedule = {
  unit: 'days' | 'weeks' | 'months'
  interval: number
  monthDay?: number
  fromLastDone?: boolean
}
export type HabitGoal = { from: string; target: number; unit?: string }
export type HabitReminder = { time: string; snooze?: 5 | 10 | 15 }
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
  schedule?: HabitSchedule
  goalHistory?: HabitGoal[]
  reminder?: HabitReminder
  color?: string
  icon?: string
  cover?: HabitCover
  pinned?: boolean
  archived?: boolean
  photo?: boolean
  // Streak checklist: substeps checked per day, and how many are needed.
  steps?: { id: string; title: string }[]
  stepsNeeded?: number
  // Streak quantitative habits may be capped at the goal instead of "at least".
  atMost?: boolean
  category?: string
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
const dayDiff = (a: string, b: string) => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / 86400000)
export function weekStartOf(day: string) {
  const d = dateOf(day)
  return offset(day, -((d.getDay() + 6) % 7))
}
// A rolling interval is measured in local calendar days. The journal replaces
// a habit on edit, so a heatmap can share its sorted index without rescanning
// every log for every cell. A rest or an empty check-in never moves the anchor.
const anchors = new WeakMap<Habit, string[]>()
function lastCompletedBefore(h: Habit, day: string) {
  let dates = anchors.get(h)
  if (!dates) {
    dates = Object.keys(h.entries).filter((d) => d >= h.start && resultOf(h, d) === 'done').sort()
    anchors.set(h, dates)
  }
  let lo = 0
  let hi = dates.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (dates[mid] < day) lo = mid + 1
    else hi = mid
  }
  return dates[lo - 1]
}
export function isScheduled(h: Habit, day: string) {
  if (h.archived || day < h.start) return false
  const s = h.schedule
  if (!s || s.unit === 'days') {
    if (!h.days.length) return false
    if (s && s.interval > 1) {
      if (s.fromLastDone) {
        const last = lastCompletedBefore(h, day)
        return !last || dayDiff(last, day) >= s.interval
      }
      return dayDiff(h.start, day) % s.interval === 0
    }
    return h.days.includes(dateOf(day).getDay())
  }
  if (s.unit === 'weeks') {
    if (!h.days.includes(dateOf(day).getDay())) return false
    if (s.interval <= 1) return true
    const weeks = Math.floor(dayDiff(weekStartOf(h.start), weekStartOf(day)) / 7)
    return weeks % s.interval === 0
  }
  // Keep the original day across short months (Jan 31 → Feb 28 → Mar 31).
  const start = dateOf(h.start)
  const date = dateOf(day)
  const months = (date.getFullYear() - start.getFullYear()) * 12 + date.getMonth() - start.getMonth()
  if (months % s.interval) return false
  const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
  return date.getDate() === Math.min(last, s.monthDay ?? start.getDate())
}
export function scheduleText(h: Habit) {
  const s = h.schedule
  if (!s || (s.unit === 'days' && (!s.interval || s.interval <= 1)))
    return h.days.length === 7 ? 'Every day' : h.days.map((d) => weekdays[d]).join(' ')
  if (s.unit === 'days') return s.fromLastDone ? `${s.interval} days after completion` : `Every ${s.interval} days`
  if (s.unit === 'weeks') return `Every ${s.interval} week${s.interval > 1 ? 's' : ''} on ${h.days.map((d) => weekdays[d]).join(' ')}`
  return `Day ${s.monthDay ?? h.start.slice(8)} of every ${s.interval > 1 ? s.interval + ' months' : 'month'}`
}
export function habitStats(h: Habit, today: string) {
  const first = h.start
  let scheduled = 0
  let done = 0
  let missed = 0
  let rested = 0
  let total = 0
  let logged = 0
  for (let d = first; d <= today; d = offset(d, 1)) {
    const m = mark(h, d)
    if (m === 'rest') rested++
    if (m === 'off' || m === 'pause' || m === 'rest') continue
    scheduled++
    if (m === 'done') done++
    else if (m === 'miss' || d < today) missed++
    const value = h.entries[d]?.value
    if (value != null) {
      total += value
      logged++
    }
  }
  const { current, best } = runs(h, today)
  return {
    scheduled,
    done,
    missed,
    rested,
    logged,
    current,
    best,
    rate: scheduled ? done / scheduled : 0,
    total,
    average: logged ? total / logged : 0,
  }
}
function resultOf(h: Habit, day: string): 'done' | 'miss' | 'part' | 'rest' | 'pause' | 'open' {
  const log = h.entries[day]
  if (log?.rest) return 'rest'
  if (log?.value != null) {
    const target = h.kind === 'count' ? goalOn(h, day).target : 1
    if (h.kind === 'count' && h.atMost) return log.value <= target ? 'done' : 'miss'
    return log.value >= target ? 'done' : log.value === 0 ? 'miss' : 'part'
  }
  // Build entries can hold only integer values 0 or 1. Partial completion
  // lives in the existing step IDs, never in an invalid fractional value.
  if (h.kind === 'build' && log?.steps?.length) return 'part'
  if (h.pauses.some((p) => p.start <= day && (!p.end || day <= p.end))) return 'pause'
  return 'open'
}
export function mark(h: Habit, day: string): 'off' | ReturnType<typeof resultOf> {
  return isScheduled(h, day) ? resultOf(h, day) : 'off'
}
export function logHabit(h: Habit, day: string, log: HabitLog) {
  const entries = { ...h.entries }
  if (!log.rest && !log.note && log.value == null && log.cost == null && !log.steps?.length) delete entries[day]
  else entries[day] = log
  return { ...h, entries }
}
export function setGoal(h: Habit, day: string, target: number, unit = h.unit): Habit {
  if (h.kind !== 'count' || !Number.isInteger(target) || target < 1 || target > 1_000_000 || !unit.trim() || unit.length > 20) return h
  const from = day < h.start ? h.start : day
  const earlier = goalOn(h, from)
  if (earlier.target === target && earlier.unit === unit) return h
  const goals = new Map<string, HabitGoal>()
  goals.set(h.start, { from: h.start, target: h.target, unit: h.unit })
  for (const goal of h.goalHistory ?? []) goals.set(goal.from, { ...goal, unit: goal.unit ?? h.unit })
  goals.set(from, { from, target, unit })
  // Preserve the journal if the existing history has reached its storage bound.
  if (goals.size > 2000) return h
  const goalHistory = [...goals.values()].sort((a, b) => a.from.localeCompare(b.from))
  const latest = goalHistory[goalHistory.length - 1]
  return { ...h, target: latest.target, unit: latest.unit ?? unit, goalHistory }
}
export function goalOn(h: Habit, day: string) {
  let best: HabitGoal | undefined
  for (const g of h.goalHistory ?? []) {
    if (g.from <= day && (!best || g.from >= best.from)) best = g
  }
  return { from: best?.from ?? h.start, target: best?.target ?? h.target, unit: best?.unit ?? h.unit }
}
export function archiveHabit(h: Habit, archived = true): Habit {
  return { ...h, archived }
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
            (l.note === undefined || text(l.note, 500)) &&
            (l.cost === undefined || (typeof l.cost === 'number' && Number.isFinite(l.cost) && l.cost >= 0 && l.cost <= 10000000 && Math.round(l.cost * 100) === l.cost * 100)) &&
            (l.at === undefined || (text(l.at, 5) && /^([01]\d|2[0-3]):[0-5]\d$/.test(l.at))) &&
            (l.steps === undefined ||
              (Array.isArray(l.steps) && l.steps.length <= 40 && l.steps.every((x) => text(x, 100, true)))),
        ) &&
        (h.schedule === undefined ||
          (plain(h.schedule) &&
            ['days', 'weeks', 'months'].includes(h.schedule.unit) &&
            count(h.schedule.interval, 900) &&
            h.schedule.interval >= 1 &&
            (h.schedule.monthDay === undefined || (count(h.schedule.monthDay, 31) && h.schedule.monthDay >= 1)) &&
            (h.schedule.fromLastDone === undefined || typeof h.schedule.fromLastDone === 'boolean'))) &&
        (h.goalHistory === undefined ||
          (Array.isArray(h.goalHistory) &&
            h.goalHistory.length <= 2000 &&
            h.goalHistory.every(
              (g) => plain(g) && day(g.from) && count(g.target, 1000000) && g.target >= 1 && (g.unit === undefined || text(g.unit, 20)),
            ))) &&
        (h.reminder === undefined ||
          (plain(h.reminder) &&
            text(h.reminder.time, 5) &&
            /^([01]\d|2[0-3]):[0-5]\d$/.test(h.reminder.time) &&
            (h.reminder.snooze === undefined || [5, 10, 15].includes(h.reminder.snooze)))) &&
        (h.color === undefined || text(h.color, 20)) &&
        (h.icon === undefined || (habitIconNames as readonly string[]).includes(h.icon)) &&
        (h.cover === undefined || validCover(h.cover)) &&
        (h.steps === undefined ||
          (Array.isArray(h.steps) &&
            h.steps.length <= 40 &&
            new Set(h.steps.map((x) => x && x.id)).size === h.steps.length &&
            h.steps.every((x) => x && text(x.id, 100, true) && text(x.title, 140, true)))) &&
        (h.stepsNeeded === undefined || (count(h.stepsNeeded, 40) && h.stepsNeeded >= 1)) &&
        (h.atMost === undefined || typeof h.atMost === 'boolean') &&
        (h.category === undefined || text(h.category, 60)) &&
        (h.pinned === undefined || typeof h.pinned === 'boolean') &&
        (h.archived === undefined || typeof h.archived === 'boolean') &&
        (h.photo === undefined || typeof h.photo === 'boolean'),
    )
  )
}

export function validCover(c: unknown): boolean {
  if (!c || typeof c !== 'object') return false
  const v = c as { kind?: unknown; id?: unknown; src?: unknown }
  if (v.kind === 'art') return (habitArtIds as readonly unknown[]).includes(v.id)
  if (v.kind === 'photo') {
    return typeof v.src === 'string' && v.src.length <= habitCoverMaxChars && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v.src)
  }
  return false
}
