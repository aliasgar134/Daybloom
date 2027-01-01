import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bell,
  BellRing,
  CalendarDays,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  CircleCheckBig,
  Heart,
  HeartPulse,
  House,
  LockKeyhole,
  Settings,
  Smartphone,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { Button, Empty, IconButton, LinkButton, Sheet, SymbolTile } from './components/common.tsx'
import { pageNames, useApp, type Page, type Panel } from './lib/context.tsx'
import { clock, duration, formatDate, greeting } from './lib/dates.ts'
import { dailyTasks, type Data } from './lib/model.ts'
import { hasJournal } from './lib/records.ts'
import { ScreenCard, ScreenPage, UsageSheet } from './features/Screen.tsx'
import { TaskCard, TaskSheet } from './features/Tasks.tsx'
import { CheckinSheet, HealthPage, HealthCard } from './features/Health.tsx'
import { AboutBloom, BloomPage, BloomCard } from './features/Bloom.tsx'
import { FocusButton, FocusPage, FocusSheet, TimerDone } from './features/Focus.tsx'
import {
  AccessSheet,
  Avatar,
  LegalSheet,
  EraseSheet,
  RestoreSheet,
  SettingsSheet,
  StartSheet,
} from './features/Settings.tsx'
import { device } from './lib/device.ts'
import { Wallet, LayoutGrid, Utensils, Sprout, Flag, Search } from 'lucide-react'
import { HabitsPage, HabitSheet, HabitLogSheet } from './features/Habits.tsx'
import { CalendarImportSheet } from './features/CalendarImport.tsx'
import { HabitStatsSheet } from './features/HabitStats.tsx'
import { CalendarPage, NoteSheet } from './features/Calendar.tsx'
import { YearPage, PlanSheet, ReviewSheet } from './features/Year.tsx'
import { dailyHabits, complete } from './lib/growth.ts'
import { LimitSheet, PauseSheet } from './features/Limits.tsx'
import { limitStats } from './lib/limits.ts'
import { PrivateSheet } from './features/Private.tsx'
import { BudgetSheet, SavingsSheet, TallyPage, TransactionSheet } from './features/Tally.tsx'
import { FoodPage, FoodSheet, NutritionProfileSheet, RecipeSheet } from './features/Food.tsx'
import { KnowledgePage } from './features/Knowledge.tsx'
import { PlanningPage } from './features/Planning.tsx'
import { StudyPage } from './features/Study.tsx'
import { RecoveryPage } from './features/Recovery.tsx'
import { SleepPage } from './features/Sleep.tsx'
import { SkinPage } from './features/Skin.tsx'
import { WearablesPage } from './features/Wearables.tsx'
import { Plan2027Page } from './features/Plan2027.tsx'
import { BloomCapture } from './features/BloomCapture.tsx'
import { CanvasImportSheet } from './features/CanvasImport.tsx'
import { BookEditSheet, BookReadSheet } from './features/Library.tsx'
import { CommandPalette, isPaletteShortcut } from './features/CommandPalette.tsx'
import { navGroups } from './lib/context.tsx'
import {
  BedDouble,
  BookOpen,
  Compass,
  GraduationCap,
  HeartHandshake,
  ListChecks,
  Sparkle,
  Watch,
  Timer,
} from 'lucide-react'

const navIcons: Record<Page, LucideIcon> = {
  today: House,
  screen: Smartphone,
  tasks: CircleCheckBig,
  plan: ListChecks,
  health: HeartPulse,
  sleep: BedDouble,
  bloom: Sparkles,
  focus: Timer,
  tally: Wallet,
  food: Utensils,
  habits: Sprout,
  recovery: HeartHandshake,
  skin: Sparkle,
  knowledge: BookOpen,
  study: GraduationCap,
  wearables: Watch,
  calendar: CalendarDays,
  year: Flag,
  life: Compass,
}
const pinned: Page[] = ['today', 'plan', 'health', 'bloom']
const extra: Page[] = (Object.keys(navIcons) as Page[]).filter((p) => !pinned.includes(p))
function ToolsSheet() {
  const { navigate, page, data } = useApp()
  const modules = data.life?.settings.modules ?? {}
  return (
    <Sheet title="All tools">
      <div className="form">
        {Object.entries(navGroups).map(([group, pages]) => {
          const visible = pages.filter((p) => {
            const key = moduleKey[p]
            return !key || modules[key] !== false
          })
          if (!visible.length) return null
          return (
            <section key={group} className="tools-group">
              <h3>{group}</h3>
              <div className="all-tools">
                {visible.map((p) => {
                  const Icon = navIcons[p]
                  return (
                    <button key={p} aria-current={page === p ? 'page' : undefined} onClick={() => navigate(p)}>
                      <Icon size={23} />
                      <strong>{pageNames[p]}</strong>
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
        <p className="hint small">
          Modules can be hidden in Settings → Modules. Bloom’s capture bar stays available on every page.
        </p>
      </div>
    </Sheet>
  )
}
// Which optional module controls each page (pages not listed are always on).
const moduleKey: Partial<Record<Page, string>> = {
  knowledge: 'knowledge',
  study: 'study',
  sleep: 'sleep',
  skin: 'skin',
  recovery: 'recovery',
  wearables: 'wearables',
  plan: 'schedule',
  life: 'plan',
}

function ProfileMenu() {
  const { data, open, sample, changeSpace } = useApp()
  const [menu, set] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const click = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) set(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        set(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', click)
    document.addEventListener('focusin', click)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', click)
      document.removeEventListener('focusin', click)
      document.removeEventListener('keydown', key)
    }
  }, [menu])
  function show(p: Panel) {
    set(false)
    open(p)
  }
  return (
    <div className="profile" ref={ref}>
      <button
        className="profile-button"
        onClick={() => set(!menu)}
        aria-label="Profile and settings"
        aria-expanded={menu}
      >
        <Avatar name={data.name} avatar={data.avatar} />
        <ChevronDown size={16} />
      </button>
      {menu && (
        <div className="popover profile-menu">
          <div className="popover-heading">
            <strong>{data.name || 'My journal'}</strong>
            <small>{sample ? 'Sample day' : 'Stored on this device'}</small>
          </div>
          {sample && (
            <button
              className="go-personal"
              onClick={() => {
                set(false)
                if (hasJournal()) changeSpace(false)
                else show({ kind: 'start' })
              }}
            >
              <BookOpen />
              {hasJournal() ? 'Return to my journal' : 'Start my journal'}
            </button>
          )}
          <button onClick={() => show({ kind: 'settings' })}>
            <Settings />
            Profile & settings
          </button>
          <button onClick={() => show({ kind: 'settings', section: 'goals' })}>
            <Heart />
            My goals
          </button>
          <button onClick={() => show({ kind: 'access' })}>
            <Smartphone />
            Phone tracking
          </button>
          <button onClick={() => show({ kind: 'settings', section: 'data' })}>
            <LockKeyhole />
            Data & privacy
          </button>
        </div>
      )}
    </div>
  )
}
function alerts(data: Data, today: string) {
  type Notice = {
    id: string
    icon: LucideIcon
    tone: string
    title: string
    text: string
    panel?: Panel
    page?: Page
  }
  const items: Notice[] = []
  const usage = data.usage[today]
  const remaining = dailyTasks(data, today).filter((t) => !t.done)
  const overdue = data.tasks.filter((t) => t.day < today && !t.done)
  const h = data.health[today]
  for (const limit of data.limits) {
    const result = limitStats(limit, usage)
    if (result.reached)
      items.push({
        id: today + 'limit' + limit.id + limit.minutes,
        icon: Smartphone,
        tone: 'orange',
        title: limit.name + ' reached its limit',
        text: duration(result.minutes) + ' used today. Take a minute to reset.',
        panel: { kind: 'pause' },
      })
  }
  if (usage && usage.minutes >= data.goals.screen)
    items.push({
      id: today + 'screen',
      icon: Smartphone,
      tone: 'green',
      title: 'Screen time goal reached',
      text: `You’ve logged ${duration(usage.minutes)} today. See your breakdown.`,
      page: 'screen',
    })
  if (!h || (!h.energy && !h.mood))
    items.push({
      id: today + 'checkin',
      icon: HeartPulse,
      tone: 'coral',
      title: 'How are you feeling?',
      text: 'Add your energy or mood to personalize today’s plan.',
      panel: { kind: 'checkin' },
    })
  if (remaining.length) {
    const next = remaining[0]
    items.push({
      id: today + next.id + next.time,
      icon: CircleCheckBig,
      tone: 'orange',
      title: next.title,
      text: (next.time ? clock(next.time) + ' · ' : '') + duration(next.duration) + ' planned',
      panel: { kind: 'task', task: next },
    })
  }
  if (overdue.length)
    items.push({
      id: today + 'overdue' + overdue.length,
      icon: CalendarDays,
      tone: 'orange',
      title: 'Still on your list',
      text: `${overdue.length} overdue ${overdue.length === 1 ? 'task' : 'tasks'}. Choose a new time or mark as done.`,
      page: 'tasks',
    })
  if (data.sessions.some((s) => s.day === today)) {
    const spent = data.sessions.filter((s) => s.day === today).reduce((a, b) => a + b.minutes, 0)
    items.push({
      id: today + 'session' + spent,
      icon: CheckCheck,
      tone: 'purple',
      title: 'Time well spent',
      text: `You’ve completed ${duration(spent)} of focus today.`,
      page: 'health',
    })
  }
  return items
}
function Inbox() {
  const { data, update, open, navigate, today, sample, alerts: permission } = useApp()
  const items = alerts(data, today)
  const [initial] = useState(data.seen)
  useEffect(() => {
    const ids = items.map((i) => i.id)
    update((d) => ({ ...d, seen: [...new Set([...d.seen, ...ids])].slice(-120) }))
  }, [])
  return (
    <Sheet title="Notifications">
      <div className="form">
        <div className="inbox">
          {items.map((item) => (
            <button key={item.id} onClick={() => (item.panel ? open(item.panel) : navigate(item.page!))}>
              <SymbolTile icon={item.icon} tone={item.tone} />
              <span>
                <strong>{item.title}</strong>
                <small>{item.text}</small>
              </span>
              {!initial.includes(item.id) && <i className="online-dot" />}
              <ChevronRight size={17} />
            </button>
          ))}
          {!items.length && (
            <Empty
              icon={Bell}
              title="You’re all caught up."
              body="Task reminders and goal updates will appear here."
            />
          )}
        </div>
        {device && !sample && (
          <Button tone="soft" onClick={() => open({ kind: 'settings' })}>
            <BellRing size={16} />
            {permission && data.reminders ? 'Manage reminders' : 'Set up reminders'}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
function Header() {
  const [palette, setPalette] = useState(false)
  useEffect(() => {
    // Global shortcut. Ctrl/Cmd+K toggles the palette; the palette's own Escape handling closes it.
    const key = (e: KeyboardEvent) => {
      if (!isPaletteShortcut(e)) return
      e.preventDefault()
      setPalette((p) => !p)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  const { page, navigate, data, today, open, sample, changeSpace } = useApp()
  const unread = alerts(data, today).some((x) => !data.seen.includes(x.id))
  const links = (Object.keys(navIcons) as Page[]).map((p) => {
    const Icon = navIcons[p]
    return (
      <a
        className={'nav-link nav-' + p + (extra.includes(p) ? ' nav-extra' : '')}
        key={p}
        href={'#' + p}
        aria-current={p === page ? 'page' : undefined}
        onClick={(e) => {
          if (!e.ctrlKey && !e.metaKey) {
            e.preventDefault()
            navigate(p)
          }
        }}
      >
        <Icon size={19} strokeWidth={2.05} />
        <span>{pageNames[p]}</span>
      </a>
    )
  })
  return (
    <>
    {palette && <CommandPalette onClose={() => setPalette(false)} />}
    <header className="topbar">
      <div className="wrap topbar-inner">
        <a
          className="logo"
          href="#today"
          aria-label="Daybloom home"
          onClick={(e) => {
            e.preventDefault()
            navigate('today')
          }}
        >
          <img alt="" width={39} height={39} src="/bloom.svg" />
          Daybloom
        </a>
        <nav className="nav" aria-label="Main">
          {links}
        </nav>
        <div className="account">
          {sample && (!data.timer || page === 'today') && (
            <button
              className="sample-mode"
              aria-label="Sample day, switch to my journal"
              onClick={() => (hasJournal() ? changeSpace(false) : open({ kind: 'start' }))}
            >
              Sample
            </button>
          )}
          {page !== 'today' && data.timer && <FocusButton mini />}
          <IconButton label="Command palette (Ctrl or Cmd K)" className="palette-button" onClick={() => setPalette(true)}>
            <Search size={20} />
          </IconButton>
          <IconButton
            label="All tools"
            className={'tools-button ' + (extra.includes(page) ? 'current' : '')}
            onClick={() => open({ kind: 'tools' })}
          >
            <LayoutGrid size={21} />
          </IconButton>
          <IconButton
            label={unread ? 'Notifications, unread' : 'Notifications'}
            className="bell"
            onClick={() => open({ kind: 'inbox' })}
          >
            <Bell size={22} />
            {unread && <i />}
          </IconButton>
          <ProfileMenu />
        </div>
      </div>
    </header>
    </>
  )
}
function Shortcuts() {
  const { data, today, navigate } = useApp()
  const year = today.slice(0, 4)
  const habits = dailyHabits(data.growth, today)
  const meals = new Set(data.diet.entries.filter((e) => e.day === today).map((e) => e.meal)).size
  const plans = data.growth.plans.filter((p) => p.year === year)
  const buttons = [
    [
      'habits',
      'Habits',
      'purple',
      habits.count ? habits.done + ' of ' + habits.count + ' done' : 'Build a routine',
    ],
    [
      'food',
      'Food diary',
      'orange',
      meals ? meals + (meals === 1 ? ' meal' : ' meals') + ' logged' : 'Log a meal',
    ],
    ['tally', 'Tally', 'green', 'Spending & savings'],
    [
      'year',
      year + ' plan',
      'blue',
      plans.length ? plans.filter(complete).length + ' of ' + plans.length + ' complete' : 'Plan your year',
    ],
  ] as const
  return (
    <section className="shortcuts" aria-label="Journal shortcuts">
      {buttons.map(([key, title, tone, summary]) => (
        <button type="button" key={key} onClick={() => navigate(key)}>
          <SymbolTile icon={navIcons[key]} tone={tone} size={19} />
          <span>
            <strong>{title}</strong>
            <small>{summary}</small>
          </span>
          <ChevronRight size={16} />
        </button>
      ))}
    </section>
  )
}
function Dashboard() {
  const { data, now, open, today } = useApp()
  const name = data.name.trim().split(' ')[0]
  return (
    <div className="dashboard">
      <section className="hero">
        <div className="hero-inner">
          <div className="date">
            <CalendarDays size={17} />
            {formatDate(today)}
          </div>
          <h1>
            {greeting(now)}
            {name ? (
              <>
                , <span>{name}!</span>
              </>
            ) : (
              '!'
            )}
          </h1>
          <div className="actions">
            <FocusButton />
            <Button className="checkin-btn" tone="outline" onClick={() => open({ kind: 'checkin' })}>
              <Heart size={18} /> Check in
            </Button>
          </div>
        </div>
      </section>
      <Shortcuts />
      <div className="day-grid">
        <ScreenCard />
        <TaskCard />
        <HealthCard />
        <BloomCard />
      </div>
    </div>
  )
}
function Panels({ panel, today }: { panel: Panel; today: string }) {
  switch (panel.kind) {
    case 'tools':
      return <ToolsSheet />
    case 'limit':
      return <LimitSheet {...panel} />
    case 'pause':
      return <PauseSheet />
    case 'private':
      return <PrivateSheet guide={panel.guide} />
    case 'habit':
      return <HabitSheet {...panel} />
    case 'habitLog':
      return <HabitLogSheet {...panel} />
    case 'habitStats':
      return <HabitStatsSheet habit={panel.habit} day={panel.day ?? today} />
    case 'calendarImport':
      return <CalendarImportSheet />
    case 'canvasImport':
      return <CanvasImportSheet text={panel.text} name={panel.name} />
    case 'bookEdit':
      return <BookEditSheet id={panel.id} draft={panel.draft} />
    case 'bookRead':
      return <BookReadSheet id={panel.id} />
    case 'plan':
      return <PlanSheet {...panel} />
    case 'review':
      return <ReviewSheet year={panel.year} />
    case 'note':
      return <NoteSheet day={panel.day} />
    case 'food':
      return <FoodSheet {...panel} />
    case 'profileFood':
      return <NutritionProfileSheet />
    case 'recipe':
      return <RecipeSheet day={panel.day} meal={panel.meal} />
    case 'transaction':
      return <TransactionSheet {...panel} />
    case 'budget':
      return <BudgetSheet />
    case 'savings':
      return <SavingsSheet goal={panel.goal} initial={panel.target} suggested={panel.suggested} />
    case 'checkin':
      return <CheckinSheet day={panel.date} field={panel.field} />
    case 'task':
      return <TaskSheet draft={panel.task} />
    case 'usage':
      return <UsageSheet date={panel.date} />
    case 'settings':
      return <SettingsSheet section={panel.section} />
    case 'about':
      return <AboutBloom />
    case 'legal':
      return <LegalSheet />
    case 'access':
      return <AccessSheet />
    case 'start':
    case 'welcome':
      return <StartSheet welcome={panel.kind === 'welcome'} />
    case 'inbox':
      return <Inbox />
    case 'focus':
      return <FocusSheet minutes={panel.minutes} taskId={panel.taskId} />
    case 'timerDone':
      return <TimerDone />
    case 'import':
      return <RestoreSheet records={panel.records} />
    case 'reset':
      return <EraseSheet />
  }
}
export default function App() {
  const { page, panel, sample, changeSpace, open, status, data, today } = useApp()
  useEffect(() => {
    const settings = data.life?.settings
    const root = document.documentElement
    root.dataset.accent = settings?.accent ?? 'green'
    root.classList.toggle('reduce-motion', settings?.reduceMotion === true)
    root.dataset.fontScale = (settings?.fontScale ?? 1) < 1 ? 'sm' : (settings?.fontScale ?? 1) > 1 ? 'lg' : 'md'
  }, [data.life?.settings])
  const Component = {
    today: Dashboard,
    screen: ScreenPage,
    tasks: PlanningPage,
    plan: PlanningPage,
    health: HealthPage,
    sleep: SleepPage,
    bloom: BloomPage,
    focus: FocusPage,
    tally: TallyPage,
    food: FoodPage,
    habits: HabitsPage,
    recovery: RecoveryPage,
    skin: SkinPage,
    knowledge: KnowledgePage,
    study: StudyPage,
    wearables: WearablesPage,
    calendar: CalendarPage,
    year: YearPage,
    life: Plan2027Page,
  }[page]
  return (
    <>
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('main')?.focus()
        }}
      >
        Skip to content
      </a>
      <Header />
      <main className="wrap" id="main" tabIndex={-1}>
        <BloomCapture compact />
        <Component key={sample ? 'sample' : 'personal'} />
        {sample ? (
          <footer className="sample-footer">
            <span>Exploring a sample day</span>
            <button onClick={() => (hasJournal() ? changeSpace(false) : open({ kind: 'start' }))}>
              {hasJournal() ? 'Return to my journal' : 'Start my journal'}
              <ArrowRight size={14} />
            </button>
          </footer>
        ) : (
          <footer className="personal-footer">
            <LockKeyhole size={14} />
            Stored on this device<span>·</span>
            <LinkButton arrow={false} onClick={() => open({ kind: 'access' })}>
              {status === 'connected'
                ? 'Android connected'
                : status === 'web'
                  ? 'Manual tracking'
                  : 'Connect Android'}
            </LinkButton>
          </footer>
        )}
      </main>
      {panel && <Panels key={panel.kind} panel={panel} today={today} />}
    </>
  )
}
