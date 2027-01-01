import { validLibrary, type LibraryBook } from './library.ts'
// Daybloom Life OS records: knowledge, study, sleep, skin, recovery,
// wearables, scheduling, 2027 planning and the assistant transcript.
// Every record carries a stable id, a day key and a source so the app can
// separate verified, user-provided, estimated and suggested values.
import { localDate } from './dates.ts'
import { freshMealPlan, validMealPlan, type MealPlan } from './mealPlan.ts'

export const lifeVersion = 2

// ---------------------------------------------------------------- notes ---
export type Note = {
  id: string
  title: string
  body: string
  folder: string
  tags: string[]
  pinned: boolean
  cover: number
  created: string
  updated: string
  remindAt?: string
}
// One card on the free-form canvas board. Position is stored in the board's own
// coordinate space, so the same layout renders at any zoom level. A card with
// noteId shows that note's title and excerpt and follows its edits.
export type CanvasCard = {
  id: string
  noteId?: string
  title: string
  x: number
  y: number
  w: number
  h: number
  color: number
  pinned?: boolean
  /** Plain text shown on the card. Never rendered as HTML. */
  body?: string
  /** An http or https link shown as a link. It is never fetched. */
  url?: string
}
export type CanvasBoard = {
  id: string
  name: string
  cards: CanvasCard[]
  links: { from: string; to: string }[]
  zoom?: number
  panX?: number
  panY?: number
  updated: string
  /** Hash of the JSON Canvas file this board was imported from, for duplicate detection. */
  importedFrom?: string
}
export function freshBoard(name = 'Board', updated = ''): CanvasBoard {
  return { id: '', name, cards: [], links: [], updated }
}
export const noteFolders = ['All notes', 'Journal', 'Study', 'Work', 'Personal', 'Recipes'] as const
export function freshNote(partial: Partial<Note> = {}): Note {
  const now = new Date()
  return {
    id: partial.id ?? '',
    title: partial.title ?? '',
    body: partial.body ?? '',
    folder: partial.folder ?? 'Journal',
    tags: partial.tags ?? [],
    pinned: partial.pinned ?? false,
    cover: partial.cover ?? 0,
    created: partial.created ?? localDate(now),
    updated: partial.updated ?? localDate(now),
    remindAt: partial.remindAt,
  }
}

// ----------------------------------------------------------- flashcards ---
export type Flashcard = {
  id: string
  noteId: string
  front: string
  back: string
  line: number
  due: string
  interval: number
  ease: number
  reps: number
  lapses: number
  source?: string
  filled?: [string, string, string]
}

// --------------------------------------------------------------- study ----
export type Subject = { id: string; name: string; color: string; cover: number; teacher?: string; room?: string }
export type Topic = {
  id: string
  subjectId: string
  title: string
  status: 0 | 1 | 2
  note?: string
  exercises: number
  exercisesOk: number
}
export type Exam = {
  id: string
  subjectId: string
  title: string
  date: string
  time?: string
  weight?: number
  grade?: number
  note?: string
}
export type TimetableSlot = { id: string; subjectId: string; day: number; start: string; end: string; room?: string }
export type StudyState = {
  subjects: Subject[]
  topics: Topic[]
  exams: Exam[]
  timetable: TimetableSlot[]
  targetGrade?: number
}
export function freshStudy(): StudyState {
  return { subjects: [], topics: [], exams: [], timetable: [] }
}

// --------------------------------------------------------------- sleep ----
export type SleepStages = { deep: number; light: number; rem: number; awake: number }
export type SleepRecord = {
  id: string
  day: string
  // Both timestamps or neither. A watch that only reports duration leaves these
  // undefined; nothing invents a bedtime or a wake time for it.
  start?: string
  end?: string
  minutes: number
  source: 'manual' | 'watch' | 'device' | 'sample'
  quality?: number
  stages?: SleepStages
  naps?: number
  note?: string
}

// ---------------------------------------------------------------- skin ---
export type SkinProduct = { id: string; name: string; kind: string; note?: string }
export type SkinRoutine = { id: string; slot: 'morning' | 'evening'; productId: string; note?: string }
export type SkinEntry = {
  id: string
  day: string
  mood?: number
  concern?: string
  note?: string
  products: string[]
  routineDone?: boolean
}
export type SkinState = {
  skinType?: string
  concerns: string[]
  products: SkinProduct[]
  routines: SkinRoutine[]
  entries: SkinEntry[]
}
export function freshSkin(): SkinState {
  return { concerns: [], products: [], routines: [], entries: [] }
}

// ------------------------------------------------------------ recovery ----
export type RecoveryProfile = {
  goal: string
  behavior: string
  durationMonths?: number
  frequency?: string
  triggers: string[]
  concerns: string[]
  sleep?: number
  mood?: number
  focus?: number
  desired: string[]
  started?: string
}
export type UrgeEvent = {
  id: string
  day: string
  time: string
  intensity: number
  trigger?: string
  resisted: boolean
  note?: string
  strategy?: string
}
export type CopingPlan = { id: string; title: string; steps: string[]; when?: string }
export type RecoveryState = {
  profile?: RecoveryProfile
  urges: UrgeEvent[]
  plans: CopingPlan[]
  educationSeen: string[]
  installed: boolean
}
export function freshRecovery(): RecoveryState {
  return { urges: [], plans: [], educationSeen: [], installed: false }
}

// ----------------------------------------------------------- wearables ----
export type WearableKind = 'honor' | 'redmi' | 'health-connect' | 'manual'
export type WearableConnection = {
  id: string
  kind: WearableKind
  label: string
  connected: boolean
  lastSync?: number
  error?: string
  metrics: string[]
  deviceModel?: string
}
export type WearableRecord = {
  id: string
  source: string
  metric: string
  day: string
  start: string
  end?: string
  value: number
  unit: string
  device?: string
}
export type WearableState = { connections: WearableConnection[]; records: WearableRecord[]; enabled: boolean }
export function freshWearables(): WearableState {
  return { connections: [], records: [], enabled: false }
}

// ------------------------------------------------------------ schedule ----
export type BlockKind = 'task' | 'focus' | 'sleep' | 'meal' | 'class' | 'custom'
export type TimeBlock = {
  id: string
  day: string
  start: string
  end: string
  title: string
  kind: BlockKind
  refId?: string
  locked?: boolean
}

// ------------------------------------------------------------ 2027 plan ---
export type LifeArea = { id: string; name: string; color: string; weight?: number }
export type Milestone = { id: string; title: string; done: boolean; date?: string }
export type Quarter = { id: string; quarter: 1 | 2 | 3 | 4; title: string; milestones: Milestone[]; note?: string }
export type Checkin = {
  id: string
  day: string
  slot: 'morning' | 'evening'
  mood?: number
  energy?: number
  note?: string
  wins?: string
  tomorrow?: string
}
export type Challenge = { id: string; title: string; note?: string; done: boolean }
export type LifeState = {
  vision: string
  year: string
  areas: LifeArea[]
  quarters: Quarter[]
  checkins: Checkin[]
  challenges: Challenge[]
  reflections: Record<string, string>
}
export function freshLife(year = String(new Date().getFullYear())): LifeState {
  return { vision: '', year, areas: [], quarters: [], checkins: [], challenges: [], reflections: {} }
}

// -------------------------------------------------------- custom metrics --
export type MetricDef = { id: string; name: string; unit: string; color?: string; target?: number }
export type MetricValue = { id: string; day: string; metricId: string; value: number; source: 'manual' | 'assistant' }

// ---------------------------------------------------------- transcript ----
export type ActionReceipt = {
  id: string
  key: string
  kind: string
  label: string
  day?: string
  appliedAt: number
  undone?: boolean
  // The confirmation that produced this record. Two saves of the same sentence
  // are two different confirmations and both are allowed to exist.
  planId?: string
  confirmationId?: string
  // The record this receipt created, so undo removes exactly that one record
  // and nothing that merely looks like it.
  target?: string
  // JSON snapshot of the values that existed before this receipt changed them,
  // so undoing a check-in or a habit tick restores the earlier value instead of
  // just deleting. Kept small and validated as a plain string.
  before?: string
  // JSON snapshot of what this receipt itself wrote. Undo compares the current
  // value with it and refuses to roll back an entry that was edited afterwards.
  after?: string
}
export type ParsedPlan = {
  summary: string
  events: { kind: string; label: string; day?: string; time?: string; amount?: number; unit?: string }[]
  questions: string[]
  conflicts: string[]
  confidence: 'high' | 'medium' | 'low'
}
export type Transcript = {
  id: string
  day: string
  at: number
  text: string
  role: 'user' | 'bloom'
  // The reviewed plan this entry belongs to and the confirmation that saved it.
  // Both are stable across a reload, so a replay can be recognised.
  planId?: string
  confirmationId?: string
  parsed?: ParsedPlan
  actions?: ActionReceipt[]
}

// ------------------------------------------------------------- defaults ---
export type LifeData = {
  notes: Note[]
  boards: CanvasBoard[]
  // Optional on older journals: absent means an empty library.
  books?: LibraryBook[]
  mealPlan: MealPlan
  flashcards: Flashcard[]
  study: StudyState
  sleep: Record<string, SleepRecord[]>
  skin: SkinState
  recovery: RecoveryState
  wearables: WearableState
  blocks: TimeBlock[]
  life: LifeState
  metrics: MetricDef[]
  metricValues: MetricValue[]
  transcript: Transcript[]
  settings: LifeSettings
}
export type LifeSettings = {
  accent: 'green' | 'violet' | 'blue' | 'amber' | 'coral'
  reduceMotion: boolean
  fontScale: number
  modules: Record<string, boolean>
  weekStartsMonday: boolean
}
export function freshSettings(): LifeSettings {
  return {
    accent: 'green',
    reduceMotion: false,
    fontScale: 1,
    modules: {
      knowledge: true,
      study: true,
      sleep: true,
      skin: false,
      recovery: false,
      wearables: true,
      schedule: true,
      plan: true,
    },
    weekStartsMonday: true,
  }
}
export function freshLifeData(): LifeData {
  return {
    notes: [],
    boards: [],
    books: [],
    mealPlan: freshMealPlan(),
    flashcards: [],
    study: freshStudy(),
    sleep: {},
    skin: freshSkin(),
    recovery: freshRecovery(),
    wearables: freshWearables(),
    blocks: [],
    life: freshLife(),
    metrics: [],
    metricValues: [],
    transcript: [],
    settings: freshSettings(),
  }
}

// ------------------------------------------------------------ validation ---
const dayRe = /^\d{4}-\d{2}-\d{2}$/
const isoRe = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/
const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/
const str = (s: unknown, n = 500): s is string => typeof s === 'string' && s.length <= n
const int = (n: unknown, low = 0, high = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= low && n <= high
const num = (n: unknown, low = 0, high = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= low && n <= high
const plain = (a: unknown): a is Record<string, unknown> =>
  typeof a === 'object' && a !== null && !Array.isArray(a)
const day = (s: unknown): s is string => str(s, 10) && dayRe.test(s)
const iso = (s: unknown): s is string => str(s, 40) && isoRe.test(s)
const time = (s: unknown): s is string => str(s, 5) && timeRe.test(s)

export const validNote = (n: unknown): n is Note =>
  plain(n) &&
  str(n.id, 100) &&
  !!n.id &&
  str(n.title, 220) &&
  str(n.body, 40000) &&
  str(n.folder, 60) &&
  Array.isArray(n.tags) &&
  n.tags.length <= 40 &&
  n.tags.every((t) => str(t, 50)) &&
  typeof n.pinned === 'boolean' &&
  int(n.cover, 0, 12) &&
  day(n.created) &&
  day(n.updated) &&
  (n.remindAt === undefined || day(n.remindAt))

export const validCanvasCard = (c: unknown): c is CanvasCard =>
  plain(c) &&
  str(c.id, 100) &&
  !!c.id &&
  (c.noteId === undefined || str(c.noteId, 100)) &&
  str(c.title, 200) &&
  num(c.x, -20000, 20000) &&
  num(c.y, -20000, 20000) &&
  num(c.w, 80, 800) &&
  num(c.h, 40, 600) &&
  int(c.color, 0, 12) &&
  (c.pinned === undefined || typeof c.pinned === 'boolean') &&
  (c.body === undefined || str(c.body, 5000)) &&
  (c.url === undefined || validHttpUrl(c.url))

/** Only absolute http and https URLs. Anything else is refused, not stored. */
export function validHttpUrl(v: unknown): boolean {
  if (typeof v !== 'string' || v.length > 2000) return false
  try {
    const u = new URL(v)
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.host.length > 0
  } catch {
    return false
  }
}

export const validBoard = (b: unknown): b is CanvasBoard =>
  plain(b) &&
  str(b.id, 100) &&
  !!b.id &&
  str(b.name, 120) &&
  Array.isArray(b.cards) &&
  b.cards.length <= 400 &&
  b.cards.every(validCanvasCard) &&
  Array.isArray(b.links) &&
  b.links.length <= 800 &&
  b.links.every((l) => plain(l) && str(l.from, 100) && str(l.to, 100) && l.from !== l.to) &&
  (b.zoom === undefined || num(b.zoom, 0.3, 2.5)) &&
  (b.panX === undefined || num(b.panX, -20000, 20000)) &&
  (b.panY === undefined || num(b.panY, -20000, 20000)) &&
  (b.importedFrom === undefined || str(b.importedFrom, 40)) &&
  day(b.updated)

export const validCard = (c: unknown): c is Flashcard =>
  plain(c) &&
  str(c.id, 100) &&
  !!c.id &&
  str(c.noteId, 100) &&
  str(c.front, 2000) &&
  str(c.back, 4000) &&
  int(c.line, 0, 20000) &&
  day(c.due) &&
  num(c.interval, 0, 3650) &&
  num(c.ease, 1.3, 3) &&
  int(c.reps, 0, 10000) &&
  int(c.lapses, 0, 10000) &&
  (c.source === undefined || str(c.source, 4000))

export const validSubject = (s: unknown): s is Subject =>
  plain(s) &&
  str(s.id, 100) &&
  !!s.id &&
  str(s.name, 120) &&
  !!s.name.trim() &&
  str(s.color, 20) &&
  int(s.cover, 0, 12) &&
  (s.teacher === undefined || str(s.teacher, 120)) &&
  (s.room === undefined || str(s.room, 60))

export const validTopic = (t: unknown): t is Topic =>
  plain(t) &&
  str(t.id, 100) &&
  !!t.id &&
  str(t.subjectId, 100) &&
  str(t.title, 200) &&
  (t.status === 0 || t.status === 1 || t.status === 2) &&
  (t.note === undefined || str(t.note, 4000)) &&
  int(t.exercises, 0, 100000) &&
  int(t.exercisesOk, 0, 100000)

export const validExam = (e: unknown): e is Exam =>
  plain(e) &&
  str(e.id, 100) &&
  !!e.id &&
  str(e.subjectId, 100) &&
  str(e.title, 200) &&
  day(e.date) &&
  (e.time === undefined || time(e.time)) &&
  (e.weight === undefined || num(e.weight, 0, 100)) &&
  (e.grade === undefined || num(e.grade, 0, 100)) &&
  (e.note === undefined || str(e.note, 2000))

export const validSlot = (s: unknown): s is TimetableSlot =>
  plain(s) &&
  str(s.id, 100) &&
  !!s.id &&
  str(s.subjectId, 100) &&
  int(s.day, 0, 6) &&
  time(s.start) &&
  time(s.end) &&
  (s.room === undefined || str(s.room, 60))

export const validStudy = (s: unknown): s is StudyState =>
  plain(s) &&
  Array.isArray(s.subjects) &&
  s.subjects.length <= 200 &&
  s.subjects.every(validSubject) &&
  Array.isArray(s.topics) &&
  s.topics.length <= 5000 &&
  s.topics.every(validTopic) &&
  Array.isArray(s.exams) &&
  s.exams.length <= 2000 &&
  s.exams.every(validExam) &&
  Array.isArray(s.timetable) &&
  s.timetable.length <= 2000 &&
  s.timetable.every(validSlot) &&
  (s.targetGrade === undefined || num(s.targetGrade, 0, 100))

export const validStages = (s: unknown): s is SleepStages =>
  plain(s) &&
  num(s.deep, 0, 1440) &&
  num(s.light, 0, 1440) &&
  num(s.rem, 0, 1440) &&
  num(s.awake, 0, 1440)

export const validSleep = (s: unknown): s is SleepRecord =>
  plain(s) &&
  str(s.id, 100) &&
  !!s.id &&
  day(s.day) &&
  // Either both timestamps are present and valid, or neither is. One without
  // the other is rejected so no reader can fall back to an invented time.
  (s.start === undefined || iso(s.start)) &&
  (s.end === undefined || iso(s.end)) &&
  ((s.start === undefined) === (s.end === undefined)) &&
  int(s.minutes, 0, 1440) &&
  ['manual', 'watch', 'device', 'sample'].includes(s.source as string) &&
  (s.quality === undefined || int(s.quality, 1, 5)) &&
  (s.stages === undefined || validStages(s.stages)) &&
  (s.naps === undefined || int(s.naps, 0, 20)) &&
  (s.note === undefined || str(s.note, 2000))

export const validSkin = (s: unknown): s is SkinState =>
  plain(s) &&
  (s.skinType === undefined || str(s.skinType, 60)) &&
  Array.isArray(s.concerns) &&
  s.concerns.length <= 60 &&
  s.concerns.every((c) => str(c, 80)) &&
  Array.isArray(s.products) &&
  s.products.length <= 500 &&
  s.products.every(
    (p) => plain(p) && str(p.id, 100) && !!p.id && str(p.name, 120) && str(p.kind, 60) && (p.note === undefined || str(p.note, 400)),
  ) &&
  Array.isArray(s.routines) &&
  s.routines.length <= 100 &&
  s.routines.every(
    (r) =>
      plain(r) &&
      str(r.id, 100) &&
      !!r.id &&
      (r.slot === 'morning' || r.slot === 'evening') &&
      str(r.productId, 100) &&
      (r.note === undefined || str(r.note, 400)),
  ) &&
  Array.isArray(s.entries) &&
  s.entries.length <= 20000 &&
  s.entries.every(
    (e) =>
      plain(e) &&
      str(e.id, 100) &&
      !!e.id &&
      day(e.day) &&
      (e.mood === undefined || int(e.mood, 1, 5)) &&
      (e.concern === undefined || str(e.concern, 120)) &&
      (e.note === undefined || str(e.note, 2000)) &&
      Array.isArray(e.products) &&
      e.products.every((p) => str(p, 100)) &&
      (e.routineDone === undefined || typeof e.routineDone === 'boolean'),
  )

export const validRecovery = (r: unknown): r is RecoveryState =>
  plain(r) &&
  (r.profile === undefined ||
    (plain(r.profile) &&
      str(r.profile.goal, 200) &&
      str(r.profile.behavior, 120) &&
      (r.profile.durationMonths === undefined || int(r.profile.durationMonths, 0, 1200)) &&
      (r.profile.frequency === undefined || str(r.profile.frequency, 120)) &&
      Array.isArray(r.profile.triggers) &&
      r.profile.triggers.every((t) => str(t, 120)) &&
      Array.isArray(r.profile.concerns) &&
      r.profile.concerns.every((c) => str(c, 120)) &&
      (r.profile.sleep === undefined || int(r.profile.sleep, 1, 5)) &&
      (r.profile.mood === undefined || int(r.profile.mood, 1, 5)) &&
      (r.profile.focus === undefined || int(r.profile.focus, 1, 5)) &&
      Array.isArray(r.profile.desired) &&
      r.profile.desired.every((d) => str(d, 200)) &&
      (r.profile.started === undefined || day(r.profile.started)))) &&
  Array.isArray(r.urges) &&
  r.urges.length <= 20000 &&
  r.urges.every(
    (u) =>
      plain(u) &&
      str(u.id, 100) &&
      !!u.id &&
      day(u.day) &&
      time(u.time) &&
      int(u.intensity, 1, 5) &&
      typeof u.resisted === 'boolean' &&
      (u.trigger === undefined || str(u.trigger, 200)) &&
      (u.note === undefined || str(u.note, 2000)) &&
      (u.strategy === undefined || str(u.strategy, 200)),
  ) &&
  Array.isArray(r.plans) &&
  r.plans.length <= 200 &&
  r.plans.every(
    (p) =>
      plain(p) &&
      str(p.id, 100) &&
      !!p.id &&
      str(p.title, 160) &&
      Array.isArray(p.steps) &&
      p.steps.length <= 30 &&
      p.steps.every((s) => str(s, 300)) &&
      (p.when === undefined || str(p.when, 120)),
  ) &&
  Array.isArray(r.educationSeen) &&
  r.educationSeen.length <= 200 &&
  r.educationSeen.every((e) => str(e, 100)) &&
  typeof r.installed === 'boolean'

const metricKeys = [
  'steps',
  'distance',
  'active-calories',
  'total-calories',
  'heart-rate',
  'resting-heart-rate',
  'hrv',
  'stress',
  'spo2',
  'sleep',
  'sleep-stages',
  'weight',
  'movement',
  'workout',
] as const
export const wearableMetrics = metricKeys
export const validWearables = (w: unknown): w is WearableState =>
  plain(w) &&
  Array.isArray(w.connections) &&
  w.connections.length <= 20 &&
  w.connections.every(
    (c) =>
      plain(c) &&
      str(c.id, 100) &&
      !!c.id &&
      ['honor', 'redmi', 'health-connect', 'manual'].includes(c.kind as string) &&
      str(c.label, 120) &&
      typeof c.connected === 'boolean' &&
      (c.lastSync === undefined || int(c.lastSync)) &&
      (c.error === undefined || str(c.error, 400)) &&
      Array.isArray(c.metrics) &&
      c.metrics.every((m) => (metricKeys as readonly string[]).includes(m as string)) &&
      (c.deviceModel === undefined || str(c.deviceModel, 120)),
  ) &&
  Array.isArray(w.records) &&
  w.records.length <= 200000 &&
  w.records.every(
    (r) =>
      plain(r) &&
      str(r.id, 100) &&
      !!r.id &&
      str(r.source, 60) &&
      str(r.metric, 60) &&
      day(r.day) &&
      iso(r.start) &&
      (r.end === undefined || iso(r.end)) &&
      num(r.value, 0, 1000000) &&
      str(r.unit, 20) &&
      (r.device === undefined || str(r.device, 120)),
  ) &&
  typeof w.enabled === 'boolean'

export const validBlock = (b: unknown): b is TimeBlock =>
  plain(b) &&
  str(b.id, 100) &&
  !!b.id &&
  day(b.day) &&
  time(b.start) &&
  time(b.end) &&
  str(b.title, 200) &&
  ['task', 'focus', 'sleep', 'meal', 'class', 'custom'].includes(b.kind as string) &&
  (b.refId === undefined || str(b.refId, 100)) &&
  (b.locked === undefined || typeof b.locked === 'boolean')

export const validLife = (l: unknown): l is LifeState =>
  plain(l) &&
  str(l.vision, 2000) &&
  str(l.year, 4) &&
  Array.isArray(l.areas) &&
  l.areas.length <= 30 &&
  l.areas.every(
    (a) => plain(a) && str(a.id, 100) && !!a.id && str(a.name, 80) && str(a.color, 20) && (a.weight === undefined || num(a.weight, 0, 100)),
  ) &&
  Array.isArray(l.quarters) &&
  l.quarters.length <= 8 &&
  l.quarters.every(
    (q) =>
      plain(q) &&
      str(q.id, 100) &&
      !!q.id &&
      (q.quarter === 1 || q.quarter === 2 || q.quarter === 3 || q.quarter === 4) &&
      str(q.title, 160) &&
      Array.isArray(q.milestones) &&
      q.milestones.length <= 100 &&
      q.milestones.every(
        (m) => plain(m) && str(m.id, 100) && !!m.id && str(m.title, 200) && typeof m.done === 'boolean' && (m.date === undefined || day(m.date)),
      ) &&
      (q.note === undefined || str(q.note, 2000)),
  ) &&
  Array.isArray(l.checkins) &&
  l.checkins.length <= 20000 &&
  l.checkins.every(
    (c) =>
      plain(c) &&
      str(c.id, 100) &&
      !!c.id &&
      day(c.day) &&
      (c.slot === 'morning' || c.slot === 'evening') &&
      (c.mood === undefined || int(c.mood, 1, 5)) &&
      (c.energy === undefined || int(c.energy, 1, 5)) &&
      (c.note === undefined || str(c.note, 2000)) &&
      (c.wins === undefined || str(c.wins, 1000)) &&
      (c.tomorrow === undefined || str(c.tomorrow, 1000)),
  ) &&
  Array.isArray(l.challenges) &&
  l.challenges.length <= 200 &&
  l.challenges.every(
    (c) =>
      plain(c) &&
      str(c.id, 100) &&
      !!c.id &&
      str(c.title, 200) &&
      (c.note === undefined || str(c.note, 1000)) &&
      typeof c.done === 'boolean',
  ) &&
  plain(l.reflections) &&
  Object.keys(l.reflections).length <= 500 &&
  Object.entries(l.reflections).every(([k, v]) => day(k) && str(v, 4000))

export const validMetric = (m: unknown): m is MetricDef =>
  plain(m) &&
  str(m.id, 100) &&
  !!m.id &&
  str(m.name, 80) &&
  !!m.name.trim() &&
  str(m.unit, 30) &&
  (m.color === undefined || str(m.color, 20)) &&
  (m.target === undefined || num(m.target, 0, 1000000))
export const validMetricValue = (v: unknown): v is MetricValue =>
  plain(v) &&
  str(v.id, 100) &&
  !!v.id &&
  day(v.day) &&
  str(v.metricId, 100) &&
  num(v.value, 0, 1000000) &&
  (v.source === 'manual' || v.source === 'assistant')

export const validReceipt = (r: unknown): r is ActionReceipt =>
  plain(r) &&
  str(r.id, 100) &&
  !!r.id &&
  str(r.key, 200) &&
  str(r.kind, 40) &&
  str(r.label, 200) &&
  (r.day === undefined || day(r.day)) &&
  int(r.appliedAt) &&
  (r.undone === undefined || typeof r.undone === 'boolean') &&
  (r.planId === undefined || (str(r.planId, 80) && !!r.planId)) &&
  (r.confirmationId === undefined || (str(r.confirmationId, 80) && !!r.confirmationId)) &&
  (r.target === undefined || (str(r.target, 120) && !!r.target)) &&
  (r.before === undefined || str(r.before, 4000)) &&
  (r.after === undefined || str(r.after, 4000))
export const validParsed = (p: unknown): p is ParsedPlan =>
  plain(p) &&
  str(p.summary, 1000) &&
  Array.isArray(p.events) &&
  p.events.length <= 60 &&
  p.events.every(
    (e) =>
      plain(e) &&
      str(e.kind, 40) &&
      str(e.label, 300) &&
      (e.day === undefined || day(e.day)) &&
      (e.time === undefined || time(e.time)) &&
      (e.amount === undefined || num(e.amount, 0, 1000000)) &&
      (e.unit === undefined || str(e.unit, 30)),
  ) &&
  Array.isArray(p.questions) &&
  p.questions.length <= 10 &&
  p.questions.every((q) => str(q, 300)) &&
  Array.isArray(p.conflicts) &&
  p.conflicts.length <= 10 &&
  p.conflicts.every((c) => str(c, 300)) &&
  ['high', 'medium', 'low'].includes(p.confidence as string)
export const validTranscript = (t: unknown): t is Transcript =>
  plain(t) &&
  str(t.id, 100) &&
  !!t.id &&
  day(t.day) &&
  int(t.at) &&
  str(t.text, 20000) &&
  (t.role === 'user' || t.role === 'bloom') &&
  (t.parsed === undefined || validParsed(t.parsed)) &&
  (t.planId === undefined || (str(t.planId, 80) && !!t.planId)) &&
  (t.confirmationId === undefined || (str(t.confirmationId, 80) && !!t.confirmationId)) &&
  (t.actions === undefined || (Array.isArray(t.actions) && t.actions.every(validReceipt)))

export const validSettings = (s: unknown): s is LifeSettings =>
  plain(s) &&
  ['green', 'violet', 'blue', 'amber', 'coral'].includes(s.accent as string) &&
  typeof s.reduceMotion === 'boolean' &&
  num(s.fontScale, 0.8, 1.6) &&
  plain(s.modules) &&
  Object.keys(s.modules).length <= 40 &&
  Object.values(s.modules).every((v) => typeof v === 'boolean') &&
  typeof s.weekStartsMonday === 'boolean'

export const validLifeData = (l: unknown): l is LifeData =>
  plain(l) &&
  Array.isArray(l.notes) &&
  l.notes.length <= 20000 &&
  l.notes.every(validNote) &&
  // Boards are optional on older records: a journal saved before the canvas
  // existed simply has none and is upgraded with an empty list.
  (l.boards === undefined || (Array.isArray(l.boards) && l.boards.length <= 60 && l.boards.every(validBoard))) &&
  (l.books === undefined || validLibrary(l.books)) &&
  (l.mealPlan === undefined || validMealPlan(l.mealPlan)) &&
  Array.isArray(l.flashcards) &&
  l.flashcards.length <= 50000 &&
  l.flashcards.every(validCard) &&
  validStudy(l.study) &&
  plain(l.sleep) &&
  Object.keys(l.sleep).length <= 5000 &&
  Object.entries(l.sleep).every(([k, v]) => day(k) && Array.isArray(v) && v.length <= 40 && v.every(validSleep)) &&
  validSkin(l.skin) &&
  validRecovery(l.recovery) &&
  validWearables(l.wearables) &&
  Array.isArray(l.blocks) &&
  l.blocks.length <= 50000 &&
  l.blocks.every(validBlock) &&
  validLife(l.life) &&
  Array.isArray(l.metrics) &&
  l.metrics.length <= 200 &&
  l.metrics.every(validMetric) &&
  Array.isArray(l.metricValues) &&
  l.metricValues.length <= 100000 &&
  l.metricValues.every(validMetricValue) &&
  Array.isArray(l.transcript) &&
  l.transcript.length <= 20000 &&
  l.transcript.every(validTranscript) &&
  validSettings(l.settings)
