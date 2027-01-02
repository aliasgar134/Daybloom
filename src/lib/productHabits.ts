import { dateOf, localDate, offset } from './dates.ts'
import { logHabit, mark, weekStartOf, type Habit, type HabitLog } from './growth.ts'

export type HabitEdit = { id: string; day: string; before?: HabitLog; after?: HabitLog }

export function restEdits(habits: Habit[], first: string, length: number, resume = false): HabitEdit[] {
  const edits: HabitEdit[] = []
  if (!Number.isInteger(length) || length < 1 || length > 31) return edits
  for (const habit of habits) {
    if (habit.archived) continue
    for (let i = 0; i < length; i++) {
      const day = offset(first, i)
      if (day > '2099-12-31') break
      const log = habit.entries[day]
      if (resume) {
        if (!log?.rest) continue
        const { rest: _, ...remainder } = log
        const after = Object.keys(remainder).length ? remainder : undefined
        edits.push({ id: habit.id, day, before: log, after })
      } else if (!log && mark(habit, day) === 'open') {
        edits.push({ id: habit.id, day, after: { rest: true } })
      }
    }
  }
  return edits
}

// Compare only the entry we reviewed. An edit to another date, a rename or an
// unrelated task must survive Undo. A newer change to this date wins as well.
export function applyHabitEdits(habits: Habit[], edits: HabitEdit[], undo = false) {
  const groups = new Map<string, HabitEdit[]>()
  for (const edit of edits) {
    const group = groups.get(edit.id) ?? []
    group.push(edit)
    groups.set(edit.id, group)
  }
  return habits.map((habit) => {
    const group = groups.get(habit.id)
    if (!group) return habit
    let changed = false
    const entries = { ...habit.entries }
    for (const edit of group) {
      const expected = undo ? edit.after : edit.before
      if (entries[edit.day] !== expected) continue
      const next = undo ? edit.before : edit.after
      if (next) entries[edit.day] = next
      else delete entries[edit.day]
      changed = true
    }
    return changed ? { ...habit, entries } : habit
  })
}

export function habitEdit(h: Habit, day: string, log: HabitLog): HabitEdit {
  return { id: h.id, day, before: h.entries[day], after: logHabit(h, day, log).entries[day] }
}

// Virtual rewards are derived at read time. No balance, ledger transaction,
// or permanent unlock needs to be reconciled after a correction or Undo.
export function habitRewards(habits: Habit[], day: string) {
  const start = weekStartOf(day)
  let today = 0
  let week = 0
  for (let d = start; d <= day; d = offset(d, 1)) {
    for (const h of habits) {
      if (mark(h, d) !== 'done') continue
      week++
      if (d === day) today++
    }
  }
  return { today, week, blooms: Math.floor(week / 7), petals: week % 7 }
}

export function historyMonth(habit: Habit, month: string, today: string) {
  const first = dateOf(month + '-01')
  const n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const h = habit.archived ? { ...habit, archived: false } : habit
  return Array.from({ length: n }, (_, i) => {
    const day = offset(localDate(first), i)
    const entry = h.entries[day]
    const status = mark(h, day)
    return { day, status, entry, future: day > today }
  })
}

export function avoidBreakdown(h: Habit, from: string, to: string) {
  let kept = 0
  let slips = 0
  let open = 0
  for (let d = from; d <= to; d = offset(d, 1)) {
    const status = mark(h, d)
    if (status === 'done') kept++
    else if (status === 'miss') slips++
    else if (status === 'open') open++
  }
  return { kept, slips, open }
}
