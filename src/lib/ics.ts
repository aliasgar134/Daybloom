// Calendar interchange (RFC 5545) for importing and exporting tasks.
//
// Based on Tiqo's lib/logic/ics.dart (Tiqotiqo/Tiqo @ 96a1ae6, GPL-3.0-only):
// line unfolding, VEVENT sub-block skipping, DURATION fallback, RRULE parsing,
// RECURRENCE-ID moves, the expansion loop with FREQ DAILY/WEEKLY/MONTHLY/YEARLY,
// INTERVAL, COUNT, UNTIL, BYDAY and BYMONTHDAY, EXDATE filtering and the
// 200000-iteration guard. Dates are plain `YYYY-MM-DD` strings plus `HH:MM`
// times here, so nothing depends on a timezone database.
import { offset } from './dates.ts'

export type IcsEvent = {
  uid: string
  title: string
  /** First local day and time of the event. */
  startDay: string
  startTime: string
  /** Number of calendar days the event covers, at least 1. */
  spanDays: number
  /** End time on the last day, empty for all-day events. */
  endTime: string
  allDay: boolean
  location: string
  notes: string
  rrule: Record<string, string>
  exdates: Set<string>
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

export type IcsStamp = { day: string; time: string; allDay: boolean }
/** Parses `20270101`, `20270101T093000`, `20270101T093000Z` and date-only forms. */
export function parseIcsDate(raw: string): IcsStamp | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(raw.trim())
  if (!m) return null
  const day = `${m[1]}-${m[2]}-${m[3]}`
  if (m[4] == null) return { day, time: '', allDay: true }
  const time = `${m[4]}:${m[5]}`
  if (m[7] === 'Z') {
    // A UTC stamp is converted to the device's local wall clock, the same way
    // the upstream `DateTime.utc(...).toLocal()` does.
    const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0))
    const local = new Date(utc)
    return {
      day: `${local.getFullYear()}-${two(local.getMonth() + 1)}-${two(local.getDate())}`,
      time: `${two(local.getHours())}:${two(local.getMinutes())}`,
      allDay: false,
    }
  }
  return { day, time, allDay: false }
}

/** Unfolds RFC 5545 continuation lines and parses the VEVENT blocks. */
export function parseIcs(raw: string): IcsEvent[] {
  const lines: string[] = []
  for (const l of raw.replace(/\r\n/g, '\n').split('\n')) {
    if ((l.startsWith(' ') || l.startsWith('\t')) && lines.length) lines[lines.length - 1] += l.slice(1)
    else lines.push(l)
  }
  const out: IcsEvent[] = []
  const moved = new Map<string, Set<string>>()
  let cur: Record<string, string> | null = null
  let ex = new Set<string>()
  let sub = 0
  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '')
    const upper = line.toUpperCase()
    if (upper === 'BEGIN:VEVENT') {
      cur = {}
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
      const start = parseIcsDate(cur['DTSTART'] ?? '')
      if (start) {
        let spanDays = 1
        let endTime = start.allDay ? '' : start.time
        const end = parseIcsDate(cur['DTEND'] ?? '')
        if (end) {
          spanDays = Math.max(1, dayDiff(end.day, start.day) + 1)
          if (end.day !== start.day || !end.allDay) {
            // DTEND is exclusive: a same-day event ends at its end time, and a
            // multi-day all-day event covers up to the day before DTEND.
            if (end.allDay) spanDays = Math.max(1, dayDiff(end.day, start.day))
            spanDays = Math.max(1, spanDays)
          }
          endTime = end.allDay ? '' : end.time
        } else {
          const dur = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(
            (cur['DURATION'] ?? '').trim(),
          )
          if (dur) {
            const g = (i: number) => Number(dur[i] ?? 0) || 0
            spanDays = Math.max(1, 7 * g(1) + g(2) + (start.allDay ? 0 : 0))
            const minutes = g(3) * 60 + g(4)
            if (!start.allDay && minutes > 0) {
              const total = Number(start.time.slice(0, 2)) * 60 + Number(start.time.slice(3)) + minutes
              spanDays = Math.max(spanDays, 1 + Math.floor(total / 1440))
              endTime = `${two(Math.floor((total % 1440) / 60))}:${two(total % 60)}`
            } else if (spanDays < 1) spanDays = 1
          } else if (start.allDay) {
            spanDays = 1
          } else {
            const total = Number(start.time.slice(0, 2)) * 60 + Number(start.time.slice(3)) + 60
            spanDays = Math.max(1, 1 + Math.floor(total / 1440))
            endTime = `${two(Math.floor((total % 1440) / 60))}:${two(total % 60)}`
          }
        }
        const rule: Record<string, string> = {}
        for (const part of (cur['RRULE'] ?? '').split(';')) {
          const kv = part.split('=')
          if (kv.length === 2) rule[kv[0].toUpperCase()] = kv[1].toUpperCase()
        }
        const uid = cur['UID'] ?? `${start.day}T${start.time}-${cur['SUMMARY'] ?? ''}`
        const rid = parseIcsDate(cur['RECURRENCE-ID'] ?? '')
        if (rid && uid) {
          if (!moved.has(uid)) moved.set(uid, new Set())
          moved.get(uid)!.add(rid.day + (rid.time ? 'T' + rid.time : ''))
        }
        if ((cur['STATUS'] ?? '').toUpperCase() === 'CANCELLED') {
          cur = null
          continue
        }
        out.push({
          uid,
          title: unescapeText(cur['SUMMARY'] ?? 'Untitled'),
          startDay: start.day,
          startTime: start.allDay ? '' : start.time,
          spanDays,
          endTime: start.allDay ? '' : endTime,
          allDay: start.allDay,
          location: unescapeText(cur['LOCATION'] ?? ''),
          notes: unescapeText(cur['DESCRIPTION'] ?? ''),
          rrule: rule,
          exdates: ex,
        })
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
    if (name === 'EXDATE') {
      for (const v of value.split(',')) {
        const d = parseIcsDate(v)
        if (d) ex.add(d.day + (d.time ? 'T' + d.time : ''))
      }
      continue
    }
    cur[name] = value
  }
  for (const e of out) {
    const m = moved.get(e.uid)
    if (m && Object.keys(e.rrule).length) for (const key of m) e.exdates.add(key)
  }
  return out
}

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 86400000)
/** Day of week with Sunday = 0, matching the RRULE weekday letters. */
export const dow = (day: string) => new Date(day + 'T00:00:00Z').getUTCDay()
export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate()
const pad = (n: number) => String(n).padStart(2, '0')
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
 * Repeats stop at COUNT, UNTIL, EXDATE or the end of the window; the guard
 * keeps a malformed file from looping forever.
 */
export function expandIcs(events: IcsEvent[], from: string, to: string): IcsOccurrence[] {
  const out: IcsOccurrence[] = []
  for (const e of events) {
    const emit = (day: string) => {
      const endDay = offset(day, e.spanDays - 1)
      const key = day + (e.startTime ? 'T' + e.startTime : '')
      if (e.exdates.has(key)) return
      if (day > to || endDay < from) return
      out.push({ ...e, day, time: e.startTime, key: `${e.uid}|${key}` })
    }
    const freq = e.rrule['FREQ']
    if (!freq) {
      emit(e.startDay)
      continue
    }
    const step = Math.max(1, Number.parseInt(e.rrule['INTERVAL'] ?? '1', 10) || 1)
    const count = e.rrule['COUNT'] ? Number.parseInt(e.rrule['COUNT'], 10) : null
    const untilRaw = (e.rrule['UNTIL'] ?? '').trim()
    let until: string | null = null
    const untilStamp = parseIcsDate(untilRaw)
    if (untilStamp) until = untilStamp.day
    const byDayRaw = (e.rrule['BYDAY'] ?? '')
      .split(',')
      .map((d) => d.trim())
      .filter(Boolean)
    const byDay = byDayRaw
      .map((d) => weekdayIndex[d.replace(/[-+\d]/g, '')])
      .filter((n) => n !== undefined)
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
        const mondayStart = offset(e.startDay, -(dow(e.startDay) + 6) % 7 + 7 * step * k)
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
