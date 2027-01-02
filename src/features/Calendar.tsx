import { useId, useMemo, useRef, useState } from 'react'
import {
  BookOpen, CalendarDays, ChevronLeft, ChevronRight, ListChecks, Pencil, Plus, Repeat2, Sprout,
} from 'lucide-react'
import { Button, CardTitle, DeleteControl, IconButton, LinkButton, Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { weekDays } from '../lib/maintenance.ts'
import { dateOf, formatDate, labelDay, offset } from '../lib/dates.ts'
import { taskOrder, type Task } from '../lib/model.ts'
import { dailyHabits, everyDay, monthCells, monthShift, weekdays } from '../lib/growth.ts'
import { repeatNames } from '../lib/repetition.ts'
import { calendarIndex, calendarKey, changeDailyNote, firstDate, lastDate, openAgenda, upcomingSeries } from '../lib/productCalendar.ts'
import { TaskRow } from './Tasks.tsx'
import { CalendarExportButton } from './CalendarImport.tsx'
import './productCalendar.css'

type Dates = Map<string, Task[]>
type SelectDay = (day: string) => void
type ScheduleProps = { day: string; days: Dates; pick: SelectDay }
const shortDate = (day: string) => formatDate(day, { month: 'short', day: 'numeric' })
const fullDate = (day: string) => formatDate(day, { day: 'numeric', month: 'long', year: 'numeric' })
const views = ['Month', 'Week', 'Day', 'Agenda'] as const
type CalView = typeof views[number]

function RecurringCard({ day, series }: { day: string; series: Dates }) {
  const { open } = useApp()
  const [limit, setLimit] = useState(8)
  const rows = useMemo(() => upcomingSeries(series, day), [series, day])
  if (!rows.length) return null
  return (
    <section className="card recurring-card">
      <h2><Repeat2 size={19} aria-hidden="true" /> Recurring tasks</h2>
      <p className="db-fine">Saved dates from {fullDate(day)}. Select a date to edit that occurrence.</p>
      <ul className="db-series-list">
        {rows.slice(0, limit).map(({ id, first, next, count }) => (
          <li key={id}>
            <strong>{first.title}</strong>
            <span className="db-fine">{repeatNames[first.series!.rule]} · {count} {count === 1 ? 'date' : 'dates'}</span>
            <div className="db-occurrences">
              {next.map(t => (
                <button key={t.id} type="button" aria-label={'Edit ' + t.title + ' on ' + fullDate(t.day)}
                  onClick={() => open({ kind: 'task', task: t })}>
                  {t.done && <span aria-hidden="true">✓ </span>}
                  {day.slice(0, 4) === t.day.slice(0, 4) ? shortDate(t.day) : fullDate(t.day)}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {rows.length > limit && <Button tone="soft" onClick={() => setLimit(limit + 8)}>Show more series</Button>}
    </section>
  )
}

function WeekView({ day, days, pick }: ScheduleProps) {
  const { today, open } = useApp()
  return (
    <div className="db-week">
      {weekDays(day).filter(d => d >= firstDate && d <= lastDate).map(d => {
        const tasks = days.get(d) ?? []
        return (
          <section key={d} className="db-week-day">
            <div className="db-week-heading">
              <button type="button" onClick={() => pick(d)} aria-pressed={d === day}
                aria-current={d === today ? 'date' : undefined} aria-label={'Select ' + fullDate(d)}>
                <strong>{d === today ? 'Today' : formatDate(d, { weekday: 'short' })}</strong> {shortDate(d)}
              </button>
              <IconButton label={'Add on ' + fullDate(d)} onClick={() => open({ kind: 'task', task: { day: d } })}>
                <Plus size={18} />
              </IconButton>
            </div>
            {tasks.length === 0 ? <p className="db-fine">Nothing planned</p> : (
              <ul>
                {tasks.map(t => (
                  <li key={t.id}>
                    <button type="button" className={t.done ? 'done' : ''} onClick={() => open({ kind: 'task', task: t })}>
                      {t.time && <time>{t.time} · </time>}
                      {t.done && <span className="sr-only">Completed · </span>}
                      {t.title}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

function AgendaView({ day, days, pick }: ScheduleProps) {
  const { open, today } = useApp()
  const [limit, setLimit] = useState(40)
  const upcoming = useMemo(() => openAgenda(days, day), [days, day])
  const groups = new Map<string, Task[]>()
  for (const task of upcoming.slice(0, limit)) {
    const group = groups.get(task.day) ?? []
    group.push(task)
    groups.set(task.day, group)
  }
  return (
    <div className="db-agenda">
      {!upcoming.length ? (
        <p className="db-fine">No open tasks from this date. Pick an earlier day or add a task.</p>
      ) : (
        <ol>
          {[...groups.entries()].map(([d, list]) => (
            <li key={d}>
              <button className="db-agenda-day" type="button" onClick={() => pick(d)}>
                {d === today ? 'Today · ' : ''}{fullDate(d)}
              </button>
              <ul>
                {list.map(t => (
                  <li key={t.id}>
                    <button type="button" onClick={() => open({ kind: 'task', task: t })}>
                      {t.time && <time>{t.time} · </time>}{t.title}
                      {t.series && <span className="db-fine"> · {repeatNames[t.series.rule]}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {upcoming.length > limit && <Button tone="soft" onClick={() => setLimit(limit + 40)}>Show more tasks</Button>}
    </div>
  )
}

function MonthView({ day, days, pick }: ScheduleProps) {
  const { today, data } = useApp()
  const board = useRef<HTMLDivElement>(null)
  const hintId = useId()
  return (
    <>
      <span className="sr-only" id={hintId}>Use arrows for days and weeks. Home and End move across the week.
        Page Up and Page Down change month. Hold Shift with those keys to change year.</span>
      <div ref={board} className="calendar-board" role="group" aria-label="Month dates" aria-describedby={hintId}>
        {everyDay.map(i => (
          <strong key={i} aria-hidden="true">
            <span>{weekdays[i]}</span><abbr title={weekdays[i]}>{weekdays[i][0]}</abbr>
          </strong>
        ))}
        {monthCells(day).map(d => {
          const count = days.get(d)?.length ?? 0
          const hasNote = !!data.growth.notes[d]
          return (
            <button key={d} type="button" disabled={d < firstDate || d > lastDate}
              tabIndex={d === day ? 0 : -1} data-date={d}
              className={d.slice(0, 7) !== day.slice(0, 7) ? 'outside' : ''}
              aria-pressed={day === d} aria-current={d === today ? 'date' : undefined}
              aria-label={formatDate(d) + ', ' + count + ' tasks' + (hasNote ? ', with note' : '') + ', ' + d.slice(0, 4)}
              onClick={() => pick(d)}
              onKeyDown={e => {
                if (e.metaKey || e.ctrlKey || e.altKey) return
                const target = calendarKey(d, e.key, e.shiftKey)
                if (!target) return
                e.preventDefault()
                pick(target)
                requestAnimationFrame(() => board.current?.querySelector<HTMLButtonElement>('[data-date="' + target + '"]')?.focus())
              }}>
              <span>{dateOf(d).getDate()}</span>
              <span aria-hidden="true">
                {count > 0 && <i />}
                {hasNote && <i className="note-dot" />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="calendar-legend">
        <span><i /> Tasks <i className="note-dot" /> Notes</span>
      </div>
    </>
  )
}

function calendarLabel(view: CalView, day: string, today: string) {
  if (view === 'Month') return formatDate(day, { month: 'long', year: 'numeric' })
  if (view === 'Agenda') return 'From ' + fullDate(day)
  if (view === 'Day') return day === today ? 'Today · ' + fullDate(day) : fullDate(day)
  const days = weekDays(day).filter(d => d >= firstDate && d <= lastDate)
  const end = days[days.length - 1]
  return (days[0].slice(0, 4) === end.slice(0, 4) ? shortDate(days[0]) : fullDate(days[0])) + ' – ' + fullDate(end)
}

function DayTimeline({ tasks }: { tasks: Task[] }) {
  if (!tasks.length) return <p className="db-fine">No tasks on this day.</p>
  const rows = [...tasks].sort(taskOrder)
  return (
    <div className="db-day-timeline">
      {rows.map((t, i) => <div key={t.id}>
        {(i === 0 || !!rows[i - 1].time !== !!t.time) && <h3>{t.time ? 'By time' : 'Any time'}</h3>}
        <TaskRow task={t} compact last={i > 1 && i === rows.length - 1} />
      </div>)}
    </div>
  )
}

export function CalendarPage() {
  const { data, today, navigate, open, sample } = useApp()
  const [selected, select] = useState('')
  const [view, setView] = useState<CalView>('Month')
  const day = selected || today
  const tabsId = useId()
  const { days, series } = useMemo(() => calendarIndex(data.tasks), [data.tasks])
  const tasks = days.get(day) ?? []
  const pick = (d: string) => select(d < firstDate ? firstDate : d > lastDate ? lastDate : d)
  const step = (amount: number) => view === 'Month' ? monthShift(day, amount) : offset(day, amount * (view === 'Week' ? 7 : 1))
  const unit = view === 'Agenda' ? 'day' : view.toLowerCase()
  const add = () => open({ kind: 'task', task: { day } })
  const note = data.growth.notes[day]
  const habits = dailyHabits(data.growth, day)
  const editNote = () => open({ kind: 'note', day })
  return (
    <div className="page calendar-page">
      <header className="db-calendar-head">
        <h1>Calendar</h1>
        <Button onClick={add}><Plus size={17} aria-hidden="true" /> Add task</Button>
      </header>
      <div className="db-cal-tabs" role="tablist" aria-label="Calendar views"
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? views.length - 1 :
            (views.indexOf(view) + (e.key === 'ArrowRight' ? 1 : -1) + views.length) % views.length
          e.preventDefault()
          setView(views[next])
          e.currentTarget.querySelectorAll<HTMLButtonElement>('button')[next].focus()
        }}>
        {views.map(id => (
          <button key={id} type="button" role="tab" id={tabsId + id} aria-controls={tabsId}
            aria-selected={view === id} tabIndex={view === id ? 0 : -1} onClick={() => setView(id)}>
            {id}
          </button>
        ))}
      </div>
      <div className="db-calendar-grid" role="tabpanel" id={tabsId} aria-labelledby={tabsId + view}>
        <div className="stack">
          <section className={'card db-dates' + (view === 'Month' ? ' month-card' : '')}>
            <div className="db-calendar-step">
              <IconButton label={'Previous ' + unit}
                disabled={step(-1) < firstDate && (view !== 'Week' || weekDays(day)[0] <= firstDate)}
                onClick={() => pick(step(-1))}><ChevronLeft size={20} /></IconButton>
              <h2 aria-live="polite" aria-atomic="true">{calendarLabel(view, day, today)}</h2>
              <IconButton label={'Next ' + unit}
                disabled={step(1) > lastDate && (view !== 'Week' || weekDays(day)[6] >= lastDate)}
                onClick={() => pick(step(1))}><ChevronRight size={20} /></IconButton>
            </div>
            {view === 'Month' && <MonthView day={day} days={days} pick={pick} />}
            <div className="db-jump">
              <input type="date" aria-label="Jump to date" value={day} min={firstDate} max={lastDate}
                onChange={e => { if (e.target.value && e.target.validity.valid) pick(e.target.value) }} />
              <Button tone="soft" onClick={() => select('')}>Today</Button>
            </div>
            {view === 'Week' && <WeekView day={day} days={days} pick={pick} />}
            {view === 'Day' && <DayTimeline tasks={tasks} />}
            {view === 'Agenda' && <AgendaView key={day} day={day} days={days} pick={pick} />}
          </section>
          <div className="calendar-summary">
            <LinkButton arrow={false} onClick={() => navigate('tasks')}>
              <ListChecks size={18} aria-hidden="true" /> All tasks
            </LinkButton>
            <LinkButton arrow={false} onClick={() => navigate('habits')}>
              <Sprout size={17} aria-hidden="true" /> {habits.done} / {habits.count} habits
            </LinkButton>
          </div>
        </div>
        <div className="stack">
          {view !== 'Day' && (
            <section className="card day-group">
              <CardTitle title={labelDay(day, today)} icon={CalendarDays} tone="orange" aside={
                <IconButton label={'Add task for ' + labelDay(day, today)} onClick={add}>
                  <Plus size={19} />
                </IconButton>
              } />
              {tasks.length ? tasks.map((t, i) => (
                <TaskRow compact key={t.id} task={t} last={i > 1 && i === tasks.length - 1} />
              )) : (
                <p className="db-fine">No tasks on this day. Add one with the plus button.</p>
              )}
            </section>
          )}
          <section className="card info-card">
            <CardTitle title="Daily note" icon={BookOpen} tone="purple" aside={
              <IconButton label="Edit daily note" onClick={editNote}><Pencil size={17} /></IconButton>
            } />
            <p className="db-fine">{fullDate(day)}</p>
            {note ? (
              <p className="note-text">{note}</p>
            ) : (
              <LinkButton arrow={false} onClick={editNote}>
                <Plus size={16} aria-hidden="true" /> Write a note
              </LinkButton>
            )}
          </section>
          <RecurringCard day={day} series={series} />
        </div>
      </div>
      <div className="db-calendar-files" role="group" aria-label="Calendar files">
        <Button tone="soft" disabled={sample} onClick={() => open({ kind: 'calendarImport' })}>Import .ics</Button>
        <CalendarExportButton />
      </div>
    </div>
  )
}

export function NoteSheet({ day }: { day: string }) {
  const { data, update, close, toast, sample } = useApp()
  const [prev] = useState(data.growth.notes[day])
  const [text, write] = useState(prev || '')
  const stale = prev !== data.growth.notes[day]
  function save(value?: string) {
    if (sample || stale) return
    update(d => changeDailyNote(d, day, prev, value))
    close()
    toast(value ? 'Note saved' : 'Note removed', () => update(d => changeDailyNote(d, day, value, prev)))
  }
  return (
    <Sheet className="db-task-sheet db-calendar-note" title={'Note · ' + fullDate(day)}>
      <form className="form note-editor" onSubmit={e => {
        e.preventDefault()
        if (text.trim()) save(text.trim())
      }}>
        <label>
          Daily note
          <textarea maxLength={3000} rows={8} placeholder="A thought, a reminder or a moment to remember…"
            readOnly={sample} value={text} onChange={e => write(e.target.value)} />
        </label>
        {stale && <p role="alert">This note changed while you were writing. Copy your changes and reopen the note.</p>}
        <p className="db-fine">{sample ? 'Sample space is read-only.' : 'Saved in your journal for this date. Use your private space for sensitive notes.'}</p>
        <div className="form-footer">
          {prev && !sample && !stale && <DeleteControl onDelete={() => save()} />}
          <Button type="submit" disabled={sample || stale || !text.trim()}>Save note</Button>
        </div>
      </form>
    </Sheet>
  )
}
