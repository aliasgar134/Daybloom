import { useMemo, useState } from 'react'
import { Clock3, Moon, Sunrise } from 'lucide-react'
import { Button, CardTitle, DateSwitch, LinkButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { duration, formatDate } from '../lib/dates.ts'
import { bedtimePlan, sleepReview } from '../lib/wellnessSleep.ts'
import { NightJournal } from './WellnessNight.tsx'
import { WellnessArt } from './WellnessArt.tsx'
import { GentleChoice } from './WellnessPause.tsx'
import './wellnessSleep.css'

function NightSummary({ until, choose }: { until: string; choose: (day: string) => void }) {
  const { data } = useApp()
  const report = useMemo(() => sleepReview(data, until), [data.life?.sleep, data.health, until])
  const { average, known, bedtime, conflicts, span, stages, stageCount, spread, timed } = report
  const max = Math.max(1, ...span.map((n) => n.minutes ?? 0))
  return (
    <section className="card db-night-summary">
      <div className="db-well-split db-night-lead">
        <div>
          <h2>Last 14 nights</h2>
          <strong>{average === undefined ? 'No nights yet' : duration(average)}</strong>
          <p>
            {average === undefined
              ? 'Start with a night you remember.'
              : 'Average of ' + known + ' recorded ' + (known === 1 ? 'night' : 'nights')}
          </p>
        </div>
        <WellnessArt scene="night" />
      </div>
      <div className="db-night-week" role="group" aria-label="Last seven wake dates">
        {span.slice(-7).map((n) => {
          const label = formatDate(n.day, { month: 'short', day: 'numeric' })
          const reading = n.ambiguous ? 'Review' : n.minutes === undefined ? 'Missing' : duration(n.minutes)
          return (
            <button key={n.day} aria-pressed={n.day === until} type="button" onClick={() => choose(n.day)}>
              <span className="db-night-plot" aria-hidden>
                {n.minutes === undefined ? (
                  <span>{n.ambiguous ? '?' : '–'}</span>
                ) : (
                  <i style={{ height: (n.minutes / max) * 100 + '%' }} />
                )}
              </span>
              <strong>{Number(n.day.slice(-2))}</strong>
              <span>{formatDate(n.day, { weekday: 'short' })}</span>
              <span className="db-night-reader">
                {label} · {reading}
              </span>
            </button>
          )
        })}
      </div>
      <p className="db-well-hint">
        Last 7 nights · Select a date to review. A dash means no entry.{' '}
        {conflicts ? 'A question mark means the records need a review.' : ''}
      </p>
      {!!conflicts && (
        <p className="db-warning">
          {conflicts} {conflicts === 1 ? 'date needs' : 'dates need'} review in this fortnight. The figures
          below use unambiguous dates.
        </p>
      )}
      <details>
        <summary>All 14 nights</summary>
        {span
          .slice()
          .reverse()
          .map((n) => (
            <button className="db-night-line" type="button" key={n.day} onClick={() => choose(n.day)}>
              <span>{formatDate(n.day, { month: 'short', day: 'numeric', weekday: 'short' })}</span>
              <strong>
                {n.ambiguous ? 'Review' : n.minutes === undefined ? 'No record' : duration(n.minutes)}
              </strong>
            </button>
          ))}
        <p className="db-well-hint">
          Each date counts once. We use your Health duration if there’s no separate night. Dates with more
          than one sleep record or a conflicting check-in stay out of averages.
        </p>
      </details>
      <details>
        <summary>Bedtimes & stage estimates</summary>
        {bedtime !== undefined ? (
          <p className="db-well-hint">
            {timed === 1 ? 'Recorded bedtime' : 'Mean bedtime'} · {bedtime} across {timed} timed{' '}
            {timed === 1 ? 'night' : 'nights'}.{' '}
            {spread !== undefined ? 'Earliest to latest spans ' + duration(spread) + '.' : ''}
          </p>
        ) : (
          <p className="db-well-hint">
            {!timed
              ? 'No bedtime recorded in this period. Duration-only nights don’t give us a bedtime.'
              : 'Bedtimes span 12 hours or more. Check the individual dates instead.'}
          </p>
        )}
        {stages ? (
          <>
            <p className="db-well-hint">
              Stage averages from {stageCount} {stageCount === 1 ? 'night' : 'nights'} with a matching
              breakdown. Wearable estimates can vary.
            </p>
            <dl className="db-stage-list">
              {Object.entries(stages).map(([name, value]) => (
                <div key={name}>
                  <dt>{name === 'rem' ? 'REM' : name[0].toUpperCase() + name.slice(1)}</dt>
                  <dd>{duration(value)}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : (
          <p className="db-well-hint">No complete stage reports that match a logged sleep duration.</p>
        )}
      </details>
    </section>
  )
}
function WindDown() {
  const { data, today } = useApp()
  const [wake, when] = useState('')
  const [goal, target] = useState('')
  const [minutes, prepare] = useState('')
  const result = bedtimePlan(wake, +goal, +minutes)
  return (
    <section className="card db-wind-down">
      <CardTitle icon={Sunrise} tone="orange" title="Wind down" />
      <p className="db-well-hint">
        Choose a wake time and how long you’d like to sleep. This is a planning aid. It won’t set an alarm or
        log a night.
      </p>
      <div className="form">
        <div className="db-form-grid">
          <label>
            Wake-up goal
            <input type="time" value={wake} onChange={(e) => when(e.target.value)} />
          </label>
          <label>
            Sleep goal (min)
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="1439"
              step="1"
              value={goal}
              onChange={(e) => target(e.target.value)}
            />
          </label>
        </div>
        {!!data.goals.sleep && data.goals.sleep < 1440 && (
          <Button tone="text" onClick={() => target(String(data.goals.sleep))}>
            Use Health goal · {duration(data.goals.sleep)}
          </Button>
        )}
        <label>
          Wind-down time in minutes (optional)
          <input
            type="number"
            inputMode="numeric"
            min="0"
            max="180"
            placeholder="0"
            value={minutes}
            onChange={(e) => prepare(e.target.value)}
          />
        </label>
        {result ? (
          <div className="db-night-plan" role="status">
            {+minutes > 0 && (
              <p>
                Start winding down at <strong>{result.prepare}</strong>
                {result.startEarlier ? ' the day before waking' : ''}.
              </p>
            )}
            <p>
              <Clock3 size={16} /> Aim for bed at <strong>{result.bed}</strong>
              {result.earlier ? ' the day before waking' : ' on the wake date'}.
            </p>
          </div>
        ) : wake && goal ? (
          <p className="db-well-hint" role="status">
            Use whole minutes, at most 180 to wind down and less than 24 hours combined.
          </p>
        ) : null}
      </div>
      <details>
        <summary>Quiet ideas for tonight</summary>
        <GentleChoice night energy={data.health[today]?.energy} />
        <p className="db-well-hint">This choice lasts only while this page is open.</p>
      </details>
    </section>
  )
}
export function SleepPage({ panels }: { panels?: React.ReactNode }) {
  const { today, navigate } = useApp()
  const [selected, choose] = useState('')
  const day = selected || today
  return (
    <div className="page db-well-page db-sleep-page">
      <header className="page-head">
        <div>
          <h1>Sleep</h1>
          <p>From bedtime to morning</p>
        </div>
        <LinkButton onClick={() => navigate('health')}>Health</LinkButton>
      </header>
      {panels}
      <div className="toolbar spread">
        <DateSwitch value={day} onChange={choose} />
        {day !== today && (
          <LinkButton arrow={false} onClick={() => choose('')}>
            Back to today
          </LinkButton>
        )}
      </div>
      <div className="page-grid">
        <div className="stack">
          <NightSummary until={day} choose={choose} />
          <NightJournal day={day} key={day} />
        </div>
        <div className="stack">
          <WindDown />
          <section className="card">
            <CardTitle icon={Moon} tone="purple" title="About these numbers" />
            <p className="db-well-hint">
              The date is the morning you woke up. Bed and wake times estimate time in bed unless you enter
              awake minutes. A clock or a wearable can’t tell you how rested you feel.
            </p>
            <p className="db-well-hint">
              Needs vary by age and circumstances. If tiredness or sleep problems affect your day, consider
              speaking with a healthcare professional.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
