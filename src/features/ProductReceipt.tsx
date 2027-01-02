import { useMemo, useState } from 'react'
import {
  ArrowRight, CalendarCheck, ChevronDown, ChevronLeft, ChevronRight, CirclePlus,
  Flower2, ListPlus, NotebookPen, ReceiptText, Smartphone, Timer, Wallet,
} from 'lucide-react'
import { useApp } from '../lib/context.tsx'
import { clock, duration, formatDate, labelDay, offset } from '../lib/dates.ts'
import { money } from '../lib/money.ts'
import { goalOn } from '../lib/growth.ts'
import { dailyReceipt, nextAction, receiptSpend, screenHours } from '../lib/productReceipt.ts'
import { validTaskDay } from '../lib/productPlan.ts'
import './productReceipt.css'

function NextStep() {
  const { data, today, now, open, navigate } = useApp()
  const minute = Math.floor(now.getTime() / 60_000)
  const action = useMemo(() => nextAction(data, today, new Date(minute * 60_000)), [data, today, minute])
  function details() {
    if (action.kind === 'timer') return {
      title: data.timer?.endsAt ? 'Return to focus' : 'Review your paused timer',
      reason: 'Focus timer', go: () => navigate('focus'),
    }
    if (action.kind === 'review') return {
      title: 'Review overdue tasks', reason: action.count + ' ready to reschedule', go: () => navigate('plan'),
    }
    if (action.kind === 'task') {
      const t = action.task
      const reason = [action.later ? 'Later today' : t.status === 'doing' ? 'In progress' : 'Next up',
        t.time ? clock(t.time) : t.important ? 'Important' : t.pinned ? 'Pinned' : '',
        !t.durationEstimated && duration(t.duration)].filter(Boolean).join(' · ')
      return { title: t.title, reason, go: () => open({ kind: 'task', task: t }) }
    }
    if (action.kind === 'habit') {
      const h = action.habit
      const goal = goalOn(h, today)
      const value = h.entries[today]?.value
      const progress = h.kind === 'count' && !h.atMost && value != null ? ` · ${value}/${goal.target} ${goal.unit}` : ''
      return { title: h.name, reason: 'Habit check-in' + progress, go: () => open({ kind: 'habitLog', habit: h, day: today }) }
    }
    return { title: 'Plan a small next step', reason: 'Nothing ready right now', go: () => open({ kind: 'task' }) }
  }
  const step = details()
  return (
    <button type="button" className="db-next" onClick={step.go}>
      <span><small>{step.reason}</small><strong>{step.title}</strong></span>
      <ArrowRight size={19} aria-hidden="true" />
    </button>
  )
}

type Hours = ReturnType<typeof screenHours>

function DayDial({ report }: { report: Hours }) {
  return (
    <svg viewBox="0 0 112 112" className="db-dial" aria-hidden="true" focusable="false">
      {report.hours.map((state, hour) => (
        <rect key={hour} x={52.8} y={3} width={6.4} height={state === 'zero' ? 16 : state === 'used' ? 12 : 7}
          rx={3.2} transform={`rotate(${hour * 15 + 7.5} 56 56)`} data-hour={state} />
      ))}
      <circle cx="56" cy="56" r="33" className="db-dial-face" />
      <path d="M56 79C53 71 44 72 42 72C45 80 51 82 56 79ZM56 79C60 70 67 71 70 71C68 79 61 82 56 79Z" className="db-dial-leaf" />
      <text x="56" y="54" textAnchor="middle" className="db-dial-value">{report.observed ? report.zero : '–'}</text>
      <text x="56" y="67" textAnchor="middle" className="db-dial-unit">hours</text>
    </svg>
  )
}

function ScreenProgress({ report, day }: { report: Hours; day: string }) {
  const { data, navigate, status } = useApp()
  const updated = data.usage[day]?.updatedAt
  return (
    <div className="db-screen-progress">
      {report.observed ? <DayDial report={report} /> : <Smartphone size={21} aria-hidden="true" />}
      <div>
        <h3>Screen-free hours</h3>
        <p>{report.observed ? <><strong>{report.zero} of {report.observed}</strong> complete hours had zero recorded minutes.</> : report.reason}</p>
        {report.observed > 0 && updated && (
          <small>{status === 'connected' ? 'Device record' : 'Saved device record'} · {new Date(updated).toLocaleString('en-US', {
            month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
          })}</small>
        )}
        {!report.observed && <button type="button" onClick={() => navigate('screen', { date: day, week: false })}>View screen time</button>}
      </div>
    </div>
  )
}

function Receipt({ day, setDay }: { day: string; setDay: (d: string) => void }) {
  const { data, now, today } = useApp()
  const [showSpend, setShowSpend] = useState(false)
  const report = useMemo(() => dailyReceipt(data, day, now), [data, day, now])
  const spend = showSpend ? receiptSpend(data, day) : null
  const { tasks, habits, hours, screen } = report
  const rows = [
    ['Tasks dated here', tasks.count ? `${tasks.done} of ${tasks.count} done` : 'None scheduled'],
    ['Habits', habits.count ? `${habits.done} of ${habits.count} done` : 'None due'],
    ['Rest days', String(habits.rested)],
    ['Finished focus', report.focus == null ? 'No sessions' : duration(report.focus)],
    ['Screen time', screen ? duration(screen.minutes) + (screen.source === 'manual' ? ' · manual' : screen.partial ? ' · partial' : ' · device') : 'No record'],
    ['Virtual petals', String(report.petals)],
  ]
  function choose(d: string) {
    if (validTaskDay(d) && d <= today) { setDay(d); setShowSpend(false) }
  }
  return (
    <section className="db-receipt" aria-label="Daily receipt">
      <div className="db-receipt-date">
        <button type="button" aria-label="Previous receipt" onClick={() => choose(offset(day, -1))} disabled={day <= '2000-01-01'}>
          <ChevronLeft size={19} />
        </button>
        <label>
          <strong>{labelDay(day, today)}</strong>
          <input type="date" aria-label="Receipt date" value={day} min="2000-01-01" max={today} onChange={e => choose(e.target.value)} />
        </label>
        <button type="button" aria-label="Next receipt" onClick={() => choose(offset(day, 1))} disabled={day >= today}>
          <ChevronRight size={19} />
        </button>
      </div>
      <dl aria-live="polite">
        {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        {showSpend && <div><dt>Expenses</dt><dd>{spend == null ? 'None logged' : money(spend, data.ledger.currency)}</dd></div>}
      </dl>
      <label className="db-choice">
        <input type="checkbox" checked={showSpend} onChange={e => setShowSpend(e.target.checked)} />
        Show Tally expenses for this date
      </label>
      <ScreenProgress report={hours} day={day} />
      {hours.observed > 0 && <>
        <div className="db-hours" role="img" aria-label={`${formatDate(day)}, midnight to midnight. ${hours.hours.map((h, i) => i + ':00 ' + (h === 'zero' ? 'zero minutes' : h === 'used' ? 'used' : 'unknown')).join(', ')}`}>
          {hours.hours.map((state, i) => <i key={i} data-hour={state} />)}
        </div>
        <div className="db-hour-labels" aria-hidden="true"><span>12 am</span><span>6</span><span>Noon</span><span>6</span><span>12 am</span></div>
        <p className="db-fine">Tall green marks show zero recorded minutes. Short gold marks show use. Dots are unknown. Rounded minutes can miss brief use.</p>
      </>}
      <p className="db-fine">Based on local records for this date. A completed habit earns one virtual petal. Petals have no cash value.</p>
    </section>
  )
}

export function ProductToday() {
  const { data, today, now, open, sample } = useApp()
  const [show, setShow] = useState<'quick' | 'receipt' | ''>('')
  const [date, setDate] = useState(today)
  const hours = screenHours(data.usage[today], today, now)
  const add = [
    { name: 'Task', icon: ListPlus, go: () => open({ kind: 'task' }) },
    { name: 'Habit', icon: Flower2, go: () => open({ kind: 'habit' }) },
    { name: 'Day note', icon: NotebookPen, go: () => open({ kind: 'note', day: today }) },
    { name: 'Expense', icon: Wallet, go: () => open({ kind: 'transaction', day: today, entryKind: 'expense' }) },
    { name: 'Focus', icon: Timer, go: () => open({ kind: 'focus' }) },
    { name: 'Check-in', icon: CalendarCheck, go: () => open({ kind: 'checkin' }) },
  ]
  return (
    <div className="db-today-tools">
      {!sample && <NextStep />}
      <div className="db-today-menu">
        <button type="button" aria-expanded={show === 'quick'} onClick={() => setShow(show === 'quick' ? '' : 'quick')}>
          <CirclePlus size={18} aria-hidden="true" /> Quick add
        </button>
        <button type="button" aria-expanded={show === 'receipt'} onClick={() => {
          setShow(show === 'receipt' ? '' : 'receipt')
          setDate(today)
        }}>
          <ReceiptText size={18} aria-hidden="true" /> Daily receipt <ChevronDown size={14} aria-hidden="true" />
        </button>
      </div>
      {show === 'quick' && <div className="db-add-grid">
        {add.map(({ name, icon: Icon, go }) => <button key={name} type="button" onClick={() => { setShow(''); go() }}>
          <Icon size={17} aria-hidden="true" /> {name}
        </button>)}
      </div>}
      {show === 'receipt'
        ? sample ? <p className="db-fine">Switch to your journal to review a personal day.</p> : <Receipt day={date} setDay={setDate} />
        : !sample && hours.observed > 0 && <ScreenProgress report={hours} day={today} />}
    </div>
  )
}
