import { dailyTasks, type Day, type Feedback, type Task, type TipKind } from './model.ts'
import { clock, dayMinutes, duration, hhmm, minsOf, offset, prettyCount } from './dates.ts'

export interface Tip {
  kind: TipKind
  text: string
  title: string
  minutes?: number
  taskId?: string
  context: number[]
}
function bounded(n: number) {
  return Math.max(0, Math.min(1, n))
}
export function lowEnergy({ data, stamp }: Day) {
  const h = data.health[stamp]
  return (
    !!h && ((h.energy ?? 3) < 3 || (h.mood ?? 3) < 3 || (h.sleep ?? data.goals.sleep) < data.goals.sleep - 60)
  )
}
// A small per-topic logistic model. Replaying the bounded journal in order
// reconstructs the model on each device and makes feedback fully erasable.
export function preference(kind: TipKind, context: number[], history: Feedback[]) {
  const weights = new Array(context.length).fill(0)
  const dot = (vector: number[]) => weights.reduce((n, w, i) => n + w * (vector[i] ?? 0), 0)
  for (const ex of history) {
    if (ex.kind !== kind) continue
    const error = Number(ex.liked) - 1 / (1 + Math.exp(-dot(ex.context)))
    for (let i = 0; i < weights.length; i++) {
      weights[i] = weights[i] * 0.96 + 0.44 * error * (ex.context[i] ?? 0)
    }
  }
  return Math.tanh(dot(context)) * 0.71
}
export function recommendations(day: Day): Tip[] {
  const { data, stamp, now } = day
  const h = data.health[stamp] ?? {},
    goals = data.goals
  const time = dayMinutes(now)
  const usage = data.usage[stamp]?.minutes
  const previous = data.usage[offset(stamp, -1)]?.minutes
  const pending = dailyTasks(data, stamp).filter((t) => !t.done)
  const tired = lowEnergy(day)
  const remain = goals.screen - (usage ?? 0)
  const context = [
    1,
    Number(tired),
    bounded((usage ?? 0) / goals.screen),
    bounded((h.water ?? 0) / goals.water),
    bounded((h.steps ?? 0) / goals.steps),
    bounded(pending.length / 5),
    time / 1440,
  ]
  const candidates: (Tip & { score: number })[] = []
  function add(kind: TipKind, score: number, title: string, text: string, minutes?: number, taskId?: string) {
    candidates.push({
      kind,
      context,
      score: score + preference(kind, context, data.feedback),
      title,
      text,
      minutes,
      taskId,
    })
  }
  if (tired) {
    const reason =
      (h.energy ?? 3) < 3
        ? 'You logged low energy.'
        : (h.mood ?? 3) < 3
          ? 'You’re having a tough day.'
          : `You slept ${duration(goals.sleep - (h.sleep ?? 0))} less than your goal.`
    add(
      'slow',
      1.7,
      'Lighten my plan',
      reason + ' Let’s keep the next task small and leave space for a break.',
    )
  }
  if (usage !== undefined && remain <= 30) {
    add(
      'screens',
      1.37,
      'Take a break',
      (remain < 0
        ? `You’re ${duration(-remain)} over your screen goal.`
        : remain === 0
          ? 'You’ve reached your screen goal.'
          : `You have ${duration(remain)} left in your screen goal.`) +
        ' Try a 10-minute phone-free break before your next task.',
      10,
    )
  }
  if (h.energy === undefined && h.sleep === undefined && h.mood === undefined) {
    add(
      'checkin',
      1.18,
      'Check in',
      'How’s your energy today? A quick check-in helps me pace your tasks and suggest breaks.',
    )
  }
  if (h.steps !== undefined && h.steps < goals.steps && !tired && time < 21 * 60) {
    const delta = (previous ?? 0) - (usage ?? 0)
    const lead =
      delta > 0 && usage !== undefined
        ? `Your screen time is down ${duration(delta)} from yesterday.`
        : `You’re ${prettyCount(goals.steps - h.steps)} steps from your goal.`
    const walk = pending.find((t) => /\bwalk\b/i.test(t.title))
    add(
      'movement',
      1.09,
      walk ? 'Focus on my walk' : 'Plan a walk',
      lead + ' A walk could help you reach your step goal.',
      walk?.duration || 10,
      walk?.id,
    )
  }
  if (time >= 21 * 60 || time < 5 * 60) {
    add(
      'sleep',
      1.14,
      'Plan wind-down',
      'Ready to wind down? Try putting your phone away for a few minutes and leave one small plan for tomorrow.',
      15,
    )
  }
  if (h.water !== undefined && h.water < goals.water && time >= 9 * 60 && time < 21 * 60) {
    add(
      'water',
      0.62,
      'Log water',
      `You’ve logged ${Math.round((h.water / goals.water) * 100)}% of your water goal. If you’ve had a drink since then, update your check-in.`,
    )
  }
  const next = sortedTasks(day)[0]
  if (next) {
    const minutes = Math.min(tired ? 10 : 25, next.duration)
    add(
      'focus',
      0.8,
      'Start focus',
      `You have ${pending.length} ${pending.length === 1 ? 'task' : 'tasks'} left today. Try ${minutes} focused minutes on “${next.title}”.`,
      minutes,
      next.id,
    )
  }
  add(
    'rest',
    0.5,
    'Start a break',
    pending.length
      ? 'A few minutes away from your phone can make room for your next task. Try a five-minute pause.'
      : 'There’s nothing left on today’s list. Take five minutes away from your phone to recharge.',
    5,
  )
  return candidates.sort((a, b) => b.score - a.score)
}

export function sortedTasks(day: Day, light = false) {
  const { data, stamp, now } = day
  const time = dayMinutes(now)
  const short = light || lowEnergy(day)
  function score(t: Task) {
    const due = t.time ? minsOf(t.time) - time : Infinity
    return (
      (t.important ? 7 : 0) +
      (due <= 30 ? 4 : due <= 90 ? 2 : 0) +
      (short ? 5 / (1 + t.duration / 15) : 1 / (1 + t.duration / 30)) +
      (short && t.category === 'Health' ? 2 : 0)
    )
  }
  return dailyTasks(data, stamp)
    .filter((t) => !t.done)
    .sort((a, b) => score(b) - score(a))
}
export interface PlanItem {
  task: Task
  time: string
  day: string
}
// Keep scheduled items fixed where possible. Never automatically move a task
// to another date or change its duration without reviewing the proposal.
export function planDay(day: Day, light = false) {
  const tired = light || lowEnergy(day)
  const pending = sortedTasks(day, light)
  const cursor = Math.max(7 * 60, Math.ceil((dayMinutes(day.now) + 3) / 5) * 5)
  const today = day.stamp
  const maxTime = 22 * 60
  const rest = tired ? 15 : 5
  const plans: PlanItem[] = []
  const slots: { start: number; end: number }[] = []
  function available(start: number, length: number) {
    return (
      start + length <= maxTime && !slots.some((s) => start < s.end + rest && start + length + rest > s.start)
    )
  }
  function assign(task: Task, start: number) {
    plans.push({ task, time: hhmm(start), day: today })
    slots.push({ start, end: start + task.duration })
  }
  const backlog: Task[] = []
  let capacity = tired ? 60 : 360
  for (const task of pending) {
    if (task.duration > capacity && !task.important) {
      backlog.push(task)
      continue
    }
    const at = task.time ? minsOf(task.time) : -1
    if (at >= cursor && available(at, task.duration)) {
      assign(task, at)
      capacity -= task.duration
    } else backlog.push(task)
  }
  for (const task of backlog) {
    if (task.duration > capacity && !task.important) continue
    for (let t = cursor; t < maxTime; t += 5) {
      if (available(t, task.duration)) {
        assign(task, t)
        capacity -= task.duration
        break
      }
    }
  }
  for (const task of pending) {
    if (!plans.some((p) => p.task.id === task.id)) plans.push({ task, time: '', day: offset(today, 1) })
  }
  plans.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time))
  const changes = plans.filter((p) => p.task.day !== p.day || p.task.time !== p.time)
  const label = (p: PlanItem) => (p.day === today ? clock(p.time) : 'Tomorrow')
  return { plans, changes, tired, rest, label }
}
