import type { Data, Health } from './model.ts'
import type { WearableRecord } from './life.ts'
import { lastDays, offset } from './dates.ts'
import { validFoodDay as validDay } from './foodChanges.ts'
import { wearableDaily } from './maintenance.ts'

const bounds = {
  sleep: [0, 1440],
  water: [0, 30000],
  steps: [0, 300000],
  energy: [1, 5],
  mood: [1, 5],
} as const
const fields = ['sleep', 'water', 'steps', 'energy', 'mood'] as const

// A check-in is a form with optional fields. Clearing one is intentional.
// Undo touches only changed fields. Never replace newer values on a replay.
export function checkinChange(d: Data, day: string, today: string, after: Health) {
  if (!validDay(day) || day > today) return
  const before = d.health[day] ?? {}
  for (const k of fields) {
    const n = after[k]
    if (n !== undefined && (!Number.isInteger(n) || n < bounds[k][0] || n > bounds[k][1])) return
  }
  const keys = fields.filter((k) => before[k] !== after[k])
  if (!keys.length) return
  function write(current: Data, expected: Health, values: Health) {
    const existing = current.health[day] ?? {}
    if (keys.some((k) => existing[k] !== expected[k])) return current
    const next = { ...existing }
    for (const key of keys) {
      if (values[key] === undefined) delete next[key]
      else next[key] = values[key]
    }
    const health = { ...current.health }
    if (Object.values(next).some((n) => n !== undefined)) health[day] = next
    else delete health[day]
    return { ...current, health }
  }
  return {
    apply: (data: Data) => write(data, before, after),
    undo: (data: Data) => write(data, after, before),
  }
}

// Use actual previous-day phone minutes and the following morning's check-in.
// Keep ties together, require at least three nights on both sides, never infer
// either value from a goal, a demo row or a partly observed day.
export function pairedNights(data: Pick<Data, 'usage' | 'health'>, until: string) {
  const pairs = lastDays(until, 14)
    .flatMap((day) => {
      const usage = data.usage[offset(day, -1)]
      const sleep = data.health[day]?.sleep
      return !usage ||
        usage.source === 'sample' ||
        usage.partial ||
        sleep === undefined ||
        !Number.isInteger(usage.minutes) ||
        usage.minutes < 0 ||
        usage.minutes > 1440 ||
        !Number.isInteger(sleep) ||
        sleep < 0 ||
        sleep > 1440
        ? []
        : [{ day, sleep, screen: usage.minutes, source: usage.source }]
    })
    .sort((a, b) => a.screen - b.screen)
  let split = 0
  if (pairs.length >= 7)
    for (let i = 3; i <= pairs.length - 3; i++) {
      if (pairs[i - 1].screen === pairs[i].screen) continue
      if (!split || Math.abs(2 * i - pairs.length) < Math.abs(2 * split - pairs.length)) split = i
    }
  if (!split) return { count: pairs.length }
  const stats = (list: typeof pairs) => ({
    sleep: Math.round(list.reduce((n, r) => n + r.sleep, 0) / list.length),
    count: list.length,
  })
  return {
    count: pairs.length,
    comparison: {
      cutoff: pairs[split - 1].screen,
      shorter: stats(pairs.slice(0, split)),
      longer: stats(pairs.slice(split)),
      days: pairs.slice().sort((a, b) => b.day.localeCompare(a.day)),
    },
  }
}

const canAdd = new Set(['steps', 'distance', 'movement', 'active-calories', 'total-calories', 'sleep'])
const point = new Set(['heart-rate', 'resting-heart-rate', 'hrv', 'stress', 'spo2'])
const sensible = (r: WearableRecord) =>
  !r.end ||
  (Number.isFinite(Date.parse(r.start)) &&
    Number.isFinite(Date.parse(r.end)) &&
    Date.parse(r.end) > Date.parse(r.start))
function sourceIssue(rows: WearableRecord[], metric: string) {
  if (rows.length > 240) return 'Many readings. Inspect the source list for details.'
  if (rows.some((r) => !r.unit.trim()) || new Set(rows.map((r) => r.unit)).size > 1)
    return 'Units differ or are missing.'
  if (rows.some((r) => !sensible(r))) return 'A time range is incomplete or reversed.'
  if (new Set(rows.map((r) => r.id)).size !== rows.length) return 'Repeated source ID.'
  if (rows.length > 1 && !canAdd.has(metric) && !point.has(metric))
    return 'Individual readings are shown separately.'
  if (rows.some((r) => r.end) && rows.some((r) => !r.end)) return 'A day total may overlap timed readings.'
}
// Work only with this day's actual source records. Avoid quadratic resolution
// for a high-frequency sensor stream. The raw rows remain available in pages.
export function readingsFor(records: readonly WearableRecord[], day: string) {
  const grouped = new Map<string, WearableRecord[]>()
  for (const r of records)
    if (r.day === day) {
      let rows = grouped.get(r.metric)
      if (!rows) {
        rows = []
        grouped.set(r.metric, rows)
      }
      rows.push(r)
    }
  return Array.from(grouped, ([metric, rows]) => {
    const issue = sourceIssue(rows, metric)
    const single = rows[0]
    const reading = issue
      ? undefined
      : rows.length === 1
        ? {
            value: single.value,
            unit: single.unit,
            sources: [single.source],
            records: [single],
          }
        : wearableDaily(rows, metric, day)
    const used = new Set(reading?.records.map((r) => r.id))
    return { metric, rows, reading, issue, used, held: rows.length - used.size }
  })
}

export function sourceName(source: string) {
  switch (source) {
    case 'health-connect':
      return 'Health Connect'
    case 'honor':
      return 'HONOR'
    case 'redmi':
      return 'Redmi'
    case 'manual':
      return 'Manual or file'
    case 'device':
      return 'Device'
    case 'watch':
      return 'Watch'
    case 'sample':
      return 'Example'
    default:
      return source.trim() || 'Unlabelled source'
  }
}
export function readingName(metric: string) {
  switch (metric) {
    case 'spo2':
      return 'SpO₂'
    case 'hrv':
      return 'Heart rate variability'
    case 'stress':
      return 'Stress estimate'
    case 'sleep-stages':
      return 'Sleep stage reading'
    default:
      return metric.trim()
        ? metric.slice(0, 1).toUpperCase() + metric.slice(1).replace(/-/g, ' ')
        : 'Unlabelled reading'
  }
}
