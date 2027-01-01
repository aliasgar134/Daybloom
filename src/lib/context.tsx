import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { emptyData, type Data, type TaskDraft, type Usage, type Timer } from './model.ts'
import { access, device, mergeUsage, schedule, type Access } from './device.ts'
import { localDate } from './dates.ts'
import { mode, persist, restore, clearRecords } from './records.ts'
import { sampleData } from './samples.ts'
import { syncNotesToTasks } from './noteSync.ts'

// Applies the done-state changes of tasks to linked note lines, when the task list changed.
function applyPlanSync(prev: Data, next: Data): Data {
  if (!next.life || prev.tasks === next.tasks) return next
  const notes = syncNotesToTasks(next.life.notes, prev.tasks, next.tasks)
  return notes === next.life.notes ? next : { ...next, life: { ...next.life, notes } }
}

export { pageNames }
import { pageNames } from './pages.ts'
// Pages are grouped so the tools sheet and the desktop nav stay readable as
// Daybloom grows, instead of one long row of tabs.
export const navGroups: Record<string, Page[]> = {
  Day: ['today', 'plan', 'focus', 'bloom'],
  Wellbeing: ['screen', 'health', 'sleep', 'habits', 'recovery', 'skin'],
  Life: ['food', 'tally', 'calendar', 'knowledge', 'study'],
  Plan: ['year', 'life', 'wearables'],
}
export type Page = keyof typeof pageNames
export type Panel =
  | { kind: 'tools' }
  | { kind: 'limit'; limit?: import('./limits.ts').AppLimit; app?: import('./model.ts').UsageApp }
  | { kind: 'pause' }
  | { kind: 'private'; guide?: boolean }
  | { kind: 'habit'; habit?: import('./growth.ts').Habit; template?: Partial<import('./growth.ts').Habit> }
  | { kind: 'habitLog'; habit: import('./growth.ts').Habit; day: string }
  | { kind: 'habitStats'; habit: import('./growth.ts').Habit; day?: string }
  | { kind: 'plan'; year: string; plan?: import('./growth.ts').Resolution; idea?: number }
  | { kind: 'review'; year: string }
  | { kind: 'note'; day: string }
  | {
      kind: 'food'
      day?: string
      meal?: import('./food.ts').Meal
      entry?: import('./food.ts').MealEntry
      query?: string
      qty?: number
      grams?: boolean
    }
  | { kind: 'profileFood' }
  | { kind: 'recipe'; day: string; meal: import('./food.ts').Meal }
  | {
      kind: 'transaction'
      item?: import('./money.ts').MoneyEntry
      day?: string
      goalId?: string
      amount?: number
      category?: import('./money.ts').SpendKind
      entryKind?: import('./money.ts').EntryKind
      source?: (typeof import('./money.ts').incomeKinds)[number]
      review?: boolean
    }
  | { kind: 'savings'; goal?: import('./money.ts').SavingGoal; target?: number; suggested?: string }
  | { kind: 'budget' }
  | { kind: 'task'; task?: TaskDraft }
  | { kind: 'usage'; date?: string }
  | { kind: 'checkin'; date?: string; field?: string }
  | { kind: 'focus'; minutes?: number; taskId?: string }
  | { kind: 'settings'; section?: 'goals' | 'data' | 'profile' }
  | { kind: 'inbox' | 'access' | 'welcome' | 'start' | 'timerDone' | 'reset' | 'about' | 'legal' }
  | { kind: 'import'; records: Data }
  | { kind: 'calendarImport' }
  | { kind: 'canvasImport'; text: string; name: string }
  | { kind: 'bookEdit'; id?: string; draft?: Partial<import('./library.ts').LibraryBook> }
  | { kind: 'bookRead'; id: string }
type Toast = { text: string; undo?: () => void }
type Change = (fn: (d: Data) => Data) => void
type ScreenStart = { date: string; week: boolean }
export type ChatItem = {
  text: string
  role: 'user' | 'bloom'
  action?: import('./assistant.ts').Action
  pending?: boolean
}
type Store = {
  data: Data
  update: Change
  today: string
  now: Date
  sample: boolean
  page: Page
  screenStart?: ScreenStart
  navigate: (p: Page, range?: ScreenStart) => void
  panel: Panel | null
  open: (p: Panel) => void
  close: () => void
  toast: (msg: string, undo?: () => void) => void
  messages: ChatItem[]
  setMessages: React.Dispatch<React.SetStateAction<ChatItem[]>>
  changeSpace: (sample: boolean, data?: Data) => void
  reset: () => void
  status: Access
  sync: () => void
  syncing: boolean
  alerts: boolean
}
const Context = createContext<Store | null>(null)
export function useApp() {
  const ctx = useContext(Context)
  if (!ctx) throw new Error('Missing Daybloom provider')
  return ctx
}
function currentPage(): Page {
  const p = location.hash.slice(1)
  return Object.hasOwnProperty.call(pageNames, p) ? (p as Page) : 'today'
}
function initial() {
  const space = mode(!!device)
  const sample = space === 'sample'
  try {
    const data = restore(sample) ?? (sample ? sampleData(localDate()) : emptyData())
    return { space, sample, data, error: false }
  } catch {
    return { space, sample, data: emptyData(), error: true }
  }
}
export function timerLeft(timer: Timer) {
  return timer.endsAt === null ? timer.remaining : Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000))
}
export function AppProvider({ children }: { children: ReactNode }) {
  const [init] = useState(initial)
  const [sample, setSample] = useState(init.sample)
  const [data, setData] = useState<Data>(init.data)
  // Every write passes through here, so a Plan change keeps linked note checkboxes in step.
  const update = useCallback<Change>((fn) => setData((prev) => applyPlanSync(prev, fn(prev))), [])
  const [now, setNow] = useState(() => new Date())
  const today = localDate(now)
  const [page, setPage] = useState<Page>(currentPage)
  const [screenStart, setScreenStart] = useState<ScreenStart>()
  const [panel, setPanel] = useState<Panel | null>(init.space === 'welcome' ? { kind: 'welcome' } : null)
  const [notice, setNotice] = useState<Toast | null>(null)
  const [messages, setMessages] = useState<ChatItem[]>([])
  const [status, setStatus] = useState(access)
  const [syncing, setSyncing] = useState(false)
  const [alerts, setAlerts] = useState(() => device?.notifications() || false)
  const [storageError, setStorageError] = useState(init.error)
  const [suspended, setSuspended] = useState(init.error)
  const latest = useRef(data)
  latest.current = data
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const toast = useCallback((text: string, undo?: () => void) => {
    clearTimeout(noticeTimer.current)
    setNotice({ text, undo })
    noticeTimer.current = setTimeout(() => setNotice(null), undo ? 6000 : 3100)
  }, [])
  function navigate(p: Page, range?: ScreenStart) {
    setPanel(null)
    setScreenStart(p === 'screen' ? range : undefined)
    if (p !== page) location.hash = p
    setPage(p)
    window.scrollTo(0, 0)
  }
  function close() {
    setPanel(null)
  }
  useEffect(() => {
    const onHash = () => {
      setPage(currentPage())
      close()
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  useEffect(() => {
    document.title = 'Daybloom — ' + pageNames[page]
    window.bloomBack = () => {
      if (panel?.kind === 'welcome') return false
      if (panel) {
        close()
        return true
      }
      if (page !== 'today') {
        navigate('today')
        return true
      }
      return false
    }
    return () => {
      delete window.bloomBack
    }
  }, [page, panel])
  const welcome = panel?.kind === 'welcome'
  useEffect(() => {
    if (suspended || welcome) return
    try {
      persist(data, sample)
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }, [data, sample, suspended, welcome])
  useEffect(() => {
    if (!device || welcome || suspended) return
    schedule(sample ? emptyData() : latest.current)
  }, [data.tasks, data.timer, data.reminders, sample, today, welcome, suspended])
  useEffect(() => {
    const enabled =
      !sample && !suspended && !welcome && alerts && status === 'connected' && data.limitReminders
    const limits = enabled
      ? data.limits.filter((l) => l.pkg).map(({ id, pkg, minutes, days, windows, rule, cooldownMinutes, releasedUntil }) => ({
          id,
          pkg,
          minutes,
          days,
          windows,
          rule,
          cooldownMinutes,
          releasedUntil,
        }))
      : []
    device?.limitWatch?.(JSON.stringify(limits))
  }, [alerts, status, data.limits, sample, suspended, welcome, data.limitReminders])
  const sync = useCallback(() => {
    const s = access()
    setStatus(s)
    setAlerts(device?.notifications() || false)
    if (sample || welcome || suspended || s !== 'connected' || !device) {
      setSyncing(false)
      return
    }
    setSyncing(true)
    try {
      device.queryUsage()
    } catch {
      setStatus('error')
      setSyncing(false)
    }
  }, [sample, welcome, suspended])
  useEffect(() => {
    const onResult = (e: Event) => {
      if (sample || welcome || suspended) return
      setSyncing(false)
      const info = (e as CustomEvent).detail as { usage?: Record<string, Usage>; error?: string }
      if (info.usage) {
        const records = info.usage
        update((d) => mergeUsage(d, records))
        setStatus('connected')
      } else setStatus(info.error === 'permission' ? 'denied' : 'error')
    }
    const onPermission = (e: Event) => {
      const allowed = (e as CustomEvent).detail === true
      setAlerts(allowed)
      update((d) => ({ ...d, reminders: allowed }))
      toast(allowed ? 'Reminders turned on' : 'Notification permission is off')
    }
    const onExport = (e: Event) => toast((e as CustomEvent).detail ? 'File saved' : 'Couldn’t save this file')
    const tick = () => {
      if (!document.hidden) setNow(new Date())
    }
    const refresh = () => {
      if (!document.hidden) {
        tick()
        sync()
      }
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('bloom-resume', refresh)
    window.addEventListener('bloom-usage', onResult)
    window.addEventListener('bloom-permission', onPermission)
    window.addEventListener('bloom-export', onExport)
    const every = setInterval(tick, 20000)
    const periodic = setInterval(refresh, 120000)
    refresh()
    return () => {
      clearInterval(every)
      clearInterval(periodic)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('bloom-resume', refresh)
      window.removeEventListener('bloom-usage', onResult)
      window.removeEventListener('bloom-permission', onPermission)
      window.removeEventListener('bloom-export', onExport)
    }
  }, [sync, today, toast, welcome, suspended, sample])
  useEffect(() => {
    const t = data.timer
    if (!t?.endsAt) return
    const finish = t.endsAt
    const complete = () => {
      if (finish > Date.now() || latest.current.timer?.endsAt !== finish) return
      update((d) => {
        if (d.timer?.endsAt !== finish) return d
        const task = d.tasks.find((i) => i.id === t.taskId)
        const session = {
          minutes: Math.round(t.seconds / 60),
          taskId: task?.id,
          task: task?.title,
          finished: finish,
          day: localDate(new Date(finish)),
        }
        return { ...d, timer: undefined, sessions: [session, ...d.sessions] }
      })
      setPanel((current) => {
        if (current && current.kind !== 'focus') {
          return current
        }
        return { kind: 'timerDone' }
      })
      toast('Focus session complete')
    }
    const timer = window.setTimeout(complete, Math.max(0, finish - Date.now()) + 50)
    document.addEventListener('visibilitychange', complete)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', complete)
    }
  }, [data.timer, toast])
  function changeSpace(useSample: boolean, records?: Data) {
    try {
      const value = records || restore(useSample) || (useSample ? sampleData(today) : emptyData())
      persist(value, useSample)
      setSuspended(false)
      setSample(useSample)
      setData(value)
      setMessages([])
      setNotice(null)
      navigate('today')
    } catch {
      toast('Couldn’t open that journal. Check your storage.')
    }
  }
  function reset() {
    try {
      clearRecords()
      device?.schedule(JSON.stringify({ tasks: [], timer: null }))
      device?.limitWatch?.('[]')
      setSample(false)
      setData(emptyData())
      setSuspended(false)
      setStorageError(false)
      setMessages([])
      setNotice(null)
      navigate('today')
      setPanel({ kind: 'welcome' })
    } catch {
      toast('Your browser blocked changes to storage')
    }
  }
  return (
    <Context.Provider
      value={{
        data,
        update,
        today,
        now,
        sample,
        page,
        screenStart,
        navigate,
        panel,
        open: setPanel,
        close,
        toast,
        messages,
        setMessages,
        changeSpace,
        reset,
        status,
        sync,
        syncing,
        alerts,
      }}
    >
      {storageError && (
        <div role="alert" className="warning-bar">
          {suspended
            ? 'This journal couldn’t be read. Saving is paused.'
            : 'Saving failed. Back up your journal before leaving.'}{' '}
          <button onClick={() => setPanel({ kind: 'settings', section: 'data' })}>Manage storage</button>
        </div>
      )}
      {children}
      {notice && (
        <div role="status" className="toast">
          <span>{notice.text}</span>
          {notice.undo && (
            <button
              onClick={() => {
                notice.undo?.()
                setNotice(null)
              }}
            >
              Undo
            </button>
          )}
        </div>
      )}
    </Context.Provider>
  )
}
