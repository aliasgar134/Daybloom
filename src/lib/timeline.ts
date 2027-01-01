// A 24-hour view of one day. It shows what was measured and marks what was not.
// It never invents a total: a missing hour is "unknown", not zero.
import type { LedgerDay } from './usageLedger.ts'
import type { Usage } from './model.ts'

export type HourRow = {
  hour: number
  status: 'measured' | 'unknown' | 'none'
  // Null when the device total for the hour is not known. It is never shown as zero.
  deviceMinutes: number | null
  apps: { name: string; minutes: number }[]
  // True when the app minutes in this hour add up to more than the device minutes,
  // which happens when apps are used at the same time (for example split screen).
  overlap: boolean
}

/** Builds 24 rows from the per-app hourly data on a day's usage record. */
export function dayTimeline(usage: Usage | undefined): HourRow[] {
  const rows: HourRow[] = []
  for (let hour = 0; hour < 24; hour++) {
    if (!usage) {
      rows.push({ hour, status: 'unknown', deviceMinutes: null, apps: [], overlap: false })
      continue
    }
    const withHours = usage.apps.filter((a) => Array.isArray(a.hourly) && a.hourly.length === 24)
    if (!withHours.length) {
      // The day has totals but no per-hour data: every hour is unknown, not zero.
      rows.push({ hour, status: 'unknown', deviceMinutes: null, apps: [], overlap: false })
      continue
    }
    const apps = withHours
      .map((a) => ({ name: a.name, minutes: a.hourly![hour] }))
      .filter((a) => a.minutes > 0)
      .sort((a, b) => b.minutes - a.minutes)
    const appSum = apps.reduce((n, a) => n + a.minutes, 0)
    // Per-app hours do not carry device time, so deviceMinutes stays null here.
    rows.push({ hour, status: apps.length ? 'measured' : 'none', deviceMinutes: null, apps, overlap: appSum > 60 })
  }
  return rows
}

/** Keeps the ledger's device hours when they exist: exact, and no app rows are needed. */
export function deviceHours(day: LedgerDay | undefined): (number | null)[] {
  if (!day) return new Array(24).fill(null)
  return day.hourlyMs.map((ms) => Math.round(ms / 60_000))
}
