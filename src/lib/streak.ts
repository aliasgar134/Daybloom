// Streak's habit behaviour, ported to TypeScript from the pinned upstream
// (https://github.com/InlitX/streak @ d56a979, GPL-3.0-only, "Based on Streak
// by InlitX"). The maths below follows the upstream classes named in each
// comment; nothing here is copied Dart source, and the data model stays the
// one Daybloom already stores.
import { dateOf, offset } from './dates.ts'
import { everyDay, goalOn, isScheduled, mark, runs, type Habit, type HabitLog } from './growth.ts'

// ------------------------------------------------------------- checklist ---
// Upstream: Substep + CompletionOps.setStep/toggleAllSteps (habit.dart,
// completion_ops.dart). A checklist habit is a positive habit with substeps;
// checking steps records the steps, and the day counts as done once every step
// is checked unless the habit allows a partial pass (`stepsNeeded`).
export type HabitStep = { id: string; title: string }
export type HabitStorage = {
  steps?: HabitStep[]
  // How many steps are needed for the day. Missing means "all of them".
  stepsNeeded?: number
  atMost?: boolean
  allowAnyAmount?: boolean
  category?: string
  cover?: string
}
export type StepLog = HabitLog & { steps?: string[]; count?: number }
export type HabitX = Omit<Habit, 'entries'> & HabitStorage & { entries: Record<string, StepLog> }

export function stepsOf(h: HabitX): HabitStep[] {
  return Array.isArray(h.steps) ? h.steps.filter((s) => s && typeof s.id === 'string' && s.title) : []
}
export function hasSteps(h: HabitX) {
  return stepsOf(h).length > 0
}
/** Steps checked on a day (Completion.steps in Streak). */
export function checkedSteps(h: HabitX, day: string): string[] {
  const list = h.entries[day]?.steps
  return Array.isArray(list) ? list.filter((s) => typeof s === 'string') : []
}
export function stepsNeeded(h: HabitX) {
  const total = stepsOf(h).length
  if (!total) return 0
  const wanted = typeof h.stepsNeeded === 'number' ? h.stepsNeeded : total
  return Math.min(total, Math.max(1, Math.round(wanted)))
}
/** Is this day's checklist complete? (Habit.isDoneEntry for substeps.) */
export function stepsDone(h: HabitX, day: string) {
  const checked = checkedSteps(h, day)
  const valid = new Set(stepsOf(h).map((s) => s.id))
  const hit = checked.filter((c) => valid.has(c)).length
  return hit >= stepsNeeded(h)
}

// ---------------------------------------------------------------- kinds ---
// Upstream has three kinds: positive, negative (avoid) and quantitative.
export type StreakKind = 'positive' | 'negative' | 'quantitative'
export function streakKind(h: Habit): StreakKind {
  return h.kind === 'avoid' ? 'negative' : h.kind === 'count' ? 'quantitative' : 'positive'
}

// ---------------------------------------------------------------- strength ---
// Upstream: Habit._strength — a 90-day weighted window with a 12-day half-life
// over the days the habit was scheduled and not paused or neutral.
export const strengthWindow = 90
export const strengthHalfLife = 12
export function dayValue(h: HabitX, day: string, today: string): number {
  if (day > today) return 0
  const status = mark(h, day)
  if (status === 'off' || status === 'pause') return 0
  if (streakKind(h) === 'negative')
    // A clean day for an avoid habit is a day with no slip logged.
    return status === 'miss' ? 0 : status === 'open' || status === 'done' || status === 'rest' ? 1 : 0
  if (status === 'done') return 1
  if (status === 'rest') return 0
  if (status === 'miss') return 0
  const log = h.entries[day]
  if (!log?.value) return 0
  const goal = goalOn(h, day).target || 1
  // Quantitative days can be partly done; a filled goal is a full day.
  return Math.min(1, log.value / goal)
}
export function strength(h: HabitX, today: string): number {
  let score = 0
  let norm = 0
  for (let i = 0; i < strengthWindow; i++) {
    const day = offset(today, -i)
    if (day < h.start) continue
    if (!isScheduled(h, day)) continue
    if (h.pauses.some((p) => p.start <= day && (!p.end || day <= p.end))) continue
    const weight = Math.pow(0.5, i / strengthHalfLife)
    norm += weight
    score += weight * dayValue(h, day, today)
  }
  return norm === 0 ? 0 : Math.min(1, Math.max(0, score / norm))
}
export function consistency(h: HabitX, today: string) {
  return Math.round(strength(h, today) * 100)
}

// -------------------------------------------------------------- quant stats ---
// Upstream: QuantStats (quant_stats.dart) — week/month/year buckets and totals.
export type QuantRange = 'week' | 'month' | 'year'
export type QuantBucket = { day: string; value: number; future?: boolean }
export function quantBuckets(h: Habit, today: string, range: QuantRange, back = 0): QuantBucket[] {
  const amount = (day: string) => {
    const log = h.entries[day] as HabitLog & { count?: number } | undefined
    const value = log?.value ?? log?.count ?? 0
    return typeof value === 'number' && value > 0 ? value : 0
  }
  if (range === 'week') {
    // The current week ends on today rather than stretching into the future, so
    // an unfinished future day is never shown as a zero.
    const d = dateOf(today)
    const monday = offset(today, -((d.getDay() + 6) % 7) + back * 7)
    return Array.from({ length: 7 }, (_, i) => {
      const day = offset(monday, i)
      return { day, value: day <= today ? amount(day) : 0, future: day > today }
    }) as QuantBucket[]
  }
  if (range === 'month') {
    const base = dateOf(today)
    const month = new Date(base.getFullYear(), base.getMonth() + back, 1)
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
    return Array.from({ length: days }, (_, i) => {
      const day = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`
      return { day, value: amount(day) }
    })
  }
  const year = Number(today.slice(0, 4)) + back
  return Array.from({ length: 12 }, (_, m) => {
    const prefix = `${year}-${String(m + 1).padStart(2, '0')}-`
    let value = 0
    for (const [day, log] of Object.entries(h.entries)) {
      if (!day.startsWith(prefix)) continue
      const v = (log as { value?: number }).value
      if (typeof v === 'number' && v > 0) value += v
    }
    return { day: prefix + '01', value }
  })
}
export function quantTotals(h: Habit, today: string) {
  let total = 0
  let best = 0
  let loggedDays = 0
  let goalDays = 0
  for (const [day, log] of Object.entries(h.entries)) {
    const value = (log as { value?: number }).value
    if (typeof value !== 'number' || value <= 0) continue
    total += value
    loggedDays++
    best = Math.max(best, value)
    if (day <= today && value >= goalOn(h, day).target) goalDays++
  }
  return { total, average: loggedDays ? total / loggedDays : 0, best, loggedDays, goalDays }
}
export function oldestBack(h: Habit, today: string, range: QuantRange) {
  const first = Object.keys(h.entries).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort()[0] ?? h.start
  if (first >= today) return 0
  if (range === 'year') return -(Number(today.slice(0, 4)) - Number(first.slice(0, 4)))
  if (range === 'month') {
    const a = dateOf(today)
    const b = dateOf(first)
    return -((a.getFullYear() - b.getFullYear()) * 12 + a.getMonth() - b.getMonth())
  }
  const a = dateOf(today)
  const b = dateOf(first)
  const weekOf = (d: Date) => offset(
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    -((d.getDay() + 6) % 7),
  )
  const days = Math.round((dateOf(weekOf(a)).getTime() - dateOf(weekOf(b)).getTime()) / 86400000)
  return -Math.round(days / 7)
}

// ------------------------------------------------------------- avoid month ---
// Upstream: AvoidMonth (avoid_month.dart) — clean days, slips and money kept.
export function avoidMonth(h: Habit, today: string, month: string) {
  // month is YYYY-MM; count only days the habit existed and today has reached.
  const first = month + '-01'
  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const last = `${month}-${String(lastDay).padStart(2, '0')}`
  const from = first < h.start ? h.start : first
  const to = last > today ? today : last
  let clean = 0
  let slips = 0
  for (let d = from; d <= to; d = offset(d, 1)) {
    if (mark(h, d) === 'miss') slips++
    else clean++
  }
  return { clean, slips, month, from, to }
}

// ------------------------------------------------------------- completion ---
// Upstream: CompletionOps.toggle — a positive habit toggles between done and
// not done; a quantitative habit fills to its goal on first tap; an avoid habit
// logs a slip on tap and clears it on the second tap.
export function toggleToday(h: HabitX, day: string, now: Date = new Date()): HabitX {
  const existing = h.entries[day]
  const status = mark(h, day)
  const stamp = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0')
  const write = (log: StepLog | undefined) => {
    const entries = { ...h.entries }
    if (!log) delete entries[day]
    else entries[day] = log
    return { ...h, entries } as HabitX
  }
  if (streakKind(h) === 'negative') {
    return write(status === 'miss' ? { ...existing, value: undefined } : { ...existing, value: 0, at: stamp })
  }
  if (hasSteps(h)) {
    const all = stepsOf(h).map((s) => s.id)
    return write(status === 'done' ? { ...existing, steps: [], value: undefined } : { ...existing, steps: all, value: stepsNeeded(h), at: stamp })
  }
  if (streakKind(h) === 'quantitative') {
    const goal = goalOn(h, day).target || 1
    const value = existing?.value ?? 0
    return write(value >= goal ? { ...existing, value: undefined } : { ...existing, value: goal, at: stamp })
  }
  return write(status === 'done' ? { ...existing, value: undefined } : { ...existing, value: 1, at: stamp })
}
/** Upstream CompletionOps.setStep — check or clear one checklist step. */
export function setStep(h: HabitX, day: string, stepId: string, checked: boolean, now: Date = new Date()): HabitX {
  const existing = h.entries[day] ?? {}
  const valid = new Set(stepsOf(h).map((s) => s.id))
  if (!valid.has(stepId)) return h
  const current = new Set(checkedSteps(h, day))
  if (checked) current.add(stepId)
  else current.delete(stepId)
  const steps = [...current].filter((s) => valid.has(s))
  const entries = { ...h.entries }
  if (!steps.length) delete entries[day]
  else {
    // `value` is the fraction of the needed steps so a partly checked day reads
    // as partial, while `steps` keeps exactly which steps were checked.
    const needed = Math.max(1, stepsNeeded(h))
    entries[day] = {
      ...existing,
      steps,
      value: steps.length >= needed ? needed : steps.length / needed,
      at: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
    }
  }
  return { ...h, entries } as HabitX
}
/** Upstream CompletionOps.addProgress — a quantitative habit moves by a delta. */
export function addProgress(h: HabitX, day: string, delta: number, now: Date = new Date()): HabitX {
  const current = h.entries[day]?.value ?? 0
  const next = Math.max(0, Math.min(10000000, current + delta))
  const entries = { ...h.entries }
  const log = h.entries[day] ?? {}
  if (next === 0) delete entries[day]
  else
    entries[day] = {
      ...log,
      value: next,
      at: String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
    }
  return { ...h, entries } as HabitX
}

// ------------------------------------------------------------- running laps ---
// Upstream QuantProgress — full laps of the goal plus the fraction of the next.
export function quantProgress(count: number, target: number) {
  if (target <= 0 || count <= 0) return { laps: 0, fraction: 0, reached: false, exceeded: false }
  const laps = Math.floor(count / target)
  const fraction = laps === 0 ? count / target : (count % target) / target
  return { laps, fraction, reached: laps > 0, exceeded: laps > 0 && fraction > 0.005 }
}

// ------------------------------------------------------------------- week strip ---
// Upstream TimelineWeekStrip.tallies — per-day done/scheduled counts for a week.
export function weekTallies(habits: HabitX[], first: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const day = offset(first, i)
    let scheduled = 0
    let done = 0
    for (const h of habits) {
      const status = mark(h, day)
      if (status === 'off' || status === 'pause') continue
      scheduled++
      if (status === 'done' || (hasSteps(h) && stepsDone(h, day))) done++
    }
    return { day, scheduled, done }
  })
}

// ------------------------------------------------------------ year heatmap ---
// Upstream YearHeatmap — one column per week, one cell per day, coloured by how
// much was done that day. 52 weeks ending with the current week.
export type HeatCell = { day: string; level: number; status: string; future?: boolean }
export function yearHeat(h: HabitX, today: string, weeks = 52): HeatCell[][] {
  const todayDate = dateOf(today)
  const end = offset(today, -((todayDate.getDay() + 6) % 7) + 6)
  const firstDay = offset(end, -(weeks * 7 - 1))
  const columns: HeatCell[][] = []
  for (let w = 0; w < weeks; w++) {
    const column: HeatCell[] = []
    for (let d = 0; d < 7; d++) {
      const day = offset(firstDay, w * 7 + d)
      let level = 0
      let status = 'off'
      if (day <= today) {
        status = mark(h, day)
        if (status === 'done' || (hasSteps(h) && stepsDone(h, day))) level = 4
        else if (status === 'part') level = 2
        else if (status === 'rest') level = 1
        else if (status === 'miss') level = 3
      }
      column.push({ day, level, status, ...(day > today ? { future: true } : {}) })
    }
    columns.push(column)
  }
  return columns
}

// ------------------------------------------------------------- habits list ---
// Upstream's today list: paused, archived and off-schedule habits are quiet,
// and the order keeps the ones due today first.
export function habitStatusAt(h: Habit, day: string, today: string) {
  const status = mark(h, day)
  return {
    status,
    active: status !== 'off' && status !== 'pause' && status !== 'rest',
    done: status === 'done',
    isToday: day === today,
  }
}
export function todayList(habits: HabitX[], day: string) {
  const shown = habits.filter((h) => !h.archived && ['open', 'done', 'part', 'miss'].includes(mark(h, day)))
  const quiet = habits.filter((h) => h.archived || ['off', 'pause', 'rest'].includes(mark(h, day)))
  return { shown, quiet }
}
export function rangeStats(h: HabitX, from: string, to: string) {
  let done = 0
  let scheduled = 0
  let value = 0
  for (let d = from; d <= to; d = offset(d, 1)) {
    const m = mark(h, d)
    if (m === 'off' || m === 'pause') continue
    scheduled++
    if (m === 'done' || (hasSteps(h) && stepsDone(h, d))) done++
    value += h.entries[d]?.value ?? 0
  }
  return { done, scheduled, missed: scheduled - done, value, rate: scheduled ? done / scheduled : 0 }
}
/**
 * Money typed in for this habit between two days, inclusive. Only recorded
 * `cost` values are summed: a day without one adds nothing and is not counted.
 */
export function costIn(h: HabitX, from: string, to: string) {
  let total = 0
  let entries = 0
  for (const [day, log] of Object.entries(h.entries)) {
    if (day < from || day > to || log.cost == null) continue
    total += log.cost
    entries++
  }
  return { total: Math.round(total * 100) / 100, entries }
}
export function currentRun(h: Habit, today: string) {
  return runs(h, today)
}
export function defaultsFor(kind: StreakKind) {
  return {
    days: [...everyDay],
    kind: kind === 'negative' ? ('avoid' as const) : kind === 'quantitative' ? ('count' as const) : ('build' as const),
  }
}
