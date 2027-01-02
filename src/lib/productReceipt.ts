import { dayMinutes, localDate, minsOf, offset } from './dates.ts'
import { dailyHabits, mark, type Habit } from './growth.ts'
import type { Data, Task, Usage } from './model.ts'
import { statement } from './money.ts'
import { habitRewards } from './productHabits.ts'
import { effectiveStatus, taskRank } from './taskEngine.ts'

export type HourState = 'zero' | 'used' | 'unknown'
type HourReport = {
  hours: HourState[]
  observed: number
  zero: number
  reason: string
  through?: number
}

// Android supplies a rounded total and 24 apportioned minute buckets. A zero
// cannot prove an hour had no screen use. Ignore partial days, incomplete hours,
// ambiguous local clock transitions and any internally inconsistent snapshot.
export function screenHours(usage: Usage | undefined, day: string, now: Date): HourReport {
  const hours = Array<HourState>(24).fill('unknown')
  const unavailable = (reason: string) => ({ hours, observed: 0, zero: 0, reason })
  if (!usage || usage.source !== 'device')
    return unavailable(usage?.source === 'manual' ? 'A manual total has no hourly breakdown.' :
      usage?.source === 'sample' ? 'Sample hours don’t measure your device.' : 'No hourly device record for this date.')
  if (usage.partial) return unavailable('The device reported a partial day.')
  const { hourly, updatedAt } = usage
  if (!hourly || hourly.length !== 24 || !updatedAt || !Number.isFinite(updatedAt))
    return unavailable('Hourly data or its update time is missing.')
  const start = new Date(day + 'T00:00:00').getTime()
  const end = new Date(offset(day, 1) + 'T00:00:00').getTime()
  const through = Math.min(now.getTime(), updatedAt, end)
  if (end - start !== 86_400_000)
    return unavailable('The local clock changed on this date. Hourly coverage is uncertain.')
  if (!Number.isFinite(through) || updatedAt > now.getTime() || through <= start || day > localDate(now))
    return unavailable('The update time doesn’t match this date.')
  if (hourly.some((min, i) => !Number.isInteger(min) || min < 0 || min > 60 ||
    min > Math.max(0, Math.ceil((through - start - i * 3_600_000) / 60_000))) ||
    hourly.reduce((sum, min) => sum + min, 0) !== usage.minutes)
    return unavailable('The hourly values don’t match the recorded total or update time.')
  const observed = Math.floor((through - start) / 3_600_000)
  for (let i = 0; i < observed; i++) hours[i] = hourly[i] === 0 ? 'zero' : 'used'
  const zero = hours.filter(status => status === 'zero').length
  return { hours, observed, zero, through, reason: observed ? '' : 'No complete hours at the last update.' }
}

export function dailyReceipt(data: Data, day: string, now: Date) {
  const tasks = data.tasks.filter(t => !t.template && t.day === day)
  const habits = dailyHabits(data.growth, day)
  const sessions = data.sessions.filter(s => s.day === day && s.finished <= now.getTime())
  const usage = data.usage[day]
  return {
    tasks: { done: tasks.filter(t => t.done).length, count: tasks.length },
    habits: { done: habits.done, count: habits.count, rested: data.growth.habits.filter(h => mark(h, day) === 'rest').length },
    petals: habitRewards(data.growth.habits, day).today,
    focus: sessions.length ? sessions.reduce((sum, s) => sum + s.minutes, 0) : null,
    screen: usage && usage.source !== 'sample' ? { minutes: usage.minutes, source: usage.source, partial: !!usage.partial } : null,
    hours: screenHours(usage, day, now),
  }
}

// Read only the requested total. Keep Tally hidden unless explicitly revealed.
export function receiptSpend(data: Data, day: string) {
  const { entries, spent } = statement(data.ledger, day, 'day')
  return entries.some(e => e.kind === 'expense') ? spent : null
}

export type NextAction =
  | { kind: 'timer' }
  | { kind: 'task'; task: Task; later: boolean }
  | { kind: 'habit'; habit: Habit }
  | { kind: 'review'; count: number }
  | { kind: 'clear' }

export function nextAction(data: Data, today: string, now: Date): NextAction {
  if (data.timer) return { kind: 'timer' }
  const pending = data.tasks.filter(t => !t.done && !t.template)
  const ids = new Set(pending.map(t => t.id))
  const ready = pending.filter(t => effectiveStatus(t) !== 'waiting' && !t.dependsOn?.some(id => ids.has(id)))
  const minute = dayMinutes(now)
  const later = (t: Task) => !!t.time && minsOf(t.time) > minute
  const current = ready.filter(t => t.day === today && !later(t)).sort((a, b) =>
    Number(b.status === 'doing') - Number(a.status === 'doing') ||
    Number(!!b.time) - Number(!!a.time) ||
    Number(b.important) - Number(a.important) ||
    Number(!!b.pinned) - Number(!!a.pinned) ||
    (b.priority ?? 0) - (a.priority ?? 0) || taskRank(a, b))[0]
  if (current) return { kind: 'task', task: current, later: false }
  const due = data.growth.habits.filter(h => ['part', 'open'].includes(mark(h, today)) &&
    (!h.reminder || minsOf(h.reminder.time) <= minute))
  const habit = due.find(h => h.pinned) ?? due.find(h => mark(h, today) === 'part') ?? due[0]
  if (habit) return { kind: 'habit', habit }
  const overdue = ready.filter(t => t.day < today)
  if (overdue.length) return { kind: 'review', count: overdue.length }
  const upcoming = ready.filter(t => t.day === today && later(t)).sort((a, b) => a.time.localeCompare(b.time))[0]
  return upcoming ? { kind: 'task', task: upcoming, later: true } : { kind: 'clear' }
}
