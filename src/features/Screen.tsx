import { useState, type FormEvent } from 'react'
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  ChevronRight,
  Clock3,
  Hand,
  Info,
  PenLine,
  Plus,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Smartphone,
  Target,
  Trash2,
} from 'lucide-react'
import { useApp } from '../lib/context.tsx'
import { duration, formatDate, labelDay, offset } from '../lib/dates.ts'
import { addUsage, type AppLabel, type UsageApp } from '../lib/model.ts'
import { busiest, phoneStats } from '../lib/stats.ts'
import { appLabelOptions, labelKey, labelOf, labelTotals } from '../lib/appLabels.ts'
import { FocusScoreCard, HourStrip } from './FocusGuard.tsx'
import { device } from '../lib/device.ts'
import { AppIcon } from '../components/AppIcon.tsx'
import { LimitsCard } from './Limits.tsx'
import { ScreenActivity } from './ScreenActivity.tsx'
import { sameApp } from '../lib/limits.ts'
import { Chart } from '../components/Chart.tsx'
import {
  Button,
  CardTitle,
  DateSwitch,
  DeleteControl,
  DropSelect,
  Empty,
  IconButton,
  LinkButton,
  Progress,
  Segments,
  Sheet,
  SymbolTile,
  TotalTime,
} from '../components/common.tsx'

const periodOptions = [
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['week', 'Last 7 days'],
] as const
export function ScreenCard({
  detail = false,
  date,
  weekly = false,
  onDate,
}: {
  detail?: boolean
  date?: string
  weekly?: boolean
  onDate?: (d: string) => void
}) {
  const { data, today, navigate, open, status, sample, syncing } = useApp()
  const [period, setPeriod] = useState<'today' | 'yesterday' | 'week'>('today')
  const week = detail ? weekly : period === 'week'
  const stamp = date ?? (period === 'yesterday' ? offset(today, -1) : today)
  const { minutes, usage, apps, change, count, points, days } = phoneStats(data, stamp, week)
  const connected = !sample && status === 'connected'
  const goal = data.goals.screen
  const top = apps.slice(0, 3)
  return (
    <section className={`card screen-card ${detail ? 'detail' : ''}`}>
      <CardTitle
        title={detail ? (week ? 'Daily average' : labelDay(stamp, today)) : 'Screen time'}
        tone="green"
        icon={Smartphone}
        aside={
          detail ? (
            <span className="hint with-icon">
              <Target size={16} /> Goal {duration(goal)}
            </span>
          ) : (
            <DropSelect
              options={periodOptions}
              label="Screen time period"
              value={period}
              change={setPeriod}
            />
          )
        }
      />
      {count > 0 ? (
        <>
          <div className="usage-summary">
            <TotalTime minutes={minutes} />
            {days.some((day)=>data.usage[day]?.partial) && <span className="hint">Partial activity</span>}
            {change !== undefined && !days.some((day)=>data.usage[day]?.partial) ? (
              <div className="trend-line">
                <span className={`change ${change > 0 ? 'up' : ''}`}>
                  {change > 0 ? <ArrowUpRight size={15} /> : change < 0 ? <ArrowDownRight size={15} /> : null}
                  {Math.abs(change)}%
                </span>
                <span className="hint">
                  vs {week ? 'prior week' : stamp === today ? 'yesterday' : 'day before'}
                </span>
              </div>
            ) : (
              <span className="hint">{week ? 'daily average' : 'of ' + duration(goal) + ' goal'}</span>
            )}
            {week && !detail && <span className="average-hint hint">per day</span>}
          </div>
          {points.length ? (
            <Chart
              key={stamp + String(week)}
              points={points}
              week={week}
              onDate={week ? (onDate ?? ((date) => navigate('screen', { date, week: false }))) : undefined}
            />
          ) : (
            <div className="manual-chart">
              <div className="spread">
                <strong>
                  {minutes <= goal ? duration(goal - minutes) + ' left' : duration(minutes - goal) + ' over'}
                </strong>
                <span>{duration(goal)} goal</span>
              </div>
              <Progress total={goal} value={minutes} />
              <span className="hint">Hourly activity is available with Android Usage Access.</span>
            </div>
          )}
          {detail ? (
            <p className="hint chart-caption">
              {week
                ? `Based on ${count} logged ${count === 1 ? 'day' : 'days'}. Select a bar to see that day.`
                : usage.source === 'device'
                  ? 'Estimated from Android activity events.'
                  : usage.source === 'sample'
                    ? 'Sample activity. Start your journal to track your own day.'
                    : 'Logged by hand.'}
            </p>
          ) : (
            <button className="top-apps" onClick={() => navigate('screen', { date: stamp, week })}>
              <span className="sr-only">View screen time details </span>
              {top.length ? (
                top.map((app) => (
                  <span className="top-app" key={app.pkg || app.name}>
                    <AppIcon app={app} size={25} />
                    <span className="app-title">{app.name}</span>
                    <span className="app-time">{duration(app.minutes)}</span>
                  </span>
                ))
              ) : (
                <span className="link-button">View details</span>
              )}
              <ChevronRight size={18} />
            </button>
          )}
        </>
      ) : (
        <Empty
          icon={BarChart3}
          title={connected && syncing ? 'Reading activity…' : 'No screen time recorded'}
          body={
            connected
              ? 'Open an app, then come back to see your activity.'
              : 'Add the screen time shown in Digital Wellbeing.'
          }
        >
          <div className="actions">
            {!sample && device && !connected && (
              <Button onClick={() => open({ kind: 'access' })}>Connect Android</Button>
            )}
            {!connected && (
              <Button tone="soft" onClick={() => open({ kind: 'usage', date: stamp })}>
                <Plus size={17} /> Log usage
              </Button>
            )}
            {connected && <LinkButton onClick={() => navigate('screen')}>View details</LinkButton>}
          </div>
        </Empty>
      )}
    </section>
  )
}
export function ScreenPage() {
  const { data, today, update, status, sample, open, sync, syncing, screenStart } = useApp()
  const [selected, setSelected] = useState(screenStart?.date === today ? '' : screenStart?.date || '')
  const stamp = selected || today
  const [range, rangeSet] = useState<'day' | 'week'>(screenStart?.week ? 'week' : 'day')
  const week = range === 'week'
  const { usage, minutes, total, apps, count, days, pickups } = phoneStats(data, stamp, week)
  const partial = days.some((day) => data.usage[day]?.partial)
  const peak = partial ? undefined : busiest(usage?.hourly)
  const totals = labelTotals(week?undefined:usage, data.appLabels)
  const labelled = totals.productive + totals.neutral + totals.distracted > 0
  const daily = data.goals.screen
  const connected = status === 'connected' && !sample
  const left = Math.abs(daily - minutes)
  const link = sample
    ? 'Sample data'
    : status === 'web'
      ? 'Manual tracking'
      : connected
        ? 'Android connected'
        : 'Connect Android'
  function pick(d: string) {
    setSelected(d)
    rangeSet('day')
  }
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Screen time</h1>
          <button className="text-label" onClick={() => open({ kind: 'access' })}>
            <span className={connected ? 'online-dot' : 'neutral-dot'} />
            {link} <Info size={14} />
          </button>
        </div>
        <div className="actions">
          <IconButton
            label="Edit screen time goal"
            className="outlined"
            onClick={() => open({ kind: 'settings', section: 'goals' })}
          >
            <Settings2 size={20} />
          </IconButton>
          {connected ? (
            <Button
              onClick={() => {
                sync()
              }}
              disabled={syncing}
            >
              <RefreshCw size={17} /> {syncing ? 'Syncing…' : 'Refresh'}
            </Button>
          ) : (
            <Button onClick={() => open({ kind: 'usage', date: stamp })}>
              {usage ? <PenLine size={16} /> : <Plus size={18} />}
              {usage ? 'Edit usage' : 'Log usage'}
            </Button>
          )}
        </div>
      </header>
      <div className="toolbar spread">
        {week ? (
          <span className="week-dates">
            {formatDate(days[0], { month: 'short', day: 'numeric' })} –{' '}
            {formatDate(stamp, { month: 'short', day: 'numeric' })}
          </span>
        ) : (
          <DateSwitch value={stamp} onChange={setSelected} />
        )}
        <Segments
          values={[
            ['day', 'Day'],
            ['week', '7 days'],
          ]}
          value={range}
          onChange={rangeSet}
          label="Chart range"
        />
      </div>
      <div className="page-grid">
        <div className="stack">
          <ScreenCard detail date={stamp} weekly={week} onDate={pick} />
          {!week && <ScreenActivity key={stamp} day={stamp}/>}
          <section className="card info-card">
            <CardTitle
              icon={Target}
              title="Daily goal"
              tone="orange"
              aside={
                <LinkButton arrow={false} onClick={() => open({ kind: 'settings', section: 'goals' })}>
                  Edit goal
                </LinkButton>
              }
            />
            <div className="spread">
              <strong>
                {count
                  ? duration(left) + (minutes <= daily ? ' left' : ' over') + (week ? ' per day' : '')
                  : 'No log yet'}
              </strong>
              <span className="hint">{duration(daily)} goal</span>
            </div>
            <Progress value={minutes} total={daily} tone={minutes > daily ? 'orange' : 'green'} />
            <div className="info-tiles">
              <div>
                <Hand />
                <span>{week ? 'Avg. unlocks' : 'Unlocks'}</span>
                <strong>{partial ? '—' : pickups ?? '—'}</strong>
              </div>
              <div>
                <Clock3 />
                <span>{week ? 'Weekly total' : 'Busiest hour'}</span>
                <strong>{week && count ? duration(total) : peak?.label || '—'}</strong>
              </div>
            </div>
          </section>
        </div>
        <div className="stack">
          <section className="card breakdown">
            <CardTitle
              title="App usage"
              icon={BarChart3}
              tone="purple"
              aside={<span className="hint">{week ? '7-day total' : labelDay(stamp, today, false)}</span>}
            />
            {partial && (
              <p className="hint">
                Some activity is missing or capped. Totals may be low. Partial records do not trigger hourly or opens reminders.
              </p>
            )}
            {labelled && (
              <p className="hint" aria-live="polite">
                Labelled minutes: productive {totals.productive}, neutral {totals.neutral}, distracted{' '}
                {totals.distracted}, unlabelled {totals.unlabelled}. Apps can overlap, so these can add up to more
                than screen time.
              </p>
            )}
            {apps.length ? (
              <div className="app-breakdown">
                {apps.map((a) => (
                  <div className="app-line" key={labelKey(a)}>
                    <AppIcon app={a} size={34} />
                    <div>
                      <div className="spread">
                        <strong>{a.name}</strong>
                        <span>{duration(a.minutes)}</span>
                      </div>
                      <Progress value={a.minutes} total={total} />
                      {!week && <HourStrip hourly={a.hourly} name={a.name} partial={partial} />}
                        <div className="app-meta">
                          {!week && <span>
                            {a.opens === undefined || usage?.partial
                              ? 'Opens unknown'
                              : `${a.opens} ${a.opens === 1 ? 'open' : 'opens'} (estimated)`}
                          </span>}
                          <label>
                            <span className="sr-only">Label for {a.name}</span>
                            <select
                              value={labelOf(data.appLabels, a) ?? ''}
                              onChange={(e) =>
                                update((d) => {
                                  const next = { ...(d.appLabels ?? {}) }
                                  const key = labelKey(a)
                                  if (e.target.value) next[key] = e.target.value as AppLabel
                                  else delete next[key]
                                  return { ...d, appLabels: next }
                                })
                              }
                            >
                              {appLabelOptions.map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.text}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                    </div>
                      <IconButton
                        label={'Daily limit for ' + a.name}
                        className="app-quick-limit"
                        onClick={() =>
                          open({ kind: 'limit', app: a, limit: data.limits.find((l) => sameApp(l, a)) })
                        }
                      >
                        <Clock3 size={16} />
                      </IconButton>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                icon={Smartphone}
                title="No app breakdown"
                body="App times appear after you log them or connect Android."
              />
            )}
          </section>
          <FocusScoreCard />
          <LimitsCard />
          <button className="card note-card" onClick={() => open({ kind: 'access' })}>
            <SymbolTile icon={ShieldCheck} tone="green" />
            <span>
              <strong>{connected ? 'Usage Access is on' : 'About phone tracking'}</strong>
              <small>
                {connected
                  ? 'View connection and privacy details.'
                  : 'See how to track your Android activity.'}
              </small>
            </span>
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}
export function UsageSheet({ date }: { date?: string }) {
  const { data, today, update, close, toast } = useApp()
  const [day, setDay] = useState(date || today)
  const u = data.usage[day]
  const [hours, setHours] = useState(u ? String(Math.floor(u.minutes / 60)) : '')
  const [mins, setMins] = useState(u ? String(u.minutes % 60) : '')
  const [pickups, setPickups] = useState(String(u?.pickups ?? ''))
  const [apps, setApps] = useState<UsageApp[]>(u?.apps || [])
  const [error, setError] = useState('')
  function change(d: string) {
    if (!d || d > today) return
    const newU = data.usage[d]
    setDay(d)
    setHours(newU ? String(Math.floor(newU.minutes / 60)) : '')
    setMins(newU ? String(newU.minutes % 60) : '')
    setPickups(String(newU?.pickups ?? ''))
    setApps(newU?.apps || [])
    setError('')
  }
  function save(e: FormEvent) {
    e.preventDefault()
    const total = Number(hours) * 60 + Number(mins)
    if (!hours && !mins) return setError('Enter your screen time, even if it’s zero.')
    if (total > 1440) return setError('Screen time can’t exceed 24 hours.')
    if (apps.some((a) => !a.name.trim() || !a.minutes))
      return setError('Add the name and minutes for each app.')
    if (new Set(apps.map((a) => a.name.trim().toLowerCase())).size !== apps.length)
      return setError('Use a single row for each app.')
    if (apps.reduce((sum, a) => sum + a.minutes, 0) > total)
      return setError('Your apps add up to more than your screen time.')
    update((d) =>
      addUsage(d, day, {
        source: 'manual',
        minutes: total,
        pickups: pickups ? Number(pickups) : undefined,
        apps: apps.map((a) => ({ ...a, name: a.name.trim() })),
        updatedAt: Date.now(),
      }),
    )
    close()
    toast('Screen time saved', () => update((d) => ({ ...d, usage: { ...d.usage, [day]: u } })))
  }
  return (
    <Sheet title={u ? 'Edit screen time' : 'Log screen time'}>
      <form onSubmit={save} className="form">
        <p className="subtle">
          On your phone, open Settings → Digital Wellbeing. Enter the totals for this day.
        </p>
        <label>
          Date
          <input
            type="date"
            value={day}
            required
            min="2000-01-01"
            max={today}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        <div className="columns three">
          <label>
            Hours
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={24}
              placeholder="0"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </label>
          <label>
            Minutes
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={59}
              placeholder="0"
              value={mins}
              onChange={(e) => setMins(e.target.value)}
            />
          </label>
          <label>
            Unlocks
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={9999}
              placeholder="Optional"
              value={pickups}
              onChange={(e) => setPickups(e.target.value)}
            />
          </label>
        </div>
        <div className="spread">
          <strong>
            Apps <small className="hint">(optional)</small>
          </strong>
          <Button tone="soft" className="small" onClick={() => setApps([...apps, { name: '', minutes: 0 }])}>
            <Plus size={16} />
            Add app
          </Button>
        </div>
        {apps.map((a, i) => (
          <div key={i} className="app-inputs">
            <input
              list="app-list"
              maxLength={50}
              aria-label={`App ${i + 1}`}
              placeholder="App name"
              required
              value={a.name}
              onChange={(e) =>
                setApps(apps.map((v, k) => (k === i ? { ...v, name: e.target.value, pkg: undefined } : v)))
              }
            />
            <input
              aria-label={`Minutes for app ${i + 1}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={1440}
              required
              placeholder="Min"
              value={a.minutes || ''}
              onChange={(e) =>
                setApps(apps.map((v, k) => (k === i ? { ...v, minutes: Number(e.target.value) } : v)))
              }
            />
            <IconButton label={`Remove app ${i + 1}`} onClick={() => setApps(apps.filter((_, j) => j !== i))}>
              <Trash2 size={17} />
            </IconButton>
          </div>
        ))}
        <datalist id="app-list">
          {['WhatsApp', 'Instagram', 'YouTube', 'Spotify', 'Gmail', 'Chrome', 'Maps'].map((a) => (
            <option key={a}>{a}</option>
          ))}
        </datalist>
        {u?.hourly && <p className="hint">A manual entry replaces this day’s hourly breakdown.</p>}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="form-footer">
          {u && (
            <DeleteControl
              onDelete={() => {
                update((d) => {
                  const usage = { ...d.usage }
                  delete usage[day]
                  return { ...d, usage }
                })
                close()
                toast('Log deleted', () => update((d) => addUsage(d, day, u)))
              }}
            />
          )}
          <Button type="submit">Save usage</Button>
        </div>
      </form>
    </Sheet>
  )
}
