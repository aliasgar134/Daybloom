import type { FocusState } from './focusRules.ts'
import { freshLedger, type Ledger } from './money.ts'
import { freshDiet, type Diet } from './food.ts'
import { freshGrowth, type Growth } from './growth.ts'
import { freshLifeData, type LifeData } from './life.ts'
import type { AppLimit } from './limits.ts'
export const categories = ['Health', 'Work', 'Personal', 'Study', 'Mindfulness'] as const
export type Category = (typeof categories)[number]
export type Task = {
  id: string
  title: string
  category: Category
  day: string
  time: string
  duration: number
  // True when the length is a placeholder (for example an imported event with no end), not a measured time.
  durationEstimated?: boolean
  important: boolean
  done: boolean
  notes: string
  planStep?: { goal: string; step: string }
  series?: { id: string; rule: import('./repetition.ts').RepeatRule }
  sample?: boolean
  notesDone?: boolean
  status?: 'todo' | 'doing' | 'waiting' | 'done'
  priority?: 0 | 1 | 2 | 3
  section?: string
  subtasks?: { id: string; title: string; done: boolean }[]
  dependsOn?: string[]
  tags?: string[]
  estimate?: number
  pinned?: boolean
  subjectId?: string
  reminder?: string
  template?: boolean
  rank?: number
}
export type TaskDraft = Partial<Task> & { repeat?: import('./repetition.ts').RepeatDraft }
export const moods = ['Rough', 'Low', 'Okay', 'Good', 'Great'] as const
export const energyLabels = ['Very low', 'Low', 'Steady', 'High', 'Very high'] as const
export type Health = {
  sleep?: number
  steps?: number
  water?: number
  mood?: number
  energy?: number
}
export type Goals = Required<Pick<Health, 'sleep' | 'steps' | 'water'>> & { screen: number }
export interface UsageApp {
  name: string
  minutes: number
  pkg?: string
  // Estimated opens from real foreground transitions. Missing on older records.
  opens?: number
  // Minutes this app was visible in each local hour (24 values). Missing when the phone
  // did not report per-app hours. Never derived from the device total.
  hourly?: number[]
}
export type Usage = {
  minutes: number
  pickups?: number
  apps: UsageApp[]
  hourly?: number[]
  source: 'manual' | 'device' | 'sample'
  updatedAt?: number
  // True when the first day was read without knowing the state at its start.
  partial?: boolean
}
// What the user says an app is for. Stored per app, and editable at any time.
export type AppLabel = 'productive' | 'distracted' | 'neutral'
export type Timer = {
  seconds: number
  endsAt: number | null
  remaining: number
  taskId?: string
}
export type Session = { minutes: number; day: string; task?: string; taskId?: string; finished: number }
export type TipKind = 'rest' | 'screens' | 'focus' | 'movement' | 'water' | 'checkin' | 'slow' | 'sleep'
export type Feedback = { kind: TipKind; liked: boolean; context: number[] }
export interface Data {
  limits: AppLimit[]
  limitReminders: boolean
  // Minimal view hides the extra tools on the Limits page. It changes only what is shown.
  minimalView?: boolean
  growth: Growth
  diet: Diet
  ledger: Ledger
  version: 2
  name: string
  avatar: 'alex' | 'initial' | 'flower'
  goals: Goals
  tasks: Task[]
  usage: Record<string, Usage>
  appLabels?: Record<string, AppLabel>
  // Focus guard state. Missing means guarded with nothing pending.
  focus?: FocusState
  // Voluntary replacement tools: a parking lot for curiosities, and optional break tags.
  parking?: import('./friction.ts').ParkedNote[]
  intents?: import('./friction.ts').Intent[]
  health: Record<string, Health>
  timer?: Timer
  sessions: Session[]
  feedback: Feedback[]
  seen: string[]
  reminders: boolean
  life?: LifeData
}
export interface Day {
  stamp: string
  now: Date
  data: Data
}
export const defaultGoals: Goals = { sleep: 480, steps: 8000, water: 2000, screen: 240 }
export const emptyData = (name = ''): Data => ({
  limits: [],
  limitReminders: false,
  growth: freshGrowth(),
  diet: freshDiet(),
  ledger: freshLedger(),
  version: 2,
  name,
  avatar: 'initial',
  goals: { ...defaultGoals },
  tasks: [],
  usage: {},
  health: {},
  sessions: [],
  feedback: [],
  seen: [],
  reminders: false,
  life: freshLifeData(),
})

// A v1 journal is upgraded in place: every existing record is kept and the
// new Life OS collections start empty. Unknown or damaged fields are dropped
// rather than blocking the restore.
export function upgradeData(value: Data): Data {
  if (value.version === 2 && value.life) {
    // A journal written before a collection existed gains it here, empty, so
    // every reader can rely on the array being present.
    const boards = Array.isArray(value.life.boards) ? value.life.boards : []
    const mealPlan = value.life.mealPlan ?? freshLifeData().mealPlan
    if (boards === value.life.boards && mealPlan === value.life.mealPlan) return value
    return { ...value, version: 2, life: { ...value.life, boards, mealPlan } }
  }
  const life = freshLifeData()
  if (value.life) {
    // Keep whatever survives validation; records.ts validates the result.
    return { ...value, version: 2, life: { ...life, ...value.life } }
  }
  return { ...value, version: 2, life }
}
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}
export function makeTask({ repeat: _draftOnly, ...t }: TaskDraft, stamp: string): Task {
  return {
    title: '',
    id: newId(),
    category: 'Personal',
    time: '',
    day: stamp,
    duration: 15,
    done: false,
    important: false,
    notes: '',
    ...t,
  }
}
export function taskOrder(a: Task, b: Task) {
  return (
    a.day.localeCompare(b.day) ||
    (a.time || '25:00').localeCompare(b.time || '25:00') ||
    Number(b.important) - Number(a.important)
  )
}
export function dailyTasks(data: Data, stamp: string) {
  return data.tasks.filter((t) => t.day === stamp).sort(taskOrder)
}
export function adjustHealth(d: Data, stamp: string, h: Health) {
  return { ...d, health: { ...d.health, [stamp]: { ...d.health[stamp], ...h } } }
}
export function putTask(d: Data, task: Task) {
  const tasks = d.tasks.some((t) => t.id === task.id)
    ? d.tasks.map((t) => (t.id === task.id ? task : t))
    : [...d.tasks, task]
  const link = task.planStep
  if (link) {
    const plans = d.growth.plans.map((p) =>
      p.id === link.goal
        ? { ...p, steps: p.steps.map((s) => (s.id === link.step ? { ...s, done: task.done } : s)) }
        : p,
    )
    return { ...d, tasks, growth: { ...d.growth, plans } }
  }
  return { ...d, tasks }
}
export function addUsage(d: Data, stamp: string, usage: Usage) {
  return { ...d, usage: { ...d.usage, [stamp]: usage } }
}
