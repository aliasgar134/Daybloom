// Calendar interchange (RFC 5545) for importing and exporting tasks.
//
// Based on Tiqo's lib/logic/ics.dart (Tiqotiqo/Tiqo @ 96a1ae6, GPL-3.0-only):
// line unfolding, VEVENT sub-block skipping, DURATION fallback, RRULE parsing,
// RECURRENCE-ID moves, the expansion loop with FREQ DAILY/WEEKLY/MONTHLY/YEARLY,
// INTERVAL, COUNT, UNTIL, BYDAY and BYMONTHDAY, EXDATE filtering and the
// iteration guard.
//
// Hardening beyond the upstream port:
// - `TZID=` times are converted with the runtime's IANA database (Intl). A zone
//   the runtime does not know is reported as a problem, never read as local time.
// - `+hhmm` offsets are applied. Floating times (no Z, no TZID) are local by
//   RFC 5545 §3.3.5, and are the only times read as device-local.
// - A timed event with no DTEND and no DURATION has `durationKnown: false`
//   instead of an invented length.
// - Impossible dates (Feb 30, hour 25) are rejected, not rolled over.
// - Input size, event count and occurrence count are capped.
import { offset } from './dates.ts'

export const MAX_ICS_CHARS = 2_000_000
export const MAX_ICS_EVENTS = 2000
export const MAX_ICS_OCCURRENCES = 5000

export type IcsEvent = {
  uid: string
  /** True when the file gave a UID. Without one, identity falls back to the title. */
  hasUid: boolean
  title: string
  /** First local day and time of the event. Empty when the start could not be read. */
  startDay: string
  startTime: string
  /** Number of calendar days the event covers, at least 1. */
  spanDays: number
  /** End time on the last day, empty for all-day events or when unknown. */
  endTime: string
  /** False for a timed event whose end is not given anywhere in the file. */
  durationKnown: boolean
  allDay: boolean
  location: string
  notes: string
  rrule: Record<string, string>
  exdates: Set<string>
  /** Readable reasons the event is incomplete, e.g. `time zone "Mars/Base" unknown`. */
  problems: string[]
}

export type IcsOccurrence = IcsEvent & { day: string; time: string; key: string }

const weekdayIndex: Record<string, number> = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 }

function unescapeText(v: string) {
  return v.replace(/\\([nN,;\\])/g, (_m, c: string) => (c.toLowerCase() === 'n' ? '\n' : c))
}
function escapeText(v: string) {
  return v.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;')
}
const two = (n: number) => String(n).padStart(2, '0')
const pad = (n: number) => String(n).padStart(2, '0')

export type IcsStamp = {
  day: string
  time: string
  allDay: boolean
  /** Set when the stamp names a zone the runtime cannot resolve. */
  unresolved?: string
}

/** Whether the runtime has this IANA zone name. */
export function knownZone(tz: string): boolean {
  if (!tz || tz.length > 64) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

/** The zone's offset from UTC at an instant, in milliseconds. */
function zoneOffsetMs(utcMs: number, tz: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs))
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value)
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'))
  return asUtc - Math.floor(utcMs / 1000) * 1000
}

/** Converts a wall-clock time in a named zone to a UTC instant (two passes across DST). */
function zonedWallToUtc(wall: number, tz: string): number {
  const first = wall - zoneOffsetMs(wall, tz)
  return wall - zoneOffsetMs(first, tz)
}

function validDate(y: number, mo: number, d: number) {
  if (mo < 1 || mo > 12 || d < 1) return false
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

function localStamp(utcMs: number): IcsStamp {
  const local = new Date(utcMs)
  return {
    day: `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())}`,
    time: `${two(local.getHours())}:${two(local.getMinutes())}`,
    allDay: false,
  }
}

/**
 * Parses a DATE or DATE-TIME value. `params` is the property's parameter text
 * (e.g. `;TZID=Europe/Paris`) so the zone can be applied. Returns null for an
 * impossible date, and `unresolved` for a zone the runtime does not know.
 */
export function parseIcsDate(raw: string, params = ''): IcsStamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z|[+-]\d{4})?)?$/i.exec(raw.trim())
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  if (!validDate(y, mo, d)) return null
  const day = `${m[1]}-${m[2]}-${m[3]}`
  if (m[4] == null) return { day, time: '', allDay: true }
  const hh = Number(m[4])
  const mi = Number(m[5])
  const ss = Number(m[6] || 0)
  if (hh > 23 || mi > 59 || ss > 59) return null
  const wall = Date.UTC(y, mo - 1, d, hh, mi, ss)
  if (m[7]) {
    if (m[7].toUpperCase() === 'Z') return localStamp(wall)
    const sign = m[7][0] === '-' ? -1 : 1
    const off = sign * (Number(m[7].slice(1, 3)) * 60 + Number(m[7].slice(3, 5))) * 60000
    return localStamp(wall - off)
  }
  const tzid = /(?:^|;)TZID=("?)([^;:"]+)\1/i.exec(params)?.[2]
  if (tzid) {
    if (!knownZone(tzid)) return { day: '', time: '', allDay: false, unresolved: tzid }
    return localStamp(zonedWallToUtc(wall, tzid))
  }
  // Floating time: RFC 5545 says it means the reader's local clock.
  return { day, time: `${two(hh)}:${two(mi)}`, allDay: false }
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000)
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** Unfolds RFC 5545 continuation lines and parses the VEVENT blocks. */
export function parseIcs(raw: string): IcsEvent[] {
  const lines: string[] = []
  for (const l of raw.slice(0, MAX_ICS_CHARS).replace(/\r\n/g, '\n').split('\n')) {
    if ((l.startsWith(' ') || l.startsWith('\t')) && lines.length) lines[lines.length - 1] += l.slice(1)
    else lines.push(l)
  }
  const out: IcsEvent[] = []
  const moved = new Map<string, Set<string>>()
  let cur: Record<string, string> | null = null
  let params: Record<string, string> = {}
  let ex = new Set<string>()
  let exParams = ''
  let sub = 0
  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '')
    const upper = line.toUpperCase()
    if (upper === 'BEGIN:VEVENT') {
      cur = {}
      params = {}
      ex = new Set()
      sub = 0
      continue
    }
    if (cur && upper.startsWith('BEGIN:')) {
      sub++
      continue
    }
    if (cur && sub > 0) {
      if (upper.startsWith('END:')) sub--
      continue
    }
    if (upper === 'END:VEVENT' && cur) {
      if (out.length >= MAX_ICS_EVENTS) break
      if ((cur['STATUS'] ?? '').trim().toUpperCase() !== 'CANCELLED') {
        out.push(buildEvent(cur, params, ex, moved))
      } else {
        // A cancelled single instance is not shown, but its slot in the series must still be removed.
        excludeOverride(cur, params, moved)
      }
      cur = null
      continue
    }
    if (!cur) continue
    const i = line.indexOf(':')
    if (i < 0) continue
    const head = line.slice(0, i)
    const value = line.slice(i + 1)
    const name = head.split(';')[0].toUpperCase()
    const paramText = head.slice(name.length)
    if (name === 'EXDATE') {
      exParams = paramText
      for (const v of value.split(',')) {
        const d = parseIcsDate(v, exParams)
        if (d && !d.unresolved) ex.add(d.day + (d.time ? 'T' + d.time : ''))
      }
      continue
    }
    cur[name] = value
    params[name] = paramText
  }
  for (const e of out) {
    const m = moved.get(e.uid)
    if (m && Object.keys(e.rrule).length) for (const key of m) e.exdates.add(key)
  }
  return out
}

function buildEvent(
  cur: Record<string, string>,
  params: Record<string, string>,
  ex: Set<string>,
  moved: Map<string, Set<string>>,
): IcsEvent {
  const problems: string[] = []
  const uidRaw = (cur['UID'] ?? '').trim()
  const hasUid = uidRaw.length > 0
  const title = unescapeText(cur['SUMMARY'] ?? 'Untitled')
  const base = {
    uid: hasUid ? uidRaw : '',
    hasUid,
    title,
    location: unescapeText(cur['LOCATION'] ?? ''),
    notes: unescapeText(cur['DESCRIPTION'] ?? ''),
    exdates: ex,
  }
  const rule: Record<string, string> = {}
  for (const part of (cur['RRULE'] ?? '').split(';')) {
    const kv = part.split('=')
    if (kv.length === 2) rule[kv[0].toUpperCase()] = kv[1].toUpperCase()
  }
  const fail = (why: string): IcsEvent => ({
    ...base,
    uid: base.uid || `no-start-${title}`,
    startDay: '',
    startTime: '',
    spanDays: 1,
    endTime: '',
    durationKnown: false,
    allDay: false,
    rrule: rule,
    problems: [...problems, why],
  })
  const start = parseIcsDate(cur['DTSTART'] ?? '', params['DTSTART'] ?? '')
  if (!start) return fail('start time missing or invalid')
  if (start.unresolved) return fail(`time zone "${start.unresolved}" is not known to this device`)
  const uid = base.uid || `${start.day}T${start.time}-${title}`
  if (!hasUid) problems.push('no UID: matched by title')

  let spanDays = 1
  let endTime = ''
  let durationKnown = true
  if (start.allDay) {
    const end = parseIcsDate(cur['DTEND'] ?? '', params['DTEND'] ?? '')
    const dur = parseDuration(cur['DURATION'] ?? '')
    if (end && !end.unresolved && end.allDay) spanDays = Math.max(1, dayDiff(end.day, start.day))
    else if (dur) spanDays = Math.max(1, dur.days)
    else if (end?.unresolved) problems.push(`end time zone "${end.unresolved}" is not known`)
  } else {
    const startMin = toMinutes(start.time)
    const end = parseIcsDate(cur['DTEND'] ?? '', params['DTEND'] ?? '')
    const dur = parseDuration(cur['DURATION'] ?? '')
    if (end && end.unresolved) {
      problems.push(`end time zone "${end.unresolved}" is not known`)
      durationKnown = false
    } else if (end && !end.allDay) {
      const days = dayDiff(end.day, start.day)
      const span = days * 1440 + toMinutes(end.time) - startMin
      if (span < 0) {
        problems.push('end is before start')
        durationKnown = false
      } else {
        spanDays = 1 + days
        endTime = end.time
      }
    } else if (dur) {
      const total = startMin + dur.minutes
      spanDays = 1 + Math.floor(total / 1440)
      endTime = `${two(Math.floor((total % 1440) / 60))}:${two(total % 60)}`
    } else {
      durationKnown = false
      problems.push('no end time or duration in the file')
    }
  }

  excludeOverride(cur, params, moved)
  return {
    ...base,
    uid,
    startDay: start.day,
    startTime: start.allDay ? '' : start.time,
    spanDays,
    endTime: start.allDay ? '' : endTime,
    durationKnown,
    allDay: start.allDay,
    rrule: rule,
    problems,
  }
}

/** Parses `P1W2DT3H4M5S` style durations into days and minutes. */
function parseDuration(raw: string): { days: number; minutes: number } | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(raw.trim())
  if (!m || m[1] === '-') return null
  const g = (i: number) => Number(m[i] ?? 0) || 0
  const days = g(2) * 7 + g(3)
  const minutes = days * 1440 + g(4) * 60 + g(5) + Math.floor(g(6) / 60)
  if (minutes === 0 && !/\d/.test(raw)) return null
  return { days, minutes }
}

/** Day of week with Sunday = 0, matching the RRULE weekday letters. */
export const dow = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay()
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()
const dayOf = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`
function addMonths(day: string, months: number) {
  const [y, m] = day.split('-').map(Number)
  const total = y * 12 + (m - 1) + months
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  return { year: ny, month: nm, last: daysInMonth(ny, nm) }
}
/** The nth (1-based, or -1 for the last) weekday of a month, Tiqo's nthWeekday. */
export function nthWeekday(year: number, month: number, pos: number, weekday: number) {
  if (pos === -1) {
    let d = daysInMonth(year, month)
    while (dow(dayOf(year, month, d)) !== weekday) d--
    return d
  }
  let d = 1
  while (dow(dayOf(year, month, d)) !== weekday) d++
  const day = d + 7 * (pos - 1)
  return day <= daysInMonth(year, month) ? day : 0
}

/**
 * Expands events into concrete occurrences between two days, inclusive.
 * Repeats stop at COUNT, UNTIL, EXDATE or the end of the window. The iteration
 * guard and the occurrence cap keep a malformed file from running long.
 */
export function expandIcs(events: IcsEvent[], from: string, to: string): IcsOccurrence[] {
  const out: IcsOccurrence[] = []
  for (const e of events) {
    if (!e.startDay) continue
    if (out.length >= MAX_ICS_OCCURRENCES) break
    const emit = (day: string) => {
      const endDay = offset(day, e.spanDays - 1)
      const key = day + (e.startTime ? 'T' + e.startTime : '')
      if (e.exdates.has(key)) return
      if (day > to || endDay < from) return
      if (out.length < MAX_ICS_OCCURRENCES) out.push({ ...e, day, time: e.startTime, key: `${e.uid}|${key}` })
    }
    const freq = e.rrule['FREQ']
    if (!freq) {
      emit(e.startDay)
      continue
    }
    const step = Math.max(1, Number.parseInt(e.rrule['INTERVAL'] ?? '1', 10) || 1)
    const count = e.rrule['COUNT'] ? Number.parseInt(e.rrule['COUNT'], 10) : null
    const untilStamp = parseIcsDate(e.rrule['UNTIL'] ?? '')
    const until: string | null = untilStamp && !untilStamp.unresolved ? untilStamp.day : null
    const byDayRaw = (e.rrule['BYDAY'] ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean)
    const byDay = byDayRaw.map((d) => weekdayIndex[d.replace(/[-+\d]/g, '')]).filter((n) => n !== undefined)
    const posMatch =
      freq === 'MONTHLY' && byDayRaw.length === 1 ? /^([+-]?\d)(MO|TU|WE|TH|FR|SA|SU)$/.exec(byDayRaw[0]) : null
    const monthDay = freq === 'MONTHLY' && e.rrule['BYMONTHDAY'] ? Number.parseInt(e.rrule['BYMONTHDAY'], 10) : null
    const [sy, sm, sd] = e.startDay.split('-').map(Number)
    let n = 0
    let guard = 0
    for (let k = 0; guard++ < 200000; k++) {
      if (count != null && n >= count) break
      if (freq === 'WEEKLY' && byDay.length) {
        // Step whole Monday-based weeks, then walk the chosen weekdays inside.
        const mondayStart = offset(e.startDay, -((dow(e.startDay) + 6) % 7) + 7 * step * k)
        if (mondayStart > to || (until && mondayStart > until)) break
        for (const wd of [...byDay].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) {
          const candidate = offset(mondayStart, (wd + 6) % 7)
          if (candidate < e.startDay) continue
          if (until && candidate > until) break
          if (count != null && n >= count) break
          n++
          emit(candidate)
        }
        continue
      }
      let day = ''
      let valid = true
      if (freq === 'DAILY') {
        day = offset(e.startDay, step * k)
      } else if (freq === 'WEEKLY') {
        day = offset(e.startDay, 7 * step * k)
      } else if (freq === 'MONTHLY') {
        const m = addMonths(`${sy}-${pad(sm)}-01`, step * k)
        if (posMatch) {
          const pos = Number(posMatch[1])
          const target = weekdayIndex[posMatch[2]]
          const dayNum = nthWeekday(m.year, m.month, pos, target)
          if (!dayNum) {
            valid = false
            day = `${m.year}-${pad(m.month)}-01`
          } else day = dayOf(m.year, m.month, dayNum)
        } else if (monthDay != null && monthDay < 0) {
          day = dayOf(m.year, m.month, m.last + 1 + monthDay)
        } else {
          const d = monthDay ?? sd
          valid = d <= m.last
          day = dayOf(m.year, m.month, valid ? d : m.last)
        }
      } else if (freq === 'YEARLY') {
        const year = sy + step * k
        const last = daysInMonth(year, sm)
        valid = sd <= last
        day = dayOf(year, sm, Math.min(sd, last))
      } else {
        emit(e.startDay)
        break
      }
      if (day > to || (until && day > until)) break
      if (!valid || day < e.startDay) continue
      n++
      emit(day)
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.title.localeCompare(b.title))
}

export type IcsTaskLike = { id: string; title: string; day: string; time: string; duration: number; notes: string; done: boolean }

/** Writes tasks back out as a VCALENDAR, Tiqo's exportIcs. */
export function exportIcs(tasks: IcsTaskLike[], now: Date = new Date()): string {
  const stamp = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  const clock = stamp(now)
  const parts = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Daybloom//Calendar//EN',
    'CALSCALE:GREGORIAN',
  ]
  for (const t of tasks) {
    if (!t.day) continue
    const [y, m, d] = t.day.split('-').map(Number)
    parts.push('BEGIN:VEVENT', `UID:${t.id}@daybloom`, `DTSTAMP:${clock}`, `SUMMARY:${escapeText(t.title || 'Untitled')}`)
    if (t.time) {
      const [hh, mm] = t.time.split(':').map(Number)
      const start = new Date(Date.UTC(y, m - 1, d, hh, mm))
      const end = new Date(start.getTime() + Math.max(1, t.duration || 30) * 60000)
      parts.push(`DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`)
    } else {
      parts.push(`DTSTART;VALUE=DATE:${y}${pad(m)}${pad(d)}`, `DTEND;VALUE=DATE:${offset(t.day, 1).replace(/-/g, '')}`)
    }
    if (t.notes) parts.push(`DESCRIPTION:${escapeText(t.notes)}`)
    if (t.done) parts.push('STATUS:COMPLETED')
    parts.push('END:VEVENT')
  }
  parts.push('END:VCALENDAR')
  return parts.join('\r\n') + '\r\n'
}

// A RECURRENCE-ID names the series slot an override replaces (moved or cancelled),
// so the generated original at that slot is removed from the expansion.
function excludeOverride(cur: Record<string, string>, params: Record<string, string>, moved: Map<string, Set<string>>) {
  const uid = (cur['UID'] ?? '').trim()
  const rid = parseIcsDate(cur['RECURRENCE-ID'] ?? '', params['RECURRENCE-ID'] ?? '')
  if (!uid || !rid || rid.unresolved) return
  if (!moved.has(uid)) moved.set(uid, new Set())
  moved.get(uid)!.add(rid.day + (rid.time ? 'T' + rid.time : ''))
}
