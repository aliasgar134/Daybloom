// Turns parsed calendar events into Daybloom tasks with a preview and a
// duplicate check that survives re-importing the same file.
//
// Based on Tiqo's calendar import flow (Tiqotiqo/Tiqo @ 96a1ae6, GPL-3.0-only),
// adapted to Daybloom's task model: no calendar colour, categories from the
// existing list, and a stable id derived from the event uid so a second import
// of the same calendar finds the task it created last time.
import { offset } from './dates.ts'
import { expandIcs, MAX_ICS_CHARS, MAX_ICS_EVENTS, MAX_ICS_OCCURRENCES, parseIcs, type IcsEvent, type IcsOccurrence } from './ics.ts'
import { makeTask, type Category, type Task } from './model.ts'

export type IcsImportOptions = { days?: number; pastDays?: number; category?: Category }
export type IcsImportPlan = {
  /** Tasks to add, oldest first. */
  add: Task[]
  /** Occurrences already in the task list, or repeated inside the same file. */
  duplicates: number
  /** Events whose repeat never lands inside the window. */
  outsideWindow: number
  /** Events skipped because the start is unreadable or uses an unknown time zone. */
  unresolved: number
  /** Added events with no end time in the file; they get a 30-minute placeholder that the note says so. */
  unknownDuration: number
  /** Events without a UID, matched to existing tasks by title instead. */
  withoutUid: number
  /** True when the file was cut at the size, event or occurrence cap. */
  truncated: boolean
  /** Set when the whole file was refused. */
  error?: string
  first: string
  last: string
  events: number
}

export const PLACEHOLDER_MINUTES = 30
export const PLACEHOLDER_NOTE = 'Duration not given in the calendar file; set a length here.'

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

function taskKey(t: { day: string; time: string; title: string }) {
  return `${t.day}|${t.time}|${t.title.trim().toLowerCase()}`
}

/**
 * Builds the preview for one calendar file. Nothing is written yet.
 *
 * Identity: an event with a UID is a duplicate only when the task with the same
 * `uid + occurrence` id exists, so two different events with the same title and
 * time both import. Only events without a UID fall back to matching by day,
 * time and title.
 */
export function planIcsImport(raw: string, tasks: Task[], today: string, options: IcsImportOptions = {}): IcsImportPlan {
  const empty = { add: [], duplicates: 0, outsideWindow: 0, unresolved: 0, unknownDuration: 0, withoutUid: 0, first: '', last: '', events: 0 }
  if (raw.length > MAX_ICS_CHARS) return { ...empty, truncated: true, error: 'That calendar file is too large to read here.' }
  const days = Math.max(1, Math.min(370, options.days ?? 60))
  const pastDays = Math.max(0, Math.min(60, options.pastDays ?? 7))
  const from = offset(today, -pastDays)
  const to = offset(today, days)
  const events: IcsEvent[] = parseIcs(raw)
  const readable = events.filter((e) => e.startDay)
  const occurrences: IcsOccurrence[] = expandIcs(readable, from, to)
  const takenIds = new Set(tasks.map((t) => t.id))
  const titleKeys = new Set(tasks.map(taskKey))
  const add: Task[] = []
  let duplicates = 0
  let unknownDuration = 0
  let withoutUid = 0
  const expanded = new Set(occurrences.map((o) => o.uid))
  const outsideWindow = readable.filter((e) => !expanded.has(e.uid)).length
  for (const occ of occurrences) {
    if (occ.day < from || occ.day > to) continue
    const title = clampText(occ.title || 'Untitled event', 160)
    const time = occ.allDay ? '' : occ.time
    const id = 'ics-' + stableId(occ.uid + '|' + occ.key)
    if (!occ.hasUid) {
      withoutUid++
      const key = taskKey({ day: occ.day, time, title })
      if (titleKeys.has(key)) {
        duplicates++
        continue
      }
      titleKeys.add(key)
    }
    if (takenIds.has(id)) {
      duplicates++
      continue
    }
    takenIds.add(id)
    const known = occ.allDay || occ.durationKnown
    if (!known) unknownDuration++
    const span = (occ.spanDays - 1) * 1440 + (occ.endTime ? toMinutes(occ.endTime) : 0) - toMinutes(occ.time || '00:00')
    const minutes = occ.allDay ? PLACEHOLDER_MINUTES : !known ? PLACEHOLDER_MINUTES : Math.max(15, Math.min(720, span))
    const note = [occ.notes, occ.location ? `At ${occ.location}` : '', !known ? PLACEHOLDER_NOTE : '']
      .filter(Boolean)
      .join('\n')
    add.push(
      makeTask(
        {
          id,
          title,
          day: occ.day,
          time,
          duration: minutes,
          durationEstimated: !known || occ.allDay ? true : undefined,
          notes: note.replace(/\r/g, '').trim().slice(0, 1500),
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
    unresolved: events.length - readable.length,
    unknownDuration,
    withoutUid,
    truncated: events.length >= MAX_ICS_EVENTS || occurrences.length >= MAX_ICS_OCCURRENCES,
    first: add[0]?.day ?? '',
    last: add[add.length - 1]?.day ?? '',
    events: events.length,
  }
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** Applies a plan to a task list. Existing tasks are never changed, only ids already present are skipped. */
export function applyIcsImport(tasks: Task[], plan: IcsImportPlan): Task[] {
  const ids = new Set(tasks.map((t) => t.id))
  const added = plan.add.filter((t) => !ids.has(t.id))
  return [...tasks, ...added]
}
