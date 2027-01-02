import { dateOf, localDate } from './dates.ts'
import { putTask, type Data, type Task } from './model.ts'
import { effectiveStatus, taskRank, type TaskStatus } from './taskEngine.ts'

export type TaskEdit = { before: Task; after: Task }

// The selected rows are immutable journal objects. Checking their identities
// keeps Undo from replacing a later edit. A linked yearly plan step follows
// the same putTask path as the calendar and Today.
export function applyTaskEdits(data: Data, edits: TaskEdit[], undo = false): Data {
  const changes = new Map<Task, Task>()
  for (const { before, after } of edits) {
    if (before.id !== after.id) continue
    changes.set(undo ? after : before, undo ? before : after)
  }
  const linked: Task[] = []
  const tasks = data.tasks.map(current => {
    const next = changes.get(current)
    if (!next) return current
    if (next.planStep && next.done !== current.done) linked.push(next)
    return next
  })
  return linked.reduce(putTask, { ...data, tasks })
}
export function undoAdded(tasks: Task[], added: Task[]) {
  const originals = new Set(added)
  return tasks.filter(t => !originals.has(t))
}

export function restoreRemoved(tasks: Task[], before: Task[], removed: Task[]) {
  const gone = new Set(removed)
  const ids = new Set(tasks.map(t => t.id))
  const result = [...tasks]
  for (const [index, t] of before.entries()) {
    if (!gone.has(t) || ids.has(t.id) || result.length >= 50000) continue
    ids.add(t.id)
    result.splice(Math.min(index, result.length), 0, t)
  }
  return result
}

export function withStatus(t: Task, status: TaskStatus): Task {
  return { ...t, status, done: status === 'done' }
}

export function seriesEdits(before: Task, after: Task, later: Task[]): TaskEdit[] {
  // Only copy fields the user explicitly changed. A separately edited time,
  // checklist, date, or note on another occurrence must survive a rename.
  const shared = ['title', 'time', 'category', 'important', 'notes', 'duration', 'durationEstimated', 'section', 'priority'] as const
  const changed = Object.fromEntries(shared.filter(k => before[k] !== after[k]).map(k => [k, after[k]]))
  return [{ before, after }, ...later.map(task => ({ before: task, after: { ...task, ...changed } }))]
}

export function validTaskDay(day: string) {
  return /^\d{4}-\d\d-\d\d$/.test(day) && day >= '2000-01-01' && day <= '2099-12-31' && localDate(dateOf(day)) === day
}

export function conflictsWithSeries(tasks: Task[], task: Task, day: string) {
  const series = task.series?.id
  return !!series && tasks.some(t => t.id !== task.id && t.series?.id === series && t.day === day)
}

export function carryForward(tasks: Task[], ids: ReadonlySet<string>, today: string, to: string): TaskEdit[] {
  if (!validTaskDay(to) || to < today) return []
  const taken = new Set(tasks.filter(t => t.day === to && t.series).map(t => t.series!.id))
  const edits: TaskEdit[] = []
  for (const task of tasks) {
    if (!ids.has(task.id) || task.done || task.template || task.day >= today || effectiveStatus(task) === 'waiting') continue
    if (task.series && taken.has(task.series.id)) continue
    if (task.series) taken.add(task.series.id)
    edits.push({ before: task, after: { ...task, day: to } })
  }
  return edits
}

export function wouldCycle(tasks: Task[], id: string, dependencies: string[]) {
  const byId = new Map(tasks.map(t => [t.id, t]))
  const visited = new Set<string>()
  const stack = [...dependencies]
  while (stack.length) {
    const current = stack.pop()!
    if (current === id) return true
    if (visited.has(current)) continue
    visited.add(current)
    const deps = byId.get(current)?.dependsOn
    if (deps) stack.push(...deps)
  }
  return false
}

export function planOrder(a: Task, b: Task) {
  return Number(!!b.pinned) - Number(!!a.pinned) || taskRank(a, b)
}

export function planGroups(tasks: Task[]) {
  const groups = new Map<string, Task[]>()
  for (const task of [...tasks].sort(planOrder)) {
    const section = task.section || ''
    const group = groups.get(section) ?? []
    group.push(task)
    groups.set(section, group)
  }
  return [...groups]
}
