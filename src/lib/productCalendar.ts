import { dateOf, offset } from './dates.ts'
import { monthShift } from './growth.ts'
import { taskOrder, type Data, type Task } from './model.ts'
import { planOrder, validTaskDay } from './productPlan.ts'

export const firstDate = '2000-01-01'
export const lastDate = '2099-12-31'

export function calendarKey(day: string, key: string, shift = false) {
  const column = (dateOf(day).getDay() + 6) % 7
  let next: string
  switch (key) {
    case 'ArrowLeft': next = offset(day, -1); break
    case 'ArrowRight': next = offset(day, 1); break
    case 'ArrowUp': next = offset(day, -7); break
    case 'ArrowDown': next = offset(day, 7); break
    case 'Home': next = offset(day, -column); break
    case 'End': next = offset(day, 6 - column); break
    case 'PageUp': next = monthShift(day, shift ? -12 : -1); break
    case 'PageDown': next = monthShift(day, shift ? 12 : 1); break
    default: return null
  }
  return next < firstDate ? firstDate : next > lastDate ? lastDate : next
}

// The calendar reflects real saved occurrences. Template definitions have no
// date to count, while a task linked to a yearly goal is still a dated task.
export function calendarIndex(tasks: Task[]) {
  const days = new Map<string, Task[]>()
  const series = new Map<string, Task[]>()
  for (const task of tasks) {
    if (task.template || !task.day) continue
    const list = days.get(task.day) ?? []
    list.push(task)
    days.set(task.day, list)
    if (task.series) {
      const related = series.get(task.series.id) ?? []
      related.push(task)
      series.set(task.series.id, related)
    }
  }
  for (const list of days.values()) list.sort(planOrder)
  for (const list of series.values()) list.sort(taskOrder)
  return { days, series }
}

export function upcomingSeries(series: Map<string, Task[]>, day: string) {
  return [...series.entries()].flatMap(([id, tasks]) => {
    const upcoming = tasks.filter(t => t.day >= day)
    return upcoming.length ? [{ id, first: upcoming[0], count: upcoming.length, next: upcoming.slice(0, 5) }] : []
  }).sort((a, b) => taskOrder(a.first, b.first))
}

export function openAgenda(days: Map<string, Task[]>, day: string) {
  const items: Task[] = []
  for (const [date, tasks] of days) if (date >= day) {
    for (const task of tasks) if (!task.done) items.push(task)
  }
  return items.sort(taskOrder)
}

// Apply one daily note change only if the version being edited still matches.
// An undo can remove a newly created note without touching a later edit.
export function changeDailyNote(data: Data, day: string, expected: string | undefined, next: string | undefined) {
  if (!validTaskDay(day) || data.growth.notes[day] !== expected || (next && next.length > 3000)) return data
  const notes = { ...data.growth.notes }
  if (next !== undefined) notes[day] = next
  else delete notes[day]
  return { ...data, growth: { ...data.growth, notes } }
}
