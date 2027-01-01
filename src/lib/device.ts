import { validUsage } from './records.ts'
import type { Data, Usage } from './model.ts'
import { localDate, dateOf } from './dates.ts'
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
export const device = window.Daybloom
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
export function schedule(data: Data) {
  if (!device) return
  const tasks = data.reminders
    ? data.tasks
        .filter((t) => !t.done && t.time)
        .map((t) => ({
          at: new Date(t.day + 'T' + t.time + ':00').valueOf(),
          title: t.title,
        }))
        .filter((t) => t.at > Date.now())
        .sort((a, b) => a.at - b.at)
        .slice(0, 40)
    : []
  const timer = data.timer?.endsAt && data.reminders ? data.timer.endsAt : null
  device.schedule(JSON.stringify({ tasks, timer }))
}
export function exportBackup(data: Data) {
  const json = JSON.stringify({ ...data, timer: undefined, reminders: false, limitReminders: false }, null, 2)
  if (device) device.saveFile(json)
  else download(json, 'Daybloom-' + localDate() + '.json', 'application/json')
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
