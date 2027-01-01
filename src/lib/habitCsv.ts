// Import habits (with their schedules, reminders and past check-ins) from a
// plain CSV or a JSON export. The columns mirror the fields the habit record
// actually has, so nothing is inferred or invented: a row with no schedule
// becomes an every-day habit, and a row with a bad time is skipped and counted.

import type { Habit } from './growth.ts'
import { newId } from './model.ts'

export type HabitImportResult = { habits: Habit[]; skipped: number; error?: string }

const timeOk = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const dayOk = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s)
const splitRow = (line: string) => {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((c) => c.trim())
}

// CSV columns: name, kind, start, days (e.g. "1 3 5"), target, unit, reason,
// schedule (e.g. "weeks:2"), reminder (HH:MM), snooze (5|10|15)
export function habitsFromCsv(text: string): HabitImportResult {
  const lines = text.split(/\r?\n/).filter((l) => l.trim())
  if (lines.length < 2) return { habits: [], skipped: 0, error: 'Add a header row and at least one habit.' }
  const header = splitRow(lines[0]).map((h) => h.toLowerCase())
  const idx = (name: string) => header.indexOf(name)
  const nameAt = idx('name')
  if (nameAt === -1) return { habits: [], skipped: 0, error: 'The file needs a column called name.' }
  const habits: Habit[] = []
  let skipped = 0
  for (const line of lines.slice(1)) {
    const cells = splitRow(line)
    const name = cells[nameAt]?.slice(0, 80)
    if (!name) {
      skipped++
      continue
    }
    const kindCell = (cells[idx('kind')] ?? '').toLowerCase()
    const kind = ['build', 'avoid', 'count'].includes(kindCell) ? (kindCell as Habit['kind']) : 'build'
    const startCell = cells[idx('start')] ?? ''
    const daysCell = cells[idx('days')] ?? ''
    const days = daysCell
      .split(/[\s|;]+/)
      .map(Number)
      .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6)
    let schedule: Habit['schedule']
    const scheduleCell = cells[idx('schedule')] ?? ''
    if (scheduleCell) {
      const [unit, interval] = scheduleCell.split(':')
      if (['days', 'weeks', 'months'].includes(unit)) {
        const n = Number(interval)
        if (Number.isInteger(n) && n >= 1 && n <= 900) schedule = { unit: unit as 'days' | 'weeks' | 'months', interval: n }
      }
    }
    const reminderCell = cells[idx('reminder')] ?? ''
    const snoozeCell = cells[idx('snooze')] ?? ''
    const reminder =
      timeOk(reminderCell) && reminderCell > '00:00'
        ? { time: reminderCell, ...(snoozeCell === '5' || snoozeCell === '10' || snoozeCell === '15' ? { snooze: Number(snoozeCell) as 5 | 10 | 15 } : {}) }
        : undefined
    habits.push({
      id: newId(),
      name,
      kind,
      start: dayOk(startCell) ? startCell : new Date().toISOString().slice(0, 10),
      days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
      target: Number(cells[idx('target')]) > 0 ? Number(cells[idx('target')]) : 1,
      unit: (cells[idx('unit')] ?? '').slice(0, 20),
      reason: (cells[idx('reason')] ?? '').slice(0, 300),
      entries: {},
      pauses: [],
      ...(schedule ? { schedule } : {}),
      ...(reminder ? { reminder } : {}),
    })
  }
  return { habits, skipped, ...(habits.length ? {} : { error: 'No usable habit rows were found.' }) }
}

export function habitsFromJson(text: string): HabitImportResult {
  try {
    const parsed = JSON.parse(text) as unknown
    if (!Array.isArray(parsed)) return { habits: [], skipped: 0, error: 'The file needs a list of habits.' }
    const habits: Habit[] = []
    let skipped = 0
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) {
        skipped++
        continue
      }
      const raw = item as Partial<Habit>
      if (!raw.name || typeof raw.name !== 'string') {
        skipped++
        continue
      }
      habits.push({
        id: newId(),
        name: raw.name.slice(0, 80),
        kind: ['build', 'avoid', 'count'].includes(String(raw.kind)) ? (raw.kind as Habit['kind']) : 'build',
        start: dayOk(String(raw.start)) ? String(raw.start) : new Date().toISOString().slice(0, 10),
        days: Array.isArray(raw.days) && raw.days.length ? raw.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [0, 1, 2, 3, 4, 5, 6],
        target: Number(raw.target) > 0 ? Number(raw.target) : 1,
        unit: typeof raw.unit === 'string' ? raw.unit.slice(0, 20) : '',
        reason: typeof raw.reason === 'string' ? raw.reason.slice(0, 300) : '',
        entries: {},
        pauses: [],
        ...(raw.reminder && timeOk(raw.reminder.time) ? { reminder: { time: raw.reminder.time, snooze: raw.reminder.snooze } } : {}),
        ...(raw.schedule && ['days', 'weeks', 'months'].includes(raw.schedule.unit) ? { schedule: raw.schedule } : {}),
      })
    }
    return { habits, skipped, ...(habits.length ? {} : { error: 'No usable habits were found.' }) }
  } catch {
    return { habits: [], skipped: 0, error: 'That file is not valid JSON.' }
  }
}
