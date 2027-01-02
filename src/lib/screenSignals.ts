import { localDate, minsOf } from './dates.ts'
import { labelKey } from './appLabels.ts'
import { focusDay } from './focusScore.ts'
import type { Data, Usage } from './model.ts'

// Transport-only. Raw phone transitions are never written into a journal or a receipt.
const kinds = ['on', 'off', 'lock', 'unlock', 'startup', 'shutdown'] as const
type Kind = (typeof kinds)[number]
export type Signal = { at: number; kind: Kind }
export type Signals = { from: number; until: number; events: Signal[]; truncated: boolean; zone: string }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const stamp = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n < 8640000000000000
const signal = (k: unknown): k is Kind => kinds.some((v) => v === k)
function localZone(zone: string) {
  try {
    const canonical = new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone
    return canonical === Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return false
  }
}
export function parseSignals(input: unknown, now = Date.now()): Signals | undefined {
  if (!object(input)) return
  const { from, until, events, truncated, zone } = input
  if (
    !stamp(from) ||
    !stamp(until) ||
    until > now ||
    until <= from ||
    until - from > 8 * 86400000 ||
    !Array.isArray(events) ||
    events.length > 1536 ||
    typeof truncated !== 'boolean' ||
    typeof zone !== 'string' ||
    zone.length > 80 ||
    !localZone(zone)
  )
    return
  let previous = from - 86400000
  const clean: Signal[] = []
  for (const e of events) {
    if (!object(e) || !stamp(e.at) || e.at < previous || e.at >= until || !signal(e.kind)) return
    clean.push({ kind: e.kind, at: e.at })
    previous = e.at
  }
  return { from, until, events: clean, truncated, zone }
}
// A snapshot can outlive the timezone or clock it was recorded in while the page stays open.
export function usableSignals(signals: Signals | undefined, usage: Usage | undefined, now: number) {
  return (
    !!signals &&
    usage?.source === 'device' &&
    usage.updatedAt === signals.until &&
    signals.until <= now &&
    localZone(signals.zone)
  )
}
export function signalBursts(day: string, signals?: Signals) {
  const bursts: { at: number; end: number; count: number }[] = []
  let cutoff = -1
  for (const e of signals?.events ?? []) {
    if (localDate(new Date(e.at)) !== day) continue
    if (e.kind === 'startup' || e.kind === 'shutdown') {
      // A reboot is a hard boundary. Never join events across it.
      cutoff = e.at
      continue
    }
    if (e.kind !== 'unlock') continue
    const last = bursts[bursts.length - 1]
    if (last && last.at > cutoff && e.at === last.end) continue
    if (last && last.at > cutoff && e.at - last.at <= 5 * 60000) {
      last.end = e.at
      last.count++
    } else bursts.push({ at: e.at, end: e.at, count: 1 })
  }
  return bursts.filter((b) => b.count > 1)
}
type HourState = 'active' | 'free' | 'unknown'
type ScreenHours = { hours: { hour: number; state: HourState }[]; free: number | null; reason?: string }
const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/
const unknown = (reason: string): ScreenHours => ({ hours: [], free: null, reason })
export function screenHours(
  day: string,
  usage: Usage | undefined,
  signals: Signals | undefined,
  wake: string,
  bed: string,
): ScreenHours {
  if (!signals || usage?.source !== 'device' || usage.updatedAt !== signals.until || !localZone(signals.zone))
    return unknown('Refresh Android activity for this day to see screen events.')
  if (usage.partial || signals.truncated)
    return unknown('Some events are missing. No screen-free total for this day.')
  if (!time.test(wake) || !time.test(bed) || minsOf(wake) >= minsOf(bed))
    return unknown('Choose when you were awake, from earlier to later on this date.')
  const midnight = new Date(day + 'T00:00:00')
  if (localDate(midnight) !== day || midnight.getTime() < signals.from)
    return unknown('Outside this activity window.')
  const startHour = Math.ceil(minsOf(wake) / 60),
    endHour = Math.floor(minsOf(bed) / 60)
  // Only a complete OFF -> ON or OFF -> unlock interval proves time off.
  // A lock alone, a missing bar, a shutdown or an unclosed interval cannot.
  let off: number | undefined
  const closed: { start: number; end: number }[] = []
  for (const e of signals.events) {
    if (e.kind === 'off') off ??= e.at
    else if (e.kind === 'on' || e.kind === 'unlock') {
      if (off !== undefined) closed.push({ start: off, end: e.at })
      off = undefined
    } else if (e.kind === 'shutdown' || e.kind === 'startup') off = undefined
  }
  const hours: ScreenHours['hours'] = []
  for (let hour = startHour; hour < endHour; hour++) {
    const start = new Date(midnight),
      end = new Date(midnight)
    start.setHours(hour)
    end.setHours(hour + 1)
    if (end.getTime() > signals.until) break
    if (
      start.getHours() !== hour ||
      end.getHours() !== hour + 1 ||
      end.getTime() - start.getTime() !== 3600000
    )
      return unknown('A clock change interrupted the selected hours.')
    const quiet = closed.some((item) => item.start <= start.getTime() && item.end >= end.getTime())
    const used =
      (usage.hourly?.[hour] ?? 0) > 0 ||
      signals.events.some(
        (e) => e.at >= start.getTime() && e.at < end.getTime() && (e.kind === 'on' || e.kind === 'unlock'),
      )
    const state = quiet ? (used ? 'unknown' : 'free') : used ? 'active' : 'unknown'
    hours.push({ hour, state })
  }
  if (!hours.length) return unknown('No full waking hour has elapsed in this window.')
  if (hours.some((h) => h.state === 'unknown'))
    return {
      hours,
      free: null,
      reason: 'Unconfirmed hours are left open. A missing bar never counts as time off.',
    }
  return { hours, free: hours.filter((h) => h.state === 'free').length }
}

export const intents = {
  communication: 'Active communication',
  work: 'Work',
  learning: 'Learning',
  passive: 'Passive scrolling',
} as const
export type IntentMap = Record<string, keyof typeof intents>
export function tagTotals(usage: Usage | undefined, tags: IntentMap) {
  const totals = { communication: 0, work: 0, learning: 0, passive: 0, unlabelled: 0 }
  for (const row of usage?.apps ?? []) totals[tags[labelKey(row)] ?? 'unlabelled'] += row.minutes
  return totals
}

// Agent 3 may consume this adapter without serialising activities, personal notes,
// task titles, labels, package names or the user's waking window.
export function focusReceipt(data: Data, day: string, signals?: Signals, wake = '', bed = '') {
  const row = data.usage[day],
    f = focusDay(data, day)
  const hours = screenHours(day, row, signals, wake, bed)
  const appMinutes = row ? row.apps.reduce((n, app) => n + app.minutes, 0) : null
  const coverage = !row
    ? 'missing'
    : row.partial
      ? 'partial'
      : row.source !== 'device'
        ? row.source
        : row.apps.length >= 40
          ? 'partial'
          : row.updatedAt
            ? 'through-read'
            : 'unknown'
  return {
    day,
    source: row?.source ?? 'missing',
    coverage,
    readAt: row?.updatedAt ?? null,
    screenMinutes: row?.minutes ?? null,
    appMinutes,
    focusMinutes: f.reason === 'overlap' || !f.focusedMinutes ? null : f.focusedMinutes,
    distractedEstimate: f.distractedMinutes,
    cleanHours: hours.free,
    observedHours: hours.hours.length,
    score: f.score,
  }
}
