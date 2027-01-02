import { dateOf, localDate, offset } from './dates.ts'
import { monthShift } from './growth.ts'
import { newId, type Task } from './model.ts'

export const repeatNames = {
  daily: 'Daily',
  weekdays: 'Weekdays',
  weekly: 'Weekly',
  fortnightly: 'Every two weeks',
  monthly: 'Monthly',
}
export type RepeatRule = keyof typeof repeatNames
export type RepeatDraft = { rule: RepeatRule; count: number }
export const validRule = (x: unknown): x is RepeatRule =>
  typeof x === 'string' && Object.prototype.hasOwnProperty.call(repeatNames, x)
export const maxOccurrences = 52

// Use local dates rather than a fixed number of milliseconds. A series
// beginning on Jan 31 goes to Feb 28/29 and then March 31.
export function repeatDates(start: string, { rule, count }: RepeatDraft): string[] {
  if (
    !validRule(rule) ||
    !Number.isInteger(count) ||
    count < 2 ||
    count > maxOccurrences ||
    !/^\d{4}-\d\d-\d\d$/.test(start) ||
    localDate(dateOf(start)) !== start ||
    start < '2000-01-01'
  )
    return []
  const dates: string[] = []
  let day = start
  for (let i = 0; i < count; i++) {
    if (rule === 'weekdays') {
      const weekday = dateOf(day).getDay()
      if (weekday === 0 || weekday === 6) day = offset(day, weekday === 6 ? 2 : 1)
    }
    if (day > '2099-12-31') return []
    dates.push(day)
    day =
      rule === 'monthly'
        ? monthShift(start, i + 1)
        : offset(day, rule === 'weekly' ? 7 : rule === 'fortnightly' ? 14 : 1)
  }
  return dates
}

// Each date is an independently editable task. A deleted task will
// never be generated again and completed ones remain in the history.
export function createSeries(first: Task, repeat: RepeatDraft): Task[] {
  if (first.planStep || first.series) return []
  const series = { id: newId(), rule: repeat.rule }
  return repeatDates(first.day, repeat).map((day, i) => ({
    ...first,
    day,
    series: { ...series },
    done: false,
    ...(first.status ? { status: 'todo' as const } : {}),
    ...(first.notesDone ? { notesDone: false } : {}),
    ...(first.tags ? { tags: [...first.tags] } : {}),
    ...(first.dependsOn ? { dependsOn: [...first.dependsOn] } : {}),
    ...(first.subtasks ? {
      subtasks: first.subtasks.map(step => ({ ...step, id: i === 0 ? step.id : newId(), done: false })),
    } : {}),
    id: i === 0 ? first.id : newId(),
  }))
}

export function followingTasks(tasks: Task[], selected: Task, today: string) {
  if (!selected.series) return []
  const series = selected.series.id
  return tasks.filter(
    (t) =>
      t.series?.id === series && t.id !== selected.id && t.day > selected.day && t.day >= today && !t.done,
  )
}
