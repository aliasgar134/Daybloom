import type { Usage, UsageApp } from './model.ts'
export type AppLimit = { id: string; name: string; pkg?: string; minutes: number }
export function matches(a: Pick<UsageApp, 'name' | 'pkg'>, b: Pick<UsageApp, 'name' | 'pkg'>) {
  return a.pkg && b.pkg ? a.pkg === b.pkg : a.name.trim().toLowerCase() === b.name.trim().toLowerCase()
}
export function limitStats(limit: AppLimit, usage?: Usage) {
  const matched = usage?.apps.filter((a) => matches(limit, a)) ?? []
  const known = !!matched.length || !!(usage?.source === 'device' && limit.pkg)
  const minutes = matched.reduce((n, a) => n + a.minutes, 0)
  return {
    minutes,
    known,
    reached: known && minutes > 0 && minutes >= limit.minutes,
    left: limit.minutes - minutes,
  }
}
export function validLimits(limits: AppLimit[]) {
  return (
    Array.isArray(limits) &&
    limits.length <= 200 &&
    limits.every(
      (l) =>
        l &&
        typeof l.id === 'string' &&
        /^[A-Za-z0-9_-]{1,96}$/.test(l.id) &&
        typeof l.name === 'string' &&
        !!l.name.trim() &&
        l.name.length <= 250 &&
        Number.isInteger(l.minutes) &&
        l.minutes >= 0 &&
        l.minutes <= 1440 &&
        (!l.pkg || (typeof l.pkg === 'string' && l.pkg.length <= 450)),
    ) &&
    new Set(limits.map((l) => l.id)).size === limits.length
  )
}
