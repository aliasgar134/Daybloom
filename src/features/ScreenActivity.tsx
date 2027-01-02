import { useEffect, useMemo, useState } from 'react'
import { Clock3, History, Smartphone } from 'lucide-react'
import { useApp } from '../lib/context.tsx'
import { Button } from '../components/common.tsx'
import { access } from '../lib/device.ts'
import { duration, localDate } from '../lib/dates.ts'
import { labelKey } from '../lib/appLabels.ts'
import {
  parseSignals,
  usableSignals,
  screenHours,
  signalBursts,
  tagTotals,
  intents,
  type IntentMap,
  type Signals,
  type Signal,
} from '../lib/screenSignals.ts'
import styles from './ScreenActivity.module.css'

const eventName: Record<Signal['kind'], string> = {
  on: 'Screen on',
  off: 'Screen off',
  lock: 'Locked',
  unlock: 'Unlocked',
  startup: 'Phone started',
  shutdown: 'Shut down',
}
const timeLabel = (at: number) =>
  new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
const intentKeys = Object.keys(intents).filter((key): key is keyof typeof intents =>
  Object.prototype.hasOwnProperty.call(intents, key),
)

function Timeline({ day, signals }: { day: string; signals: Signals }) {
  const [count, setCount] = useState(10)
  const list = signals.events.filter((e) => localDate(new Date(e.at)) === day)
  const bursts = signalBursts(day, signals)
  if (!list.length) return <p>No screen transitions recorded for this date.</p>
  return (
    <>
      <p>
        {list.length} observed transitions{signals.truncated ? ' · partial history' : ''}. Unlocks within five
        minutes form a group.
      </p>
      {bursts.slice(-5).map((b) => (
        <div className={styles.meta} key={b.at}>
          <time>{timeLabel(b.at)}</time>
          <strong>
            {b.count} unlocks in{' '}
            {b.end - b.at < 60000 ? 'under a minute' : Math.round((b.end - b.at) / 60000) + ' min'}
          </strong>
        </div>
      ))}
      <ol className={styles.timeline} aria-label="Screen events, earliest to latest">
        {list.slice(-count).map(({ at, kind }, i) => (
          <li key={at + '-' + kind + '-' + i}>
            <time dateTime={new Date(at).toISOString()}>{timeLabel(at)}</time>
            <span>{eventName[kind]}</span>
          </li>
        ))}
      </ol>
      {count < list.length && (
        <Button tone="pale" onClick={() => setCount((c) => c + 20)}>
          Earlier events
        </Button>
      )}
    </>
  )
}

export function ScreenActivity({ day }: { day: string }) {
  const { data, status, sync, syncing, sample } = useApp()
  const [windowData, setWindow] = useState<Signals>()
  const [wake, setWake] = useState('')
  const [bed, setBed] = useState('')
  const [tags, setTags] = useState<IntentMap>({})
  const row = data.usage[day]
  const connected = status === 'connected' && !sample
  const signals = connected && usableSignals(windowData, row, Date.now()) ? windowData : undefined
  const report = useMemo(() => screenHours(day, row, signals, wake, bed), [day, row, signals, wake, bed])
  const appSum = row?.apps.reduce((n, a) => n + a.minutes, 0)
  const totals = tagTotals(row, tags)
  const choices = [...new Map(row?.apps.map((a) => [labelKey(a), a])).values()]
  useEffect(() => {
    if (!connected) {
      setWindow(undefined)
      return
    }
    function receive(e: Event) {
      if (e instanceof CustomEvent && access() === 'connected' && !e.detail?.error)
        setWindow(parseSignals(e.detail?.screen))
      else setWindow(undefined)
    }
    function recheck() {
      if (access() !== 'connected') setWindow(undefined)
      else setWindow((before) => (before ? parseSignals(before) : undefined))
    }
    window.addEventListener('bloom-usage', receive)
    window.addEventListener('bloom-resume', recheck)
    window.addEventListener('focus', recheck)
    document.addEventListener('visibilitychange', recheck)
    // The initial activity sync may have happened before opening this page.
    sync()
    return () => {
      window.removeEventListener('bloom-usage', receive)
      window.removeEventListener('bloom-resume', recheck)
      window.removeEventListener('focus', recheck)
      document.removeEventListener('visibilitychange', recheck)
    }
  }, [connected, sync])
  if (!row) return null
  return (
    <section className={'card ' + styles.activity} aria-labelledby="screen-evidence">
      <h2 id="screen-evidence">
        <History aria-hidden="true" size={20} />
        Phone activity
      </h2>
      <p>
        {sample || row.source === 'sample'
          ? 'Example'
          : row.source === 'manual'
            ? 'Entered by you'
            : 'Android · this profile'}
        {row.partial ? ' · partial record' : ''}
        {row.updatedAt ? ' · read ' + new Date(row.updatedAt).toLocaleString() : ''}
      </p>
      <div className={styles.values}>
        <div>
          <Clock3 size={17} aria-hidden="true" />
          <span>Phone time</span>
          <strong>{duration(row.minutes)}</strong>
        </div>
        <div>
          <Smartphone size={17} aria-hidden="true" />
          <span>Listed apps</span>
          <strong>{row.apps.length && appSum !== undefined ? duration(appSum) : 'Unknown'}</strong>
        </div>
      </div>
      <p>
        {row.source === 'device'
          ? 'Phone time counts simultaneous apps once. Listed apps can overlap in split screen or leave gaps.'
          : 'Listed apps may cover only part of the day.'}
      </p>
      {row.source === 'device' && !sample && (
        <details>
          <summary>Screen-free hours</summary>
          <p>
            Choose the hours you were awake on this date. Only full elapsed hours with a confirmed screen-off
            interval count. These times stay on this screen.
          </p>
          <div className={styles.fields}>
            <label>
              Awake from
              <input type="time" value={wake} onChange={(e) => setWake(e.target.value)} />
            </label>
            <label>
              Until
              <input type="time" value={bed} onChange={(e) => setBed(e.target.value)} />
            </label>
          </div>
          <div aria-live="polite" className={styles.result}>
            {report.free !== null ? (
              <strong>
                {report.free} of {report.hours.length} hours screen-free
              </strong>
            ) : (
              <p>{report.reason}</p>
            )}
          </div>
          {!!report.hours.length && (
            <ul className={styles.rings} aria-label="Full waking hours">
              {report.hours.map(({ hour, state }) => (
                <li
                  key={hour}
                  data-state={state}
                  aria-label={hour + ':00 · ' + (state === 'free' ? 'Screen off' : state)}
                >
                  <span aria-hidden="true">{String(hour).padStart(2, '0')}</span>
                </li>
              ))}
            </ul>
          )}
          {!!report.hours.length && (
            <p>Filled circles mark screen-free hours. Outlines mean activity. Dashes mean unknown.</p>
          )}
          {signals ? (
            <Timeline signals={signals} day={day} />
          ) : (
            connected && (
              <Button tone="outline" disabled={syncing} onClick={sync}>
                {syncing ? 'Reading…' : 'Refresh activity'}
              </Button>
            )
          )}
        </details>
      )}
      {choices.length > 0 && (
        <details>
          <summary>Tag app use</summary>
          <p>
            Choose what you used each app for on this date. Tags describe your intent and reset when you leave
            this screen. Daybloom never reads messages or feeds.
          </p>
          <div className={styles.fields}>
            {choices.slice(0, 40).map((a) => {
              const key = labelKey(a)
              return (
                <label key={key}>
                  {a.name}
                  <select
                    aria-label={'Intent for ' + a.name}
                    value={tags[key] ?? ''}
                    onChange={(e) => {
                      const value = intentKeys.find((k) => k === e.target.value)
                      setTags((old) => {
                        const next = { ...old }
                        if (value) next[key] = value
                        else delete next[key]
                        return next
                      })
                    }}
                  >
                    <option value="">No intent selected</option>
                    {intentKeys.map((k) => (
                      <option value={k} key={k}>
                        {intents[k]}
                      </option>
                    ))}
                  </select>
                </label>
              )
            })}
          </div>
          <div className={styles.totals} aria-live="polite">
            {intentKeys
              .filter((k) => totals[k] > 0)
              .map((k) => (
                <strong key={k}>
                  {intents[k]} · {duration(totals[k])}
                </strong>
              ))}
            {totals.unlabelled > 0 && <span>Untagged · {duration(totals.unlabelled)}</span>}
          </div>
        </details>
      )}
    </section>
  )
}
