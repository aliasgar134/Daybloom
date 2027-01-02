import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, FileUp, HeartPulse, LockKeyhole, Undo2, Watch } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate, lastDays, offset, waterAmount } from '../lib/dates.ts'
import { newId } from '../lib/model.ts'
import type { WearableRecord } from '../lib/life.ts'
import { device, grantedHealth, healthSupported } from '../lib/device.ts'
import { healthPermissionFacts } from '../lib/privacyFacts.ts'
import { csvToWearableRecords, healthCsvMax } from '../lib/healthCsv.ts'
import {
  manualSteps,
  metricNames,
  planImport,
  readCapture,
  undoImport,
  type ReadingReview,
} from '../lib/healthReview.ts'
import styles from './Wearables.module.css'

const shortDate = (day: string) => formatDate(day, { month: 'short', day: 'numeric', year: 'numeric' })
const showValue = (r: WearableRecord) =>
  r.value.toLocaleString('en-US', { maximumFractionDigits: 6 }) + (r.unit === 'percent' ? '%' : ' ' + r.unit)
const source = (r: WearableRecord) =>
  r.id.startsWith('manual:csv:') ? 'CSV · ' + r.device : r.device || r.source
const noAccess = 'Access changed. Read again to review the types you still allow.'
const denied = 'No access to those readings. You can still enter steps or choose a CSV.'
const unavailable = 'Couldn’t read Health Connect. Check your access or try another day.'
type Plan = ReturnType<typeof planImport>

type Selection = { excluded: Set<string>; toggle: (id: string) => void }
type OnRemove = (record: WearableRecord) => void
function Readings({
  records,
  selection,
  remove,
}: {
  records: WearableRecord[]
  selection?: Selection
  remove?: OnRemove
}) {
  const [deleting, setDeleting] = useState<WearableRecord>()
  const [page, setPage] = useState(0)
  const at = Math.min(page, Math.max(0, Math.ceil(records.length / 7) - 1)) * 7
  return (
    <>
      <ul className={styles.list}>
        {records.slice(at, at + 7).map((r) => (
          <li key={r.id}>
            <div>
              <strong>{metricNames[r.metric] || r.metric}</strong>
              <small>
                {shortDate(r.day)} · {source(r)}
              </small>
              {r.end && (
                <small>
                  {r.start.replace('T', ' ')} – {r.end.replace('T', ' ')}
                </small>
              )}
            </div>
            <b>{showValue(r)}</b>
            {selection && (
              <label className={styles.choose}>
                <input
                  type="checkbox"
                  checked={!selection.excluded.has(r.id)}
                  aria-label={'Include ' + (metricNames[r.metric] || r.metric) + ' · ' + shortDate(r.day)}
                  onChange={() => selection.toggle(r.id)}
                />
                Include
              </label>
            )}
            {remove && (
              <Button
                tone="text"
                aria-label={'Remove ' + (metricNames[r.metric] || r.metric) + ' · ' + shortDate(r.day)}
                onClick={() => setDeleting(r)}
              >
                Remove
              </Button>
            )}
            {deleting === r && remove && (
              <div className={styles.confirm}>
                <p>Remove this reading from Devices? Check-ins and sleep logs will stay unchanged.</p>
                <div className={styles.actions}>
                  <Button
                    tone="danger"
                    onClick={() => {
                      remove(r)
                      setDeleting(undefined)
                    }}
                  >
                    Remove reading
                  </Button>
                  <Button tone="outline" onClick={() => setDeleting(undefined)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      {records.length > 7 && (
        <div className={styles.pager}>
          <Button
            tone="pale"
            disabled={!at}
            onClick={() => setPage(at / 7 - 1)}
            aria-label="Previous readings"
          >
            <ChevronLeft size={18} />
          </Button>
          <small aria-live="polite">
            {at + 1}–{Math.min(records.length, at + 7)} of {records.length}
          </small>
          <Button
            tone="pale"
            disabled={at + 7 >= records.length}
            onClick={() => setPage(at / 7 + 1)}
            aria-label="Next readings"
          >
            <ChevronRight size={18} />
          </Button>
        </div>
      )}
    </>
  )
}

function History({
  records,
  today,
  remove,
}: {
  records: WearableRecord[]
  today: string
  remove?: OnRemove
}) {
  const [filter, setFilter] = useState('')
  const byDate = useMemo(() => [...records].sort((a, b) => b.day.localeCompare(a.day)), [records])
  const options = useMemo(() => [...new Set(byDate.map((r) => r.metric))], [byDate])
  const metric = options.includes(filter) ? filter : options[0]
  const selected = useMemo(() => byDate.filter((r) => r.metric === metric), [byDate, metric])
  // No interpolation, no second aggregation of old multi-source totals.
  // Show the individual values below if a day has incompatible units or sources.
  const recent = lastDays(today, 7).map((day) => {
    const rows = selected.filter((r) => r.day === day)
    return { day, row: rows.length === 1 ? rows[0] : undefined, ambiguous: rows.length > 1 }
  })
  const unit = selected[0]?.unit
  const max = Math.max(1, ...recent.map(({ row }) => (row && row.unit === unit ? row.value : 0)))
  return (
    <section className={styles.card}>
      <div className={styles.tag}>
        <Watch aria-hidden="true" size={18} /> Saved readings
      </div>
      {records.length ? (
        <>
          <label className={styles.field}>
            Measurement
            <select value={metric} onChange={(e) => setFilter(e.target.value)}>
              {options.map((o) => (
                <option key={o} value={o}>
                  {metricNames[o] || o}
                </option>
              ))}
            </select>
          </label>
          <h2>Last seven days</h2>
          <ul className={styles.graph} aria-label="Readings for the past week">
            {recent.map(({ day, row, ambiguous }) => {
              const known = row?.unit === unit && row !== undefined
              const text = known ? showValue(row) : ambiguous || row ? 'See readings' : 'No reading'
              return (
                <li key={day} aria-label={shortDate(day) + ' · ' + text} title={text}>
                  <div aria-hidden="true">
                    {known ? (
                      row.value === 0 ? (
                        '0'
                      ) : (
                        <i style={{ height: Math.max(1, (row.value * 100) / max) + '%' }} />
                      )
                    ) : ambiguous || row ? (
                      '*'
                    ) : (
                      '–'
                    )}
                  </div>
                  <span aria-hidden="true">{formatDate(day, { day: 'numeric' })}</span>
                </li>
              )
            })}
          </ul>
          <p className={styles.help}>
            Bars in {unit}. A dash means no reading.{' '}
            {recent.some((r) => r.ambiguous || (r.row && r.row.unit !== unit)) &&
              'An asterisk marks multiple readings or a different unit. See each value below.'}
          </p>
          <Readings key={metric} records={selected} remove={remove} />
        </>
      ) : (
        <>
          <h2>Your first reading</h2>
          <p>
            After you approve an import, you’ll see each value, source and date here. A missing day stays
            blank.
          </p>
        </>
      )}
    </section>
  )
}

export function WearablesPage({ panels }: { panels?: ReactNode }) {
  const { data, update, today, sample } = useApp()
  const [chosen, setDay] = useState('')
  const day = chosen || today
  const [grants, setGrants] = useState(grantedHealth)
  const [steps, setSteps] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [review, setReview] = useState<ReadingReview>()
  const [last, setLast] = useState<Plan>()
  const [removed, setRemoved] = useState<{ prior: WearableRecord[]; remaining: WearableRecord[] }>()
  const [excluded, setExcluded] = useState(new Set<string>())
  function toggle(id: string) {
    setExcluded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  const request = useRef<{ id: string; day: string; timeout: number } | undefined>(undefined)
  const file = useRef<HTMLInputElement>(null)
  const pendingFile = useRef<FileReader | undefined>(undefined)
  const preview = useRef<HTMLDialogElement>(null)
  const supported = healthSupported && !!device?.importHealthFor
  const saved = data.life?.wearables
  const sync = saved?.connections.find((c) => c.kind === 'health-connect')?.lastSync
  const result = useMemo(() => (review ? planImport(data, review, Date.now()) : undefined), [data, review])
  const quantity =
    (result?.accepted.filter((r) => !excluded.has(r.id)).length ?? 0) +
    Number(result?.water !== undefined && !excluded.has('water'))
  const inRange = day >= offset(today, -29) && day <= today
  const disabled = busy || sample

  function clearRequest() {
    window.clearTimeout(request.current?.timeout)
    request.current = undefined
    pendingFile.current?.abort()
    pendingFile.current = undefined
  }
  function cancel() {
    clearRequest()
    setBusy(false)
    setReview(undefined)
    setMessage('')
    setExcluded(new Set())
  }
  // The shared capture bar can occupy most of a narrow screen at 200%
  // text. Keep the decision in the top layer with its own scroll area.
  useEffect(() => {
    const dialog = preview.current
    if (!review || !dialog) return
    dialog.showModal()
    dialog.querySelector('h2')?.focus({ preventScroll: true })
    dialog.scrollTop = 0
    return () => dialog.close()
  }, [review, result?.added])
  useEffect(() => {
    function refresh() {
      const allowed = grantedHealth()
      setGrants(allowed)
      if (review?.permissions?.some((p) => !allowed?.includes(p))) {
        setReview(undefined)
        setMessage(noAccess)
      }
    }
    window.addEventListener('focus', refresh)
    window.addEventListener('bloom-resume', refresh)
    window.addEventListener('bloom-permission', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('bloom-resume', refresh)
      window.removeEventListener('bloom-permission', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [review])
  useEffect(() => {
    function receive(e: Event) {
      const current = request.current
      if (!(e instanceof CustomEvent) || !current || current.day !== day || sample) return
      const raw = e.detail
      if (raw?.requestId !== current.id || raw?.date !== day) return
      clearRequest()
      setBusy(false)
      const allowed = grantedHealth()
      setGrants(allowed)
      const draft = readCapture(day, raw, allowed ?? [])
      if (!draft.records.length && draft.water === undefined) {
        setMessage(
          !allowed?.length || raw.error === 'permission'
            ? denied
            : raw.error
              ? unavailable
              : 'No readings found. Check your watch app’s sharing settings or choose another day.',
        )
      } else setReview(draft)
    }
    window.addEventListener('bloom-healthReview', receive)
    return () => {
      window.removeEventListener('bloom-healthReview', receive)
      clearRequest()
    }
  }, [day, sample])
  useEffect(() => {
    cancel()
    setLast(undefined)
    setRemoved(undefined)
  }, [sample, today])

  function read() {
    if (disabled || !inRange || !device?.importHealthFor) return
    cancel()
    const id = newId()
    setBusy(true)
    request.current = {
      id,
      day,
      timeout: window.setTimeout(() => {
        cancel()
        setMessage('No reply from Health Connect. Try again when you’re ready.')
      }, 120000),
    }
    try {
      device.importHealthFor(day, id)
    } catch {
      cancel()
      setMessage(unavailable)
    }
  }
  function chooseCsv(picked: File) {
    if (disabled) return
    cancel()
    if (picked.size > healthCsvMax || !/\.csv$/i.test(picked.name)) {
      setMessage('Choose a .csv file up to 2 MB.')
      return
    }
    const reader = new FileReader()
    pendingFile.current = reader
    setBusy(true)
    reader.onerror = () => {
      cancel()
      setMessage('Couldn’t read this file. Try another CSV.')
    }
    reader.onload = () => {
      if (pendingFile.current !== reader) return
      pendingFile.current = undefined
      setBusy(false)
      const parsed = csvToWearableRecords(String(reader.result), 'manual', picked.name)
      if (parsed.error) {
        setMessage(parsed.error)
        return
      }
      const records = parsed.records.filter((r) => r.day <= today)
      if (!records.length) {
        setMessage('Choose a file with readings from today or earlier.')
        return
      }
      setReview({ records, skipped: parsed.skipped + parsed.records.length - records.length })
    }
    reader.readAsText(picked)
  }
  function save() {
    if (!review || disabled) return
    if (review.permissions) {
      const allowed = grantedHealth()
      setGrants(allowed)
      if (review.permissions.some((p) => !allowed?.includes(p))) {
        cancel()
        setMessage(noAccess)
        return
      }
    }
    const plan = planImport(
      data,
      {
        ...review,
        records: review.records.filter((r) => !excluded.has(r.id)),
        water: excluded.has('water') ? undefined : review.water,
      },
      Date.now(),
    )
    if (!plan.added) return
    update((current) => (current === data ? plan.data : current))
    setLast(plan)
    setRemoved(undefined)
    setSteps('')
    cancel()
  }
  function replaceHistory(prior: WearableRecord[], remaining: WearableRecord[]) {
    update((d) =>
      d.life && d.life.wearables.records === prior
        ? { ...d, life: { ...d.life, wearables: { ...d.life.wearables, records: remaining } } }
        : d,
    )
  }
  function remove(r: WearableRecord) {
    if (!saved || sample || !saved.records.includes(r)) return
    const prior = saved.records
    const remaining = prior.filter((row) => row !== r)
    replaceHistory(prior, remaining)
    setRemoved({ prior, remaining })
    setLast(undefined)
  }
  const upload = (
    <div className={styles.actions}>
      <input
        ref={file}
        hidden
        type="file"
        accept=".csv,text/csv"
        aria-label="Select readings CSV"
        disabled={disabled}
        onChange={(e) => {
          const picked = e.target.files?.[0]
          e.target.value = ''
          if (picked) chooseCsv(picked)
        }}
      />
      <Button
        disabled={disabled}
        tone={supported ? 'outline' : 'primary'}
        onClick={() => file.current?.click()}
      >
        <FileUp size={18} aria-hidden="true" /> Choose CSV
      </Button>
    </div>
  )
  const canUndo = last && undoImport(data, last) !== data
  return (
    <div className={'page wearables-page ' + styles.root}>
      <header className={styles.title}>
        <div>
          <h1>Devices</h1>
          <p>Bring readings into your journal. You choose what to save.</p>
        </div>
        <span>
          <LockKeyhole size={15} aria-hidden="true" /> On this device
        </span>
      </header>
      {panels}
      {sample && (
        <p className={styles.notice}>You’re viewing examples. Return to your journal to import readings.</p>
      )}
      <div className={styles.grid}>
        <div className={styles.column}>
          <section className={styles.card}>
            {!supported && upload}
            <div className={styles.tag}>
              <HeartPulse aria-hidden="true" size={19} /> Health Connect
            </div>
            <h2>
              {supported
                ? grants === undefined
                  ? 'Access status unavailable'
                  : grants.length
                    ? grants.length + ' of ' + healthPermissionFacts.length + ' permissions granted'
                    : 'No permissions granted'
                : 'Import on Android'}
            </h2>
            {supported ? (
              <>
                <p>
                  Read one day at a time. Android only shares the types you allow. Permission alone can’t
                  confirm that a watch shared data.
                </p>
                {sync !== undefined && (
                  <small>Last Health Connect import · {new Date(sync).toLocaleString()}</small>
                )}
                <details>
                  <summary>Check individual permissions</summary>
                  <ul className={styles.types}>
                    {healthPermissionFacts.map((f) => (
                      <li key={f.id}>
                        <span>{f.what}</span>
                        <strong>
                          {!grants ? 'Unknown' : grants.includes(f.id.slice(5)) ? 'Allowed' : 'Off'}
                        </strong>
                      </li>
                    ))}
                  </ul>
                </details>
              </>
            ) : (
              <p>
                This version reads Health Connect in the Android 14+ app when available. You can import a file
                or enter steps here.
              </p>
            )}
            <label className={styles.field}>
              Reading date
              <input
                type="date"
                value={day}
                min={offset(today, -29)}
                max={today}
                disabled={disabled}
                onChange={(e) => {
                  cancel()
                  setSteps('')
                  setDay(e.target.value)
                }}
              />
            </label>
            {!inRange && <p role="alert">Choose one of the last 30 days.</p>}
            {supported && (
              <div className={styles.actions}>
                <Button disabled={disabled || !inRange} onClick={read}>
                  Read Health Connect
                </Button>
                <Button
                  disabled={disabled}
                  tone="outline"
                  onClick={() => {
                    try {
                      device?.healthSettings()
                    } catch {
                      setMessage('Open Health Connect permissions in Android settings.')
                    }
                  }}
                >
                  Manage permissions
                </Button>
              </div>
            )}
            <details>
              <summary>Set up HONOR Health or Mi Fitness</summary>
              <ol>
                <li>
                  Sync your watch in its own app. For Redmi watches, check Mi Fitness. For HONOR, check HONOR
                  Health.
                </li>
                <li>
                  Look for Health Connect sharing there. Support varies by model, app version and region.
                  Allow the types you want that app to write.
                </li>
                <li>
                  In Health Connect, check that readings appear for your date. Allow Daybloom to read the same
                  types, then review them here.
                </li>
              </ol>
              <p>
                If sharing is missing, use an exported CSV or enter steps. Daybloom never pairs with a watch.
                Watch values can be estimates.
              </p>
            </details>
          </section>
          <section className={styles.card}>
            <h2>{supported ? 'File or manual entry' : 'Enter steps by hand'}</h2>
            {supported && upload}
            <details>
              <summary>CSV format · up to 2 MB</summary>
              <p>
                Use one row per day, a date in YYYY-MM-DD format and at least one measurement. Include the
                unit in the column name.
              </p>
              <code>date,steps,distance (m),sleep (minutes)</code>
              <p>
                Other supported columns include active calories, total calories, heart rate, resting heart
                rate, HRV, blood oxygen, exercise minutes and weight (kg).
              </p>
            </details>
            <form
              className={styles.actions}
              onSubmit={(e) => {
                e.preventDefault()
                cancel()
                const draft = manualSteps(day, steps)
                if (!draft || disabled || !inRange) {
                  setMessage('Enter a whole number from 0 to 300,000 for a valid day.')
                  return
                }
                setReview(draft)
              }}
            >
              <label className={styles.field}>
                Steps · {shortDate(day)}
                <input
                  inputMode="numeric"
                  maxLength={6}
                  value={steps}
                  disabled={disabled}
                  placeholder="Enter total"
                  onChange={(e) => {
                    cancel()
                    setSteps(e.target.value)
                  }}
                />
              </label>
              <Button tone="outline" type="submit" disabled={disabled || !inRange}>
                Review steps
              </Button>
            </form>
          </section>
          {busy && (
            <div className={styles.notice} role="status">
              Reading…
              <Button tone="text" onClick={cancel}>
                Cancel
              </Button>
            </div>
          )}
          {message && (
            <p className={styles.notice} role="status">
              {message}
            </p>
          )}
          {review && result && !sample && !result.added && (
            <p role="status" className={styles.notice}>
              {result.error || result.held + ' already recorded. Your saved values are unchanged.'}
            </p>
          )}
          {review && result && !sample && result.added > 0 && (
            <dialog
              ref={preview}
              onCancel={(e) => {
                e.preventDefault()
                cancel()
              }}
              className={styles.review}
              aria-labelledby="review-readings"
            >
              <div className={styles.card}>
                <h2 tabIndex={-1} id="review-readings">
                  Review import
                </h2>
                <p>Existing check-ins stay as you entered them. Only new daily readings are added.</p>
                {result.error && <p role="alert">{result.error}</p>}
                {!!review.skipped && (
                  <p>{review.skipped} incomplete, duplicate, conflicting or future entries skipped.</p>
                )}
                {result.held > 0 && <p>{result.held} already recorded. We’ll keep the earlier values.</p>}
                {result.accepted.length > 0 && (
                  <Readings records={result.accepted} selection={{ excluded, toggle }} />
                )}
                {result.water !== undefined && (
                  <label className={styles.choose}>
                    <input
                      type="checkbox"
                      checked={!excluded.has('water')}
                      onChange={() => toggle('water')}
                    />
                    Include Hydration · {waterAmount(result.water)} · {review.day}
                  </label>
                )}
                {review.notes?.map((note, i) => (
                  <small key={i}>{note}</small>
                ))}
                <div className={styles.actions}>
                  {quantity > 0 && (
                    <Button onClick={save}>
                      <Check aria-hidden="true" size={18} />
                      Add {quantity} to journal
                    </Button>
                  )}
                  <Button tone="outline" onClick={cancel}>
                    Discard
                  </Button>
                </div>
              </div>
            </dialog>
          )}
          {last && !sample && (
            <div className={styles.notice} role="status">
              {canUndo ? (
                <>
                  <span>{last.added} added to your journal.</span>
                  <Button
                    tone="outline"
                    onClick={() => {
                      update((d) => undoImport(d, last))
                      cancel()
                      setLast(undefined)
                      setMessage('Import undone.')
                    }}
                  >
                    <Undo2 size={17} aria-hidden="true" />
                    Undo import
                  </Button>
                </>
              ) : (
                <span>Your journal changed. Review your saved readings.</span>
              )}
            </div>
          )}
        </div>
        <div className={styles.column}>
          {removed && !sample && saved?.records === removed.remaining && (
            <div role="status" className={styles.notice}>
              <span>Reading removed.</span>
              <Button
                tone="outline"
                onClick={() => {
                  replaceHistory(removed.remaining, removed.prior)
                  setRemoved(undefined)
                }}
              >
                Undo removal
              </Button>
            </div>
          )}
          <History records={saved?.records ?? []} today={today} remove={sample ? undefined : remove} />
        </div>
      </div>
    </div>
  )
}
