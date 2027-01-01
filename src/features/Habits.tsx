import { useMemo, useState } from 'react'
import {
  BadgeCheck,
  CalendarDays,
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
  Empty,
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
  logHabit,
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
import { habitsFromCsv, habitsFromJson, type HabitImportResult } from '../lib/habitCsv.ts'
import { newId } from '../lib/model.ts'
import { dateOf, formatDate, labelDay, lastDays } from '../lib/dates.ts'

function useHabits() {
  const { update } = useApp()
  function save(h: Habit) {
    update((d) => ({ ...d, growth: putHabit(d.growth, h) }))
  }
  function change(h: Habit, day: string, log: HabitLog) {
    update((d) => {
      const current = d.growth.habits.find((item) => item.id === h.id)
      return !current ? d : { ...d, growth: putHabit(d.growth, logHabit(current, day, log)) }
    })
  }
  return { save, change }
}
function HabitCard({ habit: h, day }: { habit: Habit; day: string }) {
  const { open, today, toast } = useApp()
  const { save, change } = useHabits()
  const streak = useMemo(() => runs(h, today), [h, today])
  const log = h.entries[day]
  const value = log?.value || 0
  const status = mark(h, day)
  const achieved = status === 'done'
  const active = status !== 'off' && status !== 'pause' && status !== 'rest'
  const isPaused = paused(h)
  const history = lastDays(day, 7)
  const showLog = (day: string) => open({ kind: 'habitLog', habit: h, day })
  function set(value?: number) {
    change(h, day, { ...log, value, rest: false })
    if (value != null && value >= h.target && !achieved)
      toast('Habit completed', () => change(h, day, log || {}))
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
              ? value + ' / ' + h.target + ' ' + h.unit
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
    <section className="card habit-card">
      <div className="habit-heading">
        <SymbolTile
          icon={h.kind === 'count' ? Target : h.kind === 'avoid' ? Leaf : Sprout}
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
        {active &&
          (h.kind === 'count' ? (
            <div className="counter">
              <IconButton
                label={'Subtract one from ' + h.name}
                disabled={value <= 0}
                onClick={() => set(value === 1 ? undefined : value - 1)}
              >
                <Minus size={16} />
              </IconButton>
              <IconButton
                label={'Add one to ' + h.name}
                disabled={value >= 10000000}
                onClick={() => set(value + 1)}
              >
                <Plus size={17} />
              </IconButton>
            </div>
          ) : (
            <button
              className={'habit-check ' + (achieved ? 'done' : '')}
              aria-label={'Complete ' + h.name}
              role="checkbox"
              aria-checked={achieved}
              onClick={() => set(achieved ? undefined : 1)}
            >
              <Check size={20} />
            </button>
          ))}
        <IconButton label={'Edit ' + h.name} onClick={() => open({ kind: 'habit', habit: h })}>
          <Pencil size={16} />
        </IconButton>
      </div>
      {h.kind === 'count' && active && <Progress value={value} total={h.target} tone="purple" />}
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

export function HabitsPage() {
  const { data, today, navigate, open } = useApp()
  const [selected, setDay] = useState('')
  const day = selected || today
  const { growth: g } = data
  const { done, count } = dailyHabits(g, day)
  const [visible, setVisible] = useState(false)
  const ordered = [...g.habits].sort(
    (a, b) =>
      Number(paused(a)) - Number(paused(b)) || Number(!isScheduled(a, day)) - Number(!isScheduled(b, day)),
  )
  const shown = ordered.filter((h) => !['off', 'pause'].includes(mark(h, day)))
  const quiet = ordered.filter((h) => !shown.includes(h))
  const listChildren = (items: Habit[]) => items.map((h) => <HabitCard habit={h} key={h.id} day={day} />)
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
        <LinkButton onClick={() => navigate('year')}>{today.slice(0, 4)} plan</LinkButton>
      </div>
      <HabitImportCard />
      <div className="page-grid">
        <div className="stack">
          <div className="card habit-summary">
            <div className="spread">
              <h2>
                {done} of {count} completed
              </h2>
              <BadgeCheck size={24} />
            </div>
            <Progress value={done} total={count} />
            <p>
              {count && count === done
                ? 'All scheduled habits done. Enjoy the rest of your day.'
                : count
                  ? 'Tap a date to add a note or update your progress.'
                  : 'No habits due on this day.'}
            </p>
          </div>
          {listChildren(shown)}
          {quiet.length > 0 && (
            <>
              <Button tone="outline" onClick={() => setVisible(!visible)} aria-expanded={visible}>
                {visible ? 'Hide' : 'Show'} paused & unscheduled ({quiet.length})
              </Button>
              {visible && listChildren(quiet)}
            </>
          )}
          {!g.habits.length && (
            <section className="card">
              <Empty
                icon={Sprout}
                title="Start small"
                body="Build a routine, set a boundary or count a little progress every day."
              >
                <Button tone="soft" onClick={() => open({ kind: 'habit' })}>
                  Add my first habit
                </Button>
              </Empty>
            </section>
          )}
        </div>
        <div className="stack">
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
  const [monthDay, setMonthDay] = useState(String(base?.schedule?.monthDay || Number((base?.start || today).slice(8)) || 1))
  const [reminder, setReminder] = useState(base?.reminder?.time || '')
  const [snooze, setSnooze] = useState<'5' | '10' | '15'>(String(base?.reminder?.snooze || '10') as '5' | '10' | '15')
  const [archived, setArchived] = useState(base?.archived === true)
  const locked = habit && Object.keys(habit.entries).length > 0
  const activePause = habit && paused(habit)
  const intervalOk = Number.isInteger(Number(interval)) && +interval >= 1 && +interval <= 900
  function submit() {
    if (!intervalOk) return err('Choose an interval from 1 to 900.')
    if ((!days.length && unit_ !== 'months') || !name.trim() || !start || (kind === 'count' && !unit.trim()))
      return err('Enter a name, choose your days and check your target.')
    const step = Math.max(1, Math.min(900, Math.round(Number(interval) || 1)))
    const schedule =
      unit_ === 'days' && step === 1
        ? undefined
        : {
            unit: unit_,
            interval: step,
            monthDay: unit_ === 'months' ? Math.max(1, Math.min(31, Math.round(Number(monthDay) || 1))) : undefined,
          }
    const next: Habit = {
      name: name.trim(),
      kind,
      start,
      reason: reason.trim(),
      target: kind === 'count' ? Number(target) : 1,
      unit: kind === 'count' ? unit.trim() : '',
      days: unit_ === 'months' && !days.length ? everyDay : days,
      id: habit?.id || newId(),
      pauses: habit?.pauses || [],
      entries: habit?.entries || {},
      schedule,
      reminder: reminder ? { time: reminder, snooze: Number(snooze) as 5 | 10 | 15 } : undefined,
      archived,
      color: habit?.color,
      icon: habit?.icon,
      pinned: habit?.pinned,
      goalHistory: habit?.goalHistory,
      photo: habit?.photo,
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
    <Sheet title={habit ? 'Edit habit' : 'New habit'}>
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
        {unit_ !== 'months' && (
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
        <p className="hint small">
          {unit_ === 'days' && +interval > 1
            ? `Scheduled every ${interval} day${+interval > 1 ? 's' : ''} from the start date.`
            : unit_ === 'weeks'
              ? `Scheduled on the chosen days once every ${interval} week${+interval > 1 ? 's' : ''}.`
              : unit_ === 'months'
                ? `Scheduled on day ${monthDay} of every month.`
                : days.length === 7
                  ? 'Every day.'
                  : 'Chosen weekdays only.'}
        </p>
        {locked && (
          <p className="hint">
            Changes to the schedule or target recalculate past streaks. Your check-ins are kept.
          </p>
        )}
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
        disabled={!(Number(value) >= 1) || Number(value) === h.target}
        onClick={() => {
          save(setGoal(h, today, Math.max(1, Math.round(Number(value)))))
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
  const { today, toast, close } = useApp()
  const { change } = useHabits()
  const log = h.entries[day]
  const [choice, setChoice] = useState<'done' | 'miss' | 'open' | 'rest'>(
    log?.rest ? 'rest' : log?.value === 0 ? 'miss' : log?.value ? 'done' : 'open',
  )
  const [count, setCount] = useState(String(log?.value ?? ''))
  const [note, write] = useState(log?.note || '')
  function save() {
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
    change(h, day, { value, rest: choice === 'rest', note: note.trim() })
    close()
    toast('Check-in saved', () => change(h, day, log || {}))
  }
  return (
    <Sheet title={labelDay(day, today) + ' · Check-in'}>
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
          <HabitGoalControl habit={h} />
        </div>
        {h.kind === 'count' ? (
          <>
            <label>
              Count in {h.unit}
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
              <button key={v} type="button" aria-pressed={v === choice} onClick={() => setChoice(v)}>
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
        <div className="form-footer">
          <Button type="submit">Save check-in</Button>
        </div>
      </form>
    </Sheet>
  )
}
