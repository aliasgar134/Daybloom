import { useState, type FormEvent } from 'react'
import { Check, Clock3, PenLine } from 'lucide-react'
import { Button, CardTitle, DeleteControl, Segments } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { duration, formatDate, hhmm } from '../lib/dates.ts'
import type { SleepRecord, SleepStages } from '../lib/life.ts'
import { newId } from '../lib/model.ts'
import { sourceName } from '../lib/wellness.ts'
import { makeNight, nightChange, nightFor, nightWindow } from '../lib/wellnessSleep.ts'

const stages = [
  ['deep', 'Deep'],
  ['light', 'Light'],
  ['rem', 'REM'],
  ['awake', 'Awake'],
] as const
const ratings = ['Rough', 'Restless', 'Okay', 'Good', 'Restful']
const modes = [
  ['times', 'Bed & wake'],
  ['duration', 'Duration only'],
] as const
type StageFields = Record<keyof SleepStages, string>
function fields(s?: SleepStages): StageFields {
  return {
    deep: String(s?.deep ?? ''),
    light: String(s?.light ?? ''),
    rem: String(s?.rem ?? ''),
    awake: String(s?.awake ?? ''),
  }
}
function NightEditor({ day, current, cancel }: { day: string; current?: SleepRecord; cancel: () => void }) {
  const { data, today, now, update, toast } = useApp()
  const [id] = useState(() => current?.id ?? newId())
  const [mode, choose] = useState<(typeof modes)[number][0]>(current && !current.start ? 'duration' : 'times')
  const [bed, setBed] = useState(current?.start?.slice(11, 16) ?? '')
  const [wake, setWake] = useState(current?.end?.slice(11, 16) ?? '')
  const [amount, setAmount] = useState(current && !current.start ? String(current.minutes) : '')
  const [quality, rate] = useState(current?.quality)
  const [showStages, reveal] = useState(!!current?.stages)
  const [parts, change] = useState(() => fields(current?.stages))
  const [copy, also] = useState(false)
  const [error, warn] = useState('')
  const prior = data.health[day]?.sleep
  const all = stages.every(([key]) => parts[key].trim() !== '')
  const breakdown =
    showStages && all
      ? { deep: +parts.deep, light: +parts.light, rem: +parts.rem, awake: +parts.awake }
      : undefined
  const basis = { day, id, quality, stages: breakdown }
  const window = mode === 'times' ? nightWindow(day, bed, wake) : undefined
  const record =
    mode === 'times'
      ? makeNight({ ...basis, kind: 'times', bed, wake }, today, current)
      : amount.trim()
        ? makeNight({ ...basis, kind: 'duration', minutes: +amount }, today, current)
        : undefined
  function save(event: FormEvent) {
    event.preventDefault()
    if (mode === 'times' && !window) return warn('Choose two different times or enter just the duration.')
    if (mode === 'times' && day === today && wake > hhmm(now.getHours() * 60 + now.getMinutes()))
      return warn('Choose a wake time that has passed.')
    if (showStages && (!breakdown || !record))
      return warn(
        mode === 'times'
          ? 'Enter all four stage amounts. Together they must match the time between bed and waking.'
          : 'Enter all four stage amounts. Deep, light and REM must add up to the sleep duration.',
      )
    if (!record) return warn('Enter a duration from 0 to 1,440 whole minutes or check your times.')
    const action = nightChange(data, day, today, current, record, copy)
    if (!action) return warn('Check the entry and date. Each date can hold up to 40 records.')
    update(action.apply)
    toast(current ? 'Night updated' : 'Night saved', () => update(action.undo))
    cancel()
  }
  return (
    <form onSubmit={save} className="form db-night-editor" aria-label="Sleep record">
      <Segments
        label="How to log sleep"
        values={modes}
        value={mode}
        onChange={(m) => {
          choose(m)
          warn('')
        }}
      />
      {mode === 'times' ? (
        <>
          <div className="db-form-grid">
            <label>
              Bedtime
              <input type="time" required value={bed} onChange={(e) => setBed(e.target.value)} />
            </label>
            <label>
              Wake time
              <input type="time" required value={wake} onChange={(e) => setWake(e.target.value)} />
            </label>
          </div>
          <p className="db-well-hint">
            {window
              ? duration(window.minutes) +
                ' between clocks · ' +
                (bed > wake ? 'overnight' : 'same day') +
                '. '
              : ''}
            Use duration only if the clocks changed or you travelled across time zones.
          </p>
        </>
      ) : (
        <label>
          Minutes asleep
          <input
            type="number"
            required
            min="0"
            max="1440"
            step="1"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
      )}
      <fieldset>
        <legend>Quality (optional)</legend>
        <div className="db-soft-options" role="group" aria-label="How did you sleep?">
          {ratings.map((label, i) => (
            <button
              type="button"
              key={label}
              aria-pressed={quality === i + 1}
              onClick={() => rate(quality === i + 1 ? undefined : i + 1)}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="db-tick">
        <input
          type="checkbox"
          checked={showStages}
          onChange={(e) => {
            reveal(e.target.checked)
            warn('')
          }}
        />
        Include stages from a sleep report
      </label>
      {showStages && (
        <div className="db-stage-form">
          <p className="db-well-hint">
            Enter only reported values. A watch estimates stages.{' '}
            {mode === 'times'
              ? 'All four must fill the interval. Awake time will be subtracted.'
              : 'Deep, light and REM should match the minutes asleep.'}
          </p>
          <div className="db-form-grid">
            {stages.map(([key, label]) => (
              <label key={key}>
                {label} (min)
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="1440"
                  step="1"
                  required
                  value={parts[key]}
                  onChange={(e) => change({ ...parts, [key]: e.target.value })}
                />
              </label>
            ))}
          </div>
        </div>
      )}
      {current?.stages && !showStages && (
        <p className="db-well-hint">Saving will remove the previous stage breakdown.</p>
      )}
      {record && (!showStages || breakdown) && (
        <strong className="db-night-preview" role="status">
          {duration(record.minutes)} {mode === 'times' ? 'estimated sleep' : 'entered'}
          {current && current.minutes !== record.minutes ? ' · replaces ' + duration(current.minutes) : ''}
        </strong>
      )}
      <label className="db-tick">
        <input type="checkbox" checked={copy} onChange={(e) => also(e.target.checked)} />
        {prior === undefined
          ? 'Also copy this duration to my Health check-in'
          : 'Replace the ' + duration(prior) + ' in my Health check-in'}
      </label>
      <p className="db-well-hint">Sleep records are part of your regular journal backup.</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="db-well-actions">
        <Button type="submit">
          <Check size={16} />
          {current ? 'Save changes' : 'Save night'}
        </Button>
        <Button tone="text" onClick={cancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
export function NightJournal({ day }: { day: string }) {
  const { data, open, today, sample, toast, update } = useApp()
  const [edit, select] = useState<SleepRecord | 'new'>()
  const { rows, ambiguous, checkin } = nightFor(data, day)
  const hasEntry = rows.some((n) => n.source === 'manual')
  function remove(record: SleepRecord) {
    const action = nightChange(data, day, today, record, undefined)
    if (!action) return toast('This record has changed. Reopen the date.')
    update(action.apply)
    toast('Sleep record removed', () => update(action.undo))
  }
  return (
    <section className="card db-night-journal">
      <CardTitle
        icon={Clock3}
        tone="purple"
        title={'Woke on ' + formatDate(day, { day: 'numeric', month: 'short' })}
      />
      {checkin !== undefined && (
        <div className="db-well-actions">
          <span>Health check-in · {duration(checkin)}</span>
          <Button tone="text" onClick={() => open({ kind: 'checkin', field: 'sleep', date: day })}>
            Review check-in
          </Button>
        </div>
      )}
      {ambiguous && (
        <p className="db-warning">
          These records may overlap or disagree. This date stays out of the average until there’s one clear
          duration.
        </p>
      )}
      {rows.map((r, i) => (
        <div className="db-one-night" key={r.id + '-' + i}>
          <h3>
            {duration(r.minutes)} · {sourceName(r.source)}
          </h3>
          <p className="db-well-hint">
            {r.start && r.end
              ? r.start.slice(11, 16) +
                ' – ' +
                r.end.slice(11, 16) +
                ' · ' +
                (r.start.slice(0, 10) === r.end.slice(0, 10) ? 'Same day' : 'Overnight')
              : 'Duration only'}
            {r.quality ? ' · ' + ratings[r.quality - 1] : ''}
          </p>
          {r.stages && (
            <details>
              <summary>Stage estimates</summary>
              <dl className="db-stage-list">
                {stages.map(([key, label]) => (
                  <div key={key}>
                    <dt>{label}</dt>
                    <dd>{r.stages?.[key]} min</dd>
                  </div>
                ))}
              </dl>
              {r.stages.deep + r.stages.light + r.stages.rem !== r.minutes && (
                <p className="db-well-hint">
                  The stages do not match the recorded duration and are excluded from stage averages.
                </p>
              )}
            </details>
          )}
          {r.naps !== undefined && <p className="db-well-hint">Naps recorded · {r.naps}</p>}
          {r.note && (
            <details>
              <summary>Show saved note</summary>
              <p>{r.note}</p>
            </details>
          )}
          {!sample && !edit && (
            <>
              <div className="db-well-actions">
                {r.source === 'manual' && (
                  <Button tone="soft" onClick={() => select(r)}>
                    <PenLine size={16} />
                    Edit night
                  </Button>
                )}
                <DeleteControl label="Remove night" onDelete={() => remove(r)} />
              </div>
              {(r.source !== 'manual' || checkin !== undefined) && (
                <p className="db-well-hint">
                  Removing this record leaves your Health check-in and original source untouched.
                </p>
              )}
            </>
          )}
          {edit === r && <NightEditor day={day} current={r} cancel={() => select(undefined)} />}
        </div>
      ))}
      {!rows.length && (
        <p className="db-well-hint">
          {checkin === undefined
            ? 'No night logged. Choose the date you woke up, then enter a duration or your bed and wake times.'
            : 'No separate sleep record. This duration counts once in the two-week view.'}
        </p>
      )}
      {sample ? (
        <p className="db-well-hint">Switch to your journal to record a night.</p>
      ) : edit === 'new' ? (
        <NightEditor day={day} cancel={() => select(undefined)} />
      ) : (
        !edit &&
        !hasEntry && (
          <div className="db-well-actions">
            <Button onClick={() => select('new')}>Log night</Button>
          </div>
        )
      )}
      {rows.length > 0 && !hasEntry && !sample && (
        <p className="db-well-hint">A manual entry will stay separate from the imported one.</p>
      )}
    </section>
  )
}
