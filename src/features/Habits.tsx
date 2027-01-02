import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BadgeCheck,
  CalendarDays,
  Timer,
  Check,
  Flame,
  Leaf,
  Minus,
  NotebookPen,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sprout,
  Target,
  TreeDeciduous,
  Upload,
} from 'lucide-react'
import {
  Button,
  CardTitle,
  DateSwitch,
  DeleteControl,
  IconButton,
  LinkButton,
  Progress,
  Segments,
  Sheet,
  SymbolTile,
} from '../components/common.tsx'
import {
  dailyHabits,
  everyDay,
  isScheduled,
  mark,
  paused,
  putHabit,
  runs,
  scheduleText,
  goalOn,
  setGoal,
  togglePause,
  weekdays,
  type Habit,
  type HabitKind,
  type HabitLog,
} from '../lib/growth.ts'
import { useApp, type Panel } from '../lib/context.tsx'
import { StepsPanel, WeekStrip, YearHeatmapCard } from './HabitStats.tsx'
import { checkedSteps, consistency, hasSteps, stepsNeeded, toggleToday, type HabitX } from '../lib/streak.ts'
import { habitsFromCsv, habitsFromJson, type HabitImportResult } from '../lib/habitCsv.ts'
import { newId } from '../lib/model.ts'
import { coverDataUrl } from '../lib/habitCover.ts'
import { ArtCover, HabitCoverBanner, habitArt, habitIcons } from './HabitArt.tsx'
import { habitIconNames, type HabitCover } from '../lib/growth.ts'
import { createPress, type PressOutcome } from '../lib/gesture.ts'
import { dateOf, formatDate, labelDay, lastDays } from '../lib/dates.ts'
import { applyHabitEdits, habitEdit } from '../lib/productHabits.ts'
import { HabitBreak, HabitPetals } from './ProductHabits.tsx'

function useHabits() {
  const { update, toast, sample } = useApp()
  function save(h: Habit) {
    update((d) => ({ ...d, growth: putHabit(d.growth, h) }))
  }
  function change(h: Habit, day: string, log: HabitLog, message: string) {
    if (sample) return toast('Sample space is read-only.')
    const edit = habitEdit(h, day, log)
    const apply = (undo: boolean) => update(d => ({
      ...d, growth: { ...d.growth, habits: applyHabitEdits(d.growth.habits, [edit], undo) },
    }))
    apply(false)
    toast(message, () => apply(true))
  }
  return { save, change }
}
// Tap runs the control's normal action; a long press (or Shift+Enter, the keyboard
// route) opens the detail sheet. Scrolling and dragging never count as either.
function usePress(onTap: () => void, onLong: () => void) {
  const tapRef = useRef(onTap)
  const longRef = useRef(onLong)
  tapRef.current = onTap
  longRef.current = onLong
  const press = useRef<ReturnType<typeof createPress> | null>(null)
  const last = useRef<PressOutcome | null>(null)
  const [pressing, setPressing] = useState(false)
  if (!press.current)
    press.current = createPress({
      onLong: () => {
        setPressing(false)
        longRef.current()
      },
      schedule: (fn, ms) => window.setTimeout(fn, ms),
      clear: (h) => window.clearTimeout(h as number),
    })
  // A press still in flight when the card leaves the screen must not fire later.
  useEffect(() => () => press.current?.cancel(), [])
  return {
    pressing,
    pressProps: {
      onPointerDown(e: React.PointerEvent) {
        last.current = null
        setPressing(true)
        press.current!.down(e.clientX, e.clientY)
      },
      onPointerMove(e: React.PointerEvent) {
        press.current!.move(e.clientX, e.clientY)
      },
      onPointerUp() {
        last.current = press.current!.up()
        setPressing(false)
      },
      onPointerLeave() {
        press.current!.cancel()
        setPressing(false)
      },
      onPointerCancel() {
        press.current!.cancel()
        setPressing(false)
      },
      // Long press on touch raises a context menu; the habit should not get one.
      onContextMenu(e: React.MouseEvent) {
        e.preventDefault()
      },
      onClick() {
        // The click after a long press, or after a drag, is not a tap.
        const outcome = last.current
        last.current = null
        if (outcome === 'long' || outcome === 'cancelled') return
        tapRef.current()
      },
    },
  }
}

function HabitCard({ habit: h, day }: { habit: Habit; day: string }) {
  const { open, today, toast, sample, now } = useApp()
  const { save, change } = useHabits()
  const streak = useMemo(() => runs(h, today), [h, today])
  const log = h.entries[day]
  const value = log?.value || 0
  const { target, unit } = goalOn(h, day)
  const status = mark(h, day)
  const achieved = status === 'done'
  const active = status !== 'off' && status !== 'pause' && status !== 'rest'
  const isPaused = paused(h)
  const history = lastDays(day, 7)
  // The check pops once when it is ticked (Streak's CheckSeal), not each time the card renders.
  const [pop, setPop] = useState(false)
  const showLog = (day: string) => open({ kind: 'habitLog', habit: h, day })
  const detail = () => open({ kind: 'habitLog', habit: h, day })
  const checkPress = usePress(
    () => quickToggle(),
    () => detail(),
  )
  const ringPress = usePress(
    () => quickAdvance(),
    () => detail(),
  )
  // Shift+Enter is the keyboard route to the same detail sheet as a long press.
  const shiftEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault()
      detail()
    }
  }
  function set(value?: number) {
    const at = value == null ? undefined : log?.at ?? (day === today ? now.toTimeString().slice(0, 5) : undefined)
    const completed = value != null && (h.atMost ? value <= target : value >= target)
    const message = value == null ? 'Check-in cleared' : completed && !achieved ? 'Habit completed' : 'Check-in saved'
    change(h, day, { ...log, value, rest: undefined, at }, message)
  }
  function quickToggle() {
    if (sample) return toast('Sample space is read-only.')
    if (!achieved && h.kind !== 'avoid') setPop(true)
    const next = toggleToday(h, day, day === today ? now : null)
    const value = next.entries[day]?.value
    change(h, day, next.entries[day] ?? {},
      value == null ? 'Check-in cleared' : value === 0 ? 'Slip logged' : 'Habit completed')
  }
  function quickAdvance() {
    if (sample) return toast('Sample space is read-only.')
    // A tap must never discard an above-goal quantity or invent a capped count.
    if (h.atMost || value >= target) return detail()
    set(Math.min(target, value + Math.max(1, Math.round(target / 8))))
  }
  const prompt =
    status === 'pause'
      ? 'Paused'
      : status === 'rest'
        ? 'Rest day'
        : day < h.start
          ? 'Starts ' + labelDay(h.start, today, false)
          : status === 'off'
            ? 'Off today'
            : h.kind === 'count'
              ? (log?.value ?? (h.atMost ? '—' : 0)) + ' / ' + (h.atMost ? 'at most ' : '') + target + ' ' + unit
              : h.kind === 'avoid'
                ? achieved
                  ? 'Kept my goal'
                  : status === 'miss'
                    ? 'Logged a slip'
                    : 'Avoid'
                : achieved
                  ? 'Done'
                  : 'Build'
  return (
    <section
      className="card habit-card"
      data-category={h.category || undefined}
      data-cover={h.cover ? h.cover.kind : undefined}
      style={h.color ? ({ ['--habit' as string]: h.color } as React.CSSProperties) : undefined}
    >
      <HabitCoverBanner cover={h.cover} name={h.name} />
      <div className="habit-heading">
        <SymbolTile
          icon={h.icon && habitIcons[h.icon] ? habitIcons[h.icon].icon : h.kind === 'count' ? Target : h.kind === 'avoid' ? Leaf : Sprout}
          tone={h.kind === 'count' ? 'purple' : h.kind === 'avoid' ? 'orange' : 'green'}
        />
        <button className="habit-name" onClick={() => open({ kind: 'habit', habit: h })}>
          <strong>{h.name}</strong>
          <small>{prompt}</small>
          <small className="habit-schedule">
            {scheduleText(h)}
            {h.reminder ? ` · ⏰ ${h.reminder.time}` : ''}
            {h.archived ? ' · archived' : ''}
          </small>
        </button>
        {active && h.kind === 'count' && (
          <div className="counter">
            <IconButton
              label={'Subtract one from ' + h.name}
              disabled={value <= 0}
              onClick={() => set(value === 1 && !h.atMost ? undefined : value - 1)}
            >
              <Minus size={16} />
            </IconButton>
            <button
              className={'progress-ring' + (achieved ? ' done' : '') + (ringPress.pressing ? ' pressing' : '')}
              style={{ ['--ring' as string]: Math.round(Math.min(1, value / Math.max(1, target)) * 360) }}
              aria-label={`${h.name}: ${log?.value ?? "unmarked"} of ${h.atMost ? "at most " : ""}${target} ${unit}`}
              aria-keyshortcuts="Shift+Enter"
              onKeyDown={shiftEnter}
              {...ringPress.pressProps}
            >
              <span>{h.atMost && log?.value == null ? '—' : value}</span>
            </button>
            <IconButton
              label={'Add one to ' + h.name}
              disabled={value >= 10000000}
              onClick={() => set(value + 1)}
            >
              <Plus size={17} />
            </IconButton>
          </div>
        )}
        {active && h.kind !== 'count' && (
          <button
            className={'habit-check ' + (achieved ? 'done' : '') + (h.kind === 'avoid' ? ' avoid' : '') + (pop ? ' pop' : '') + (checkPress.pressing ? ' pressing' : '')}
            onAnimationEnd={() => setPop(false)}
            aria-label={h.kind === 'avoid' ? (status === 'miss' ? 'Clear slip for ' : 'Log a slip for ') + h.name : 'Complete ' + h.name}
            aria-keyshortcuts="Shift+Enter"
            role="checkbox"
            aria-checked={h.kind === 'avoid' ? status === 'miss' : achieved}
            onKeyDown={shiftEnter}
            {...checkPress.pressProps}
          >
            <Check size={20} />
          </button>
        )}
        <IconButton label={'Edit ' + h.name} onClick={() => open({ kind: 'habit', habit: h })}>
          <Pencil size={16} />
        </IconButton>
      </div>
      {h.kind === 'count' && active && <Progress value={value} total={target} tone="purple" />}
      {hasSteps(h as HabitX) && active && (
        <>
          <div className="spread habit-consistency">
            <span className="hint small">
              {checkedSteps(h as HabitX, day).length} of {stepsNeeded(h as HabitX)} steps · {consistency(h as HabitX, today)}%
              consistent
            </span>
          </div>
          <StepsPanel habit={h} day={day} />
        </>
      )}
      {h.kind === 'avoid' && active && (
        <div className="avoid-choice">
          <button type="button" aria-pressed={achieved} onClick={() => set(achieved ? undefined : 1)}>
            Kept my goal
          </button>
          <button
            type="button"
            aria-pressed={status === 'miss'}
            onClick={() => set(status === 'miss' ? undefined : 0)}
          >
            Had a slip
          </button>
        </div>
      )}
      <div className="day-marks">
        {history.map((d) => {
          const result = mark(h, d)
          return (
            <button
              key={d}
              aria-pressed={d === day}
              disabled={result === 'off' || result === 'pause'}
              data-state={result}
              onClick={() => showLog(d)}
            >
              <span>{weekdays[dateOf(d).getDay()].slice(0, 1)}</span>
              <span>
                {result === 'done' ? (
                  <Check size={14} />
                ) : result === 'rest' || result === 'pause' ? (
                  <Pause size={12} />
                ) : result === 'miss' ? (
                  <RotateCcw size={14} />
                ) : (
                  dateOf(d).getDate()
                )}
              </span>
              <em className="sr-only">
                {formatDate(d)}, {h.name},{' '}
                {result === 'done' ? 'complete' : result === 'open' ? 'unmarked' : result}
              </em>
            </button>
          )
        })}
      </div>
      {log?.note && <p className="habit-note">{log.note}</p>}
      <div className="habit-bottom">
        <span className="with-icon">
          <Flame size={16} />
          {streak.current} in a row · Best {streak.best}
          {!hasSteps(h as HabitX) && <> · {consistency(h as HabitX, today)}%</>}
        </span>
        {isPaused && day === today ? (
          <LinkButton arrow={false} onClick={() => save(togglePause(h, today))}>
            <Play size={14} />
            Resume
          </LinkButton>
        ) : isScheduled(h, day) && status !== 'pause' ? (
          <LinkButton arrow={false} onClick={() => showLog(day)}>
            <NotebookPen size={14} />
            {h.kind === 'count' ? 'Set count' : 'Check in'}
          </LinkButton>
        ) : (
          <LinkButton arrow={false} onClick={() => open({ kind: 'habit', habit: h })}>
            Schedule
          </LinkButton>
        )}
        <IconButton label={'Focus on ' + h.name} onClick={() => open({ kind: 'focus', minutes: 10, taskId: h.id })}>
          <Timer size={15} />
        </IconButton>
        <IconButton label={'Progress for ' + h.name} onClick={() => open({ kind: 'habitStats', habit: h })}>
          <CalendarDays size={15} />
        </IconButton>
      </div>
    </section>
  )
}
// Import habits (with schedule and reminder) from a CSV or JSON file, or from
// the sample text below. Nothing is written until the preview is confirmed.
function HabitImportCard() {
  const { update, toast, sample } = useApp()
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<HabitImportResult | null>(null)
  const [name, setName] = useState('')
  function read(file: File) {
    void file.text().then((body) => {
      setText(body)
      setName(file.name)
      setPreview(file.name.endsWith('.json') ? habitsFromJson(body) : habitsFromCsv(body))
    })
  }
  function parse() {
    const body = text.trim()
    if (!body) return
    setPreview(body.startsWith('[') || body.startsWith('{') ? habitsFromJson(body) : habitsFromCsv(body))
    setName('Pasted text')
  }
  function apply() {
    if (!preview?.habits.length) return
    if (sample) return toast('Sample space is read-only.')
    update((d) => ({ ...d, growth: { ...d.growth, habits: [...d.growth.habits, ...preview.habits] } }))
    toast(`Added ${preview.habits.length} habit${preview.habits.length > 1 ? 's' : ''}`)
    setPreview(null)
    setText('')
  }
  return (
    <details className="card habit-import">
      <summary>
        <Upload size={17} /> Import habits from a file
      </summary>
      <p className="hint small">
        Bring habits with their schedules, reminders and snooze settings from a CSV or JSON file. A CSV header looks
        like <code>name,kind,start,days,target,unit,reason,schedule,reminder,snooze</code>. Nothing is added until you
        confirm the preview, and past check-ins are not overwritten.
      </p>
      <div className="row">
        <label className="file-field">
          Choose a file
          <input
            type="file"
            accept=".csv,.json,text/csv,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) read(file)
            }}
          />
        </label>
        <Button tone="text" className="small" onClick={parse} disabled={!text.trim()}>
          Preview pasted text
        </Button>
      </div>
      <label className="file-field">
        Or paste a CSV / JSON here
        <textarea
          rows={4}
          value={text}
          aria-label="Habits CSV or JSON"
          onChange={(e) => setText(e.target.value)}
          placeholder="name,kind,start,days,target,unit,schedule,reminder,snooze"
        />
      </label>
      {preview && (
        <div className="review-panel" role="status">
          {preview.error ? (
            <p className="error">{preview.error}</p>
          ) : (
            <>
              <p>
                {preview.habits.length} habit{preview.habits.length > 1 ? 's' : ''} found{name ? ` in ${name}` : ''}
                {preview.skipped ? `, ${preview.skipped} row(s) skipped` : ''}. Nothing is saved yet.
              </p>
              <ul className="event-list">
                {preview.habits.slice(0, 6).map((h) => (
                  <li key={h.id}>
                    <strong>{h.name}</strong>
                    <span>
                      {h.schedule ? `${h.schedule.unit} every ${h.schedule.interval}` : `${h.days.length} days a week`}
                      {h.reminder ? ` · reminds at ${h.reminder.time}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="row">
                <Button onClick={apply} disabled={!preview.habits.length || sample}>
                  <Check size={16} /> Add {preview.habits.length} habit{preview.habits.length > 1 ? 's' : ''}
                </Button>
                <Button tone="text" onClick={() => setPreview(null)} type="button">
                  Cancel
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </details>
  )
}

// Per-habit accent colours. Kept small and desaturated so text contrast holds
// on both the light and dark themes.
const habitSwatches = [
  { name: 'purple', value: '#7c5cff' },
  { name: 'green', value: '#2fa36b' },
  { name: 'orange', value: '#e08a3c' },
  { name: 'blue', value: '#3b7ddd' },
  { name: 'pink', value: '#d2578f' },
]

export function HabitsPage() {
  const { data, today, navigate, open } = useApp()
  const [selected, setDay] = useState('')
  const day = selected || today
  const { growth: g } = data
  const { done, count } = dailyHabits(g, day)
  const [visible, setVisible] = useState(false)
  const [cat, setCat] = useState('')
  const [heatId, setHeatId] = useState('')
  const heat = g.habits.find(h => h.id === heatId) ?? g.habits.find(h => !h.archived) ?? g.habits[0]
  const cats = Array.from(new Set(g.habits.map((h) => h.category).filter((c): c is string => !!c))).sort()
  const inCat = (h: Habit) => !cat || h.category === cat
  // Pinned habits lead, then active before paused/unscheduled, matching the
  // order Streak's habit list uses.
  const ordered = [...g.habits].filter(inCat).sort(
    (a, b) =>
      Number(!!b.pinned) - Number(!!a.pinned) ||
      Number(paused(a)) - Number(paused(b)) ||
      Number(!isScheduled(a, day)) - Number(!isScheduled(b, day)),
  )
  const alive = ordered.filter((h) => !h.archived)
  const archivedList = ordered.filter((h) => h.archived)
  const shown = alive.filter((h) => !['off', 'pause'].includes(mark(h, day)))
  const quiet = alive.filter((h) => !shown.includes(h))
  // Cards arrive one after another (Streak's HabitEntrance): the delay is capped so a long list does not wait.
  const listChildren = (items: Habit[]) =>
    items.map((h, i) => (
      <div className="habit-enter" style={{ ['--i' as string]: Math.min(i, 6) } as React.CSSProperties} key={h.id}>
        <HabitCard habit={h} day={day} />
      </div>
    ))
  return (
    <div className="page habits">
      <header className="page-head">
        <div>
          <h1>Habits</h1>
          <p>Make time for what matters.</p>
        </div>
        <Button onClick={() => open({ kind: 'habit' })}>
          <Plus size={17} />
          New habit
        </Button>
      </header>
      <div className="spread toolbar">
        <DateSwitch value={day} onChange={(d) => setDay(d === today ? '' : d)} />
        {day !== today && <LinkButton onClick={() => setDay('')}>Back to today</LinkButton>}
        <LinkButton onClick={() => navigate('year')}>{today.slice(0, 4)} plan</LinkButton>
      </div>
      {cats.length > 1 && (
        <div className="chip-row" role="group" aria-label="Filter by category">
          <button type="button" className={!cat ? 'on' : undefined} aria-pressed={!cat} onClick={() => setCat('')}>
            All
          </button>
          {cats.map((c) => (
            <button
              key={c}
              type="button"
              className={cat === c ? 'on' : undefined}
              aria-pressed={cat === c}
              onClick={() => setCat(cat === c ? '' : c)}
            >
              {c}
            </button>
          ))}
        </div>
      )}
      <div className="page-grid">
        <div className="stack">
          <WeekStrip habits={g.habits as HabitX[]} day={day} onPick={(d) => setDay(d === today ? '' : d)} />
          <div className="card habit-summary">
            <div className="spread">
              <h2>
                {done} of {count} completed
              </h2>
              <BadgeCheck size={24} />
            </div>
            <Progress value={done} total={count} />
            {g.habits.length > 0 && <HabitPetals habits={g.habits} day={day} />}
            <p>
              {count && count === done
                ? 'All scheduled habits done. Enjoy the rest of your day.'
                : count
                  ? 'Tap a date to add a note or update your progress.'
                  : alive.length === 0
                    ? 'Nothing to track yet.'
                    : 'No habits due on this day.'}
            </p>
          </div>
          {alive.length > 0 && <HabitBreak key={day + cat} day={day} habits={alive} />}
          {alive.length === 0 && archivedList.length === 0 && (
            <div className="card empty-state habit-empty">
              <h2>No habits yet</h2>
              <p>
                A habit can be something to build, something to avoid, or a daily amount to reach. Add one to start
                a streak. Your history stays on this device.
              </p>
              <Button onClick={() => open({ kind: 'habit' })}>
                <Plus size={17} />
                Create your first habit
              </Button>
            </div>
          )}
          {listChildren(shown)}
          {quiet.length > 0 && (
            <>
              <Button tone="outline" onClick={() => setVisible(!visible)} aria-expanded={visible}>
                {visible ? 'Hide' : 'Show'} paused & unscheduled ({quiet.length})
              </Button>
              {visible && listChildren(quiet)}
            </>
          )}
          {archivedList.length > 0 && (
            <section className="archived-habits">
              <h3 className="section-title">Archived ({archivedList.length})</h3>
              {listChildren(archivedList)}
            </section>
          )}
        </div>
        <div className="stack">
          {heat && (
            <div className="db-heat-select">
              <label>Habit to review
                <select value={heat.id} onChange={e => setHeatId(e.target.value)}>
                  {g.habits.map(h => <option key={h.id} value={h.id}>{h.name}{h.archived ? ' (archived)' : ''}</option>)}
                </select>
              </label>
              <YearHeatmapCard key={heat.id} habit={heat} today={today} />
            </div>
          )}
          <HabitImportCard />
          <section className="card info-card">
            <CardTitle title="Your year" tone="purple" icon={TreeDeciduous} />
            <p className="subtle">
              What would you like to do differently this year? Plan one change and turn it into small steps.
            </p>
            <div className="row-actions-inline">
              <LinkButton onClick={() => navigate('year')}>My New Year plan</LinkButton>
              <LinkButton onClick={() => navigate('calendar')} arrow={false}>
                <CalendarDays size={16} />
                Calendar
              </LinkButton>
            </div>
          </section>
          {g.habits.length > 0 && (
            <section className="card info-card">
              <CardTitle title="Last four weeks" tone="green" icon={CalendarDays} />
              <div className="habit-graph">
                {g.habits.map((h) => (
                  <div key={h.id}>
                    <div className="spread">
                      <strong>{h.name}</strong>
                      <span>{lastDays(day, 28).filter((d) => mark(h, d) === 'done').length} done</span>
                    </div>
                    <div className="tiny-days">
                      {lastDays(day, 28).map((d) => (
                        <i key={d} title={formatDate(d) + ' · ' + mark(h, d)} data-state={mark(h, d)} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <p className="hint nutrition-hint">
                Each square is one day, oldest first. Green means complete, purple means in progress and gold
                marks a slip.
              </p>
            </section>
          )}
          <section className="card info-card">
            <CardTitle title="How streaks work" tone="orange" icon={Flame} />
            <p className="subtle">
              Only scheduled days count. A rest or pause preserves a streak. An unfinished day breaks it after
              midnight. A slip starts a fresh run and keeps your past progress.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}

export function HabitSheet({ habit, template }: Extract<Panel, { kind: 'habit' }>) {
  const { today, open, update, toast, close } = useApp()
  const { save } = useHabits()
  const base = habit || template
  const [name, setName] = useState(base?.name || '')
  const [kind, setKind] = useState<HabitKind>(base?.kind || 'build')
  const [reason, setReason] = useState(base?.reason || '')
  const [target, setTarget] = useState(String(base?.target || 1))
  const [unit, setUnit] = useState(base?.unit || '')
  const [days, setDays] = useState(base?.days || everyDay)
  const [start, setStart] = useState(base?.start || today)
  const [error, err] = useState('')
  const [unit_, setUnitMode] = useState<'days' | 'weeks' | 'months'>(base?.schedule?.unit || 'days')
  const [interval, setInterval] = useState(String(base?.schedule?.interval || 1))
  const [rolling, setRolling] = useState(!!base?.schedule?.fromLastDone)
  const [monthDay, setMonthDay] = useState(String(base?.schedule?.monthDay || Number((base?.start || today).slice(8)) || 1))
  const [reminder, setReminder] = useState(base?.reminder?.time || '')
  const [snooze, setSnooze] = useState<'5' | '10' | '15'>(String(base?.reminder?.snooze || '10') as '5' | '10' | '15')
  const [archived, setArchived] = useState(base?.archived === true)
  const [category, setCategory] = useState(base?.category || '')
  const [color, setColor] = useState(base?.color || '')
  const [icon, setIcon] = useState(base?.icon || '')
  const [cover, setCover] = useState<HabitCover | undefined>(base?.cover)
  const [coverNote, setCoverNote] = useState('')
  const coverFile = useRef<HTMLInputElement>(null)
  // Reads a user-picked file, checks its signature and size, then stores it as the cover.
  async function pickCover(file: File) {
    if (file.size > 400_000) return setCoverNote('Choose an image under about 250 KB.')
    const bytes = new Uint8Array(await file.arrayBuffer())
    const r = coverDataUrl(bytes)
    if (!r.ok) return setCoverNote(r.reason)
    setCover({ kind: 'photo', src: r.src })
    setCoverNote('Photo set. It is stored on this device only.')
  }
  const [atMost, setAtMost] = useState(base?.atMost === true)
  const [steps, setSteps] = useState<{ id: string; title: string }[]>(base?.steps || [])
  const [stepDraft, setStepDraft] = useState('')
  const [need, setNeed] = useState(String(base?.stepsNeeded || base?.steps?.length || 1))
  const locked = habit && Object.keys(habit.entries).length > 0
  const activePause = habit && paused(habit)
  const intervalOk = Number.isInteger(Number(interval)) && +interval >= 1 && +interval <= 900
  function submit() {
    if (!intervalOk) return err('Choose an interval from 1 to 900.')
    if (unit_ === 'months' && (!Number.isInteger(+monthDay) || +monthDay < 1 || +monthDay > 31))
      return err('Choose a day from 1 to 31.')
    if (kind === 'count' && (!Number.isInteger(+target) || +target < 1 || +target > 1_000_000))
      return err('Use a whole number from 1 to 1,000,000 for your target.')
    if (kind === 'build' && steps.some(s => !s.title.trim())) return err('Give every step a name or remove the empty step.')
    if ((!days.length && unit_ !== 'months' && !(unit_ === 'days' && +interval > 1)) || !name.trim() || !start || (kind === 'count' && !unit.trim()))
      return err('Enter a name, choose your days and check your target.')
    const step = Math.max(1, Math.min(900, Math.round(Number(interval) || 1)))
    const schedule =
      unit_ === 'days' && step === 1
        ? undefined
        : {
            unit: unit_,
            interval: step,
            fromLastDone: unit_ === 'days' && rolling ? true : undefined,
            monthDay: unit_ === 'months' ? Math.max(1, Math.min(31, Math.round(Number(monthDay) || 1))) : undefined,
          }
    const next: Habit = {
      name: name.trim(),
      kind,
      start,
      reason: reason.trim(),
      target: kind === 'count' ? Number(target) : 1,
      unit: kind === 'count' ? unit.trim() : '',
      days: days.length ? days : everyDay,
      id: habit?.id || newId(),
      pauses: habit?.pauses || [],
      entries: habit?.entries || {},
      schedule,
      reminder: reminder ? { time: reminder, snooze: Number(snooze) as 5 | 10 | 15 } : undefined,
      archived,
      category: category.trim() || undefined,
      atMost: kind === 'count' ? atMost : undefined,
      steps: kind === 'build' ? (steps.length ? steps.map(s => ({ ...s, title: s.title.trim() })) : undefined) : habit?.steps,
      stepsNeeded: kind !== 'build' ? habit?.stepsNeeded : steps.length ? Math.max(1, Math.min(steps.length, Math.round(Number(need) || 1))) : undefined,
      color: color || undefined,
      icon: icon || undefined,
      cover,
      pinned: habit?.pinned,
      goalHistory: habit?.goalHistory,
      photo: habit?.photo,
    }
    if (habit && kind === 'count' && habit.kind === 'count' && (habit.target !== next.target || habit.unit !== next.unit)) {
      const changed = setGoal(habit, today, next.target, next.unit)
      if (changed === habit) return err('Goal history is full. Keep the current target or review the habit.')
      next.goalHistory = changed.goalHistory
    }
    save(next)
    close()
    toast(habit ? 'Habit updated' : 'Habit added')
  }
  function remove(h: Habit) {
    update((d) => ({ ...d, growth: { ...d.growth, habits: d.growth.habits.filter((t) => t.id !== h.id) } }))
    close()
    toast('Habit deleted', () => save(h))
  }
  return (
    <Sheet className="db-habit-sheet" title={habit ? 'Edit habit' : 'New habit'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {!locked && (
          <Segments
            label="Habit type"
            values={[
              ['build', 'Build'],
              ['avoid', 'Avoid'],
              ['count', 'Count'],
            ]}
            value={kind}
            onChange={setKind}
          />
        )}
        <label>
          {kind === 'build'
            ? 'What will you do?'
            : kind === 'avoid'
              ? 'What will you avoid?'
              : 'What will you count?'}
          <input
            maxLength={100}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={{ build: 'Read before bed', avoid: 'Scrolling during meals', count: 'Read' }[kind]}
          />
        </label>
        {kind === 'count' && (
          <div className="columns">
            <label>
              Daily target
              <input
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                required
                type="number"
                min={1}
                max={1000000}
                step={1}
                inputMode="numeric"
              />
            </label>
            <label>
              Unit
              <input
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                required
                maxLength={20}
                placeholder="pages"
              />
            </label>
          </div>
        )}
        {kind === 'avoid' && (
          <p className="hint">Mark each day yourself. You can log a slip without losing past check-ins.</p>
        )}
        <label>
          Start date
          <input
            required
            type="date"
            min="2000-01-01"
            max="2099-12-31"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <Segments
          label="Schedule"
          values={[
            ['days', 'Days'],
            ['weeks', 'Weeks'],
            ['months', 'Monthly'],
          ]}
          value={unit_}
          onChange={(v) => setUnitMode(v as 'days' | 'weeks' | 'months')}
        />
        {unit_ !== 'months' && !(unit_ === 'days' && +interval > 1) && (
          <fieldset>
            <legend>Repeat on</legend>
            <div className="weekday-options">
              {everyDay.map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={days.includes(n)}
                  onClick={() => setDays(days.includes(n) ? days.filter((i) => i !== n) : [...days, n])}
                >
                  {weekdays[n]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <div className="columns">
          <label>
            Every
            <input
              type="number"
              min={1}
              max={900}
              step={1}
              value={interval}
              onChange={(e) => setInterval(e.target.value)}
              aria-label="Interval"
            />
          </label>
          {unit_ === 'months' && (
            <label>
              Day of month
              <input
                type="number"
                min={1}
                max={31}
                step={1}
                value={monthDay}
                onChange={(e) => setMonthDay(e.target.value)}
              />
            </label>
          )}
          <label>
            Reminder (optional)
            <input type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} aria-label="Habit reminder time" />
          </label>
          {reminder && (
            <label>
              Snooze
              <select value={snooze} onChange={(e) => setSnooze(e.target.value as '5' | '10' | '15')}>
                <option value="5">5 minutes</option>
                <option value="10">10 minutes</option>
                <option value="15">15 minutes</option>
              </select>
            </label>
          )}
        </div>
        {unit_ === 'days' && +interval > 1 && (
          <label className="notify-line">
            <input type="checkbox" checked={rolling} onChange={e => setRolling(e.target.checked)} />
            Count from the last completion
          </label>
        )}
        <p className="hint small">
          {unit_ === 'days' && +interval > 1
            ? rolling ? `Due on the start date and ${interval} days after each completion. Stays due until completed.` : `Every ${interval} days from the start date.`
            : unit_ === 'weeks'
              ? `Scheduled on the chosen days once every ${interval} week${+interval > 1 ? 's' : ''}.`
              : unit_ === 'months'
                ? `Day ${monthDay} of every ${+interval === 1 ? 'month' : interval + ' months'}. Shorter months use the last day.`
                : days.length === 7
                  ? 'Every day.'
                  : 'Chosen weekdays only.'}
        </p>
        {locked && (
          <p className="hint">
            New targets start today. Changing the schedule or limit type recalculates past streaks and keeps your check-ins.
          </p>
        )}
        {kind === 'build' && <fieldset className="step-editor">
          <legend>
            Checklist <small className="hint">(optional — a habit made of smaller steps)</small>
          </legend>
          {steps.length > 0 && (
            <ol className="step-list">
              {steps.map((st, i) => (
                <li key={st.id} className="step-row">
                  <input
                    aria-label={'Step ' + (i + 1)}
                    maxLength={80}
                    value={st.title}
                    onChange={(e) =>
                      setSteps(steps.map((x) => (x.id === st.id ? { ...x, title: e.target.value } : x)))
                    }
                  />
                  <IconButton
                    label={'Remove step ' + (i + 1)}
                    onClick={() => {
                      setSteps(steps.filter((x) => x.id !== st.id))
                      setNeed(String(Math.max(1, Math.min(+need, steps.length - 1))))
                    }}
                  >
                    <Minus size={15} />
                  </IconButton>
                </li>
              ))}
            </ol>
          )}
          <div className="step-add">
            <input
              aria-label="New checklist step"
              maxLength={80}
              value={stepDraft}
              placeholder="Add a step…"
              onChange={(e) => setStepDraft(e.target.value)}
            />
            <LinkButton
              arrow={false}
              onClick={() => {
                const title = stepDraft.trim()
                if (!title) return
                if (steps.length >= 40) return err('A checklist can have up to 40 steps.')
                setSteps([...steps, { id: newId(), title }])
                setStepDraft('')
                if (!steps.length || +need === steps.length) setNeed(String(steps.length + 1))
              }}
            >
              <Plus size={15} /> Add step
            </LinkButton>
          </div>
          {steps.length > 0 && (
            <label>
              Steps needed for the day
              <input
                type="number"
                min={1}
                max={steps.length}
                step={1}
                value={need}
                onChange={(e) => setNeed(e.target.value)}
              />
            </label>
          )}
        </fieldset>}
        {kind === 'count' && (
          <label className="row">
            <input type="checkbox" checked={atMost} onChange={(e) => setAtMost(e.target.checked)} />
            Stay at or below this limit. Enter 0 to record a day with none.
          </label>
        )}
        <fieldset className="cover-field">
          <legend>
            Cover <small className="hint">(optional)</small>
          </legend>
          <div className="cover-options" role="radiogroup" aria-label="Built-in covers">
            <button type="button" role="radio" aria-checked={!cover} className={'cover-option plain' + (!cover ? ' on' : '')} onClick={() => setCover(undefined)}>
              None
            </button>
            {habitArt.map((a) => {
              const on = cover?.kind === 'art' && cover.id === a.id
              return (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`${a.label} cover`}
                  className={'cover-option' + (on ? ' on' : '')}
                  onClick={() => setCover({ kind: 'art', id: a.id })}
                >
                  <ArtCover id={a.id} />
                </button>
              )
            })}
          </div>
          <div className="row">
            <Button tone="pale" className="small" onClick={() => coverFile.current?.click()}>
              Choose a photo…
            </Button>
            <input
              ref={coverFile}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (f) void pickCover(f)
              }}
            />
            {cover?.kind === 'photo' && <small className="hint">Photo cover in use</small>}
          </div>
          {coverNote && (
            <p className="hint small" role="status">
              {coverNote}
            </p>
          )}
        </fieldset>
        <fieldset className="icon-field">
          <legend>
            Icon <small className="hint">(optional)</small>
          </legend>
          <div className="icon-options" role="radiogroup" aria-label="Habit icon">
            <button type="button" role="radio" aria-checked={!icon} className={'icon-option' + (!icon ? ' on' : '')} onClick={() => setIcon('')}>
              Automatic
            </button>
            {habitIconNames.map((name) => {
              const { label, icon: Glyph } = habitIcons[name]
              const on = icon === name
              return (
                <button key={name} type="button" role="radio" aria-checked={on} aria-label={label} title={label} className={'icon-option' + (on ? ' on' : '')} onClick={() => setIcon(name)}>
                  <Glyph size={18} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </fieldset>
        <fieldset className="swatch-field">
          <legend>
            Colour <small className="hint">(optional)</small>
          </legend>
          <div className="swatch-row">
            {habitSwatches.map((c) => (
              <button
                key={c.name}
                type="button"
                className={'swatch' + (color === c.value ? ' on' : '')}
                style={{ background: c.value }}
                aria-label={`Colour ${c.name}`}
                aria-pressed={color === c.value}
                onClick={() => setColor(color === c.value ? '' : c.value)}
              />
            ))}
          </div>
        </fieldset>
        <label>
          Category <small className="hint">(optional)</small>
          <input maxLength={40} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Health" />
        </label>
        <label>
          Why this matters <small className="hint">(optional)</small>
          <textarea maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
        </label>
        {habit && (
          <label className="row">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archive this habit
            (keeps your history, hides it from today’s list)
          </label>
        )}
        {habit && (
          <div className="row-actions-inline">
            <LinkButton
              arrow={false}
              onClick={() => {
                save(togglePause(habit, today))
                close()
                toast(activePause ? 'Habit resumed' : 'Habit paused')
              }}
            >
              {activePause ? <Play size={15} /> : <Pause size={15} />}
              {activePause ? 'Resume habit' : 'Pause habit'}
            </LinkButton>
            <LinkButton
              arrow={false}
              onClick={() =>
                open({
                  kind: 'task',
                  task: {
                    title: habit.kind === 'avoid' ? 'Check in on ' + habit.name : habit.name,
                    notes: habit.reason,
                    day: habit.start > today ? habit.start : today,
                    duration: 5,
                  },
                })
              }
            >
              Make a task
            </LinkButton>
          </div>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="form-footer">
          {habit && <DeleteControl onDelete={() => remove(habit)} />}
          <Button type="submit">{habit ? 'Save changes' : 'Add habit'}</Button>
        </div>
      </form>
    </Sheet>
  )
}
export function HabitGoalControl({ habit: h }: { habit: Habit }) {
  const { today, toast } = useApp()
  const { save } = useHabits()
  const [value, setValue] = useState(String(h.target))
  if (h.kind !== 'count') return null
  const goal = goalOn(h, today)
  return (
    <div className="row goal-control">
      <label>
        Goal from today
        <input type="number" min={1} max={1000000} value={value} onChange={(e) => setValue(e.target.value)} />
      </label>
      <Button
        tone="pale"
        className="small"
        disabled={!Number.isInteger(+value) || +value < 1 || +value > 1000000 || +value === h.target}
        onClick={() => {
          const updated = setGoal(h, today, +value)
          if (updated === h) return toast('Goal history is full.')
          save(updated)
          toast('Goal updated. Earlier days keep their old goal.')
        }}
      >
        Update goal
      </Button>
      <small className="hint small">
        Today’s goal: {goal.target} {goal.unit}
      </small>
    </div>
  )
}

export function HabitLogSheet({ habit: h, day }: Extract<Panel, { kind: 'habitLog' }>) {
  const { today, toast, close, now, sample, data } = useApp()
  const { change } = useHabits()
  const current = data.growth.habits.find(x => x.id === h.id) ?? h
  const goal = goalOn(current, day)
  const steps = h.kind === 'build' ? h.steps ?? [] : []
  const [doneSteps, setDoneSteps] = useState(h.entries[day]?.steps ?? [])
  const [changedSteps, setChangedSteps] = useState(false)
  function flipStep(id: string, checked: boolean) {
    const ids = new Set(doneSteps)
    if (checked) ids.delete(id)
    else ids.add(id)
    const selected = steps.filter(s => ids.has(s.id)).map(s => s.id)
    setDoneSteps(selected)
    setChangedSteps(true)
    setChoice(selected.length >= stepsNeeded(h) ? 'done' : 'open')
  }
  const log = h.entries[day]
  const [choice, setChoice] = useState<'done' | 'miss' | 'open' | 'rest'>(
    log?.rest ? 'rest' : log?.value === 0 ? 'miss' : log?.value ? 'done' : 'open',
  )
  const [count, setCount] = useState(String(log?.value ?? ''))
  const [note, write] = useState(log?.note || '')
  const [cost, setCost] = useState(log?.cost != null ? String(log.cost) : '')
  const currency = data.ledger.currency
  function save() {
    if (sample) return toast('Sample space is read-only.')
    if (h.kind === 'count' && choice !== 'rest' && count && (!Number.isInteger(+count) || +count < 0 || +count > 10_000_000))
      return toast('Enter a whole number from 0 to 10,000,000.')
    const amount = cost.trim() ? Number(cost) : undefined
    if (amount !== undefined && (!Number.isFinite(amount) || amount < 0 || amount > 10000000 || Math.round(amount * 100) !== amount * 100))
      return toast('Enter a cost of 0 or more, with at most two decimals.')
    const value =
      choice === 'rest'
        ? undefined
        : h.kind === 'count'
          ? count
            ? Number(count)
            : undefined
          : choice === 'done'
            ? 1
            : choice === 'miss'
              ? 0
              : undefined
    const stamp = value != null || doneSteps.length ? log?.at ?? (day === today ? now.toTimeString().slice(0, 5) : undefined) : undefined
    change(h, day, {
      ...log, value, rest: choice === 'rest' || undefined, note: note.trim() || undefined, cost: amount,
      at: stamp, steps: changedSteps ? (doneSteps.length ? doneSteps : undefined) : log?.steps,
    }, 'Check-in saved')
    close()
  }
  return (
    <Sheet className="db-habit-sheet" title={labelDay(day, today) + ' · Check-in'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="habit-detail">
          <h3>{h.name}</h3>
          {h.reason && <p className="subtle">{h.reason}</p>}
          {steps.length > 0 && (
            <ul className="habit-steps" aria-label={`${h.name} checklist`}>
              {steps.map((st) => (
                <li key={st.id}>
                  <button type="button" aria-pressed={doneSteps.includes(st.id)} onClick={() => flipStep(st.id, doneSteps.includes(st.id))}>
                    <Check size={15} /> {st.title}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {day === today && <HabitGoalControl habit={current} />}
          {h.kind === 'count' && day !== today && <p className="hint">Goal for this day · {goal.target} {goal.unit}</p>}
        </div>
        {h.kind === 'count' ? (
          <>
            <label>
              Count in {goal.unit}
              <input
                type="number"
                min={0}
                max={10000000}
                step={1}
                inputMode="numeric"
                value={count}
                disabled={choice === 'rest'}
                onChange={(e) => setCount(e.target.value)}
              />
            </label>
            <label className="notify-line">
              <input
                type="checkbox"
                checked={choice === 'rest'}
                onChange={(e) => setChoice(e.target.checked ? 'rest' : 'open')}
              />
              Rest day
            </label>
          </>
        ) : (
          <div className="habit-log-options">
            {(
              [
                ['done', h.kind === 'avoid' ? 'Kept my goal' : 'Completed'],
                ['miss', h.kind === 'avoid' ? 'Had a slip' : 'Missed'],
                ['rest', 'Rest day'],
                ['open', 'Unmarked'],
              ] as const
            ).map(([v, l]) => (
              <button key={v} type="button" aria-pressed={v === choice && !(v === 'open' && doneSteps.length)} onClick={() => {
                setChoice(v)
                if (steps.length) {
                  setChangedSteps(true)
                  setDoneSteps(v === 'done' ? steps.map(s => s.id) : [])
                }
              }}>
                {l}
              </button>
            ))}
          </div>
        )}
        <label>
          Note for this day
          <textarea
            rows={3}
            maxLength={500}
            value={note}
            onChange={(e) => write(e.target.value)}
            placeholder="What helped or got in the way?"
          />
        </label>
        <label>
          Spent on this habit ({currency}, optional)
          <input
            type="number"
            min={0}
            step={0.01}
            inputMode="decimal"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="Leave empty if nothing was spent"
          />
        </label>
        <div className="form-footer">
          <Button type="submit">Save check-in</Button>
        </div>
      </form>
    </Sheet>
  )
}
