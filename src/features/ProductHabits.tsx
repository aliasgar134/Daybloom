import { useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Flower2, Plane, Bed, Sun, Undo2 } from 'lucide-react'
import { useApp } from '../lib/context.tsx'
import { dateOf, formatDate, offset } from '../lib/dates.ts'
import { goalOn, type Habit } from '../lib/growth.ts'
import { applyHabitEdits, habitRewards, historyMonth, restEdits } from '../lib/productHabits.ts'
import './productHabits.css'

const modes = [
  { label: 'Rest', icon: Sun, length: 1, hint: 'Take a day off or choose a longer break.' },
  { label: 'Travel', icon: Plane, length: 3, hint: 'Choose the routines you’ll leave at home.' },
  { label: 'Sick', icon: Bed, length: 2, hint: 'Choose how long to pause your routines. You can resume early.' },
  { label: 'Resume', icon: Undo2, length: 1, hint: 'Remove scheduled rest days. Other check-ins stay as they are.' },
]

export function HabitBreak({ day, habits }: { day: string; habits: Habit[] }) {
  const { update, toast, sample } = useApp()
  const [expanded, setExpanded] = useState(false)
  const [mode, setMode] = useState(0)
  const [length, setLength] = useState('1')
  const [omit, setOmit] = useState<string[]>([])
  const resume = mode === 3
  const end = Number.isInteger(+length) && +length >= 1 && +length <= 31 ? offset(day, +length - 1) : ''
  const valid = end && end <= '2099-12-31'
  const edits = useMemo(() => expanded && valid ? restEdits(habits, day, +length, resume) : [],
    [habits, day, length, resume, expanded, valid])
  const selected = edits.filter(e => !omit.includes(e.id))
  const counts = new Map<string, number>()
  for (const e of edits) counts.set(e.id, (counts.get(e.id) ?? 0) + 1)
  const submit = () => {
    if (!selected.length || sample) return
    function apply(undo: boolean) {
      update(d => ({ ...d, growth: { ...d.growth, habits: applyHabitEdits(d.growth.habits, selected, undo) } }))
    }
    apply(false)
    setExpanded(false)
    setOmit([])
    setMode(0)
    setLength('1')
    toast(resume ? 'Rest days removed' : 'Rest days saved', () => apply(true))
  }
  return (
    <section className="db-break">
      <button className="db-disclosure" type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Sun size={18} aria-hidden="true" /> Plan a break <ChevronDown size={16} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="db-break-body">
          <div className="db-break-modes" role="group" aria-label="Type of break">
            {modes.map(({ icon: Icon, label, length }, i) => (
              <button key={label} type="button" aria-pressed={mode === i}
                onClick={() => { setMode(i); setLength(String(length)); setOmit([]) }}>
                <Icon size={16} aria-hidden="true" /> {label}
              </button>
            ))}
          </div>
          <p>{modes[mode].hint}</p>
          <label>Days from {formatDate(day, { month: 'short', day: 'numeric' })}
            <input type="number" min={1} max={31} step={1} required inputMode="numeric" value={length}
              onChange={e => setLength(e.target.value)} />
          </label>
          {!valid ? <p role="alert">Choose 1 to 31 days ending by December 2099.</p> : (
            <>
              <p className="db-fine">Through {formatDate(end)}. Only the rest dates are saved. The reason stays off your record.</p>
              {counts.size ? (
                <fieldset>
                  <legend>Review habits</legend>
                  {habits.filter(h => counts.has(h.id)).map(h => (
                    <label key={h.id} className="db-choice">
                      <input type="checkbox" checked={!omit.includes(h.id)}
                        onChange={e => setOmit(e.target.checked ? omit.filter(id => id !== h.id) : [...omit, h.id])} />
                      <span>{h.name}</span>
                      <small>{counts.get(h.id)} {counts.get(h.id) === 1 ? 'day' : 'days'}</small>
                    </label>
                  ))}
                </fieldset>
              ) : <p role="status">{resume ? 'No rest days in this range.' : 'No empty, scheduled days in this range.'}</p>}
              <p className="db-fine">Rest keeps your streak. It earns no petals. Logged progress and tasks stay as they are.</p>
              <button className="db-commit" type="button" disabled={sample || !selected.length} onClick={submit}>
                {sample ? 'Sample is read-only' : (resume ? 'Remove' : 'Save') + ' ' + selected.length + ' rest ' + (selected.length === 1 ? 'day' : 'days')}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  )
}

export function HabitPetals({ day, habits }: { day: string; habits: Habit[] }) {
  const rewards = useMemo(() => habitRewards(habits, day), [habits, day])
  return (
    <details className="db-petals">
      <summary>
        <Flower2 size={18} aria-hidden="true" />
        <span>{rewards.week} {rewards.week === 1 ? 'petal' : 'petals'} this week</span>
        <span className="db-petal-bunch" aria-hidden="true">
          {Array.from({ length: 7 }, (_, i) => <i key={i} data-filled={i < rewards.petals} />)}
        </span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <p>{rewards.today} earned on this day. {rewards.blooms} {rewards.blooms === 1 ? 'bloom' : 'blooms'} since Monday. {7 - rewards.petals} more to the next bloom.</p>
      <p>Each completed, scheduled habit earns one petal. Seven make a bloom. These are virtual rewards and never change your Tally balance.</p>
    </details>
  )
}

const labels = { open: 'No check-in', part: 'In progress', done: 'Completed', miss: 'Missed', rest: 'Rest', off: 'Off schedule', pause: 'Paused' }
export function HabitHistory({ habit, today }: { habit: Habit; today: string }) {
  const { open } = useApp()
  const [month, setMonth] = useState(today.slice(0, 7))
  const [filter, setFilter] = useState(false)
  const earliest = useMemo(() => Object.keys(habit.entries).reduce((a, d) => d < a ? d : a, habit.start).slice(0, 7), [habit])
  const days = useMemo(() => historyMonth(habit, month, today), [habit, month, today])
  const entries = days.filter(d => !d.future && (d.entry || (!filter && !['off', 'pause'].includes(d.status)))).reverse()
  const year = Number(month.slice(0, 4))
  const list = useRef<HTMLUListElement>(null)
  function show(value: string) {
    setMonth(value < earliest ? earliest : value > today.slice(0, 7) ? today.slice(0, 7) : value)
    if (list.current) list.current.scrollTop = 0
  }
  if (earliest > today.slice(0, 7)) return <p>Check-ins start {formatDate(habit.start)}.</p>
  return (
    <section className="db-history" aria-label="Habit history">
      <h3>Habit history</h3>
      <div className="db-month">
        <button type="button" aria-label="Previous history month" disabled={month <= earliest}
          onClick={() => show(offset(month + '-01', -1).slice(0, 7))}><ChevronLeft size={18} /></button>
        <div>
          <select aria-label="History month" value={month.slice(5)} onChange={e => show(year + '-' + e.target.value)}>
            {Array.from({ length: 12 }, (_, i) => {
              const value = String(i + 1).padStart(2, '0')
              const candidate = year + '-' + value
              return <option key={value} value={value} disabled={candidate < earliest || candidate > today.slice(0, 7)}>
                {formatDate(candidate + '-01', { month: 'long' })}
              </option>
            })}
          </select>
          <select aria-label="History year" value={year} onChange={e => show(e.target.value + month.slice(4))}>
            {Array.from({ length: Number(today.slice(0, 4)) - Number(earliest.slice(0, 4)) + 1 }, (_, i) =>
              <option key={i}>{Number(today.slice(0, 4)) - i}</option>)}
          </select>
        </div>
        <button type="button" aria-label="Next history month" disabled={month >= today.slice(0, 7)}
          onClick={() => show(offset(days[days.length - 1].day, 1).slice(0, 7))}><ChevronRight size={18} /></button>
      </div>
      <label className="db-choice"><input type="checkbox" checked={filter} onChange={e => setFilter(e.target.checked)} />Only saved days</label>
      {!entries.length && <p role="status">No {filter ? 'saved' : 'scheduled'} days this month.</p>}
      <ul ref={list} aria-label="Days in this month">
        {entries.map(({ day, status, entry }) => {
          const goal = goalOn(habit, day)
          const result = habit.kind === 'avoid' && status === 'miss' ? 'Slip' : habit.atMost && status === 'miss' ? 'Over limit' : labels[status]
          const past = formatDate(day, { weekday: 'short', month: 'short', day: 'numeric' })
          return <li key={day}>
            <button type="button" data-day={day} data-state={status}
              disabled={habit.archived || status === 'off' || status === 'pause'}
              onClick={() => open({ kind: 'habitLog', habit, day })}>
              <strong>{past}</strong>
              <span>{result}{entry?.at ? ' · ' + entry.at : ''}</span>
              {habit.kind === 'count' && <small>{entry?.value ?? '—'} / {habit.atMost ? 'up to ' : ''}{goal.target} {goal.unit}</small>}
              {!!entry?.steps?.length && <small>{entry.steps.length} steps checked</small>}
              {(entry?.note || entry?.cost != null) && <small>{[entry.note && 'Note', entry.cost != null && 'Cost recorded'].filter(Boolean).join(' · ')}</small>}
            </button>
          </li>
        })}
      </ul>
      <p className="db-fine">{habit.archived ? 'Restore this habit to edit it.' : 'Select a scheduled day to review or correct it. Rest days and pauses keep your streak.'}</p>
    </section>
  )
}
