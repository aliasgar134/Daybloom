import { useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  Pencil,
  Plus,
  Sprout,
} from 'lucide-react'
import { Button, CardTitle, DeleteControl, IconButton, LinkButton, Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { dailyTasks } from '../lib/model.ts'
import { dateOf, formatDate, labelDay } from '../lib/dates.ts'
import { dailyHabits, everyDay, monthCells, monthShift, weekdays } from '../lib/growth.ts'
import { repeatNames } from '../lib/repetition.ts'
import { TaskRow } from './Tasks.tsx'
// Recurring series touch more than one day. This card shows the next few
// occurrences of each series so a repeating task can be checked against the
// calendar without opening every day.
function RecurringCard({ day }: { day: string }) {
  const { data, today, open } = useApp()
  const series = new Map<string, { rule: string; days: string[] }>()
  for (const task of data.tasks) {
    if (!task.series) continue
    const entry = series.get(task.series.id) ?? { rule: task.series.rule, days: [] }
    entry.days.push(task.day)
    series.set(task.series.id, entry)
  }
  const rows = [...series.values()]
    .map((s) => ({
      rule: s.rule,
      upcoming: [...new Set(s.days)].filter((d) => d >= day).sort().slice(0, 5),
      total: s.days.length,
    }))
    .filter((r) => r.upcoming.length)
    .sort((a, b) => a.upcoming[0].localeCompare(b.upcoming[0]))
  if (!rows.length) return null
  return (
    <section className="card recurring-card">
      <h3>Recurring tasks</h3>
      <p className="hint small">The next dates in each series from {labelDay(day, today)} onward.</p>
      <ul className="note-list">
        {rows.map((r, i) => (
          <li key={i}>
            <strong>{repeatNames[r.rule as keyof typeof repeatNames]}</strong>
            <span>
              {r.upcoming.map((d) => formatDate(d, { month: 'short', day: 'numeric' })).join(' · ')}
              {r.total > r.upcoming.length ? ` · ${r.total} in total` : ''}
            </span>
            <button className="link small" type="button" onClick={() => open({ kind: 'task', task: { day: r.upcoming[0] } })}>
              View first
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function CalendarPage() {
  const { data, today, navigate, open } = useApp()
  const [selected, pick] = useState('')
  const day = selected || today
  const tasks = dailyTasks(data, day)
  const counts = new Map<string, number>()
  for (const task of data.tasks) counts.set(task.day, (counts.get(task.day) || 0) + 1)
  const add = () => open({ kind: 'task', task: { day } })
  const note = data.growth.notes[day]
  const habits = dailyHabits(data.growth, day)
  const editNote = () => open({ kind: 'note', day })
  return (
    <div className="page calendar-page">
      <header className="page-head">
        <div>
          <h1>Calendar</h1>
          <p>Tasks and daily notes</p>
        </div>
        <Button onClick={add}>
          <Plus size={17} />
          Add task
        </Button>
      </header>
      <div className="page-grid">
        <div className="stack">
          <section className="card month-card">
            <div className="spread">
              <IconButton
                label="Previous month"
                disabled={day.slice(0, 7) === '2000-01'}
                onClick={() => pick(monthShift(day, -1))}
              >
                <ChevronLeft size={19} />
              </IconButton>
              <label className="date-select">
                <span>{formatDate(day, { month: 'long', year: 'numeric' })}</span>
                <input
                  type="date"
                  aria-label="Jump to date"
                  value={day}
                  min="2000-01-01"
                  max="2099-12-31"
                  onChange={(e) => {
                    if (e.target.value && e.target.validity.valid) pick(e.target.value)
                  }}
                  onClick={(e) => {
                    try {
                      e.currentTarget.showPicker?.()
                    } catch {
                      /* native picker */
                    }
                  }}
                />
              </label>
              <IconButton
                label="Next month"
                disabled={day.slice(0, 7) === '2099-12'}
                onClick={() => pick(monthShift(day, 1))}
              >
                <ChevronRight size={19} />
              </IconButton>
            </div>
            <div className="calendar-board">
              {everyDay.map((i) => (
                <strong key={i}>{weekdays[i]}</strong>
              ))}
              {monthCells(day).map((d) => {
                const count = counts.get(d) || 0
                const hasNote = !!data.growth.notes[d]
                return (
                  <button
                    key={d}
                    disabled={d < '2000-01-01' || d > '2099-12-31'}
                    type="button"
                    className={d.slice(0, 7) !== day.slice(0, 7) ? 'outside' : ''}
                    aria-pressed={day === d}
                    aria-current={d === today ? 'date' : undefined}
                    aria-label={formatDate(d) + ', ' + count + ' tasks' + (hasNote ? ', with note' : '')}
                    onClick={() => pick(d)}
                  >
                    <span>{dateOf(d).getDate()}</span>
                    <span>
                      {count > 0 && <i />}
                      {hasNote && <i className="note-dot" />}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="spread calendar-legend">
              <span>
                <i />
                Tasks
                <i className="note-dot" />
                Notes
              </span>
              <LinkButton arrow={false} onClick={() => pick('')}>
                Today
              </LinkButton>
            </div>
          </section>
          <div className="calendar-summary">
            <LinkButton arrow={false} onClick={() => navigate('tasks')}>
              <ListChecks size={18} />
              All tasks
            </LinkButton>
            <LinkButton arrow={false} onClick={() => navigate('habits')}>
              <Sprout size={17} />
              {habits.done} / {habits.count} habits
            </LinkButton>
          </div>
        </div>
        <div className="stack">
          <section className="card day-group">
            <CardTitle
              title={labelDay(day, today)}
              icon={CalendarDays}
              tone="orange"
              aside={
                <IconButton label={'Add task for ' + labelDay(day, today)} onClick={add}>
                  <Plus size={19} />
                </IconButton>
              }
            />
            {tasks.length ? (
              tasks.map((t, i) => (
                <TaskRow compact key={t.id} task={t} last={i > 1 && i === tasks.length - 1} />
              ))
            ) : (
              <p className="subtle">No tasks on this day.</p>
            )}
          </section>
          <RecurringCard day={day} />
          <section className="card info-card">
            <CardTitle
              title="Daily note"
              icon={BookOpen}
              tone="purple"
              aside={
                <IconButton label="Edit daily note" onClick={editNote}>
                  <Pencil size={17} />
                </IconButton>
              }
            />
            {note ? (
              <p className="note-text">{note}</p>
            ) : (
              <LinkButton arrow={false} onClick={editNote}>
                <Plus size={16} />
                Write a note
              </LinkButton>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
export function NoteSheet({ day }: { day: string }) {
  const { data, update, close, toast } = useApp()
  const prev = data.growth.notes[day]
  const [text, write] = useState(prev || '')
  function save(value: string) {
    const notes = { ...data.growth.notes }
    if (value) notes[day] = value
    else delete notes[day]
    update((d) => ({ ...d, growth: { ...d.growth, notes } }))
    close()
    toast(
      value ? 'Note saved' : 'Note removed',
      prev
        ? () => update((d) => ({ ...d, growth: { ...d.growth, notes: { ...d.growth.notes, [day]: prev } } }))
        : undefined,
    )
  }
  return (
    <Sheet title={'Note · ' + formatDate(day, { month: 'short', day: 'numeric', year: 'numeric' })}>
      <form
        className="form note-editor"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) save(text.trim())
        }}
      >
        <label>
          Daily note
          <textarea
            maxLength={3000}
            rows={8}
            placeholder="A thought, a reminder or a moment to remember…"
            value={text}
            onChange={(e) => write(e.target.value)}
          />
        </label>
        <p className="hint">Daily notes are included in your journal backup.</p>
        <div className="form-footer">
          {prev && <DeleteControl onDelete={() => save('')} />}
          <Button type="submit" disabled={!text.trim()}>
            Save note
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
