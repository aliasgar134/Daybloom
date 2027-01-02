import { useMemo, useRef, useState } from 'react'
import { CalendarDays, Check, Flame, Sparkles } from 'lucide-react'
import { Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { mark, putHabit, runs, scheduleText, type Habit } from '../lib/growth.ts'
import { offset } from '../lib/dates.ts'
import { canGoBack, canGoForward, swipeStep, windowDays } from '../lib/weekWindow.ts'
import {
  checkedSteps,
  costIn,
  consistency,
  hasSteps,
  oldestBack,
  quantBuckets,
  quantTotals,
  rangeStats,
  setStep,
  yearHeat,
  type QuantRange,
  type HabitX,
} from '../lib/streak.ts'
import { HabitHistory } from './ProductHabits.tsx'
import { avoidBreakdown } from '../lib/productHabits.ts'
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
  const [roving, setRoving] = useState(today)
  const weeks = useMemo(() => yearHeat(habit.archived ? { ...habit, archived: false } : habit, today, span), [habit, today, span])
  const first = weeks[0][0].day
  const focus = roving < first || roving > today ? today : roving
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
      <div className="year-heat-wrap">
        <div className="heat-months" aria-hidden="true">
          {weeks.map((column, i) => {
            const firstOfMonth = column.find((c) => c.day.endsWith('-01'))
            return (
              <span key={i} className="heat-month">
                {firstOfMonth ? formatDate(firstOfMonth.day, { month: 'short' }) : ''}
              </span>
            )
          })}
        </div>
      <div className="year-heat" role="group" aria-label={`${habit.name} heatmap, ${total} completed days`}>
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
                aria-disabled={habit.archived || cell.status === 'off' || cell.status === 'pause' || undefined}
                tabIndex={cell.day === focus ? 0 : -1}
                data-date={cell.day}
                onFocus={() => setRoving(cell.day)}
                onKeyDown={event => {
                  const moves: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }
                  const delta = moves[event.key]
                  if (!delta && event.key !== 'Home' && event.key !== 'End') return
                  event.preventDefault()
                  const next = event.key === 'Home' ? first : event.key === 'End' ? today : offset(cell.day, delta)
                  const target = next < first ? first : next > today ? today : next
                  event.currentTarget.closest('.year-heat')?.querySelector<HTMLButtonElement>(`[data-date="${target}"]`)?.focus()
                }}
                onClick={() => {
                  if (!habit.archived && cell.status !== 'off' && cell.status !== 'pause') open({ kind: 'habitLog', habit, day: cell.day })
                }}
              />
            ))}
          </div>
        ))}
      </div>
      </div>
      <button className="db-disclosure" type="button" onClick={() => open({ kind: 'habitStats', habit })}>
        <CalendarDays size={17} aria-hidden="true" /> Review history
      </button>
      <p className="hint small">Use the arrow keys to move by day or week. Select a scheduled day to review it.</p>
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
  const month = avoidBreakdown(habit, day.slice(0, 7) + '-01', day)
  const isAvoid = habit.kind === 'avoid'
  // The period the chart shows, clipped to today: money only counts what was typed in.
  const periodStart = buckets[0]?.day ?? day
  const periodEnd = range === 'year' ? `${periodStart.slice(0, 4)}-12-31` : range === 'month' ? monthEnd(periodStart) : offset(periodStart, 6)
  const spent = costIn(h, periodStart, periodEnd > day ? day : periodEnd)
  return (
    <Sheet title={`${habit.name} · progress`} className="habit-stats-sheet">
      <div className="form">
        <div className="segmented" role="group" aria-label="Chart period">
          {(['week', 'month', 'year'] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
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
        <div className="quant-chart" data-range={range} role="group" aria-label={`${habit.name} by ${range}`}>
          {buckets.map((b, i) => (
            <div
              className="quant-bar"
              key={b.day}
              role="img"
              aria-label={`${formatDate(b.day)}: ${b.future ? 'not yet' : b.value + ' ' + habit.unit}`}
            >
              <i
                aria-hidden="true"
                style={{ height: `${Math.round((b.value / max) * 100)}%` }}
                data-empty={b.value === 0}
                data-future={b.future ? 'true' : undefined}
                title={`${formatDate(b.day)} · ${b.value} ${habit.unit}`}
              />
              {/* Week: weekday letter over the date. Month: the date. Year: the month name. */}
              {range === 'week' && (
                <span aria-hidden="true">
                  {formatDate(b.day, { weekday: 'narrow' })}
                  <br />
                  {b.day.slice(8)}
                </span>
              )}
              {range === 'month' && <span aria-hidden="true">{i % 7 === 0 ? String(i + 1) : ''}</span>}
              {range === 'year' && <span aria-hidden="true">{formatDate(b.day, { month: 'narrow' })}</span>}
            </div>
          ))}
        </div>
        <dl className="stat-grid">
          <div>
            <dt>Consistency</dt>
            <dd>{consistency(h, day)}%</dd>
          </div>
          <div>
            <dt>Last 7 days</dt>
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
                : `${runs(habit, day).best} days`}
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
              {month.kept} kept · {month.slips} {month.slips === 1 ? 'slip' : 'slips'} · {month.open} unmarked
            </p>
          </section>
        )}
        <HabitHistory habit={habit} today={day} />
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
// The week strip (Streak's TodayWeekStrip): seven days with a progress ring
// each, today marked, future days not tappable. Tapping a day picks it on the
// Habits page. Week changes by the Earlier and Later buttons, or a horizontal
// swipe; both stop at the earliest habit start and a year back.
export function WeekStrip({ habits, day, onPick }: { habits: HabitX[]; day: string; onPick: (day: string) => void }) {
  const { today } = useApp()
  // Keep a selected date in its seven-day window when drilling into older weeks.
  // UTC day numbers compare calendar dates without a daylight-saving hour.
  const selectedWeek = Math.max(0, Math.floor((Date.parse(today) - Date.parse(day)) / 604800000))
  const [window, setWindow] = useState({ day, today, back: selectedWeek })
  const back = window.day === day && window.today === today ? window.back : selectedWeek
  const [dir, setDir] = useState<1 | -1>(1)
  const earliest = habits.length ? habits.map((h) => h.start).sort()[0] : undefined
  const days = windowDays(today, back)
  const older = canGoBack(today, back, earliest) && days[0] > '2000-01-01'
  const cells = days.map((d) => {
    const due = habits.filter((h) => !['off', 'pause', 'rest'].includes(mark(h, d)))
    const done = due.filter((h) => mark(h, d) === 'done').length
    return { day: d, due: due.length, done, future: d > today }
  })
  const first = days[0]
  const last = days[days.length - 1]
  const drag = useRef<{ x: number; y: number } | null>(null)

  function move(step: 'older' | 'newer') {
    if (step === 'older' && older) {
      setDir(1)
      setWindow({ day, today, back: back + 1 })
    } else if (step === 'newer' && canGoForward(back)) {
      setDir(-1)
      setWindow({ day, today, back: back - 1 })
    }
  }

  return (
    <section className="card week-strip-card" aria-label="Seven days of habits">
      <div className="spread">
        <h3 aria-live="polite">{back === 0 ? 'Last 7 days' : `${formatDate(first, { month: 'short', day: 'numeric' })} – ${formatDate(last, { month: 'short', day: 'numeric' })}`}</h3>
        <div className="week-nav">
          <button type="button" className="week-nav-btn" aria-label="Earlier week" disabled={!older} onClick={() => move('older')}>
            ‹
          </button>
          <button type="button" className="week-nav-btn" aria-label="Later week" disabled={!canGoForward(back)} onClick={() => move('newer')}>
            ›
          </button>
        </div>
      </div>
      <div
        className="week-strip"
        key={back}
        data-dir={dir}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={(e) => {
          const start = drag.current
          drag.current = null
          if (!start) return
          const step = swipeStep(e.clientX - start.x, e.clientY - start.y)
          if (step) move(step)
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
      >
        {cells.map((c) => {
          const ratio = c.due ? c.done / c.due : 0
          const complete = c.due > 0 && c.done >= c.due
          const label = `${formatDate(c.day)}, ${c.done} of ${c.due} done`
          return (
            <button
              key={c.day}
              type="button"
              className={'week-strip-day' + (c.day === day ? ' selected' : '') + (c.day === today ? ' today' : '') + (complete ? ' complete' : '')}
              aria-label={label}
              aria-pressed={c.day === day}
              disabled={c.future || c.day < '2000-01-01' || !habits.length}
              onClick={() => {
                setWindow({ day: c.day, today, back })
                onPick(c.day)
              }}
            >
              <span className="week-strip-day-name" aria-hidden="true">
                {formatDate(c.day, { weekday: 'narrow' })}
              </span>
              <span className="week-ring" style={{ ['--p' as string]: Math.round(ratio * 360) + 'deg' }} aria-hidden="true">
                <span>{Number(c.day.slice(8))}</span>
              </span>
              <span className="week-strip-count" aria-hidden="true">
                {c.done}/{c.due}
              </span>
            </button>
          )
        })}
      </div>
      <p className="hint small">Tap a day to open it. Swipe sideways, or use the arrows, for another week.</p>
    </section>
  )
}

// The checklist panel inside a habit card (Streak's HabitStepsPanel). Each step
// is a pressed-state button so it reads the same to a keyboard, a screen reader
// and a thumb; the entry is written by the shared setStep helper.
export function StepsPanel({ habit, day }: { habit: Habit; day: string }) {
  const { update, toast, sample, now, today } = useApp()
  const h = habit as HabitX
  const steps = (h.steps ?? []).filter((s) => s && s.title)
  const checked = new Set(checkedSteps(h, day))
  if (!steps.length) return null
  function toggle(id: string) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => {
      const current = d.growth.habits.find((x) => x.id === h.id)
      return !current ? d : { ...d, growth: putHabit(d.growth, setStep(current, day, id, !checked.has(id), day === today ? now : null)) }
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
