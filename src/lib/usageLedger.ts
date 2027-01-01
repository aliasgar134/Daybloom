// Replays Android UsageEvents into per-day truth. Pure TypeScript so the rules can
// be tested on a laptop; ForegroundLedger.java is a line-for-line port of this
// file, and its host test is labelled as not executed where no JDK is available.
//
// Rules, in plain words:
// - Device time is the wall-clock union of time when the screen is on, unlocked,
//   and at least one activity is resumed. Two apps visible in split screen for
//   60 minutes is 60 device minutes.
// - App time is per app: the time that app had at least one resumed activity.
//   Apps can overlap, so app minutes may add up to more than device minutes.
// - A resume of an activity that is already resumed changes nothing (dedupe).
//   Moving between two activities of the same app is not a new open.
// - An open is an app going from no resumed activity to one, while the device is
//   interactive and unlocked. It is an estimate: the system can drop events.
// - Nothing is counted outside [from, to]. Screen-off and locked time is never counted.
// - Reboot and shutdown end every resumed activity.
// - If no event before `from` was seen, the first day is marked partial: the state
//   at the start of the day is unknown, so its totals may be low.

export type LedgerKind =
  | 'resume'
  | 'pause'
  | 'stop'
  | 'on'
  | 'off'
  | 'lock'
  | 'unlock'
  | 'startup'
  | 'shutdown'
export type LedgerEvent = { t: number; kind: LedgerKind; pkg?: string; cls?: string }
export type LedgerDay = {
  date: string
  deviceMs: number
  apps: Record<string, { ms: number; opens: number }>
  // Per app, visible milliseconds in each local hour. Sums to the app's ms.
  appHourlyMs: Record<string, number[]>
  hourlyMs: number[]
  pickups: number
  partial: boolean
}
export type LedgerOptions = { from: number; to: number; secureAtBoot?: boolean; clock?: LedgerClock }
export type LedgerClock = (t: number) => { date: string; hour: number; nextHour: number }

const kinds: LedgerKind[] = ['resume', 'pause', 'stop', 'on', 'off', 'lock', 'unlock', 'startup', 'shutdown']
const pad = (n: number) => String(n).padStart(2, '0')

export function localClock(t: number) {
  const d = new Date(t)
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const next = new Date(t)
  next.setMinutes(0, 0, 0)
  next.setHours(next.getHours() + 1)
  const nextHour = next.getTime() > t ? next.getTime() : t + 3_600_000
  return { date, hour: d.getHours(), nextHour }
}

function validEvent(e: LedgerEvent) {
  return (
    e &&
    Number.isSafeInteger(e.t) &&
    e.t >= 0 &&
    kinds.includes(e.kind) &&
    (e.pkg === undefined || (typeof e.pkg === 'string' && e.pkg.length > 0 && e.pkg.length <= 450)) &&
    (e.cls === undefined || (typeof e.cls === 'string' && e.cls.length <= 450))
  )
}

export function replayUsage(events: LedgerEvent[], opts: LedgerOptions): Record<string, LedgerDay> {
  const clock = opts.clock ?? localClock
  const { from, to } = opts
  const days: Record<string, LedgerDay> = {}
  const dayAt = (date: string) =>
    (days[date] ??= {
      date,
      deviceMs: 0,
      apps: {},
      appHourlyMs: {},
      hourlyMs: new Array(24).fill(0),
      pickups: 0,
      partial: false,
    })
  const appAt = (day: LedgerDay, pkg: string) => (day.apps[pkg] ??= { ms: 0, opens: 0 })
  const hourlyAt = (day: LedgerDay, pkg: string) => (day.appHourlyMs[pkg] ??= new Array(24).fill(0))

  const activities = new Set<string>() // pkg + NUL + class
  const counts = new Map<string, number>() // resumed activities per package
  let interactive = true
  let locked = false
  const secureAtBoot = opts.secureAtBoot ?? true
  let hasSeenUnlock = false
  let last: number | null = null
  let seenBeforeFrom = false

  const inc = (pkg: string) => {
    const before = counts.get(pkg) ?? 0
    counts.set(pkg, before + 1)
    return before === 0
  }
  const dec = (pkg: string) => {
    const before = counts.get(pkg) ?? 0
    if (before <= 1) counts.delete(pkg)
    else counts.set(pkg, before - 1)
  }
  const removeActivity = (pkg: string, cls?: string) => {
    for (const key of [...activities]) {
      const [p, c] = key.split('\u0000')
      if (p !== pkg || (cls !== undefined && c !== cls)) continue
      activities.delete(key)
      dec(pkg)
    }
  }
  const clear = () => {
    activities.clear()
    counts.clear()
  }

  const advance = (until: number) => {
    if (last === null) return
    const start = Math.max(last, from)
    const end = Math.min(until, to)
    if (start >= end || !interactive || locked || counts.size === 0) return
    let at = start
    while (at < end) {
      const c = clock(at)
      const stop = Math.min(c.nextHour, end)
      const span = stop - at
      const day = dayAt(c.date)
      day.deviceMs += span
      day.hourlyMs[c.hour] += span
      for (const pkg of counts.keys()) {
        appAt(day, pkg).ms += span
        hourlyAt(day, pkg)[c.hour] += span
      }
      at = stop
    }
  }

  const sorted = events
    .filter(validEvent)
    .map((e, i) => ({ e, i }))
    .sort((a, b) => a.e.t - b.e.t || a.i - b.i)
    .map((x) => x.e)

  for (const e of sorted) {
    if (e.t > to) break
    if (e.t <= from) seenBeforeFrom = true
    advance(e.t)
    last = e.t
    const inWindow = e.t >= from
    switch (e.kind) {
      case 'resume': {
        if (!e.pkg) break
        const key = e.pkg + '\u0000' + (e.cls ?? '')
        if (activities.has(key)) break // repeated transition
        activities.add(key)
        if (inc(e.pkg) && inWindow && interactive && !locked) {
          appAt(dayAt(clock(e.t).date), e.pkg).opens++
        }
        break
      }
      case 'pause':
      case 'stop':
        if (e.pkg) removeActivity(e.pkg, e.cls)
        break
      case 'on':
        interactive = true
        break
      case 'off':
        interactive = false
        hasSeenUnlock = false
        break
      case 'lock':
        locked = true
        break
      case 'unlock':
        if (inWindow && (locked || !interactive || !hasSeenUnlock)) dayAt(clock(e.t).date).pickups++
        hasSeenUnlock = true
        interactive = true
        locked = false
        break
      case 'startup':
        clear()
        interactive = true
        locked = secureAtBoot
        hasSeenUnlock = false
        break
      case 'shutdown':
        clear()
        interactive = false
        break
    }
  }
  advance(to)

  // Without any event at or before the window start, the first day's state is unknown.
  if (from < to && !seenBeforeFrom) dayAt(clock(from).date).partial = true
  return days
}

/** Whole minutes for display. Device and app minutes are rounded separately,
 * so app minutes can add up to more than the device total. */
export function minutesOf(ms: number) {
  return Math.round(ms / 60_000)
}
