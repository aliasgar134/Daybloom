import {
  categories,
  emptyData,
  type Data,
  type Health,
  type Usage,
  type Task,
  type Session,
  type Feedback,
  type Timer,
} from './model.ts'
import { dateOf, localDate } from './dates.ts'
import { validMoney } from './money.ts'
import { validDiet } from './food.ts'
import { validGrowth } from './growth.ts'
import { validLimits } from './limits.ts'
import { privateKey } from './private.ts'
import { validRule } from './repetition.ts'

const PREFIX = 'daybloom.v1'
const key = (sample: boolean) => PREFIX + (sample ? '.sample' : '.journal')
const modeKey = PREFIX + '.mode'
export function mode(android: boolean) {
  try {
    const saved = localStorage.getItem(modeKey)
    if (saved === 'journal' || saved === 'sample') return saved
  } catch {
    /* handled by save */
  }
  return android ? 'welcome' : 'sample'
}
export function restore(sample: boolean) {
  const source = localStorage.getItem(key(sample))
  if (!source) return null
  return parseRecords(source, true)
}
export function persist(data: Data, sample: boolean) {
  localStorage.setItem(key(sample), JSON.stringify(data))
  localStorage.setItem(modeKey, sample ? 'sample' : 'journal')
}
export function hasJournal() {
  try {
    return Boolean(localStorage.getItem(key(false)))
  } catch {
    return false
  }
}
export function clearRecords() {
  for (const k of [key(true), key(false), modeKey, privateKey]) localStorage.removeItem(k)
}

const validDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && localDate(dateOf(s)) === s
const validTime = (s: unknown): s is string =>
  typeof s === 'string' && (s === '' || /^([01]\d|2[0-3]):[0-5]\d$/.test(s))
const str = (s: unknown, n: number): s is string => typeof s === 'string' && s.length <= n
const int = (n: unknown, low = 0, high = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= low && n <= high
const arr = (a: unknown, max: number) => Array.isArray(a) && a.length <= max
const plain = (a: unknown) => typeof a === 'object' && a !== null && !Array.isArray(a)
function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('Choose a valid Daybloom backup.')
}
export function validUsage(u: Usage) {
  return (
    plain(u) &&
    int(u.minutes, 0, 1500) &&
    ['manual', 'device', 'sample'].includes(u.source) &&
    (u.pickups === undefined || int(u.pickups, 0, 100000)) &&
    (u.updatedAt === undefined || int(u.updatedAt)) &&
    (u.hourly === undefined ||
      (Array.isArray(u.hourly) && u.hourly.length === 24 && u.hourly.every((n) => int(n, 0, 120)))) &&
    arr(u.apps, 5000) &&
    u.apps.every(
      (a) => plain(a) && str(a.name, 250) && int(a.minutes, 0, 1500) && (!a.pkg || str(a.pkg, 450)),
    )
  )
}
function validHealth(h: Health) {
  return (
    plain(h) &&
    (h.steps === undefined || int(h.steps, 0, 300000)) &&
    (h.sleep === undefined || int(h.sleep, 0, 1440)) &&
    (h.water === undefined || int(h.water, 0, 30000)) &&
    (h.mood === undefined || int(h.mood, 1, 5)) &&
    (h.energy === undefined || int(h.energy, 1, 5))
  )
}
function validTask(t: Task) {
  return (
    plain(t) &&
    str(t.title, 160) &&
    t.title.trim() &&
    str(t.id, 100) &&
    !!t.id &&
    str(t.notes, 1500) &&
    int(t.duration, 1, 720) &&
    (t.series === undefined ||
      (!t.planStep &&
        plain(t.series) &&
        str(t.series.id, 100) &&
        !!t.series.id &&
        validRule(t.series.rule))) &&
    (t.planStep === undefined ||
      (plain(t.planStep) && str(t.planStep.goal, 100) && str(t.planStep.step, 100))) &&
    typeof t.done === 'boolean' &&
    typeof t.important === 'boolean' &&
    validDate(t.day) &&
    validTime(t.time) &&
    categories.includes(t.category)
  )
}
function validSession(s: Session) {
  return (
    plain(s) &&
    int(s.minutes, 1, 180) &&
    validDate(s.day) &&
    int(s.finished) &&
    (s.task === undefined || str(s.task, 160)) &&
    (s.taskId === undefined || str(s.taskId, 100))
  )
}
function validTimer(t: Timer) {
  return (
    plain(t) &&
    int(t.seconds, 60, 10800) &&
    int(t.remaining, 0, t.seconds) &&
    (t.endsAt === null || int(t.endsAt)) &&
    (!t.taskId || str(t.taskId, 100))
  )
}
function validFeedback(f: Feedback) {
  return (
    plain(f) &&
    str(f.kind, 20) &&
    typeof f.liked === 'boolean' &&
    arr(f.context, 30) &&
    f.context.every((n) => Number.isFinite(n) && Math.abs(n) <= 1)
  )
}
export function parseRecords(text: string, local = false): Data {
  check(text.length < 10_000_000)
  const value: Data = JSON.parse(text)
  check(
    plain(value) &&
      value.version === 1 &&
      str(value.name, 40) &&
      ['initial', 'alex', 'flower'].includes(value.avatar),
  )
  const g = value.goals
  check(
    plain(g) &&
      int(g.screen, 1, 1440) &&
      int(g.steps, 1, 300000) &&
      int(g.water, 1, 30000) &&
      int(g.sleep, 1, 1440),
  )
  check(
    arr(value.tasks, 50000) &&
      value.tasks.every(validTask) &&
      new Set(value.tasks.map((t) => t.id)).size === value.tasks.length,
  )
  check(
    plain(value.health) && Object.entries(value.health).every(([day, h]) => validDate(day) && validHealth(h)),
  )
  check(
    plain(value.usage) && Object.entries(value.usage).every(([day, u]) => validDate(day) && validUsage(u)),
  )
  check(arr(value.sessions, 50000) && value.sessions.every(validSession))
  check(arr(value.feedback, 500) && value.feedback.every(validFeedback))
  check(arr(value.seen, 200) && value.seen.every((s) => str(s, 200)))
  check(!value.timer || validTimer(value.timer))
  check(value.ledger === undefined || validMoney(value.ledger, validDate))
  check(value.diet === undefined || validDiet(value.diet, validDate))
  check(value.growth === undefined || validGrowth(value.growth, validDate))
  check(value.limits === undefined || validLimits(value.limits))
  return {
    ...emptyData(),
    ...value,
    timer: local ? value.timer : undefined,
    reminders: local && value.reminders === true,
    limitReminders: local && value.limitReminders === true,
  }
}
