import { useMemo, useState } from 'react'
import { Moon, Watch } from 'lucide-react'
import { Button, CardTitle, LinkButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { duration, formatDate } from '../lib/dates.ts'
import { pairedNights, readingName, readingsFor, sourceName } from '../lib/wellness.ts'

const dateLabel = (time: number) =>
  new Date(time).toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const readable = (number: number, unit: string) =>
  number.toLocaleString('en-IN', { maximumFractionDigits: 8 }) + ' ' + (unit || '(unit missing)')
function Readings({ group }: { group: ReturnType<typeof readingsFor>[number] }) {
  const [page, go] = useState(0)
  const { rows, reading, held, used, issue, metric } = group
  const last = Math.ceil(rows.length / 6) - 1
  const idx = Math.min(last, page)
  return (
    <details className="db-reading">
      <summary>
        <span>{readingName(metric)}</span>
        <strong>{reading ? readable(reading.value, reading.unit) : 'Check sources'}</strong>
        <small>
          {reading ? reading.sources.map(sourceName).join(' · ') : rows.length + ' readings kept separate'}
          {reading && held > 0 ? ' · ' + held + ' excluded' : ''}
        </small>
      </summary>
      {issue && <p className="db-well-hint">{issue} No combined total.</p>}
      {metric === 'sleep-stages' && (
        <p className="db-well-hint">
          A stage reading does not describe a full night. See Sleep for any available breakdown.
        </p>
      )}
      {metric === 'stress' && (
        <p className="db-well-hint">
          Device estimates use different scales. This reading cannot diagnose a condition.
        </p>
      )}
      <ul className="db-reading-list">
        {rows.slice(idx * 6, idx * 6 + 6).map((row, i) => (
          <li key={i}>
            <strong>
              {sourceName(row.source)} · {readable(row.value, row.unit)}
            </strong>
            {row.device && row.device !== sourceName(row.source) && <span>{row.device}</span>}
            <span>
              {row.end ? row.start.replace('T', ' ') + ' – ' + row.end.replace('T', ' ') : 'Time unavailable'}
            </span>
            {reading && rows.length > 1 && (
              <span>{used.has(row.id) ? 'Included' : 'Excluded by source priority or overlap'}</span>
            )}
          </li>
        ))}
      </ul>
      {last > 0 && (
        <div className="db-well-actions">
          <Button tone="text" disabled={!idx} onClick={() => go(idx - 1)}>
            Back
          </Button>
          <span>
            {idx + 1} of {last + 1}
          </span>
          <Button tone="text" disabled={idx >= last} onClick={() => go(idx + 1)}>
            More
          </Button>
        </div>
      )}
    </details>
  )
}

export function ReadingCard({ date }: { date: string }) {
  const { data, navigate, sample } = useApp()
  const wear = data.life?.wearables
  const groups = useMemo(() => readingsFor(wear?.records ?? [], date), [date, wear?.records])
  const [limit, show] = useState(5)
  const sync = wear?.connections
    .filter((c) => c.lastSync && Number.isFinite(new Date(c.lastSync).valueOf()))
    .sort((a, b) => (b.lastSync ?? 0) - (a.lastSync ?? 0))[0]
  return (
    <section className="card db-readings">
      <CardTitle
        icon={Watch}
        tone="blue"
        title="Source readings"
        aside={<LinkButton onClick={() => navigate('wearables')}>Sources</LinkButton>}
      />
      <p className="db-well-hint">
        {sample ? 'Example records. ' : ''}
        {groups.length
          ? 'These readings are separate from your daily check-in. Open one for source, units and timing.'
          : 'No source readings for this day. You can still check in by hand.'}
      </p>
      {sync?.lastSync ? (
        <p className="db-last-sync">
          Last connection sync · {sync.label || sourceName(sync.kind)} · {dateLabel(sync.lastSync)}
        </p>
      ) : (
        !!groups.length && <p className="db-last-sync">Connection sync time unavailable</p>
      )}
      {!!groups.length && <p className="db-well-hint">Individual import times are unavailable.</p>}
      {groups.slice(0, limit).map((g) => (
        <Readings key={g.metric} group={g} />
      ))}
      {limit < groups.length && (
        <Button tone="text" onClick={() => show((n) => n + 5)}>
          Show more readings
        </Button>
      )}
    </section>
  )
}
export function PairedSleep({ until }: { until: string }) {
  const { data, sample } = useApp()
  const result = sample ? { count: 0, comparison: undefined } : pairedNights(data, until)
  const pairs = result.comparison
  return (
    <section className="card db-paired">
      <CardTitle icon={Moon} tone="purple" title="Screen time & sleep" />
      {pairs ? (
        <>
          <p className="db-well-hint">
            Average sleep after lighter and heavier phone use. Based on {result.count} paired nights in 14
            days. A pattern here cannot tell you what caused it.
          </p>
          <div className="db-pair-stats">
            {[pairs.shorter, pairs.longer].map((group, i) => (
              <div key={i}>
                <span>
                  {i ? 'Over ' : 'Up to '}
                  {duration(pairs.cutoff)} on screen
                </span>
                <strong>{duration(group.sleep)}</strong>
                <span>mean sleep · {group.count} nights</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="db-well-hint">
          {sample
            ? 'Personal comparisons stay off in the example journal.'
            : result.count +
              ' of 14 nights have both readings. A comparison needs at least seven pairs, with three nights on each side of a screen-time split.'}
        </p>
      )}
      <details>
        <summary>How nights are paired</summary>
        <p className="db-well-hint">
          We match the previous day’s screen minutes to the next morning’s sleep check-in. Partial phone days,
          examples and missing values are left out. Ties stay together near the middle of the range.
        </p>
        {pairs && (
          <ul className="db-reading-list">
            {pairs.days.map((pair) => (
              <li key={pair.day}>
                <strong>
                  {formatDate(pair.day, { month: 'short', day: 'numeric' })} · {duration(pair.sleep)} sleep
                </strong>
                <span>
                  {duration(pair.screen)} on screen the day before ·{' '}
                  {pair.source === 'manual' ? 'Entered' : 'Device'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  )
}
