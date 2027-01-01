import { validUsage } from './records.ts'
import type { Data, Usage } from './model.ts'
import { localDate, dateOf, offset } from './dates.ts'
import { isScheduled } from './growth.ts'
export type Access = 'web' | 'off' | 'denied' | 'connected' | 'error'
interface Device {
  access(): boolean
  settings(): void
  queryUsage(): void
  healthSupported(): boolean
  healthPermissions?(): string[]
  importHealth(date: string): void
  healthSettings(): void
  icon(pkg: string): string
  notifications(): boolean
  requestNotifications(): void
  schedule(payload: string): void
  appTimer?(pkg: string): void
  limitWatch?(payload: string): void
  // What this phone can actually do about a limit rule. Absent means unknown,
  // which is treated as warnings only.
  limitSupport?(): { block?: boolean; nudge?: boolean }
  privateMode?(active: boolean): void
  saveFile(json: string): void
  saveTally?(csv: string): void
  importFile?(mime: string): void
}
declare global {
  interface Window {
    Daybloom?: Device
    bloomBack?: () => boolean
  }
}
export const device = typeof window === 'undefined' ? undefined : window.Daybloom
export function limitSupport(): { block: boolean; nudge: boolean } {
  try {
    const answer = device?.limitSupport?.()
    return { block: answer?.block === true, nudge: answer?.nudge !== false && !!device }
  } catch {
    return { block: false, nudge: false }
  }
}
export const healthSupported = device?.healthSupported?.() === true
// Real, platform-reported permission list. Undefined means the bridge could not
// answer, which is different from "no permissions granted".
export const healthConnect = device?.healthPermissions
  ? { permissions: () => { try { return device!.healthPermissions!() || [] } catch { return [] } } }
  : undefined
export function access(): Access {
  if (!device) return 'web'
  try {
    return device.access() ? 'connected' : 'denied'
  } catch {
    return 'error'
  }
}
export function mergeUsage(d: Data, updates: Record<string, Usage>) {
  const usage = { ...d.usage }
  for (const [stamp, value] of Object.entries(updates)) {
    if (localDate(dateOf(stamp)) !== stamp || !validUsage(value) || value.source !== 'device') continue
    // Android only exposes a rolling window. Keep earlier, more complete days.
    const before = usage[stamp]
    if (
      before?.source === 'device' &&
      before.minutes > value.minutes &&
      (before.updatedAt || 0) >= new Date(stamp + 'T23:59:59').getTime()
    )
      continue
    if (before?.source === 'manual' && !value.minutes) continue
    usage[stamp] = value
  }
  return { ...d, usage }
}
// Habit reminders are expanded for the next seven scheduled days so the
// Android alarm list only needs one-shot alarms. The reminder text stays in
// the alarm intent, never in SharedPreferences.
export function habitReminderOccurrences(data: Data, from: string, days = 7) {
  const out: { at: number; title: string; kind: 1; snooze: number }[] = []
  for (const habit of data.growth.habits) {
    if (!habit.reminder || habit.archived) continue
    for (let i = 0; i < days; i++) {
      const day = offset(from, i)
      if (!isScheduled(habit, day)) continue
      const at = new Date(day + 'T' + habit.reminder.time + ':00').valueOf()
      if (at <= Date.now()) continue
      out.push({ at, title: habit.name, kind: 1, snooze: habit.reminder.snooze ?? 10 })
    }
  }
  return out
}
export function schedule(data: Data) {
  if (!device) return
  const tasks = data.reminders
    ? data.tasks
        .filter((t) => !t.done && t.time)
        .map((t) => ({
          at: new Date(t.day + 'T' + t.time + ':00').valueOf(),
          title: t.title,
          kind: 0 as const,
          snooze: 10,
        }))
        .filter((t) => t.at > Date.now())
        .sort((a, b) => a.at - b.at)
        .slice(0, 24)
    : []
  const habits = data.reminders ? habitReminderOccurrences(data, localDate(), 7).slice(0, 16) : []
  const upcoming = [...tasks, ...habits].sort((a, b) => a.at - b.at).slice(0, 40)
  const timer = data.timer?.endsAt && data.reminders ? data.timer.endsAt : null
  device.schedule(JSON.stringify({ tasks: upcoming, timer }))
}
export function exportBackup(data: Data) {
  const json = JSON.stringify({ ...data, timer: undefined, reminders: false, limitReminders: false }, null, 2)
  if (device) device.saveFile(json)
  else download(json, 'Daybloom-' + localDate() + '.json', 'application/json')
}
/** Browser download of a text file the user asked for. Not used by the Android app. */
export function downloadText(name: string, type: string, text: string) {
  download(text, name, type)
}
export function exportCalendar(ics: string) {
  if (device) device.saveFile(ics)
  else download(ics, 'Daybloom-' + localDate() + '.ics', 'text/calendar;charset=utf-8')
}
export function exportCanvasFile(json: string, title: string) {
  const stem = (title.replace(/[^\w -]+/g, '').trim() || 'Board').slice(0, 60)
  download(json, stem + '-' + localDate() + '.canvas', 'application/json;charset=utf-8')
}
export function exportLedger(csv: string) {
  if (device?.saveTally) device.saveTally(csv)
  else download(csv, 'Tally-' + localDate() + '.csv', 'text/csv;charset=utf-8')
}
function download(contents: string, name: string, type: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([contents], { type }))
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}
