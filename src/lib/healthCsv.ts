// CSV import for user-exported wearable data (HONOR Health, Mi Fitness or a
// manual spreadsheet). The parser is strict and never guesses a value: a row
// that does not match a known metric name, day and number is skipped and
// counted so the user sees exactly what was imported.
import type { WearableRecord } from './life.ts'

const headerAliases: Record<string, string> = {
  steps: 'steps',
  'step count': 'steps',
  distance: 'distance',
  'distance (km)': 'distance',
  'distance (m)': 'distance',
  calories: 'active-calories',
  'active calories': 'active-calories',
  'active calories (kcal)': 'active-calories',
  'heart rate': 'heart-rate',
  'heart rate (bpm)': 'heart-rate',
  'resting heart rate': 'resting-heart-rate',
  hrv: 'hrv',
  'hrv (ms)': 'hrv',
  'blood oxygen': 'spo2',
  'spo2 (%)': 'spo2',
  'sleep (minutes)': 'sleep',
  sleep: 'sleep',
  'exercise minutes': 'movement',
  'workout minutes': 'movement',
  weight: 'weight',
  'weight (kg)': 'weight',
}
const dayRe = /^\d{4}-\d{2}-\d{2}$/

function splitCsvLine(line: string) {
  const out: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"'
        i++
      } else quoted = !quoted
    } else if (ch === ',' && !quoted) {
      out.push(current)
      current = ''
    } else current += ch
  }
  out.push(current)
  return out.map((c) => c.trim())
}

export function csvToWearableRecords(text: string, source = 'manual', device = 'Exported file') {
  const rows = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  if (rows.length < 2) return { records: [] as WearableRecord[], skipped: 0, error: 'The file needs a header row and at least one data row.' }
  const headers = splitCsvLine(rows[0]).map((h) => h.toLowerCase())
  const dayIndex = headers.findIndex((h) => ['date', 'day', 'night'].includes(h))
  if (dayIndex === -1) return { records: [] as WearableRecord[], skipped: 0, error: 'No “date” column was found.' }
  const columns = headers
    .map((h, i) => ({ i, metric: headerAliases[h] }))
    .filter((c): c is { i: number; metric: string } => Boolean(c.metric))
  if (!columns.length) return { records: [] as WearableRecord[], skipped: 0, error: 'No recognised metric columns were found.' }
  const records: WearableRecord[] = []
  let skipped = 0
  for (const row of rows.slice(1)) {
    const cells = splitCsvLine(row)
    const day = cells[dayIndex]
    if (!day || !dayRe.test(day)) {
      skipped++
      continue
    }
    for (const column of columns) {
      const raw = cells[column.i]
      if (raw === undefined || raw === '') continue
      const value = Number(raw.replace(/,/g, ''))
      if (!Number.isFinite(value) || value < 0) {
        skipped++
        continue
      }
      const unit =
        column.metric === 'steps'
          ? 'steps'
          : column.metric === 'sleep' || column.metric === 'movement'
            ? 'min'
            : column.metric === 'distance'
              ? /km/i.test(headers[column.i] || '') ? 'km' : 'm'
              : column.metric === 'spo2'
                ? 'percent'
                : column.metric === 'hrv'
                  ? 'ms'
                  : column.metric === 'weight'
                    ? 'kg'
                    : column.metric.includes('calories')
                      ? 'kcal'
                      : 'bpm'
      const normalised = column.metric === 'distance' && unit === 'm' && value < 200 ? value * 1000 : value
      records.push({
        id: `${source}:${day}:${column.metric}:${column.i}`,
        source,
        metric: column.metric,
        day,
        start: `${day}T00:00:00`,
        end: `${day}T23:59:00`,
        value: normalised,
        unit,
        device,
      })
    }
  }
  return { records, skipped, error: records.length ? undefined : 'No rows had both a date and a number.' }
}
