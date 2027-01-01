import { useMemo, useState } from 'react'
import { CalendarDays, Check, Flame, Sparkles } from 'lucide-react'
import { Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { mark, putHabit, scheduleText, type Habit } from '../lib/growth.ts'
import { offset } from '../lib/dates.ts'
import {
  avoidMonth,
  checkedSteps,
  costIn,
  consistency,
  hasSteps,
  oldestBack,
  quantBuckets,
  quantProgress,
  quantTotals,
  rangeStats,
  setStep,
  yearHeat,
  type QuantRange,
  type HabitX,
} from '../lib/streak.ts'
import { lastDays } from '../lib/maintenance.ts'
import { formatDate } from '../lib/dates.ts'
import { money } from '../lib/money.ts'

const periodNames: Record<QuantRange, string> = { week: 'Week', month: 'Month', year: 'Year' }
const monthEnd = (day: string) => {
  const [y, m] = day.split('-').map(Number)
  return `${y}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
}

// A year heatmap in the shape Streak's YearHeatmap uses: one column per week,
// one cell per day, shade by how much was done. Keyboard reachable: each cell is
// a button with a full date in its label.
export function YearHeatmapCard({ habit, today }: { habit: Habit; today: string }) {
  const { open } = useApp()
  const [span, setSpan] = useState<26 | 52>(26)
  const weeks = useMemo(() => yearHeat(habit as HabitX, today, span), [habit, today, span])
  const total = weeks.flat().filter((c) => c.level === 4).length
  return (
    <section className="card heatmap-card">
      <div className="spread">
        <h3>
          <CalendarDays size={16} /> {span === 52 ? 'Last year' : 'Last six months'}
        </h3>
        <span className="subtle small">{total} done</span>
      </div>
      <div className="segmented heat-span" role="group" aria-label="Heatmap length">
        {([26, 52] as const).map((n) => (
          <button key={n} type="button" aria-pressed={span === n} className={span === n ? 'on' : ''} onClick={() => setSpan(n)}>
            {n === 26 ? '6 months' : '1 year'}
          </button>
        ))}
      </div>
      <div className="year-heat" role="img" aria-label={`${habit.name} heatmap, ${total} completed days`}>
        {weeks.map((column, i) => (
          <div className="heat-col" key={i}>
            {column.map((cell) => (
              <button
                key={cell.day}
                type="button"
                className={'heat-cell' + (cell.day === today ? ' today' : '') + (cell.future ? ' future' : '')}
                data-level={cell.level}
                data-state={cell.status}
                title={`${formatDate(cell.day)} · ${cell.status}`}
                aria-label={`${formatDate(cell.day)} ${cell.status}`}
                disabled={cell.future}
                onClick={() => open({ kind: 'habitLog', habit, day: cell.day })}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="hint small">Each column is a week, oldest on the left. Shade is done (darkest) to missed. Tap a day to open it.</p>
    </section>
  )
}

// The per-habit detail sheet: selectable periods, a bar chart of what was done,
// totals and, for an avoid habit, clean days and slips for the month.
export function HabitStatsSheet({ habit, day }: { habit: Habit; day: string }) {
  const { close, data } = useApp()
  const [range, setRange] = useState<QuantRange>(hasSteps(habit as HabitX) ? 'week' : 'month')
  const [back, setBack] = useState(0)
  const h = habit as HabitX
  const buckets = useMemo(() => quantBuckets(h, day, range, back), [h, day, range, back])
  const max = Math.max(1, ...buckets.map((b) => b.value))
  const totals = quantTotals(h, day)
  const streak = rangeStats(h, offset(day, -6), day)
  const oldest = oldestBack(h, day, range)
  const month = avoidMonth(habit, day, day.slice(0, 7))
  const isAvoid = habit.kind === 'avoid'
  // The period the chart shows, clipped to today: money only counts what was typed in.
  const periodStart = buckets[0]?.day ?? day
  const periodEnd = range === 'year' ? `${periodStart.slice(0, 4)}-12-31` : range === 'month' ? monthEnd(periodStart) : offset(periodStart, 6)
  const spent = costIn(h, periodStart, periodEnd > day ? day : periodEnd)
  return (
    <Sheet title={`${habit.name} · progress`} className="habit-stats-sheet">
      <div className="form">
        <div className="segmented" role="tablist" aria-label="Chart period">
          {(['week', 'month', 'year'] as const).map((r) => (
            <button
              key={r}
              role="tab"
              aria-selected={range === r}
              className={range === r ? 'on' : ''}
              onClick={() => {
                setRange(r)
                setBack(0)
              }}
            >
              {periodNames[r]}
            </button>
          ))}
        </div>
        <div className="spread chart-nav">
          <button
            className="link small"
            disabled={back <= oldest}
            onClick={() => setBack(Math.max(oldest, back - 1))}
          >
            ← Earlier
          </button>
          <strong>
            {range === 'week'
              ? `Week of ${formatDate(buckets[0].day, { month: 'short', day: 'numeric' })}`
              : range === 'month'
                ? formatDate(buckets[0].day, { month: 'long', year: 'numeric' })
                : buckets[0].day.slice(0, 4)}
          </strong>
          <button className="link small" disabled={back >= 0} onClick={() => setBack(Math.min(0, back + 1))}>
            Later →
          </button>
        </div>
        <div className="quant-chart" role="img" aria-label={`${habit.name} by ${range}`}>
          {buckets.map((b) => (
            <div className="quant-bar" key={b.day}>
              <i
                style={{ height: `${Math.round((b.value / max) * 100)}%` }}
                data-empty={b.value === 0}
                data-future={b.future ? 'true' : undefined}
                title={`${formatDate(b.day)} · ${b.value} ${habit.unit}`}
              />
              {range !== 'year' && <span>{b.day.slice(8)}</span>}
              {range === 'year' && <span>{Number(b.day.slice(5, 7))}</span>}
            </div>
          ))}
        </div>
        <dl className="stat-grid">
          <div>
            <dt>Consistency</dt>
            <dd>{consistency(h, day)}%</dd>
          </div>
          <div>
            <dt>Done this week</dt>
            <dd>
              {streak.done}/{streak.scheduled}
            </dd>
          </div>
          <div>
            <dt>Spent</dt>
            <dd>
              {spent.entries > 0 ? money(Math.round(spent.total * 100), data.ledger.currency) : '—'}
              <small className="subtle"> {spent.entries > 0 ? `${spent.entries} entered` : 'none entered'}</small>
            </dd>
          </div>
          <div>
            <dt>{habit.kind === 'count' ? 'Total' : 'Best run'}</dt>
            <dd>
              {habit.kind === 'count'
                ? `${Math.round(totals.total * 10) / 10} ${habit.unit}`.trim()
                : `${rangeStats(habit as HabitX, habit.start, day).done} days`}
            </dd>
          </div>
          {habit.kind === 'count' && (
            <div>
              <dt>Goal days</dt>
              <dd>{totals.goalDays}</dd>
            </div>
          )}
        </dl>
        {isAvoid && (
          <section className="avoid-summary">
            <h4>
              <Sparkles size={15} /> This month
            </h4>
            <p>
              {month.clean} clean day{month.clean === 1 ? '' : 's'} · {month.slips} slip
              {month.slips === 1 ? '' : 's'} between {formatDate(month.from, { month: 'short', day: 'numeric' })} and{' '}
              {formatDate(month.to, { month: 'short', day: 'numeric' })}
            </p>
          </section>
        )}
        {habit.kind === 'count' && (
          <p className="hint small">
            {quantProgress(totals.best, habit.target).laps} full goal
            {quantProgress(totals.best, habit.target).laps === 1 ? '' : 's'} in your best day.
          </p>
        )}
        <p className="hint small">
          <Flame size={13} /> {scheduleText(habit)} · a rest day or a pause never breaks a run, and a day you have not
          reached yet is never counted as a miss.
        </p>
        <div className="form-footer">
          <button className="link" type="button" onClick={close}>
            Close
          </button>
        </div>
      </div>
    </Sheet>
  )
}

// A compact strip for the main page: this week, oldest on the left, today last.
export function WeekStrip({ habits, day }: { habits: HabitX[]; day: string }) {
  const { open } = useApp()
  const dates = lastDays(day, 7)
  const cells = dates.map((d) => {
    const due = habits.filter((h) => !['off', 'pause'].includes(mark(h, d)))
    const done = due.filter((h) => mark(h, d) === 'done').length
    return { day: d, due: due.length, done }
  })
  const max = Math.max(1, ...cells.map((c) => c.due))
  return (
    <section className="card week-strip-card">
      <div className="spread">
        <h3>This week</h3>
        <span className="subtle small">tap a day</span>
      </div>
      <div className="week-strip">
        {cells.map((c) => (
          <button
            key={c.day}
            className={'week-strip-day' + (c.day === day ? ' selected' : '')}
            aria-label={`${formatDate(c.day)}, ${c.done} of ${c.due} done`}
            onClick={() => open({ kind: 'habitLog', habit: habits[0], day: c.day })}
            disabled={!habits.length}
          >
            <span className="week-strip-day-name">{formatDate(c.day, { weekday: 'narrow' })}</span>
            <span className="week-strip-bar">
              <i style={{ height: `${Math.round((c.done / max) * 100)}%` }} data-empty={c.done === 0} />
            </span>
            <span className="week-strip-count">
              {c.done}/{c.due}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

// The checklist panel inside a habit card (Streak's HabitStepsPanel). Each step
// is a pressed-state button so it reads the same to a keyboard, a screen reader
// and a thumb; the entry is written by the shared setStep helper.
export function StepsPanel({ habit, day }: { habit: Habit; day: string }) {
  const { update, toast, sample } = useApp()
  const h = habit as HabitX
  const steps = (h.steps ?? []).filter((s) => s && s.title)
  const checked = new Set(checkedSteps(h, day))
  if (!steps.length) return null
  function toggle(id: string) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => {
      const current = d.growth.habits.find((x) => x.id === h.id)
      return !current ? d : { ...d, growth: putHabit(d.growth, setStep(current as HabitX, day, id, !checked.has(id))) }
    })
  }
  return (
    <ul className="habit-steps" aria-label={`${habit.name} checklist`}>
      {steps.map((s) => (
        <li key={s.id}>
          <button type="button" aria-pressed={checked.has(s.id)} onClick={() => toggle(s.id)}>
            <Check size={15} />
            {s.title}
          </button>
        </li>
      ))}
    </ul>
  )
}
