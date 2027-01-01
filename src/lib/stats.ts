import { lastDays, offset, formatDate } from './dates.ts'
import type { Data, Usage, UsageApp, Health } from './model.ts'
export function average(values: (number | undefined)[]) {
  const valid = values.filter((v): v is number => Number.isFinite(v))
  return valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : undefined
}
export function phoneStats(d: Data, stamp: string, week: boolean) {
  const days = lastDays(stamp, week ? 7 : 1)
  const usage = d.usage[stamp]
  const logs = days.map((day) => d.usage[day]).filter((u): u is Usage => Boolean(u))
  const prev = days.map((day) => d.usage[offset(day, -days.length)]).filter((u): u is Usage => Boolean(u))
  const mean = average(logs.map((l) => l.minutes))
  const previous = average(prev.map((l) => l.minutes))
  const change = mean !== undefined && previous ? Math.round((mean / previous - 1) * 100) : undefined
  const counts = new Map<string, UsageApp>()
  for (const log of logs) {
    for (const app of log.apps) {
      const key = app.pkg || app.name.trim().toLowerCase()
      counts.set(key, { ...app, minutes: (counts.get(key)?.minutes || 0) + app.minutes })
    }
  }
  const total = logs.reduce((n, l) => n + l.minutes, 0)
  const apps = [...counts.values()].sort((a, b) => b.minutes - a.minutes).filter((a) => a.minutes > 0)
  const pickups = average(logs.map((l) => l.pickups))
  return {
    apps,
    minutes: Math.round(mean ?? 0),
    total,
    pickups: pickups === undefined ? undefined : Math.round(pickups),
    usage,
    change,
    days,
    count: logs.length,
    previousCount: prev.length,
    points: week
      ? days.map((day) => ({
          day,
          value: d.usage[day]?.minutes,
          label: formatDate(day, { weekday: 'short' }),
        }))
      : (usage?.hourly?.map((value, h) => ({
          day: '',
          value,
          label: (h % 12 || 12) + (h >= 12 ? ' PM' : ' AM'),
        })) ?? []),
  }
}
export function averageHealth(d: Data, stamp: string, key: keyof Health, n = 7) {
  return average(lastDays(stamp, n).map((day) => d.health[day]?.[key]))
}
export function trend(values: (number | undefined)[], fallback = 30) {
  const max = Math.max(...values.map((n) => n ?? 0))
  const target = max || fallback
  const unit = target <= 12 ? 1 : target <= 30 ? 5 : target <= 60 ? 10 : target <= 120 ? 30 : 60
  return Math.ceil(target / (unit * 3)) * unit * 3
}
export function busiest(hourly?: number[]) {
  if (!hourly?.length || !Math.max(...hourly)) return null
  const value = Math.max(...hourly)
  const hour = hourly.indexOf(value)
  return { hour, value, label: (hour % 12 || 12) + (hour < 12 ? ' AM' : ' PM') }
}

// Sleep is logged on the morning after phone use. Pair adjacent days first,
// then split close to the median without putting equal totals in both groups.
export function sleepByScreenTime(data: Data, stamp: string) {
  const pairs = lastDays(stamp, 14)
    .flatMap((day) => {
      const screen = data.usage[offset(day, -1)]?.minutes
      const sleep = data.health[day]?.sleep
      return screen == null || sleep == null ? [] : [{ screen, sleep }]
    })
    .sort((a, b) => a.screen - b.screen)
  const n = pairs.length
  let split = 0
  for (let index = 3; index <= n - 3; index++) {
    if (pairs[index - 1].screen === pairs[index].screen) continue
    if (!split || Math.abs(index - n / 2) < Math.abs(split - n / 2)) split = index
  }
  if (!split) return null
  const group = (start: number, end: number) => ({
    count: end - start,
    sleep: Math.round(average(pairs.slice(start, end).map((p) => p.sleep))!),
  })
  return { count: n, cutoff: pairs[split - 1].screen, shorter: group(0, split), longer: group(split, n) }
}
