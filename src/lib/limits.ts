import type { Usage, UsageApp } from './model.ts'

// A limit is when Daybloom should speak up about an app. A rule is what the
// phone does about it. A rule never hides an app from the owner: access can
// always be restored from Daybloom in a few taps, and nothing here tries to
// stop the app from being uninstalled or changed.
export type LimitWindow = { from: number; to: number } // minutes from midnight, to > from
export type LimitRule = 'remind' | 'nudge' | 'block'
export type AppLimit = {
  id: string
  name: string
  pkg?: string
  minutes: number
  // Most minutes allowed in any one local hour. Needs per-app hourly data on the phone.
  hourMinutes?: number
  // Estimated app opens allowed per day. Zero or missing means no opens check.
  // With minutes 0 and opens above 0 the limit is opens-only.
  opens?: number
  // Days this limit applies on, 0 = Sunday. Missing means every day.
  days?: number[]
  // Minutes from midnight when the limit is active. Missing means all day.
  windows?: LimitWindow[]
  // How strongly Daybloom reacts once the limit is reached.
  rule?: LimitRule
  // How long a reached rule stays in force before it changes back to a warning.
  cooldownMinutes?: number
  // The moment a temporary release stops being valid, as a millisecond stamp.
  releasedUntil?: number
  // A user-chosen essential utility (for example a dialer or maps). Daybloom never
  // pauses or blocks it; at most it reminds. The user decides which apps are essential.
  essential?: boolean
}

export const limitRules: { id: LimitRule; label: string; note: string }[] = [
  {
    id: 'remind',
    label: 'Remind me',
    note: 'A notification when you pass the limit. Nothing else changes.',
  },
  {
    id: 'nudge',
    label: 'Pause reminder',
    note: 'An optional pause inside Daybloom. Other apps remain available.',
  },
  {
    id: 'block',
    label: 'Block preference',
    note: 'This build offers reminders only. For device restrictions use Android Digital Wellbeing.',
  },
]

export function matches(a: Pick<UsageApp, 'name' | 'pkg'>, b: Pick<UsageApp, 'name' | 'pkg'>) {
  return a.pkg && b.pkg ? a.pkg === b.pkg : a.name.trim().toLowerCase() === b.name.trim().toLowerCase()
}
// Explicit name search is useful for manual lookups. Applying a rule or an
// exemption requires the same identity kind on both sides.
export function sameApp(a: Pick<UsageApp,'name'|'pkg'>,b: Pick<UsageApp,'name'|'pkg'>) {
  return Boolean(a.pkg)===Boolean(b.pkg) && matches(a,b)
}
/** Zero alone means a day away. With a different threshold it disables daily minutes. */
export function hasTimeLimit(limit: AppLimit) {
  return limit.minutes > 0 || (!(limit.opens && limit.opens > 0) && !(limit.hourMinutes && limit.hourMinutes > 0))
}
export function limitProgress(limit: AppLimit, usage?: Usage) {
  const matched = usage?.apps.filter((a) => sameApp(limit, a)) ?? []
  const completeList = usage?.source==='device' && !usage.partial && usage.apps.length < 40 && usage.apps.every(a=>!!a.pkg)
  const known = matched.length>0 || !!(completeList && limit.pkg)
  const minutes = matched.reduce((n, a) => n + a.minutes, 0)
  // Opens are summed across matched rows. Missing opens count as unknown, not zero.
  const opensKnown = !usage?.partial && matched.length>0 && matched.every((a) => Number.isSafeInteger(a.opens) && (a.opens??-1)>=0)
  const opens = matched.reduce((n, a) => n + (a.opens ?? 0), 0)
  // Hour peak is the most minutes any single hour had, summed over matched apps.
  // Unknown unless every matched app reports hours, so a partial picture never fires.
  const hourly = !usage?.partial && matched.length && matched.every((a) => Array.isArray(a.hourly) && a.hourly.length===24 && a.hourly.every(n=>Number.isInteger(n)&&n>=0&&n<=60)) ? matched : undefined
  const hourPeak = hourly
    ? Math.max(...Array.from({ length: 24 }, (_, h) => hourly.reduce((n, a) => n + (a.hourly?.[h] ?? 0), 0)))
    : undefined
  const timeReached = hasTimeLimit(limit) && minutes > 0 && minutes >= limit.minutes
  const opensReached = !!limit.opens && limit.opens > 0 && opensKnown && opens >= limit.opens
  const hourReached = !!limit.hourMinutes && limit.hourMinutes > 0 && hourPeak !== undefined && hourPeak >= limit.hourMinutes
  return {
    minutes,
    opens,
    opensKnown,
    hourPeak,
    hourKnown: hourPeak !== undefined,
    known,
    timeReached, opensReached, hourReached,
    reached: known && (timeReached || opensReached || hourReached),
    left: limit.minutes - minutes,
  }
}

// Retain the original summary shape for consumers outside Focus.
export function limitStats(limit: AppLimit, usage?: Usage) {
  const { minutes,opens,opensKnown,hourPeak,hourKnown,known,reached,left }=limitProgress(limit,usage)
  return {minutes,opens,opensKnown,hourPeak,hourKnown,known,reached,left}
}

// ------------------------------------------------------------ schedules ---
const weekdays = [0, 1, 2, 3, 4, 5, 6]
export function limitDays(limit: AppLimit) {
  const days = limit.days?.filter((d) => weekdays.includes(d))
  return days?.length ? [...new Set(days)].sort() : weekdays
}
export function limitWindows(limit: AppLimit): LimitWindow[] {
  const list = limit.windows?.filter((w) => validWindow(w)) ?? []
  return list.length ? list : [{ from: 0, to: 1440 }]
}
function validWindow(w: unknown): w is LimitWindow {
  if (!w || typeof w !== 'object') return false
  const { from, to } = w as LimitWindow
  return (
    Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to <= 1440
  )
}
/** True when the limit is scheduled for this weekday and time of day. */
export function limitActiveAt(limit: AppLimit, at: Date = new Date()) {
  const minute = at.getHours() * 60 + at.getMinutes()
  if (!limitDays(limit).includes(at.getDay())) return false
  return limitWindows(limit).some((w) => minute >= w.from && minute < w.to)
}
export function windowText(w: LimitWindow) {
  const label = (m: number) =>
    m === 1440 ? '24:00' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
  if (w.from === 0 && w.to === 1440) return 'All day'
  return `${label(w.from)}–${label(w.to)}`
}
export const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export function scheduleText(limit: AppLimit) {
  const days = limitDays(limit)
  const everyDay = days.length === 7
  const dayLabel = everyDay ? 'Every day' : days.map((d) => dayNames[d]).join(' ')
  const windows = limitWindows(limit).map(windowText).join(', ')
  return `${dayLabel} · ${windows}`
}

// ----------------------------------------------------------- enforcement ---
// What Daybloom can actually do about a rule on this phone. Reported by the
// Android bridge at runtime; a missing answer is treated as "not supported".
export type LimitSupport = { block: boolean; nudge: boolean }
export type LimitState = 'off' | 'idle' | 'over' | 'released' | 'cooldown'
export type LimitDecision = {
  state: LimitState
  // What actually happens right now, which may be weaker than the rule asked for.
  enforced: LimitRule
  // True when the rule asked for more than this phone can do.
  degraded: boolean
  note: string
}

// How long a temporary release lasts before the honest enforcement comes back.
export const defaultReleaseMinutes = 10
// A block that has been passed stays in force for at least this long so a
// single overshoot is not dismissed by refreshing the screen.
export const defaultCooldownMinutes = 15

export function ruleFor(limit: AppLimit): LimitRule {
  return limit.rule === 'block' || limit.rule === 'nudge' ? limit.rule : 'remind'
}
/** The strongest rule this phone can really apply. Never stronger than asked. */
export function enforcedRule(limit: AppLimit, support?: LimitSupport): LimitRule {
  if (limit.essential) return 'remind'
  const rule = ruleFor(limit)
  if (rule === 'remind') return 'remind'
  if (rule === 'nudge') return support?.nudge === true ? 'nudge' : 'remind'
  return support?.block ? 'block' : 'remind'
}
export function releaseActive(limit: AppLimit, now: number = Date.now()) {
  return typeof limit.releasedUntil === 'number' && limit.releasedUntil > now && limit.releasedUntil-now<=86400000
}
export function cooldownActive(limit: AppLimit, usage: Usage | undefined, now: number = Date.now()) {
  if (!limit.cooldownMinutes) return false
  const reached = limitStats(limit, usage).reached
  if (!reached) return false
  // An older usage record has no reliable anchor for a cooldown. Never
  // invent one from an absent or future timestamp.
  const stamp = usage?.updatedAt ?? 0
  if (!stamp || stamp>now) return false
  return now - stamp < limit.cooldownMinutes * 60_000
}
/**
 * The single place that decides what a limit does right now. The UI, the
 * Android job and the tests all read this, so the app never promises more than
 * the phone can enforce.
 */
export function limitDecision(
  limit: AppLimit,
  usage: Usage | undefined,
  support?: LimitSupport,
  now: number = Date.now(),
): LimitDecision {
  const active = limitActiveAt(limit, new Date(now))
  const stats = limitStats(limit, usage)
  const asked = ruleFor(limit)
  const enforced = enforcedRule(limit, support)
  const degraded = enforced !== asked
  if (limit.essential && asked !== 'remind' && stats.reached && active)
    return { state: 'over', enforced: 'remind', degraded, note: 'Essential app: reminders only. Never paused or blocked.' }
  if (!active) return { state: 'off', enforced, degraded, note: 'Outside this limit’s schedule.' }
  if (releaseActive(limit, now))
    return { state: 'released', enforced, degraded, note: 'Temporarily released by you. It returns when the timer ends.' }
  if (!stats.known)
    return { state: 'idle', enforced, degraded, note: 'No app time logged for this limit yet.' }
  if (!stats.reached) return { state: 'idle', enforced, degraded, note: '' }
  if (enforced === 'remind') return { state: 'over', enforced, degraded, note: 'Over the limit. Reminders only.' }
  if (cooldownActive(limit, usage, now))
    return { state: 'cooldown', enforced, degraded, note: 'In a cooldown period after the limit was passed.' }
  return { state: 'over', enforced, degraded, note: enforced === 'block' ? 'Blocked on this phone.' : 'Pause screen shown.' }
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
        (!l.pkg || (typeof l.pkg === 'string' && l.pkg.length <= 450)) &&
        (l.opens === undefined || (Number.isInteger(l.opens) && l.opens >= 0 && l.opens <= 500)) &&
        (l.hourMinutes === undefined || (Number.isInteger(l.hourMinutes) && l.hourMinutes >= 1 && l.hourMinutes <= 60)) &&
        (l.days === undefined ||
          (Array.isArray(l.days) && l.days.length <= 7 && l.days.every((d) => weekdays.includes(d)))) &&
        (l.windows === undefined ||
          (Array.isArray(l.windows) && l.windows.length <= 8 && l.windows.every(validWindow))) &&
        (l.rule === undefined || l.rule === 'remind' || l.rule === 'nudge' || l.rule === 'block') &&
        (l.essential === undefined || typeof l.essential === 'boolean') &&
        (l.cooldownMinutes === undefined ||
          (Number.isInteger(l.cooldownMinutes) && l.cooldownMinutes >= 0 && l.cooldownMinutes <= 240)) &&
        (l.releasedUntil === undefined ||
          (typeof l.releasedUntil === 'number' && Number.isFinite(l.releasedUntil) && l.releasedUntil > 0)),
    ) &&
    new Set(limits.map((l) => l.id)).size === limits.length
  )
}
