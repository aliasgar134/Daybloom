import type { Data, Health } from './model.ts'
import {
  freshLifeData,
  validStages,
  validWearables,
  wearableMetrics,
  type SleepRecord,
  type WearableRecord,
} from './life.ts'
import { recordsFromHealthCapture, sleepRecordFromCapture, type HealthCaptureResult } from './maintenance.ts'
import { offset } from './dates.ts'

// Transport and review state only. Saved records use the existing v2 model.
export type ReadingReview = {
  records: WearableRecord[]
  water?: number
  night?: SleepRecord
  day?: string
  permissions?: string[]
  notes?: string[]
  skipped?: number
}
const fields = [
  ['STEPS', 'steps', 'steps', 0, 300000],
  ['HYDRATION', 'water', 'water', 0, 30000],
  ['SLEEP', 'sleep', 'sleep', 1, 1440],
  ['DISTANCE', 'distance', 'distance', 0, 200000],
  ['ACTIVE_CALORIES_BURNED', 'activeCalories', 'active-calories', 0, 20000],
  ['TOTAL_CALORIES_BURNED', 'totalCalories', 'total-calories', 0, 20000],
  ['HEART_RATE', 'heartRate', 'heart-rate', 25, 260],
  ['RESTING_HEART_RATE', 'restingHeartRate', 'resting-heart-rate', 1, 300],
  ['HEART_RATE_VARIABILITY', 'hrv', 'hrv', 0, 1000],
  ['OXYGEN_SATURATION', 'oxygen', 'spo2', 0, 100],
  ['EXERCISE', 'exerciseMinutes', 'movement', 0, 1500],
] as const
export const metricNames: Record<string, string> = {
  steps: 'Steps',
  water: 'Hydration',
  sleep: 'Sleep',
  'sleep-stages': 'Deep sleep',
  distance: 'Distance',
  'active-calories': 'Active calories',
  'total-calories': 'Total calories',
  'heart-rate': 'Heart rate',
  'resting-heart-rate': 'Resting heart rate',
  hrv: 'Heart rate variability',
  spo2: 'Blood oxygen',
  movement: 'Exercise',
  workout: 'Workout',
  weight: 'Weight',
  stress: 'Vendor stress estimate',
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const numberIn = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= lo && v <= hi
const date = (s: string) =>
  /^\d{4}-\d\d-\d\d$/.test(s) &&
  Number.isFinite(Date.parse(s + 'T00:00:00Z')) &&
  new Date(s + 'T00:00:00Z').toISOString().startsWith(s + 'T')
const stamp = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(s) &&
  date(s.slice(0, 10))
const packageName = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9._]{1,160}$/.test(v)

function describe(row: Record<string, unknown>, metric: string, notes: string[]) {
  const origins = [
    ...new Set(
      [row.origin, ...(Array.isArray(row.origins) ? row.origins.slice(0, 32) : [])].filter(packageName),
    ),
  ]
  const at =
    typeof row.at === 'string' && row.at.length <= 40 && Number.isFinite(Date.parse(row.at))
      ? row.at
      : undefined
  const zone =
    typeof row.startOffset === 'string' && /^(?:Z|[+-]\d\d:\d\d)$/.test(row.startOffset)
      ? row.startOffset
      : ''
  const parts = [
    origins.join(', '),
    at && 'Latest sample ' + at + (zone ? ' · source offset ' + zone : ''),
    numberIn(row.samples, 1, 100000) ? row.samples + ' samples' : '',
  ].filter(Boolean)
  if (parts.length) notes.push(metricNames[metric] + ' · ' + parts.join(' · '))
  if (metric === 'sleep') {
    for (const [key, name] of [
      ['SLEEPING', 'Sleep without a specific stage'],
      ['UNKNOWN', 'Unknown stage'],
      ['UNSTAGED', 'No stage data'],
      ['AWAKE', 'Awake'],
      ['LIGHT', 'Light'],
      ['DEEP', 'Deep'],
      ['REM', 'REM'],
    ]) {
      const ms = row[key]
      if (numberIn(ms, 1, 86400000)) notes.push(name + ' · ' + Math.round(ms / 60000) + ' min')
    }
  }
  if (numberIn(row.periods, 2, 24000))
    notes.push(metricNames[metric] + ' · ' + row.periods + ' separate periods. Gaps left out.')
  if (row.clipped === true) notes.push(metricNames[metric] + ' · limited to the selected time window.')
  return origins.length ? ('Health Connect · ' + origins.join(', ')).slice(0, 120) : 'Health Connect'
}

export function readCapture(day: string, raw: unknown, granted: readonly string[]): ReadingReview {
  const blank: ReadingReview = { records: [] }
  if (!date(day) || !object(raw) || raw.date !== day || raw.error === 'permission') return blank
  const sources = new Map<string, string>(),
    permissions: string[] = [],
    notes: string[] = []
  const values: HealthCaptureResult = {}
  const evidence = object(raw.evidence) ? raw.evidence : {}
  const allowed = (permission: string) =>
    granted.includes(permission) &&
    (raw.grantedMetrics === undefined ||
      (Array.isArray(raw.grantedMetrics) && raw.grantedMetrics.includes(permission))) &&
    (raw.unavailableMetrics === undefined ||
      (Array.isArray(raw.unavailableMetrics) && !raw.unavailableMetrics.includes(permission)))
  if (raw.error && (raw.error !== 'unavailable' || !Array.isArray(raw.unavailableMetrics))) return blank
  for (const [permission, key, metric, lo, hi] of fields) {
    const n = raw[key]
    if (!allowed(permission) || !numberIn(n, lo, hi)) continue
    values[key] = n
    permissions.push(permission)
    const details = evidence[permission]
    if (object(details)) sources.set(metric, describe(details, metric, notes))
  }
  if (values.heartRate !== undefined && numberIn(raw.heartRateAvg, 25, 260))
    notes.push('Heart rate · latest ' + values.heartRate + ' bpm · average ' + raw.heartRateAvg + ' bpm')
  if (values.exerciseMinutes !== undefined && Array.isArray(raw.workouts)) {
    let previousEnd = -Infinity
    for (const window of raw.workouts.slice(0, 96)) {
      if (
        !object(window) ||
        !numberIn(window.minutes, 0, 1500) ||
        typeof window.start !== 'string' ||
        typeof window.end !== 'string'
      )
        continue
      const { start, end } = window
      const instant = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/
      if (!instant.test(start) || !instant.test(end)) continue
      const a = Date.parse(start),
        b = Date.parse(end)
      if (!(a >= previousEnd && b > a && Math.round((b - a) / 60000) === window.minutes)) continue
      previousEnd = b
      notes.push('Exercise · ' + start + ' – ' + end + ' · ' + window.minutes + ' min')
    }
  }
  if (values.sleep) {
    const start = raw.sleepStart,
      end = raw.sleepEnd
    const sleep = object(evidence.SLEEP) ? evidence.SLEEP : {}
    const continuous =
      sleep.durationOnly !== true &&
      sleep.clipped !== true &&
      (sleep.periods === undefined || sleep.periods === 1)
    if (
      continuous &&
      stamp(start) &&
      stamp(end) &&
      start >= offset(day, -1) + 'T18:00' &&
      end <= day + 'T12:00:00' &&
      Date.parse(end + 'Z') - Date.parse(start + 'Z') >= (values.sleep - 1) * 60000 &&
      end > start
    ) {
      values.sleepStart = start
      values.sleepEnd = end
      const s = raw.sleepStages
      if (
        validStages(s) &&
        Math.abs(s.rem + s.light + s.deep - values.sleep) <= 2 &&
        (s.rem + s.light + s.deep + s.awake) * 60000 <=
          Date.parse(end + 'Z') - Date.parse(start + 'Z') + 120000
      )
        values.sleepStages = { deep: s.deep, light: s.light, rem: s.rem, awake: s.awake }
    } else notes.push('Sleep duration only. No continuous bedtime or wake time was inferred.')
  }
  // Shared v2 helpers represent a legacy "sleep-stages" entry as just deep
  // minutes. Keep the real breakdown on the measured SleepRecord instead.
  const records = recordsFromHealthCapture(day, values)
    .filter((r) => r.metric !== 'sleep-stages')
    .map((r) => ({ ...r, device: sources.get(r.metric) ?? r.device }))
  if (raw.error) notes.push('Some reading types were unavailable. Only complete results are listed.')
  return { records, day, water: values.water, night: sleepRecordFromCapture(day, values), permissions, notes }
}

export function manualSteps(day: string, text: string): ReadingReview | undefined {
  if (!date(day) || !/^\d{1,6}$/.test(text.trim()) || !numberIn(Number(text), 0, 300000)) return
  return {
    day,
    records: [
      {
        id: 'manual:steps:' + day,
        source: 'manual',
        metric: 'steps',
        day,
        start: day + 'T00:00:00',
        value: Number(text),
        unit: 'steps',
        device: 'Manual entry',
      },
    ],
  }
}

const key = (r: WearableRecord) => r.day + '|' + r.metric
type ImportPlan = {
  before: Data
  data: Data
  added: number
  held: number
  accepted: WearableRecord[]
  water?: number
  error?: string
}
export function planImport(data: Data, preview: ReadingReview, at: number): ImportPlan {
  const empty: ImportPlan = { before: data, data, added: 0, held: 0, accepted: [] }
  const life = data.life ?? freshLifeData(),
    w = life.wearables
  const occupied = new Set(w.records.map(key))
  const identities = new Set(w.records.map((r) => r.id))
  const accepted: WearableRecord[] = []
  for (const record of preview.records) {
    if (identities.has(record.id) || occupied.has(key(record))) continue
    occupied.add(key(record))
    identities.add(record.id)
    accepted.push(record)
  }
  // All inputs on this page are day-level totals. Never combine a daily
  // aggregate with an older CSV window or overwrite a manual measurement.
  const { day } = preview,
    previous = (day && data.health[day]) || {}
  const patch: Health = {}
  const water = day && previous.water === undefined ? preview.water : undefined
  if (water !== undefined) patch.water = water
  const added = accepted.length + Number(water !== undefined)
  const held = preview.records.length + Number(preview.water !== undefined) - added
  if (!added) return { ...empty, held }
  if (day) {
    for (const r of accepted) {
      if (r.day !== day) continue
      if (r.metric === 'steps' && previous.steps === undefined) patch.steps = r.value
      if (r.metric === 'sleep' && previous.sleep === undefined) patch.sleep = r.value
    }
  }
  const night = preview.night
  const sleep =
    day && night?.day === day && !life.sleep[day]?.length && accepted.some((r) => r.metric === 'sleep')
      ? { ...life.sleep, [day]: [night] }
      : life.sleep
  let connections = w.connections
  if (preview.permissions?.length) {
    const current = connections.find((c) => c.kind === 'health-connect')
    const metrics = wearableMetrics.filter(
      (m) => current?.metrics.includes(m) || accepted.some((r) => r.metric === m),
    )
    connections = [
      ...connections.filter((c) => c.kind !== 'health-connect'),
      {
        ...current,
        id: current?.id ?? 'android-health-connect',
        kind: 'health-connect',
        label: 'Health Connect',
        connected: true,
        lastSync: at,
        metrics,
      },
    ]
  }
  const wearables = { ...w, enabled: true, connections, records: [...w.records, ...accepted] }
  if (!validWearables(wearables))
    return { ...empty, error: 'The journal cannot fit these readings. Try a smaller file.' }
  const health =
    day && Object.keys(patch).length ? { ...data.health, [day]: { ...previous, ...patch } } : data.health
  return {
    before: data,
    data: { ...data, health, life: { ...life, sleep, wearables } },
    added,
    held,
    accepted,
    water,
  }
}

// Only undo this exact change. Never roll back edits from another screen.
export function undoImport(current: Data, plan: ImportPlan): Data {
  const { before, data } = plan
  if (
    !plan.added ||
    !current.life ||
    !data.life ||
    current.life.wearables !== data.life.wearables ||
    current.life.sleep !== data.life.sleep ||
    current.health !== data.health
  )
    return current
  if (current === data) return before
  const old = before.life ?? freshLifeData()
  return {
    ...current,
    health: before.health,
    life: { ...current.life, sleep: old.sleep, wearables: old.wearables },
  }
}
