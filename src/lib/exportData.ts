// Free, user-started export of measured screen time, tasks, habits, food and Tally.
// Nothing is sent anywhere: the result is a file the user saves with a button.
//
// Privacy scope: private check-ins are stored under a separate encrypted key and are never
// part of this export. Habit photos are left out as well. The export says what it
// left out, and it never writes locked or encrypted records in plain text.
import type { Data, Task, Usage } from './model.ts'
import type { Habit } from './growth.ts'
import type { MealEntry } from './food.ts'
import type { MoneyEntry } from './money.ts'

export const exportSets = ['screen', 'tasks', 'habits', 'food', 'tally'] as const
export type ExportSet = (typeof exportSets)[number]
export type ExportFormat = 'csv' | 'json'
export type ExportOptions = { sets: ExportSet[]; from?: string; to?: string; format: ExportFormat }

export const excludedFromExport = [
  'Private check-ins (encrypted on this device; not part of any export)',
  'Habit photos (large images; not exported)',
  'Sample or demo data',
]

/** Spreadsheets run a cell that starts with = + - @ tab or CR as a formula. Text cells get
 * a leading apostrophe. Numbers stay numbers, so negative amounts are unchanged. */
export function csvCell(v: unknown): string {
  if (v === undefined || v === null) return ''
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : ''
  if (typeof v === 'boolean') return v ? 'true' : 'false'
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  if (/[",\n\r]/.test(s) || s.startsWith("'")) return '"' + s.replace(/"/g, '""') + '"'
  return s
}

export function toCsv(rows: Record<string, unknown>[], columns: string[]) {
  const head = columns.map(csvCell).join(',')
  const body = rows.map((r) => columns.map((c) => csvCell(r[c])).join(','))
  return [head, ...body].join('\r\n') + '\r\n'
}

const inRange = (day: string, from?: string, to?: string) => (!from || day >= from) && (!to || day <= to)

export function screenRows(data: Data, o: Pick<ExportOptions, 'from' | 'to'>) {
  const rows: Record<string, unknown>[] = []
  for (const [day, u] of Object.entries(data.usage as Record<string, Usage>)) {
    if (!inRange(day, o.from, o.to)) continue
    for (const a of u.apps) {
      rows.push({ day, app: a.name, package: a.pkg ?? '', minutes: a.minutes, opens: a.opens ?? '', day_total_minutes: u.minutes, source: u.source, partial: u.partial ? 'yes' : 'no' })
    }
    if (!u.apps.length) rows.push({ day, app: '', package: '', minutes: '', opens: '', day_total_minutes: u.minutes, source: u.source, partial: u.partial ? 'yes' : 'no' })
  }
  return rows
}
export function taskRows(tasks: Task[], o: Pick<ExportOptions, 'from' | 'to'>) {
  return tasks.filter((t) => inRange(t.day, o.from, o.to)).map((t) => ({ day: t.day, time: t.time, title: t.title, category: t.category, minutes: t.duration, estimated: t.durationEstimated ? 'yes' : 'no', important: t.important ? 'yes' : 'no', done: t.done ? 'yes' : 'no' }))
}
export function habitRows(habits: Habit[], o: Pick<ExportOptions, 'from' | 'to'>) {
  const rows: Record<string, unknown>[] = []
  for (const h of habits) for (const [day, e] of Object.entries(h.entries)) if (inRange(day, o.from, o.to)) rows.push({ day, habit: h.name, kind: h.kind, value: e.value, note: e.note ?? '' })
  return rows
}
export function foodRows(entries: MealEntry[], foods: { code: string; name: string }[], o: Pick<ExportOptions, 'from' | 'to'>) {
  const names = new Map(foods.map((f) => [f.code, f.name]))
  return entries.filter((e) => inRange(e.day, o.from, o.to)).map((e) => ({ day: e.day, meal: e.meal, food: names.get(e.code) ?? e.code, grams: e.grams }))
}
export function tallyRows(entries: MoneyEntry[], o: Pick<ExportOptions, 'from' | 'to'>) {
  return entries.filter((e) => inRange(e.day, o.from, o.to)).map((e) => ({ day: e.day, kind: e.kind, amount: e.amount, category: e.category, method: e.method, note: e.note }))
}

export const columnsFor: Record<ExportSet, string[]> = {
  screen: ['day', 'app', 'package', 'minutes', 'opens', 'day_total_minutes', 'source', 'partial'],
  tasks: ['day', 'time', 'title', 'category', 'minutes', 'estimated', 'important', 'done'],
  habits: ['day', 'habit', 'kind', 'value', 'note'],
  food: ['day', 'meal', 'food', 'grams'],
  tally: ['day', 'kind', 'amount', 'category', 'method', 'note'],
}

/** Builds the export. One CSV per chosen set, or one JSON document with all chosen sets. */
export function buildExport(data: Data, o: ExportOptions, now = new Date()) {
  const sets = o.sets.filter((s): s is ExportSet => (exportSets as readonly string[]).includes(s))
  const rowsOf = (s: ExportSet): Record<string, unknown>[] => {
    switch (s) {
      case 'screen': return screenRows(data, o)
      case 'tasks': return taskRows(data.tasks, o)
      case 'habits': return habitRows(data.growth.habits, o)
      case 'food': return foodRows(data.diet.entries, data.diet.foods, o)
      case 'tally': return tallyRows(data.ledger.entries, o)
    }
  }
  const meta = { exportedAt: now.toISOString(), range: { from: o.from ?? null, to: o.to ?? null }, sets, excluded: excludedFromExport }
  if (o.format === 'json') {
    const body: Record<string, unknown> = { meta }
    for (const s of sets) body[s] = rowsOf(s)
    return [{ name: `daybloom-export-${stamp(now)}.json`, type: 'application/json', text: JSON.stringify(body, null, 2) + '\n' }]
  }
  return sets.map((s) => ({ name: `daybloom-${s}-${stamp(now)}.csv`, type: 'text/csv', text: toCsv(rowsOf(s), columnsFor[s]) }))
}

function stamp(d: Date) {
  return d.toISOString().slice(0, 10)
}
