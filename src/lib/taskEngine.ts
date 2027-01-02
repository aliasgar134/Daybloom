// Task engine additions modelled on Tiqo's task pipeline: subtasks,
// dependencies, Kanban status, Eisenhower quadrants, templates and smart lists.
import { offset, dateOf, localDate } from './dates.ts'
import { categories, newId, type Category, type Data, type Task } from './model.ts'
import { repeatDates, type RepeatRule } from './repetition.ts'

export const taskStatuses = ['todo', 'doing', 'waiting', 'done'] as const
export type TaskStatus = (typeof taskStatuses)[number]
export const statusLabels: Record<TaskStatus, string> = {
  todo: 'To do',
  doing: 'In progress',
  waiting: 'Waiting',
  done: 'Done',
}
export const quadrants = [
  { id: 0, title: 'Do first', hint: 'Important and due today' },
  { id: 1, title: 'Schedule', hint: 'Important, later' },
  { id: 2, title: 'Quick wins', hint: 'Small and soon' },
  { id: 3, title: 'Later', hint: 'Not urgent' },
] as const
export function effectiveStatus(t: Task): TaskStatus {
  if (t.done) return 'done'
  return t.status === 'done' ? 'todo' : t.status ?? 'todo'
}
export function toggleDone(t: Task): Task {
  const done = !t.done
  return { ...t, done, status: done ? 'done' : 'todo' }
}
export function toggleSubtask(t: Task, id: string): Task {
  const subtasks = (t.subtasks ?? []).map((s) => (s.id === id ? { ...s, done: !s.done } : s))
  const allDone = subtasks.length > 0 && subtasks.every((s) => s.done)
  const reopen = t.done && !allDone && t.subtasks?.every(s => s.done)
  return { ...t, subtasks, done: allDone || (t.done && !reopen), status: allDone ? 'done' : reopen ? 'todo' : t.status }
}
export function progressOf(t: Task) {
  const list = t.subtasks ?? []
  if (!list.length) return t.done ? 1 : 0
  return list.filter((s) => s.done).length / list.length
}
export function blockers(tasks: Task[], task: Task) {
  if (!task.dependsOn?.length) return []
  const deps = task.dependsOn
  return tasks.filter((t) => deps.includes(t.id) && !t.done)
}
export function hasBlocker(tasks: Task[], task: Task) {
  return blockers(tasks, task).length > 0
}
export function quadrantOf(t: Task, today: string): 0 | 1 | 2 | 3 {
  const urgent = t.day <= offset(today, 1)
  if (t.important) return urgent ? 0 : 1
  return urgent ? 2 : 3
}
export function smartLists(data: Data, today: string) {
  const open = data.tasks.filter((t) => !t.done && !t.template)
  const week = offset(today, 7)
  const unfinished = new Set(open.map(t => t.id))
  const lists = {
    inbox: open.filter((t) => !t.section && t.category === 'Personal' && !t.time),
    today: open.filter((t) => t.day === today),
    overdue: open.filter((t) => t.day < today),
    upcoming: open.filter((t) => t.day > today && t.day <= week),
    pinned: open.filter((t) => t.pinned),
    blocked: open.filter(t => t.dependsOn?.some(id => unfinished.has(id))),
    anytime: open.filter((t) => !t.time),
  }
  return lists
}
/**
 * Moves one task's order within its section. Order is stored as a `rank`
 * number so a keyboard reorder survives a reload without rewriting every row.
 * Tiqo's drag reorder has the same keyboard route (move up / move down).
 */
export function reorderTask(tasks: Task[], id: string, direction: -1 | 1 | string, visible?: ReadonlySet<string>): Task[] {
  const target = tasks.find((t) => t.id === id)
  if (!target) return tasks
  const group = tasks
    .filter(t => (t.section || '') === (target.section || '') && !!t.pinned === !!target.pinned && (!visible || visible.has(t.id)))
    .sort(taskRank)
  const index = group.findIndex((t) => t.id === id)
  const swap = typeof direction === 'string' ? group.findIndex(t => t.id === direction) : index + direction
  if (index < 0 || swap < 0 || swap >= group.length || index === swap) return tasks
  // Rewrite the ranks of the whole group in steps of ten so there is always a
  // gap between neighbouring tasks.
  const order = [...group]
  order.splice(index, 1)
  order.splice(swap, 0, target)
  const ranks = new Map(order.map((t, i) => [t.id, (i + 1) * 10]))
  return tasks.map((t) => (ranks.has(t.id) && t.rank !== ranks.get(t.id) ? { ...t, rank: ranks.get(t.id) } : t))
}
/** The sort used for a section: explicit rank first, then day, time and priority. */
export function taskRank(a: Task, b: Task) {
  const ra = a.rank ?? Number.MAX_SAFE_INTEGER
  const rb = b.rank ?? Number.MAX_SAFE_INTEGER
  return (
    ra - rb ||
    a.day.localeCompare(b.day) ||
    (a.time || '99:99').localeCompare(b.time || '99:99') ||
    Number(b.important) - Number(a.important) || (b.priority ?? 0) - (a.priority ?? 0)
  )
}
export function sectionsOf(tasks: Task[]) {
  const sections = new Map<string, number>()
  for (const t of tasks) {
    const key = t.section || 'No section'
    sections.set(key, (sections.get(key) || 0) + 1)
  }
  return [...sections].map(([name, count]) => ({ name, count }))
}
export type TemplateTask = { title: string; category: Category; duration?: number; important?: boolean; offsetDays?: number }
export const templates: { id: string; name: string; hint: string; tasks: TemplateTask[] }[] = [
  {
    id: 'morning',
    name: 'Morning routine',
    hint: 'A gentle start to the day',
    tasks: [
      { title: 'Drink a glass of water', category: 'Health', duration: 2 },
      { title: 'Stretch for 5 minutes', category: 'Health', duration: 5 },
      { title: 'Plan today at a glance', category: 'Personal', duration: 10 },
    ],
  },
  {
    id: 'study',
    name: 'Study block',
    hint: 'Two focused sessions with a break',
    tasks: [
      { title: 'Review notes from the last class', category: 'Study', duration: 20 },
      { title: 'Practise 5 exercises', category: 'Study', duration: 25 },
      { title: 'Rest without a screen', category: 'Mindfulness', duration: 10 },
      { title: 'Recall what you learned', category: 'Study', duration: 15 },
    ],
  },
  {
    id: 'weekly',
    name: 'Weekly reset',
    hint: 'Set aside 25 minutes to reset',
    tasks: [
      { title: 'Empty the inbox', category: 'Work', duration: 10 },
      { title: 'Choose the three priorities of the week', category: 'Personal', duration: 5 },
      { title: 'Review money entries', category: 'Personal', duration: 5 },
      { title: 'Check habits and rest days', category: 'Health', duration: 5 },
    ],
  },
  {
    id: 'evening',
    name: 'Wind-down',
    hint: 'Prepare for sleep',
    tasks: [
      { title: 'Put the phone away 30 minutes before bed', category: 'Mindfulness', duration: 30 },
      { title: 'Write one line about today', category: 'Personal', duration: 5 },
      { title: 'Set out tomorrow’s first task', category: 'Personal', duration: 5 },
    ],
  },
]
export function applyTemplate(templateId: string, day: string): Task[] {
  const template = templates.find((t) => t.id === templateId)
  if (!template) return []
  return template.tasks.map((t) => ({
    id: newId(),
    title: t.title,
    category: t.category,
    day: offset(day, t.offsetDays ?? 0),
    time: '',
    duration: t.duration ?? 15,
    important: t.important ?? false,
    done: false,
    notes: '',
    section: template.name,
    status: 'todo' as const,
  }))
}
// Only consume whole tokens. A fragment in an email, URL or sentence is title
// text. Reject ambiguous scheduling inputs before they can enter a journal.
export function quickParse(text: string, today: string) {
  const parts = text.trim().split(/\s+/)
  const title: string[] = []
  const tags: string[] = []
  let category: Category | undefined
  let day = ''
  let duration = 0
  let time = ''
  let priority: 0 | 1 | 2 | 3 = 0
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i]
    if (/^@\d/.test(token)) {
      const m = token.match(/^@(\d{1,2})(?::(\d{2}))?(am|pm)?$/i)
      if (!m || time) return null
      const meridiem = (m[3] || (/^(am|pm)$/i.test(parts[i + 1]) ? parts[++i] : '')).toLowerCase()
      let hour = Number(m[1])
      const minutes = m[2] || '00'
      if (+minutes >= 60 || hour >= 24 || (meridiem && (hour < 1 || hour > 12))) return null
      if (meridiem) hour = hour % 12 + (meridiem === 'pm' ? 12 : 0)
      time = String(hour).padStart(2, '0') + ':' + minutes
    } else if (/^~/.test(token)) {
      const m = token.match(/^~(\d{1,3})(m|mins?|minutes?|h|hrs?|hours?)?$/i)
      if (!m || duration) return null
      const unit = m[2] || (/^(m|mins?|minutes?|h|hrs?|hours?)$/i.test(parts[i + 1]) ? parts[++i] : 'm')
      duration = Number(m[1]) * (/^h/i.test(unit) ? 60 : 1)
      if (duration < 1 || duration > 720) return null
    } else if (/^\*(?:\d|today|tomorrow|mon|tue|wed|thu|fri|sat|sun)/i.test(token)) {
      if (day) return null
      const date = token.slice(1).toLowerCase()
      if (date === 'today') day = today
      else if (date === 'tomorrow') day = offset(today, 1)
      else if (/^\d{4}-\d\d-\d\d$/.test(date) && localDate(dateOf(date)) === date) day = date
      else if (/^(mon(day)?|tue(sday)?|wed(nesday)?|thu(rsday)?|fri(day)?|sat(urday)?|sun(day)?)$/.test(date)) {
        const target = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(date.slice(0, 3))
        day = offset(today, (target - dateOf(today).getDay() + 7) % 7 || 7)
      } else return null
      if (day < '2000-01-01' || day > '2099-12-31') return null
    } else if (/^#[\p{L}\p{M}\p{N}_-]+$/u.test(token)) {
      const raw = token.slice(1)
      const found = categories.find(c => c.toLowerCase() === raw.toLowerCase())
      if (found && category && category !== found) return null
      if (found) category = found
      else if (!tags.includes(raw)) tags.push(raw)
      if (raw.length > 40 || tags.length > 20) return null
    } else if (/^!+$/.test(token)) {
      if (priority || token.length > 3) return null
      priority = token.length as 1 | 2 | 3
    } else title.push(token)
  }
  const name = title.join(' ').trim()
  if (!name || name.length > 160) return null
  return {
    title: name, day: day || today, time, duration: duration || 15, important: priority > 0,
    priority, category: category ?? 'Personal', tags,
  }
}
export function expandSeries(task: Task, start: string, count: number): Task[] {
  if (!task.series || dateOf(task.day) > dateOf(start)) return []
  const dates = repeatDates(start, { rule: task.series.rule as RepeatRule, count })
  return dates.map((d) => ({
    ...task,
    id: newId(),
    day: d,
    done: false,
    status: 'todo' as const,
    series: { id: task.series!.id, rule: task.series!.rule as RepeatRule },
    notesDone: false,
    planStep: undefined,
    subtasks: (task.subtasks ?? []).map((s) => ({ ...s, id: newId(), done: false })),
    sample: false,
    priority: task.priority ?? 0,
  }))
}
