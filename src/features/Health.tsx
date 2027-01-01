import { useState, type FormEvent } from 'react'
import {
  BatteryMedium,
  Check,
  Droplets,
  Footprints,
  HeartPulse,
  Moon,
  Plus,
  Settings2,
  Smile,
  ChartNoAxesColumn,
  GlassWater,
  Minus,
  Pencil,
} from 'lucide-react'
import {
  Button,
  CardTitle,
  DateSwitch,
  DeleteControl,
  Empty,
  Face,
  IconButton,
  LinkButton,
  Progress,
  Sheet,
} from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { adjustHealth, moods, energyLabels, type Health } from '../lib/model.ts'
import { duration, formatDate, lastDays, prettyCount, waterAmount } from '../lib/dates.ts'
import { Chart } from '../components/Chart.tsx'
import { averageHealth, sleepByScreenTime } from '../lib/stats.ts'
import { HealthImport } from './HealthImport.tsx'
import { healthSupported } from '../lib/device.ts'
import { offset } from '../lib/dates.ts'
import { LockKeyhole, Utensils } from 'lucide-react'
import { diary, labelNut } from '../lib/food.ts'

const metrics = [
  { key: 'sleep', label: 'Sleep', icon: Moon, tone: 'purple', format: duration },
  { key: 'steps', label: 'Steps', icon: Footprints, tone: 'orange', format: prettyCount },
  { key: 'water', label: 'Water', icon: Droplets, tone: 'blue', format: waterAmount },
  { key: 'mood', label: 'Mood', icon: Smile, tone: 'yellow', format: (v: number) => moods[v - 1] },
] as const
const allMetrics = [
  ...metrics,
  {
    key: 'energy',
    label: 'Energy',
    icon: BatteryMedium,
    tone: 'green',
    format: (v: number) => energyLabels[v - 1],
  },
] as const
export function HealthCard({ date, detail = false }: { date?: string; detail?: boolean }) {
  const { data, today, navigate, open, update, toast } = useApp()
  const day = date || today
  const health = data.health[day] || {}
  function drink() {
    const current = health.water || 0
    if (current + 250 > 30000) return
    update((d) => adjustHealth(d, day, { water: current + 250 }))
    toast('Added 250 ml of water', () => update((d) => adjustHealth(d, day, { water: health.water })))
  }
  return (
    <section className={'card health-card ' + (detail ? 'detail' : '')}>
      <CardTitle
        icon={HeartPulse}
        title={detail ? 'Daily check-in' : 'Health snapshot'}
        tone="coral"
        aside={
          detail ? (
            <LinkButton arrow={false} onClick={() => open({ kind: 'checkin', date: day })}>
              <Pencil size={15} />
              Edit
            </LinkButton>
          ) : (
            <LinkButton onClick={() => navigate('health')}>View health</LinkButton>
          )
        }
      />
      <div className="health-metrics">
        {metrics.map(({ key, label, icon: Icon, tone, format }) => {
          const value = health[key]
          const goal = key !== 'mood' ? data.goals[key] : undefined
          return (
            <button
              className={`health-stat ${tone}`}
              key={key}
              onClick={() => open({ kind: 'checkin', date: day, field: key })}
            >
              <div className="metric-label">
                {key === 'mood' ? (
                  <span aria-hidden="true">
                    <Face value={value ?? 4} size={19} />
                  </span>
                ) : (
                  <Icon
                    size={18}
                    fill={key === 'sleep' ? 'currentColor' : 'none'}
                    className={'health-icon ' + key}
                  />
                )}
                {label}
              </div>
              <strong>{value != null ? format(value) : '—'}</strong>
              {goal ? (
                <>
                  <Progress total={goal} value={value ?? 0} tone={tone} />
                  {detail && <small>Goal {format(goal)}</small>}
                </>
              ) : (
                <div className="mood-dots">
                  {moods.map((m, i) => (
                    <span className={value != null && i < value ? 'on' : ''} key={m} />
                  ))}
                </div>
              )}
            </button>
          )
        })}
      </div>
      {detail && (
        <div className="extra-health">
          <div>
            <BatteryMedium size={20} />
            <span>Energy</span>
            <strong>{health.energy ? energyLabels[health.energy - 1] : 'Not logged'}</strong>
          </div>
          <Button tone="soft" className="small" disabled={(health.water || 0) > 29750} onClick={drink}>
            <GlassWater size={16} /> +250 ml
          </Button>
        </div>
      )}
    </section>
  )
}
export function HealthPage() {
  const { data, today, open, navigate } = useApp()
  const [selected, set] = useState('')
  const stamp = selected || today
  const [which, select] = useState<keyof Health>('sleep')
  const metric = allMetrics.find((m) => m.key === which)!
  const days = lastDays(stamp, 7)
  const values = days.map((day) => ({
    day,
    label: formatDate(day, { weekday: 'short' }),
    value: data.health[day]?.[which],
  }))
  const avg = averageHealth(data, stamp, which)
  const count = values.filter((p) => p.value != null).length
  const format = (v: number) =>
    which === 'steps'
      ? v >= 1000
        ? parseFloat((v / 1000).toFixed(1)) + 'k'
        : String(v)
      : which === 'mood' || which === 'energy'
        ? String(v)
        : metric.format(v)
  const sessions = data.sessions.filter((s) => s.day === stamp)
  const pattern = sleepByScreenTime(data, stamp)
  const food = diary(data.diet, stamp)
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Health</h1>
          <p>Your daily health journal.</p>
        </div>
        <div className="actions">
          <IconButton
            label="Edit health goals"
            className="outlined"
            onClick={() => open({ kind: 'settings', section: 'goals' })}
          >
            <Settings2 size={20} />
          </IconButton>
          <Button onClick={() => open({ kind: 'checkin', date: stamp })}>
            <Plus size={17} />
            Check in
          </Button>
        </div>
      </header>
      <div className="toolbar spread">
        <DateSwitch value={stamp} onChange={set} />
        {stamp !== today && (
          <LinkButton arrow={false} onClick={() => set('')}>
            Back to today
          </LinkButton>
        )}
      </div>
      <div className="page-grid">
        <div className="stack">
          <HealthCard detail date={stamp} />
          <section className="card info-card">
            <CardTitle
              title="Food diary"
              icon={Utensils}
              tone="orange"
              aside={
                <LinkButton arrow={false} onClick={() => open({ kind: 'food', day: stamp })}>
                  <Plus size={15} />
                  Add food
                </LinkButton>
              }
            />
            <p className="subtle">
              {food.items.length
                ? labelNut(food.totals, 'kcal') + ' · ' + food.items.length + ' foods logged'
                : 'No meals recorded for this day.'}
            </p>
            <div className="row-actions-inline">
              <LinkButton onClick={() => navigate('food')}>Open diary</LinkButton>
              <LinkButton arrow={false} onClick={() => open({ kind: 'profileFood' })}>
                Daily needs
              </LinkButton>
            </div>
          </section>
          <button className="card note-card" onClick={() => open({ kind: 'private' })}>
            <LockKeyhole size={21} />
            <span>
              <strong>Private check-in</strong>
              <small>Sensitive habits, urges and wellbeing</small>
            </span>
          </button>
          <section className="card info-card">
            <CardTitle
              icon={Check}
              title="Focus sessions"
              tone="green"
              aside={
                <LinkButton arrow={false} onClick={() => open({ kind: 'focus' })}>
                  Focus timer
                </LinkButton>
              }
            />
            {sessions.length ? (
              <div className="focus-list">
                {sessions.map((s) => (
                  <div key={s.finished}>
                    <div>
                      <strong>{s.task || 'Open focus'}</strong>
                      <span className="hint">
                        Ended at{' '}
                        {new Date(s.finished).toLocaleTimeString('en-US', {
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <strong>{duration(s.minutes)}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="subtle">Completed focus sessions will appear here.</p>
            )}
          </section>
        </div>
        <section className="card trends-card">
          <CardTitle title="Weekly trends" icon={ChartNoAxesColumn} tone="purple" />
          <div className="chips">
            {allMetrics.map((m) => (
              <button key={m.key} onClick={() => select(m.key)} type="button" aria-pressed={which === m.key}>
                {m.label}
              </button>
            ))}
          </div>
          {avg !== undefined ? (
            <>
              <div className="trend-value">
                <strong>
                  {which === 'mood' || which === 'energy'
                    ? Number(avg.toFixed(1)) + ' / 5'
                    : metric.format(Math.round(avg))}
                </strong>
                <span className="hint">
                  Average over {count} {count === 1 ? 'day' : 'days'}
                </span>
              </div>
              <Chart
                key={which + stamp}
                points={values}
                tint={metric.tone}
                week
                format={format}
                onDate={set}
                description={metric.label + ' in the past week'}
              />
              <p className="hint">
                {which === 'mood'
                  ? 'Mood runs from 1 (rough) to 5 (great). '
                  : which === 'energy'
                    ? 'Energy runs from 1 (very low) to 5 (very high). '
                    : ''}
                Select a day to view its check-in.
              </p>
            </>
          ) : (
            <Empty icon={metric.icon} title={'No ' + metric.label.toLowerCase() + ' logged this week'}>
              <Button tone="soft" onClick={() => open({ kind: 'checkin', date: stamp, field: which })}>
                Add a check-in
              </Button>
            </Empty>
          )}
        </section>
      </div>
      {pattern && (
        <section className="card sleep-link">
          <div>
            <CardTitle icon={Moon} tone="purple" title="Screen time & sleep" />
            <p className="subtle">
              Average sleep after lighter and heavier phone use. Based on {pattern.count} nights in the last
              two weeks. Other factors can affect sleep.
            </p>
          </div>
          <div className="paired-averages">
            {[pattern.shorter, pattern.longer].map((group, i) => (
              <div key={i}>
                <span>
                  {i ? 'Over ' : 'Up to '}
                  {duration(pattern.cutoff)} on screen
                </span>
                <strong>{duration(group.sleep)}</strong>
                <span>avg. sleep · {group.count} nights</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
export function CheckinSheet({ day, field }: { day?: string; field?: string }) {
  const { today, data, update, close, toast, sample } = useApp()
  const stamp = day || today
  const old = data.health[stamp] || {}
  const [hours, hSet] = useState(old.sleep !== undefined ? String(Math.floor(old.sleep / 60)) : '')
  const [mins, mSet] = useState(old.sleep !== undefined ? String(old.sleep % 60) : '')
  const [steps, sSet] = useState(String(old.steps ?? ''))
  const [water, wSet] = useState(String(old.water ?? ''))
  const [mood, pickMood] = useState(old.mood)
  const [energy, pickEnergy] = useState(old.energy)
  const [error, setError] = useState('')
  function fill(values: Health) {
    if (values.sleep != null) {
      hSet(String(Math.floor(values.sleep / 60)))
      mSet(String(values.sleep % 60))
    }
    if (values.steps != null) sSet(String(values.steps))
    if (values.water != null) wSet(String(values.water))
    setError('')
  }
  function undo() {
    update((d) => {
      const health = { ...d.health }
      if (data.health[stamp]) health[stamp] = old
      else delete health[stamp]
      return { ...d, health }
    })
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!hours && !mins && !water && !steps && !mood && !energy)
      return setError('Fill in at least one thing for this check-in.')
    const sleep = hours || mins ? Number(hours) * 60 + Number(mins) : undefined
    if (sleep && sleep > 1440) return setError('Sleep must be 24 hours or less.')
    update((d) =>
      adjustHealth(d, stamp, {
        sleep,
        mood,
        energy,
        water: water ? Number(water) : undefined,
        steps: steps ? Number(steps) : undefined,
      }),
    )
    close()
    toast('Check-in saved', undo)
  }
  return (
    <Sheet title="Daily check-in" className="check-sheet">
      <form className="form" onSubmit={submit}>
        <p className="subtle">{formatDate(stamp)}. Log as much or as little as you like.</p>
        {healthSupported && !sample && stamp >= offset(today, -29) && stamp <= today && (
          <HealthImport day={stamp} onFill={fill} />
        )}
        <fieldset className={field === 'mood' ? 'selected-field' : ''}>
          <legend>How do you feel?</legend>
          <div className="mood-options">
            {moods.map((m, i) => (
              <button
                type="button"
                key={m}
                aria-label={m}
                aria-pressed={mood === i + 1}
                onClick={() => pickMood(mood === i + 1 ? undefined : i + 1)}
              >
                <Face value={i + 1} size={33} />
                {m}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Energy level</legend>
          <div className="energy-options">
            {energyLabels.map((item, i) => (
              <button
                type="button"
                key={item}
                aria-pressed={energy === i + 1}
                onClick={() => pickEnergy(energy === i + 1 ? undefined : i + 1)}
              >
                {item}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className={field === 'sleep' ? 'selected-field' : ''}>
          <legend>Sleep last night</legend>
          <div className="columns">
            <label className="unit-input">
              <input
                aria-label="Hours slept"
                placeholder="0"
                inputMode="numeric"
                type="number"
                min={0}
                max={24}
                value={hours}
                onChange={(e) => hSet(e.target.value)}
              />
              <span>hours</span>
            </label>
            <label className="unit-input">
              <input
                aria-label="Minutes slept"
                placeholder="0"
                inputMode="numeric"
                type="number"
                min={0}
                max={59}
                value={mins}
                onChange={(e) => mSet(e.target.value)}
              />
              <span>min</span>
            </label>
          </div>
        </fieldset>
        <label className={field === 'steps' ? 'selected-field' : ''}>
          Steps
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={300000}
            placeholder="Step count"
            value={steps}
            onChange={(e) => sSet(e.target.value)}
          />
        </label>
        <fieldset className={field === 'water' ? 'selected-field' : ''}>
          <legend>Water intake</legend>
          <div className="water-input">
            <IconButton
              className="outlined"
              label="Remove 250 ml"
              disabled={!Number(water)}
              onClick={() => wSet(String(Math.max(0, Number(water) - 250)))}
            >
              <Minus size={18} />
            </IconButton>
            <label className="unit-input">
              <input
                type="number"
                aria-label="Water in milliliters"
                inputMode="numeric"
                min={0}
                max={30000}
                placeholder="0"
                value={water}
                onChange={(e) => wSet(e.target.value)}
              />
              <span>ml</span>
            </label>
            <Button
              tone="soft"
              disabled={Number(water) > 29750}
              onClick={() => wSet(String(Number(water) + 250))}
            >
              <Plus size={16} />
              250 ml
            </Button>
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="form-footer">
          {data.health[stamp] ? (
            <DeleteControl
              label="Clear day"
              onDelete={() => {
                update((d) => {
                  const health = { ...d.health }
                  delete health[stamp]
                  return { ...d, health }
                })
                close()
                toast('Check-in cleared', undo)
              }}
            />
          ) : (
            <Button tone="text" onClick={close}>
              Cancel
            </Button>
          )}
          <Button type="submit">Save check-in</Button>
        </div>
      </form>
    </Sheet>
  )
}
