// Daily values from a user-selected file. Units never depend on the magnitude.
import type { WearableRecord } from './life.ts'

type Field = {
  metric: string
  unit: string
  names: readonly string[]
  range: readonly [number, number]
  integer?: boolean
}
const fields: Field[] = [
  { metric: 'steps', unit: 'steps', names: ['steps', 'step count'], range: [0, 300000], integer: true },
  { metric: 'distance', unit: 'km', names: ['distance (km)'], range: [0, 200] },
  { metric: 'distance', unit: 'm', names: ['distance (m)'], range: [0, 200000] },
  {
    metric: 'active-calories',
    unit: 'kcal',
    names: ['active calories', 'active calories (kcal)'],
    range: [0, 20000],
  },
  {
    metric: 'total-calories',
    unit: 'kcal',
    names: ['total calories', 'total calories (kcal)'],
    range: [0, 20000],
  },
  { metric: 'heart-rate', unit: 'bpm', names: ['heart rate', 'heart rate (bpm)'], range: [25, 260] },
  {
    metric: 'resting-heart-rate',
    unit: 'bpm',
    names: ['resting heart rate', 'resting heart rate (bpm)'],
    range: [1, 300],
  },
  { metric: 'hrv', unit: 'ms', names: ['hrv', 'hrv (ms)'], range: [0, 1000] },
  { metric: 'spo2', unit: 'percent', names: ['blood oxygen', 'spo2 (%)'], range: [0, 100] },
  { metric: 'sleep', unit: 'min', names: ['sleep (minutes)', 'sleep (min)'], range: [0, 1440] },
  { metric: 'movement', unit: 'min', names: ['exercise minutes', 'workout minutes'], range: [0, 1500] },
  { metric: 'weight', unit: 'kg', names: ['weight (kg)'], range: [0.1, 1000] },
]

function calendarDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value + 'T12:00:00Z')
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// One physical row per day. Malformed quoting must not shift a value into
// the next column. Quoted commas are allowed only in grouped numbers.
function cells(line: string) {
  if (line.length > 8192) return
  const row: string[] = []
  const cell = /[ \t]*(?:"((?:[^"]|"")*)"|([^",]*))[ \t]*,/y
  const text = line + ','
  while (cell.lastIndex < text.length) {
    const match = cell.exec(text)
    if (!match || row.length >= 96) return
    row.push((match[1] ?? match[2]).trim())
  }
  return row
}

export const healthCsvMax = 2 * 1024 * 1024

export function csvToWearableRecords(text: string, source = 'manual', device = 'Exported file') {
  const fail = (error: string, skipped = 0) => ({ records: [] as WearableRecord[], skipped, error })
  if (text.length > healthCsvMax || text.includes('\0')) return fail('Choose a text CSV up to 2 MB.')
  if (!/^[\w-]{1,48}$/.test(source)) return fail('Invalid source.')
  const rows = text
    .replace(/^\uFEFF/, '')
    .trim()
    .split(/\r\n?|\n/)
  if (rows.length > 10001) return fail('Split the CSV into files of up to 10,000 rows.')
  if (rows.length < 2) return fail('The file needs a header row and at least one data row.')
  const headers = cells(rows[0])?.map((h) => h.toLowerCase())
  if (!headers) return fail('Check the CSV column names and quotes.')
  const dates = headers.flatMap((name, i) => (['day', 'night', 'date'].includes(name) ? [i] : []))
  if (dates.length !== 1) return fail('Include one date column in YYYY-MM-DD format.')
  const columns = headers.flatMap((name, index) => {
    const field = fields.find((f) => f.names.includes(name))
    return field ? [{ index, field }] : []
  })
  if (!columns.length) return fail('Use a recognised column such as steps, distance (m) or sleep (minutes).')
  if (new Set(columns.map((c) => c.field.metric)).size !== columns.length)
    return fail('Keep one column per measurement, with its unit.')
  const origin =
    device
      .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
      .trim()
      .slice(0, 120) || 'Exported file'
  const selected = new Map<string, WearableRecord | null>()
  let skipped = 0
  for (const row of rows.slice(1)) {
    if (!row.trim()) continue
    const data = cells(row)
    if (!data || data.length !== headers.length || !calendarDay(data[dates[0]])) {
      skipped++
      continue
    }
    const day = data[dates[0]]
    for (const { index, field } of columns) {
      const raw = data[index]
      if (!raw) continue
      const value = Number(raw.replaceAll(',', ''))
      const {
        metric,
        unit,
        range: [min, max],
      } = field
      if (
        !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw) ||
        !Number.isFinite(value) ||
        value < min ||
        value > max ||
        (field.integer && !Number.isSafeInteger(value))
      ) {
        skipped++
        continue
      }
      const id = source + ':csv:' + day + ':' + metric
      const previous = selected.get(id)
      if (previous !== undefined) {
        skipped++
        if (previous && previous.value !== value) {
          selected.set(id, null)
          skipped++
        }
      } else {
        if (selected.size >= 20000) return fail('Split the file into fewer than 20,000 measurements.')
        selected.set(id, { id, source, metric, day, start: day + 'T00:00:00', value, unit, device: origin })
      }
    }
  }
  const records = [...selected.values()].filter((row): row is WearableRecord => row !== null)
  return records.length
    ? { records, skipped, error: undefined }
    : fail('No unambiguous measurements with a valid date were found.', skipped)
}
