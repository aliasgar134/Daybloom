// Keeps the raw checkbox of a linked note line in step with its Plan task.
//
// A checklist line is linked to a task by a trailing ` ^t-<id>`. When a task's
// done state changes in the Plan (or anywhere else), the matching line's box is
// set to the same state. Only the box character on lines whose id matches
// exactly is changed. Code fences, unrelated lines, other text, line endings and
// user edits that did not change the task are left as they are.
import type { Note } from './life.ts'
import { taskSuffix } from './noteHtml.ts'
import type { Task } from './model.ts'

const CHECK_LINE = /^(\s*[-*+]\s+)\[([ xX])\](\s+.*)$/
const FENCE = /^\s*(```+|~~~+)/

/**
 * Sets the box of every checklist line in `body` linked to `taskId`. Returns the
 * same string when nothing needed to change, so callers can detect no-op writes.
 */
export function syncTaskMarkers(body: string, taskId: string, done: boolean): string {
  const lines = body.split('\n')
  let fence: string | null = null
  let touched = false
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const cr = raw.endsWith('\r') ? '\r' : ''
    const line = cr ? raw.slice(0, -1) : raw
    const f = FENCE.exec(line)
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null
      continue
    }
    if (f) {
      fence = f[1]
      continue
    }
    const m = CHECK_LINE.exec(line)
    if (!m) continue
    if (taskSuffix(m[3]).taskId !== taskId) continue
    const want = done ? 'x' : ' '
    if (m[2] === want || (m[2] === 'X' && done)) continue
    lines[i] = `${m[1]}[${want}]${m[3]}${cr}`
    touched = true
  }
  return touched ? lines.join('\n') : body
}

/**
 * Applies the done-state changes between two task lists to every note. Tasks
 * that were removed, or whose state did not change, write nothing. Returns the
 * same notes array when no note changed.
 */
export function syncNotesToTasks(notes: Note[], prevTasks: Task[], nextTasks: Task[]): Note[] {
  if (prevTasks === nextTasks) return notes
  const before = new Map(prevTasks.map((t) => [t.id, t.done]))
  const changed = nextTasks.filter((t) => before.has(t.id) && before.get(t.id) !== t.done)
  if (changed.length === 0) return notes
  let any = false
  const out = notes.map((n) => {
    let body = n.body
    for (const t of changed) body = syncTaskMarkers(body, t.id, t.done)
    if (body === n.body) return n
    any = true
    return { ...n, body, updated: n.updated }
  })
  return any ? out : notes
}
