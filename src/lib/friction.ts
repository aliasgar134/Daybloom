// Useful friction inside Daybloom. Every card is voluntary, offline, and bounded.
// Nothing here requires food, exercise, a friend, or a payment, and nothing here opens
// a link or another app.
import type { Data, Health, Task } from './model.ts'
import { offset } from './dates.ts'

export const maxParked = 200
export const maxParkedText = 280
export const maxIntents = 500
export const waterStepMl = 250
export const maxWaterMl = 5000
export const intentTags = ['work', 'study', 'rest', 'boredom', 'social', 'other'] as const
export type IntentTag = (typeof intentTags)[number]
export type ParkedNote = { id: string; text: string; at: number; reviewed: boolean }
export type Intent = { t: number; tag: IntentTag }

/** The most pressing open task for today, or the oldest overdue one. Important first. */
export function priorityTask(tasks: Task[], today: string): Task | null {
  const open = tasks.filter((t) => !t.done && t.day <= today)
  if (!open.length) return null
  open.sort((a, b) => Number(b.important) - Number(a.important) || a.day.localeCompare(b.day) || a.time.localeCompare(b.time))
  return open[0]
}

/** Adds one water step to today's record, never above the cap. */
export function addWater(health: Record<string, Health>, today: string, ml = waterStepMl): Record<string, Health> {
  const current = health[today] ?? {}
  const next = Math.min(maxWaterMl, (current.water ?? 0) + ml)
  return { ...health, [today]: { ...current, water: next } }
}

/** Saves a curiosity for later. It is stored as plain text and never opened. */
export function parkNote(list: ParkedNote[], text: string, now: number, id: string) {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return { ok: false as const, list, reason: 'Write a few words to park.' }
  if (clean.length > maxParkedText) return { ok: false as const, list, reason: `Keep it under ${maxParkedText} characters.` }
  if (list.length >= maxParked) return { ok: false as const, list, reason: 'The parking lot is full. Review or remove some items.' }
  return { ok: true as const, list: [{ id, text: clean, at: now, reviewed: false }, ...list], reason: '' }
}

export function setParkedReviewed(list: ParkedNote[], id: string, reviewed: boolean) {
  return list.map((n) => (n.id === id ? { ...n, reviewed } : n))
}

/** Low-energy evening: after 21:00, or after 18:00 when the check-in says very low or low. */
export function windDownActive(at: Date, energy?: number) {
  const hour = at.getHours()
  return hour >= 21 || (hour >= 18 && typeof energy === 'number' && energy >= 1 && energy <= 2)
}

/** Up to three open tasks for tomorrow first, then the next open ones. Tomorrow is a plan,
 * not a promise: the user chooses what stays. */
export function tomorrowPlan(tasks: Task[], today: string, limit = 3): Task[] {
  const tomorrow = offset(today, 1)
  const open = tasks.filter((t) => !t.done)
  open.sort((a, b) => {
    const aTomorrow = a.day === tomorrow ? 0 : 1
    const bTomorrow = b.day === tomorrow ? 0 : 1
    return aTomorrow - bTomorrow || Number(b.important) - Number(a.important) || a.day.localeCompare(b.day) || a.time.localeCompare(b.time)
  })
  return open.slice(0, limit)
}

export function recordIntent(list: Intent[], tag: IntentTag, now: number): Intent[] {
  return [{ t: now, tag }, ...list].slice(0, maxIntents)
}

/** A weekly summary of the tags you chose when asking for breaks. Counts only, with a
 * sample size. Under five tags, it says there is not enough yet. */
export function weeklyIntentSummary(list: Intent[], now: number) {
  const since = now - 7 * 24 * 3600_000
  const recent = list.filter((i) => i.t >= since && i.t <= now)
  const byTag = Object.fromEntries(intentTags.map((t) => [t, 0])) as Record<IntentTag, number>
  const byHour = new Array(24).fill(0) as number[]
  for (const i of recent) {
    byTag[i.tag]++
    byHour[new Date(i.t).getHours()]++
  }
  const total = recent.length
  const peakCount = Math.max(0, ...byHour)
  const peakHour = peakCount > 0 ? byHour.indexOf(peakCount) : null
  const top = intentTags.reduce((a, b) => (byTag[b] > byTag[a] ? b : a), intentTags[0])
  return {
    total,
    byTag,
    peakHour,
    peakCount,
    topTag: total >= 5 ? top : null,
    enough: total >= 5,
  }
}

export function summaryText(s: ReturnType<typeof weeklyIntentSummary>) {
  if (!s.enough) return `Not enough tagged breaks yet: ${s.total} of the 5 needed this week. Tags are optional.`
  const hour = s.peakHour === null ? '' : ` Most were asked for around ${String(s.peakHour).padStart(2, '0')}:00.`
  return `${s.total} tagged breaks this week. Most common tag: ${s.topTag} (${s.byTag[s.topTag!]}).${hour} These are patterns in your own tags, not proof of cause.`
}

export function dataForWindDown(data: Data, today: string) {
  return { energy: data.health[today]?.energy }
}
