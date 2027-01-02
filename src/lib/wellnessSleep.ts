import type { Data } from './model.ts'
import { validSleep, type SleepRecord, type SleepStages } from './life.ts'
import { clockPosition } from './maintenance.ts'
import { hhmm, lastDays, minsOf, offset } from './dates.ts'
import { validFoodDay as validDay } from './foodChanges.ts'
import { checkinChange } from './wellness.ts'

const clock = /^([01]\d|2[0-3]):[0-5]\d$/
const amount = (n: number) => Number.isInteger(n) && n >= 0 && n <= 1440
type NightInput = { day: string; id: string; quality?: number; stages?: SleepStages } & (
  { kind: 'times'; bed: string; wake: string } | { kind: 'duration'; minutes: number }
)
export function nightWindow(day: string, bed: string, wake: string) {
  if (!validDay(day) || !clock.test(bed) || !clock.test(wake) || bed === wake) return
  const prev = bed > wake ? offset(day, -1) : day
  const start = prev + 'T' + bed + ':00'
  const end = day + 'T' + wake + ':00'
  // Only use the user's wall clocks. On a travel / DST night an entered
  // duration is more reliable than inferring a timezone from today's device.
  const minutes = (minsOf(wake) - minsOf(bed) + 1440) % 1440
  return { start, end, minutes }
}
export function makeNight(input: NightInput, today: string, initial?: SleepRecord): SleepRecord | undefined {
  const { id, day, quality, stages } = input
  if (
    !validDay(day) ||
    day > today ||
    !id.trim() ||
    (initial && (initial.id !== id || initial.day !== day || initial.source !== 'manual'))
  )
    return
  const window = input.kind === 'times' ? nightWindow(day, input.bed, input.wake) : undefined
  const minutes = input.kind === 'times' ? window?.minutes : input.minutes
  if (minutes === undefined || !amount(minutes)) return
  if (stages) {
    const total = stages.deep + stages.light + stages.rem
    if (
      ![stages.deep, stages.light, stages.rem, stages.awake].every(amount) ||
      total + stages.awake > 1440 ||
      total !== (window ? minutes - stages.awake : minutes)
    )
      return
  }
  const record: SleepRecord = {
    ...initial,
    id,
    day,
    source: 'manual',
    start: window?.start,
    end: window?.end,
    minutes: window && stages ? minutes - stages.awake : minutes,
    quality,
    stages,
  }
  return validSleep(record) ? record : undefined
}
export function bedtimePlan(wake: string, targetMinutes: number, windDown: number) {
  if (
    !clock.test(wake) ||
    !amount(targetMinutes) ||
    !targetMinutes ||
    targetMinutes >= 1440 ||
    !Number.isInteger(windDown) ||
    windDown < 0 ||
    windDown > 180 ||
    windDown + targetMinutes >= 1440
  )
    return
  const bed = hhmm((minsOf(wake) + 1440 - targetMinutes) % 1440)
  return {
    bed,
    prepare: hhmm((minsOf(bed) + 1440 - windDown) % 1440),
    earlier: minsOf(wake) < targetMinutes,
    startEarlier: minsOf(wake) < targetMinutes + windDown,
  }
}
// A night may also have a duration-only health check-in. Count at most
// one value per date and expose any disagreement for review.
export function nightFor(data: Pick<Data, 'life' | 'health'>, day: string) {
  const rows = data.life?.sleep[day] ?? []
  const checkin = data.health[day]?.sleep
  const row = rows[0]
  const ambiguous =
    rows.length > 1 ||
    (!!row &&
      (row.day !== day ||
        (row.end !== undefined && row.end.slice(0, 10) !== day) ||
        (checkin !== undefined && row.minutes !== checkin)))
  const record = ambiguous ? undefined : row
  const minutes = ambiguous ? undefined : (record?.minutes ?? checkin)
  return { day, rows, checkin, record, minutes, ambiguous }
}
export function sleepReview(data: Pick<Data, 'life' | 'health'>, until: string) {
  const span = lastDays(until, 14).map((d) => nightFor(data, d))
  const nights = span.flatMap((n) => (n.minutes === undefined ? [] : [n.minutes]))
  const bedtimes = span.flatMap((n) => {
    if (
      !n.record ||
      !n.record.start ||
      !n.record.end ||
      n.record.start >= n.record.end ||
      !clock.test(n.record.start.slice(11, 16)) ||
      !clock.test(n.record.end.slice(11, 16))
    )
      return []
    const time = clockPosition(n.record)
    return time === undefined ? [] : [time]
  })
  const stages = span.flatMap((n) => {
    const s = n.record?.stages
    if (!s || n.minutes === undefined) return []
    const asleep = s.deep + s.light + s.rem
    if (asleep + s.awake <= 0 || asleep + s.awake > 1440 || asleep !== n.minutes) return []
    return [s]
  })
  const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length
  const spread = bedtimes.length > 1 ? Math.max(...bedtimes) - Math.min(...bedtimes) : undefined
  return {
    span,
    known: nights.length,
    conflicts: span.filter((n) => n.ambiguous).length,
    average: nights.length ? Math.round(mean(nights)) : undefined,
    timed: bedtimes.length,
    spread,
    bedtime: bedtimes.length && (!spread || spread < 720) ? hhmm(Math.round(mean(bedtimes))) : undefined,
    stageCount: stages.length,
    stages: stages.length
      ? {
          deep: mean(stages.map((s) => s.deep)),
          light: mean(stages.map((s) => s.light)),
          rem: mean(stages.map((s) => s.rem)),
          awake: mean(stages.map((s) => s.awake)),
        }
      : undefined,
  }
}

// Replace the selected record by object identity. Never overwrite a watch
// import by saving an unrelated form. A health copy is a separate opt-in.
export function nightChange(
  data: Data,
  day: string,
  today: string,
  old: SleepRecord | undefined,
  next: SleepRecord | undefined,
  copy = false,
) {
  if (!data.life || !validDay(day) || day > today || (!old && !next)) return
  const before = data.life.sleep[day]
  const rows = before ?? []
  const index = old ? rows.indexOf(old) : -1
  if ((old && index < 0) || (old && next && (old.source !== 'manual' || next.id !== old.id))) return
  if (
    next &&
    (!validSleep(next) ||
      next.day !== day ||
      next.source !== 'manual' ||
      (!old && (rows.length >= 40 || rows.some((r) => r.id === next.id))))
  )
    return
  const list = rows.slice()
  if (old) list.splice(index, 1, ...(next ? [next] : []))
  else if (next) list.push(next)
  const after = list.length ? list : undefined
  const previous = data.health[day]?.sleep
  const value = next?.minutes
  const copying = copy && previous !== value
  const change = copying ? checkinChange(data, day, today, { ...data.health[day], sleep: value }) : undefined
  if (copying && !change) return
  function write(d: Data, revert: boolean) {
    if (!d.life || d.life.sleep[day] !== (revert ? after : before)) return d
    if (copying && d.health[day]?.sleep !== (revert ? value : previous)) return d
    const result = change ? (revert ? change.undo(d) : change.apply(d)) : d
    const sleep = { ...d.life.sleep }
    const target = revert ? before : after
    if (target) sleep[day] = target
    else delete sleep[day]
    return { ...result, life: { ...d.life, sleep } }
  }
  return { apply: (d: Data) => write(d, false), undo: (d: Data) => write(d, true) }
}
