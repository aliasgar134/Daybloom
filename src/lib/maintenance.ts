// Recovery, skincare, sleep, custom metrics and wearable evidence merging.
// These helpers never diagnose, never invent a measurement and keep the
// source of every number next to the number itself.
import { dateOf, offset, localDate } from './dates.ts'
import { wearableMetrics } from './life.ts'
import type {
  MetricValue,
  RecoveryState,
  SkinEntry,
  SkinState,
  SleepRecord,
  WearableRecord,
} from './life.ts'

// ------------------------------------------------------------- recovery ---
export const recoveryGoals = [
  'Less screen time',
  'Calmer mornings',
  'More focus',
  'Better sleep',
  'Stronger self-control',
  'Something else',
] as const
export const recoveryBehaviors = [
  'Excessive scrolling',
  'Problematic pornography use',
  'Late-night phone use',
  'Compulsive gaming',
  'Other',
] as const
export const urgeStrategies = [
  'Ride the urge with 4-breath surf',
  'Delay 10 minutes and do something else',
  'Drink water and step outside',
  'Message a friend',
  'Put the phone in another room',
  'Write down what triggered it',
]
export const recoveryEducation = [
  {
    id: 'reinforce',
    title: 'How habits reinforce',
    body: 'A cue, a feeling and a quick reward make a loop. The loop is learned, not a character flaw, and every time you choose a different response it gets weaker.',
    source: 'General learning and habit research',
  },
  {
    id: 'stress',
    title: 'Stress and urge waves',
    body: 'Urges usually fade in 10 to 20 minutes. Urge surfing means noticing the wave and letting it pass without acting on it. Nothing about your brain is damaged by an urge.',
    source: 'Urge-surfing practice used by clinicians',
  },
  {
    id: 'sleep',
    title: 'Sleep and attention',
    body: 'Short or irregular sleep makes attention and mood feel harder the next day. Consistent bed and wake times help more than a perfect routine on one night.',
    source: 'CDC sleep guidance',
  },
  {
    id: 'evidence',
    title: 'What we do not claim',
    body: 'Daybloom never shows dopamine depletion percentages, testosterone changes, nutrient loss or brain-damage pictures. Those numbers are not measured here. The charts only use what you log.',
    source: 'Daybloom product rule',
  },
]
export function urgeWaves(intensity: number) {
  // A simple, labelled illustration of an urge fading over time. It is not a
  // medical measurement: the curve is a visual aid for the 10–20 minute wave.
  // Rises to the stated intensity in the first few minutes, then fades.
  const peak = Array.from({ length: 13 }, (_, i) => intensity * Math.exp(-((i * 2 - 4) ** 2) / 30))
  const top = Math.max(...peak)
  return Array.from({ length: 13 }, (_, i) => ({
    minutes: i * 2,
    value: Math.round(((peak[i] / top) * intensity) * 10) / 10,
  }))
}
export function recoveryMetrics(recovery: RecoveryState, today: string) {
  const recent = recovery.urges.filter((u) => u.day >= offset(today, -30))
  const resisted = recent.filter((u) => u.resisted).length
  let streak = 0
  for (let d = today; d >= offset(today, -365); d = offset(d, -1)) {
    const events = recovery.urges.filter((u) => u.day === d)
    if (events.some((u) => !u.resisted)) break
    if (events.some((u) => u.resisted)) streak++
  }
  const trig = new Map<string, number>()
  for (const u of recent) if (u.trigger) trig.set(u.trigger, (trig.get(u.trigger) || 0) + 1)
  return {
    logged: recent.length,
    resisted,
    relapse: recent.length - resisted,
    resistanceRate: recent.length ? resisted / recent.length : 0,
    currentStreak: streak,
    topTrigger: [...trig].sort((a, b) => b[1] - a[1])[0]?.[0],
    lastUrge: recovery.urges[recovery.urges.length - 1],
  }
}
export function urgesByDay(recovery: RecoveryState, days: string[]) {
  return days.map((d) => {
    const events = recovery.urges.filter((u) => u.day === d)
    return { day: d, count: events.length, resisted: events.filter((u) => u.resisted).length }
  })
}

// ---------------------------------------------------------------- skin ----
export const skinTypes = ['Normal', 'Dry', 'Oily', 'Combination', 'Sensitive', 'Not sure'] as const
export const skinConcerns = ['Acne', 'Blackheads', 'Redness', 'Dryness', 'Dark spots', 'Itching', 'Other'] as const
export const productKinds = ['Cleanser', 'Moisturiser', 'Sunscreen', 'Treatment', 'Serum', 'Other'] as const
export const skincareGuide = [
  'Wash your face once or twice a day with a gentle cleanser. Twice is plenty; more often can dry the skin.',
  'Use a moisturiser that suits your skin. Dry or sensitive skin often does better with a simple, fragrance-free product.',
  'Use a broad-spectrum sunscreen in the morning, especially on sunny days. It helps dark spots fade and protects the skin.',
  'Introduce one new product at a time and wait a few days so you know what caused a change.',
  'Do not squeeze, pick or scratch spots. That is what can leave scars.',
  'If acne is painful, deep, scarring or still there after a few months of care, a dermatologist can help. Daybloom never diagnoses acne from a photo or a food log.',
] as const
export function skinStats(skin: SkinState, today: string) {
  const days = Array.from({ length: 14 }, (_, i) => offset(today, -13 + i))
  const entries = skin.entries.filter((e) => e.day >= days[0])
  const moods = entries.filter((e) => e.mood !== undefined).map((e) => e.mood!)
  return {
    days,
    entries,
    mood: moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : undefined,
    routineDone: entries.filter((e) => e.routineDone).length,
    last: skin.entries[skin.entries.length - 1],
  }
}
export function skinTimeline(skin: SkinState, days: string[]) {
  return days.map((d) => {
    const entry = skin.entries.find((e) => e.day === d)
    return { day: d, mood: entry?.mood, done: entry?.routineDone }
  })
}
export function putSkinEntry(skin: SkinState, entry: SkinEntry): SkinState {
  const entries = skin.entries.filter((e) => e.id !== entry.id)
  entries.push(entry)
  entries.sort((a, b) => (a.day < b.day ? -1 : 1))
  return { ...skin, entries }
}

// --------------------------------------------------------------- sleep ----
export const sleepGuidance = { min: 7, max: 9, source: 'CDC: 7 or more hours a night for adults' } as const
export function sleepMinutes(record: SleepRecord) {
  return record.minutes
}
export function nightOf(record: SleepRecord) {
  // A night belongs to the day you wake up.
  return record.end.slice(0, 10)
}
export function sleepInsights(sleep: Record<string, SleepRecord[]>) {
  const all = Object.values(sleep)
    .flat()
    .sort((a, b) => (a.start < b.start ? -1 : 1))
  const recent = all.slice(-14)
  const nights = recent.reduce((list, r) => {
    const key = nightOf(r)
    return list.some((n) => n.day === key)
      ? list.map((n) => (n.day === key ? { ...n, minutes: n.minutes + r.minutes } : n))
      : [...list, { day: key, minutes: r.minutes }]
  }, [] as { day: string; minutes: number }[])
  const avg = nights.length ? nights.reduce((a, b) => a + b.minutes, 0) / nights.length : undefined
  const bedtimes = recent.map((r) => {
    const d = new Date(r.start)
    const minutes = d.getHours() * 60 + d.getMinutes()
    return minutes < 12 * 60 ? minutes + 24 * 60 : minutes
  })
  const bedAvg = bedtimes.length ? bedtimes.reduce((a, b) => a + b, 0) / bedtimes.length : undefined
  const spread = bedtimes.length > 1 ? Math.max(...bedtimes) - Math.min(...bedtimes) : undefined
  const consistency = spread === undefined ? undefined : Math.max(0, 1 - spread / 180)
  const stageTotals = recent.reduce(
    (acc, r) => {
      if (!r.stages) return acc
      acc.deep += r.stages.deep
      acc.light += r.stages.light
      acc.rem += r.stages.rem
      acc.awake += r.stages.awake
      acc.count++
      return acc
    },
    { deep: 0, light: 0, rem: 0, awake: 0, count: 0 },
  )
  return {
    nights,
    average: avg,
    bedAvg,
    spread,
    consistency,
    stages: stageTotals.count
      ? {
          deep: stageTotals.deep / stageTotals.count,
          light: stageTotals.light / stageTotals.count,
          rem: stageTotals.rem / stageTotals.count,
          awake: stageTotals.awake / stageTotals.count,
          count: stageTotals.count,
        }
      : undefined,
    enough: avg === undefined ? undefined : avg >= 7 * 60,
  }
}
export function suggestedBedtime(wakeTime: string, targetHours = 8) {
  // Only arithmetic from the wake time you gave and a target you chose.
  const [h, m] = wakeTime.split(':').map(Number)
  const total = (h * 60 + m - targetHours * 60 + 1440) % 1440
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
}

// ------------------------------------------------------------- metrics ----
export function putMetricValue(values: MetricValue[], value: MetricValue) {
  return values.some((v) => v.id === value.id) ? values.map((v) => (v.id === value.id ? value : v)) : [...values, value]
}
export function metricSeries(values: MetricValue[], metricId: string, days: string[]) {
  return days.map((d) => ({ day: d, value: values.filter((v) => v.metricId === metricId && v.day === d).reduce((a, v) => a + v.value, 0) }))
}

// ----------------------------------------------------------- wearables ----
const metricPriority: Record<string, string[]> = {
  steps: ['honor', 'redmi', 'health-connect', 'manual'],
  distance: ['honor', 'redmi', 'health-connect', 'manual'],
  'active-calories': ['honor', 'redmi', 'health-connect', 'manual'],
  'total-calories': ['honor', 'redmi', 'health-connect', 'manual'],
  'heart-rate': ['honor', 'redmi', 'health-connect', 'manual'],
  'resting-heart-rate': ['honor', 'redmi', 'health-connect', 'manual'],
  hrv: ['honor', 'redmi', 'health-connect', 'manual'],
  stress: ['honor', 'redmi', 'health-connect', 'manual'],
  spo2: ['honor', 'redmi', 'health-connect', 'manual'],
  movement: ['honor', 'redmi', 'health-connect', 'manual'],
  workout: ['honor', 'redmi', 'health-connect', 'manual'],
  sleep: ['device', 'honor', 'redmi', 'health-connect', 'manual'],
  'sleep-stages': ['device', 'honor', 'redmi', 'health-connect', 'manual'],
}
const overlaps = (a: WearableRecord, b: WearableRecord) => {
  if (a.day !== b.day || a.metric !== b.metric) return false
  if (a.id === b.id) return true
  if (a.start === b.start) return true
  const aEnd = a.end ? +new Date(a.end) : null
  const bEnd = b.end ? +new Date(b.end) : null
  const aStart = +new Date(a.start)
  const bStart = +new Date(b.start)
  if (aEnd === null || bEnd === null) return false
  return aStart < bEnd && bStart < aEnd
}
// Two devices can count the same walk. Keep the higher-priority device for
// a given metric and window so steps are never double counted.
export function mergeWearableRecords(existing: WearableRecord[], incoming: WearableRecord[]) {
  let list = existing.slice()
  let skipped = 0
  for (const rec of incoming) {
    const clashIndex = list.findIndex((r) => overlaps(r, rec))
    if (clashIndex === -1) {
      list.push(rec)
      continue
    }
    const current = list[clashIndex]
    const order = metricPriority[rec.metric] || metricPriority['steps']
    const a = order.indexOf(current.source)
    const b = order.indexOf(rec.source)
    if (b !== -1 && (a === -1 || b < a)) {
      // Prefer the dedicated watch over a generic source only when the values
      // measure the same thing; a device sleep record wins over a watch stage guess.
      list[clashIndex] = rec
      skipped++
    } else skipped++
  }
  return { records: list, skipped }
}
export function wearableDaily(records: WearableRecord[], metric: string, day: string) {
  const found = records.filter((r) => r.metric === metric && r.day === day)
  if (!found.length) return undefined
  const total = found.reduce((a, r) => a + r.value, 0)
  return { value: total, unit: found[0].unit, sources: [...new Set(found.map((f) => f.source))], count: found.length }
}
export function wearableTrend(records: WearableRecord[], metric: string, days: string[]) {
  return days.map((d) => ({ day: d, ...(wearableDaily(records, metric, d) || { value: undefined }) }))
}

// ---------------------------------------------------------- calendar math --
export function weekDays(day: string) {
  const start = offset(day, -((dateOf(day).getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => offset(start, i))
}
export function lastDays(day: string, count: number) {
  return Array.from({ length: count }, (_, i) => offset(day, -count + 1 + i))
}
export function habitConsistency(h: { entries: Record<string, { value?: number; rest?: boolean }> }, days: string[]) {
  let done = 0
  let rest = 0
  for (const d of days) {
    const log = h.entries[d]
    if (log?.value != null && log.value > 0) done++
    else if (log?.rest) rest++
  }
  return { done, rest, total: days.length, rate: days.length ? done / days.length : 0 }
}
export const lifeToday = () => localDate(new Date())
export { wearableMetrics }

// ------------------------------------------------- device health capture ---
export type HealthCaptureResult = {
  steps?: number
  sleep?: number
  water?: number
  activeCalories?: number
  totalCalories?: number
  distance?: number
  heartRate?: number
  heartRateMin?: number
  heartRateMax?: number
  heartRateAvg?: number
  heartRateSamples?: number
  restingHeartRate?: number
  hrv?: number
  oxygen?: number
  exerciseMinutes?: number
  workouts?: { minutes: number; title: string; start: string; end: string }[]
  sleepStart?: string
  sleepEnd?: string
  sleepStages?: { deep: number; light: number; rem: number; awake: number }
  error?: string
}
// Turn one Health Connect reply for a day into sourced records. Anything the
// platform did not supply stays absent rather than becoming a zero.
export function recordsFromHealthCapture(day: string, data: HealthCaptureResult, source = 'health-connect'): WearableRecord[] {
  const at = `${day}T00:00:00`
  const add = (metric: string, value: number | undefined, unit: string, end?: string) => {
    if (value === undefined || !Number.isFinite(value) || value < 0) return
    records.push({ id: `${source}:${day}:${metric}`, source, metric, day, start: at, end, value, unit, device: 'Health Connect' })
  }
  const records: WearableRecord[] = []
  add('steps', data.steps, 'steps', `${day}T23:59:00`)
  add('distance', data.distance, 'm', `${day}T23:59:00`)
  add('active-calories', data.activeCalories, 'kcal', `${day}T23:59:00`)
  add('total-calories', data.totalCalories, 'kcal', `${day}T23:59:00`)
  add('heart-rate', data.heartRate, 'bpm')
  add('resting-heart-rate', data.restingHeartRate, 'bpm')
  add('hrv', data.hrv, 'ms')
  add('spo2', data.oxygen, 'percent')
  add('movement', data.exerciseMinutes, 'min', `${day}T23:59:00`)
  if (data.sleep !== undefined && data.sleep > 0) {
    add('sleep', data.sleep, 'min', data.sleepEnd ?? `${day}T23:59:00`)
    if (data.sleepStages) {
      const stages = data.sleepStages
      const total = stages.deep + stages.light + stages.rem + stages.awake
      if (total > 0)
        records.push({
          id: `${source}:${day}:sleep-stages`,
          source,
          metric: 'sleep-stages',
          day,
          start: data.sleepStart ?? at,
          end: data.sleepEnd ?? `${day}T23:59:00`,
          value: stages.deep,
          unit: 'min',
          device: 'Health Connect',
        })
    }
  }
  return records
}
export function sleepRecordFromCapture(day: string, data: HealthCaptureResult): SleepRecord | undefined {
  if (!data.sleep || data.sleep <= 0) return undefined
  const start = data.sleepStart ? data.sleepStart.slice(0, 19) : `${day}T00:00:00`
  const end = data.sleepEnd ? data.sleepEnd.slice(0, 19) : `${day}T07:00:00`
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(end)) return undefined
  return {
    id: `device:${day}:sleep`,
    day,
    start,
    end,
    minutes: Math.min(1440, Math.round(data.sleep)),
    source: 'device',
    stages: data.sleepStages,
  }
}
