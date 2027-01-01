import { useMemo, useState } from 'react'
import { BedDouble, Clock3, Moon, Sun, Plus } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { formatDate, offset } from '../lib/dates.ts'
import { sleepGuidance, sleepInsights, suggestedBedtime } from '../lib/maintenance.ts'
import type { SleepRecord } from '../lib/life.ts'

export function SleepPage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample } = useApp()
  const sleep = data.life?.sleep ?? {}
  const insights = useMemo(() => sleepInsights(sleep), [sleep])
  const [night, setNight] = useState(today)
  const [bed, setBed] = useState('23:00')
  const [wake, setWake] = useState('07:00')
  const [quality, setQuality] = useState(3)
  const [deep, setDeep] = useState('')
  const [light, setLight] = useState('')
  const [rem, setRem] = useState('')
  const [awake, setAwake] = useState('')

  const nights = insights.nights.slice(-7)
  const max = Math.max(...nights.map((n) => n.minutes), 480)
  const stageTotal = insights.stages ? insights.stages.deep + insights.stages.light + insights.stages.rem + insights.stages.awake : 0

  function addNight() {
    if (sample) return toast('Sample space is read-only.')
    const [bh, bm] = bed.split(':').map(Number)
    const [wh, wm] = wake.split(':').map(Number)
    const bedMins = bh * 60 + bm
    const wakeMins = wh * 60 + wm
    let minutes = wakeMins - bedMins
    if (minutes <= 0) minutes += 1440
    if (minutes <= 0 || minutes > 1440) return toast('Check the bed and wake times.')
    const stages =
      deep && light && rem && awake
        ? { deep: Number(deep), light: Number(light), rem: Number(rem), awake: Number(awake) }
        : undefined
    const record: SleepRecord = {
      id: newId(),
      day: night,
      start: `${bedMins > wakeMins ? offset(night, -1) : night}T${bed}:00`,
      end: `${night}T${wake}:00`,
      minutes,
      source: 'manual',
      quality,
      stages,
    }
    update((d) => {
      if (!d.life) return d
      return {
        ...d,
        health: { ...d.health, [night]: { ...d.health[night], sleep: minutes } },
        life: { ...d.life, sleep: { ...d.life.sleep, [night]: [...(d.life.sleep[night] ?? []), record] } },
      }
    })
    toast('Night saved')
  }

  const wakeTarget = wake
  const suggested = suggestedBedtime(wakeTarget, 8)

  return (
    <div className="page sleep-page">
      <header className="page-head">
        <div>
          <h1>
            <BedDouble size={28} /> Sleep
          </h1>
          <p>Your nights, regularity and a bedtime suggestion built only from what you entered.</p>
        </div>
      </header>
      {panels}

      <div className="sleep-grid">
        <section className="card sleep-summary">
          <h2>
            <Moon size={18} /> Last 14 nights
          </h2>
          {insights.average === undefined ? (
            <p className="hint">No nights logged yet.</p>
          ) : (
            <>
              <div className="metric-row">
                <div>
                  <strong>{(insights.average / 60).toFixed(1)}h</strong>
                  <small>average</small>
                </div>
                <div>
                  <strong>{insights.consistency === undefined ? '—' : Math.round(insights.consistency * 100) + '%'}</strong>
                  <small>regularity</small>
                </div>
                <div>
                  <strong>{insights.bedAvg ? minutesToClock(insights.bedAvg) : '—'}</strong>
                  <small>{insights.bedAvg ? 'average bedtime' : 'no measured bedtime'}</small>
                </div>
              </div>
              <p className={'hint small ' + (insights.enough ? 'good' : 'warn')}>
                CDC guidance for adults is 7 or more hours a night. You are {insights.enough ? 'meeting' : 'below'} that on
                average. This is guidance, not medical advice.
              </p>
              {insights.untimedNights > 0 && (
                <p className="hint small">
                  {insights.untimedNights} night{insights.untimedNights > 1 ? 's' : ''} had a duration but no measured start
                  and end. {insights.untimedNights > 1 ? 'They are' : 'It is'} counted in the average and left out of the
                  bedtime and regularity figures, because no bedtime was reported.
                </p>
              )}
            </>
          )}
          <div className="bars" role="img" aria-label="Sleep hours per night for the last seven recorded nights">
            {nights.map((n) => (
              <div key={n.day} className="bar-col" title={`${formatDate(n.day, { month: 'short', day: 'numeric' })}: ${(n.minutes / 60).toFixed(1)} h`}>
                <div className="bar-track">
                  <i style={{ height: `${(n.minutes / max) * 100}%` }} />
                </div>
                <small>{formatDate(n.day, { day: 'numeric' })}</small>
              </div>
            ))}
          </div>
        </section>

        <section className="card sleep-log">
          <h2>
            <Plus size={18} /> Log a night
          </h2>
          <label>
            Night of
            <input type="date" value={night} max={today} onChange={(e) => setNight(e.target.value)} />
          </label>
          <div className="row">
            <label>
              Bedtime
              <input type="time" value={bed} onChange={(e) => setBed(e.target.value)} />
            </label>
            <label>
              Wake
              <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
            </label>
          </div>
          <label>
            Quality {quality}/5
            <input type="range" min={1} max={5} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
          </label>
          <details>
            <summary>Stages (optional, from your watch)</summary>
            <div className="row">
              <label>
                Deep
                <input type="number" value={deep} onChange={(e) => setDeep(e.target.value)} min={0} max={720} />
              </label>
              <label>
                Light
                <input type="number" value={light} onChange={(e) => setLight(e.target.value)} min={0} max={720} />
              </label>
              <label>
                REM
                <input type="number" value={rem} onChange={(e) => setRem(e.target.value)} min={0} max={720} />
              </label>
              <label>
                Awake
                <input type="number" value={awake} onChange={(e) => setAwake(e.target.value)} min={0} max={720} />
              </label>
            </div>
            <p className="hint small">Watch stage estimates are estimates, not a sleep study.</p>
          </details>
          <Button onClick={addNight}>Save night</Button>
        </section>

        <section className="card sleep-plan">
          <h2>
            <Clock3 size={18} /> Plan a bedtime
          </h2>
          <p className="hint small">
            Set the time you need to wake up and a target. Daybloom only does the arithmetic — it does not know your body’s
            best time to sleep.
          </p>
          <div className="row">
            <label>
              Wake at
              <input type="time" value={wakeTarget} onChange={(e) => setWake(e.target.value)} />
            </label>
          </div>
          <p className="big-time">
            <Sun size={18} /> To wake at {wakeTarget}, aim for bed around <strong>{suggested}</strong> for 8 hours.
          </p>
          <p className="hint small">Most people also need 15–20 minutes to fall asleep. Adjust as you learn your own pattern.</p>
          <img className="edu-art" src="/illustrations/sleep-regularity.svg" alt="Two clusters of dots show steady bed and wake times" />
        </section>

        {insights.stages && stageTotal > 0 && (
          <section className="card sleep-stages">
            <h3>Average stages (estimated)</h3>
            <ul>
              <li>
                <i style={{ width: `${(insights.stages.deep / stageTotal) * 100}%`, background: '#4a6b8a' }} /> Deep{' '}
                {Math.round(insights.stages.deep)} min
              </li>
              <li>
                <i style={{ width: `${(insights.stages.light / stageTotal) * 100}%`, background: '#6b9bc0' }} /> Light{' '}
                {Math.round(insights.stages.light)} min
              </li>
              <li>
                <i style={{ width: `${(insights.stages.rem / stageTotal) * 100}%`, background: '#8f7bb0' }} /> REM{' '}
                {Math.round(insights.stages.rem)} min
              </li>
              <li>
                <i style={{ width: `${(insights.stages.awake / stageTotal) * 100}%`, background: '#c0a060' }} /> Awake{' '}
                {Math.round(insights.stages.awake)} min
              </li>
            </ul>
            <p className="hint small">Across {insights.stages.count} night(s) with stage data. {sleepGuidance.source}.</p>
          </section>
        )}
      </div>
    </div>
  )
}

function minutesToClock(total: number) {
  const m = ((Math.round(total) % 1440) + 1440) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
