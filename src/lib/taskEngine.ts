// Task engine additions modelled on Tiqo's task pipeline: subtasks,
// dependencies, Kanban status, Eisenhower quadrants, templates and smart lists.
import { offset, dateOf } from './dates.ts'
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
  return t.status ?? 'todo'
}
export function toggleDone(t: Task): Task {
  const done = !t.done
  return { ...t, done, status: done ? 'done' : 'todo', notesDone: done ? true : t.notesDone }
}
export function toggleSubtask(t: Task, id: string): Task {
  const subtasks = (t.subtasks ?? []).map((s) => (s.id === id ? { ...s, done: !s.done } : s))
  const allDone = subtasks.length > 0 && subtasks.every((s) => s.done)
  return { ...t, subtasks, done: allDone ? true : t.done, status: allDone ? 'done' : t.status }
}
export function progressOf(t: Task) {
  const list = t.subtasks ?? []
  if (!list.length) return t.done ? 1 : 0
  return list.filter((s) => s.done).length / list.length
}
export function blockers(tasks: Task[], task: Task) {
  const deps = task.dependsOn ?? []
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
  const lists = {
    inbox: open.filter((t) => !t.section && t.category === 'Personal' && !t.time),
    today: open.filter((t) => t.day === today),
    overdue: open.filter((t) => t.day < today),
    upcoming: open.filter((t) => t.day > today && t.day <= week),
    pinned: open.filter((t) => t.pinned),
    blocked: open.filter((t) => hasBlocker(data.tasks, t)),
    anytime: open.filter((t) => !t.time),
  }
  return lists
}
/**
 * Moves one task's order within its section. Order is stored as a `rank`
 * number so a keyboard reorder survives a reload without rewriting every row.
 * Tiqo's drag reorder has the same keyboard route (move up / move down).
 */
export function reorderTask(tasks: Task[], id: string, direction: -1 | 1): Task[] {
  const target = tasks.find((t) => t.id === id)
  if (!target) return tasks
  const group = tasks
    .filter((t) => (t.section || '') === (target.section || ''))
    .sort(taskRank)
  const index = group.findIndex((t) => t.id === id)
  const swap = index + direction
  if (index < 0 || swap < 0 || swap >= group.length) return tasks
  // Rewrite the ranks of the whole group in steps of ten so there is always a
  // gap between neighbouring tasks.
  const order = [...group]
  ;[order[index], order[swap]] = [order[swap], order[index]]
  const ranks = new Map(order.map((t, i) => [t.id, (i + 1) * 10]))
  return tasks.map((t) => (ranks.has(t.id) ? { ...t, rank: ranks.get(t.id) } : t))
}
/** The sort used for a section: explicit rank first, then day, time and priority. */
export function taskRank(a: Task, b: Task) {
  const ra = a.rank ?? Number.MAX_SAFE_INTEGER
  const rb = b.rank ?? Number.MAX_SAFE_INTEGER
  return (
    ra - rb ||
    a.day.localeCompare(b.day) ||
    (a.time || '99:99').localeCompare(b.time || '99:99') ||
    Number(b.important) - Number(a.important)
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
    hint: 'Twenty minutes on the weekend',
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
    day: day,
    time: '',
    duration: t.duration ?? 15,
    important: t.important ?? false,
    done: false,
    notes: '',
    section: template.name,
    status: 'todo' as const,
  }))
}
export function quickParse(text: string, today: string) {
  // Tiqo's quick-add tokens: !priority, #category, @time, *day, ~duration.
  const trimmed = text.trim()
  if (!trimmed) return null
  const meta: {
    title: string
    day: string
    time: string
    duration: number
    important: boolean
    priority: 0 | 1 | 2 | 3
    category: Category
    tags: string[]
  } = {
    title: trimmed,
    day: today,
    time: '',
    duration: 15,
    important: false,
    priority: 0,
    category: 'Personal',
    tags: [],
  }
  const timeMatch = trimmed.match(/@(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i)
  if (timeMatch) {
    let h = Number(timeMatch[1])
    const m = timeMatch[2] ?? '00'
    const ap = timeMatch[3]?.toLowerCase()
    if (ap === 'pm' && h < 12) h += 12
    if (ap === 'am' && h === 12) h = 0
    if (h >= 0 && h <= 23) meta.time = String(h).padStart(2, '0') + ':' + m
  }
  const durMatch = trimmed.match(/~(\d{1,3})\s*(m|min|minutes?|h|hr|hours?)?/i)
  if (durMatch) {
    const n = Number(durMatch[1])
    const unit = (durMatch[2] || 'm').toLowerCase()
    meta.duration = Math.max(1, Math.min(720, unit.startsWith('h') ? n * 60 : n))
  }
  const dayMatch = trimmed.match(/\*(today|tomorrow|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)/i)
  if (dayMatch) {
    const token = dayMatch[1].toLowerCase()
    if (token === 'tomorrow') meta.day = offset(today, 1)
    else if (token !== 'today') {
      const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
      const target = names.findIndex((n) => token.startsWith(n))
      let diff = (target - dateOf(today).getDay() + 7) % 7
      if (diff === 0) diff = 7
      meta.day = offset(today, diff)
    }
  }
  const tagMatches = [...trimmed.matchAll(/#([\w-]+)/g)].map((m) => m[1])
  for (const raw of tagMatches) {
    const found = categories.find((c) => c.toLowerCase() === raw.toLowerCase())
    if (found) meta.category = found
    else meta.tags.push(raw.slice(0, 40))
  }
  const bang = (trimmed.match(/!{1,3}/) || [''])[0]
  if (bang === '!') meta.important = true
  else if (bang === '!!') {
    meta.important = true
    meta.priority = 2
  } else if (bang === '!!!') {
    meta.important = true
    meta.priority = 3
  }
  meta.title =
    trimmed
      .replace(/@(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/gi, '')
      .replace(/~(\d{1,3})\s*(m|min|minutes?|h|hr|hours?)?/gi, '')
      .replace(/\*(today|tomorrow|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)/gi, '')
      .replace(/#([\w-]+)/g, '')
      .replace(/!{1,3}/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  if (!meta.title) return null
  return meta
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
