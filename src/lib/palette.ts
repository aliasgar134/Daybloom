// The command palette's search and its persisted recent list. Pure functions:
// the UI turns a chosen item into an action, so this module can be tested
// without React or storage.
import { pageNames, type Page } from './pages.ts'
import type { Habit } from './growth.ts'
import type { Note } from './life.ts'
import type { Task } from './model.ts'

export const RECENT_KEY = 'daybloom.v1.palette'
const RECENT_MAX = 8
const QUERY_MAX = 120

export type PaletteAction =
  | { type: 'page'; page: Page }
  | { type: 'task'; id: string }
  | { type: 'note'; id: string }
  | { type: 'habit'; id: string }
  | { type: 'captureTask'; text: string }
  | { type: 'newNote'; title: string }
  | { type: 'focusCapture' }
  | { type: 'exportCalendar' }
  | { type: 'panel'; panel: 'tools' | 'settings' | 'calendarImport' | 'focus' | 'checkin' | 'inbox' }

export type PaletteItem = {
  /** Stable for static commands, so it can be remembered. Dynamic results get a prefix. */
  id: string
  group: 'Recent' | 'Add' | 'Pages' | 'Actions' | 'Tasks' | 'Notes' | 'Habits'
  label: string
  hint?: string
  action: PaletteAction
  /** Only static commands are remembered between sessions. */
  remember: boolean
}

type Inputs = {
  query: string
  tasks: Task[]
  notes: Note[]
  habits: Habit[]
  recent: string[]
  today: string
}

const staticCommands: PaletteItem[] = [
  ...(Object.keys(pageNames) as Page[]).map((page) => ({
    id: `page:${page}`,
    group: 'Pages' as const,
    label: `Go to ${pageNames[page]}`,
    action: { type: 'page', page } as PaletteAction,
    remember: true,
  })),
  { id: 'act:focus-capture', group: 'Actions', label: 'Capture or ask Bloom', hint: 'Focuses the capture box on this page', action: { type: 'focusCapture' }, remember: true },
  { id: 'act:focus', group: 'Actions', label: 'Start focus timer', action: { type: 'panel', panel: 'focus' }, remember: true },
  { id: 'act:checkin', group: 'Actions', label: 'Daily check-in', action: { type: 'panel', panel: 'checkin' }, remember: true },
  { id: 'act:calendar-import', group: 'Actions', label: 'Import a calendar file', action: { type: 'panel', panel: 'calendarImport' }, remember: true },
  { id: 'act:calendar-export', group: 'Actions', label: 'Export tasks as a calendar file', action: { type: 'exportCalendar' }, remember: true },
  { id: 'act:tools', group: 'Actions', label: 'All tools', action: { type: 'panel', panel: 'tools' }, remember: true },
  { id: 'act:inbox', group: 'Actions', label: 'Notifications', action: { type: 'panel', panel: 'inbox' }, remember: true },
  { id: 'act:settings', group: 'Actions', label: 'Settings', action: { type: 'panel', panel: 'settings' }, remember: true },
]

/** Words in the query must all appear, in any order, in the label or hint. Earlier and word-start matches rank higher. */
export function matchScore(text: string, query: string): number | null {
  const q = query.trim().toLowerCase()
  if (!q) return 0
  const hay = text.toLowerCase()
  let score = 0
  for (const token of q.split(/\s+/).filter(Boolean)) {
    const at = hay.indexOf(token)
    if (at < 0) return null
    score += at === 0 ? 0 : hay[at - 1] === ' ' ? 1 : 2
  }
  return score
}

function rank<T>(rows: { item: T; score: number }[], limit: number) {
  return rows
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((r) => r.item)
}

/** Reads the recent list saved by an earlier session. Anything malformed is dropped. */
export function parseRecent(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw) as { recent?: unknown }
    if (!value || typeof value !== 'object' || !Array.isArray(value.recent)) return []
    return value.recent.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 64).slice(0, RECENT_MAX)
  } catch {
    return []
  }
}

export function rememberRecent(recent: string[], id: string): string[] {
  return [id, ...recent.filter((x) => x !== id)].slice(0, RECENT_MAX)
}

export function buildPalette({ query, tasks, notes, habits, recent, today }: Inputs): PaletteItem[] {
  const q = query.slice(0, QUERY_MAX).trim()
  const out: PaletteItem[] = []
  const commands = staticCommands
  const byId = new Map(commands.map((c) => [c.id, c]))

  if (!q) {
    for (const id of recent) {
      const cmd = byId.get(id)
      if (cmd) out.push({ ...cmd, id: `recent:${id}`, group: 'Recent', remember: false })
    }
  } else {
    // Quick capture: what Enter would add, shown first so a plain line becomes a task.
    out.push({
      id: 'add:task',
      group: 'Add',
      label: `Add task “${q}”`,
      hint: 'Dates, times and #tags work, as in the capture box',
      action: { type: 'captureTask', text: q },
      remember: false,
    })
    out.push({
      id: 'add:note',
      group: 'Add',
      label: `New note “${q}”`,
      action: { type: 'newNote', title: q },
      remember: false,
    })
  }

  const commandRows = commands
    .map((item) => ({ item, score: matchScore(item.label + ' ' + (item.hint ?? ''), q) }))
    .filter((r): r is { item: PaletteItem; score: number } => r.score !== null)
  for (const item of rank(commandRows, 30)) out.push(item)

  if (q) {
    const taskRows = tasks
      .map((t): { item: PaletteItem; score: number | null } => ({
        item: {
          id: `task:${t.id}`,
          group: 'Tasks',
          label: t.title || 'Untitled task',
          hint: t.done ? 'done' : t.day ? (t.day === today ? 'today' : t.day) : 'no date',
          action: { type: 'task', id: t.id } as PaletteAction,
          remember: false,
        },
        score: matchScore((t.title || '') + ' ' + t.notes, q),
      }))
      .filter((r): r is { item: PaletteItem; score: number } => r.score !== null)
    for (const item of rank(taskRows, 8)) out.push(item)

    const noteRows = notes
      .map((n): { item: PaletteItem; score: number | null } => ({
        item: {
          id: `note:${n.id}`,
          group: 'Notes',
          label: n.title || 'Untitled note',
          hint: n.folder,
          action: { type: 'note', id: n.id } as PaletteAction,
          remember: false,
        },
        score: matchScore((n.title || '') + ' ' + n.tags.join(' '), q),
      }))
      .filter((r): r is { item: PaletteItem; score: number } => r.score !== null)
    for (const item of rank(noteRows, 8)) out.push(item)

    const habitRows = habits
      .filter((h) => !h.archived)
      .map((h): { item: PaletteItem; score: number | null } => ({
        item: {
          id: `habit:${h.id}`,
          group: 'Habits',
          label: h.name,
          action: { type: 'habit', id: h.id } as PaletteAction,
          remember: false,
        },
        score: matchScore(h.name, q),
      }))
      .filter((r): r is { item: PaletteItem; score: number } => r.score !== null)
    for (const item of rank(habitRows, 6)) out.push(item)
  }
  // A remembered command is listed once: in Recent when the query is empty.
  const seen = new Set<string>()
  return out.filter((item) => {
    const key = item.id.replace(/^recent:/, '')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
