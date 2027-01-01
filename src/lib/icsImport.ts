// Turns parsed calendar events into Daybloom tasks with a preview and a
// duplicate check that survives re-importing the same file.
//
// Based on Tiqo's calendar import flow (Tiqotiqo/Tiqo @ 96a1ae6, GPL-3.0-only),
// adapted to Daybloom's task model: no calendar colour, categories from the
// existing list, and a stable id derived from the event uid so a second import
// of the same calendar finds the task it created last time.
import { offset } from './dates.ts'
import { expandIcs, parseIcs, type IcsEvent, type IcsOccurrence } from './ics.ts'
import { makeTask, type Category, type Task } from './model.ts'

export type IcsImportOptions = { days?: number; pastDays?: number; category?: Category }
export type IcsImportPlan = {
  /** Tasks to add, oldest first. */
  add: Task[]
  /** Occurrences already in the task list. */
  duplicates: number
  /** Occurrences outside the import window. */
  outsideWindow: number
  first: string
  last: string
  events: number
}

const clampText = (v: string, max: number) => v.replace(/\s+/g, ' ').trim().slice(0, max)

/** A small stable string hash so a repeat import maps to the same task id. */
export function stableId(input: string) {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return ((h2 >>> 0) * 4294967296 + (h1 >>> 0)).toString(36)
}

function minutesBetween(start: string, end: string) {
  if (!start || !end) return 0
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)
  const diff = eh * 60 + em - (sh * 60 + sm)
  return diff > 0 ? diff : 0
}

function taskKey(t: { day: string; time: string; title: string }) {
  return `${t.day}|${t.time}|${t.title.trim().toLowerCase()}`
}

/** Builds the preview for one calendar file. Nothing is written yet. */
export function planIcsImport(raw: string, tasks: Task[], today: string, options: IcsImportOptions = {}): IcsImportPlan {
  const days = Math.max(1, Math.min(370, options.days ?? 60))
  const pastDays = Math.max(0, Math.min(60, options.pastDays ?? 7))
  const from = offset(today, -pastDays)
  const to = offset(today, days)
  const events: IcsEvent[] = parseIcs(raw)
  const occurrences: IcsOccurrence[] = expandIcs(events, from, to)
  const seen = new Set(tasks.map(taskKey))
  const takenIds = new Set(tasks.map((t) => t.id))
  const add: Task[] = []
  let duplicates = 0
  const expanded = new Set(occurrences.map((o) => o.uid))
  // Events whose repeat never lands inside the window are reported so the
  // preview can say what it skipped rather than silently dropping it.
  const outsideWindow = events.filter((e) => !expanded.has(e.uid)).length
  for (const occ of occurrences) {
    if (occ.day < from || occ.day > to) continue
    const title = clampText(occ.title || 'Untitled event', 160)
    const time = occ.allDay ? '' : occ.time
    const key = taskKey({ day: occ.day, time, title })
    if (seen.has(key)) {
      duplicates++
      continue
    }
    seen.add(key)
    const notes = clampText([occ.notes, occ.location ? `At ${occ.location}` : ''].filter(Boolean).join('\n'), 1500)
    const minutes = occ.allDay
      ? 30
      : Math.max(15, Math.min(720, minutesBetween(occ.time, occ.endTime) || 30))
    let id = 'ics-' + stableId(occ.uid + '|' + occ.key)
    if (takenIds.has(id)) id = 'ics-' + stableId(occ.uid + '|' + occ.key + '|' + add.length)
    takenIds.add(id)
    add.push(
      makeTask(
        {
          id,
          title,
          day: occ.day,
          time,
          duration: minutes,
          notes,
          category: options.category ?? 'Personal',
          important: false,
        },
        occ.day,
      ),
    )
  }
  add.sort((a, b) => a.day.localeCompare(b.day) || (a.time || '99:99').localeCompare(b.time || '99:99') || a.title.localeCompare(b.title))
  return {
    add,
    duplicates,
    outsideWindow,
    first: add[0]?.day ?? '',
    last: add[add.length - 1]?.day ?? '',
    events: events.length,
  }
}

/** Applies a plan to a task list, skipping anything already present. */
export function applyIcsImport(tasks: Task[], plan: IcsImportPlan): Task[] {
  const ids = new Set(tasks.map((t) => t.id))
  const keys = new Set(tasks.map(taskKey))
  const added = plan.add.filter((t) => !ids.has(t.id) && !keys.has(taskKey(t)))
  return [...tasks, ...added]
}
