import { useMemo, useRef, useState } from 'react'
import { CalendarPlus, FileText, Upload } from 'lucide-react'
import { Button, Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate } from '../lib/dates.ts'
import { applyIcsImport, planIcsImport } from '../lib/icsImport.ts'
import { exportIcs } from '../lib/ics.ts'
import { exportCalendar } from '../lib/device.ts'

// Calendar import: a real preview of what a file would add, a duplicate count
// against the tasks already stored, and an explicit confirm before anything is
// written. Based on Tiqo's calendar import screen (Tiqotiqo/Tiqo @ 96a1ae6,
// GPL-3.0-only) with Daybloom's own task shape.
export function CalendarImportSheet() {
  const { data, today, update, toast, close, sample } = useApp()
  const [raw, setRaw] = useState('')
  const [days, setDays] = useState(60)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const plan = useMemo(() => {
    if (!raw.trim()) return null
    try {
      return planIcsImport(raw, data.tasks, today, { days })
    } catch {
      return null
    }
  }, [raw, data.tasks, today, days])
  const preview = plan ? plan.add.slice(0, 8) : []

  async function readFile(file: File) {
    if (file.size > 2_000_000) return setError('That file is too large to read here.')
    try {
      const text = await file.text()
      if (!/BEGIN:VCALENDAR/i.test(text)) return setError('That file does not look like a calendar (.ics).')
      setRaw(text)
      setError('')
    } catch {
      setError('Couldn’t read that file. Check the file and try again.')
    }
  }

  return (
    <Sheet title="Import a calendar">
      <div className="form">
        <p className="hint small">
          Choose an <code>.ics</code> file exported from another calendar, or paste its text. You’ll see what would be
          added before anything is saved.
        </p>
        <div className="row-actions-inline">
          <Button tone="soft" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Choose file
          </Button>
          <input
            hidden
            ref={fileRef}
            type="file"
            accept=".ics,text/calendar"
            aria-label="Calendar file"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) readFile(file)
              e.target.value = ''
            }}
          />
          <label className="inline-field">
            Next
            <input
              type="number"
              min={1}
              max={370}
              step={1}
              value={days}
              aria-label="Import window in days"
              onChange={(e) => setDays(Math.max(1, Math.min(370, Math.round(Number(e.target.value) || 60))))}
            />
            days
          </label>
        </div>
        <label>
          Or paste calendar text
          <textarea
            rows={4}
            value={raw}
            aria-label="Calendar text"
            placeholder="BEGIN:VCALENDAR…"
            onChange={(e) => {
              setRaw(e.target.value)
              setError('')
            }}
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {plan && (
          <section className="import-preview" aria-label="Import preview">
            {plan.error && <p className="error small">{plan.error}</p>}
            <div className="spread">
              <h3>
                <FileText size={16} /> {plan.events} event{plan.events === 1 ? '' : 's'} read
              </h3>
              <span className="pill tiny">{plan.add.length} new</span>
            </div>
            {plan.add.length > 0 ? (
              <>
                <p className="hint small">
                  {formatDate(plan.first, { month: 'short', day: 'numeric' })} to{' '}
                  {formatDate(plan.last, { month: 'short', day: 'numeric' })}
                  {plan.add.length > preview.length ? ` · first ${preview.length} shown` : ''}
                </p>
                <ul className="import-list">
                  {preview.map((t) => (
                    <li key={t.id}>
                      <strong>{t.title}</strong>
                      <small>
                        {formatDate(t.day, { weekday: 'short', month: 'short', day: 'numeric' })}
                        {t.time ? ` · ${t.time}` : ' · all day'}
                        {t.notes ? ` · ${t.notes.split('\n')[0].slice(0, 40)}` : ''}
                      </small>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="hint small">Nothing new in this window — every event is already in your tasks.</p>
            )}
            <ul className="hint small import-notes">
              {plan.duplicates > 0 && <li>{plan.duplicates} already in your tasks (same event, same time).</li>}
              {plan.outsideWindow > 0 && (
                <li>
                  {plan.outsideWindow} event{plan.outsideWindow === 1 ? '' : 's'} fall outside the next {days} days.
                </li>
              )}
              {plan.unresolved > 0 && (
                <li>
                  {plan.unresolved} event{plan.unresolved === 1 ? '' : 's'} skipped: the start time is unreadable or uses a
                  time zone this device does not know. Nothing was guessed.
                </li>
              )}
              {plan.unknownDuration > 0 && (
                <li>
                  {plan.unknownDuration} timed event{plan.unknownDuration === 1 ? ' has' : 's have'} no end time in the file;
                  they get a 30-minute placeholder marked in the notes.
                </li>
              )}
              {plan.withoutUid > 0 && (
                <li>
                  {plan.withoutUid} event{plan.withoutUid === 1 ? ' has' : 's have'} no UID, so they were matched to existing
                  tasks by title and time.
                </li>
              )}
              {plan.truncated && <li>The file is larger than the import limit; the first part was read.</li>}
            </ul>
          </section>
        )}
        <div className="form-footer">
          <Button tone="pale" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={!plan || !plan.add.length}
            onClick={() => {
              if (!plan || sample) return toast('Sample space is read-only.')
              const next = applyIcsImport(data.tasks, plan)
              const added = next.length - data.tasks.length
              update((d) => ({ ...d, tasks: applyIcsImport(d.tasks, plan) }))
              close()
              toast(`${added} task${added === 1 ? '' : 's'} imported`, () =>
                update((d) => ({ ...d, tasks: d.tasks.filter((t) => !plan.add.some((p) => p.id === t.id)) })),
              )
            }}
          >
            <CalendarPlus size={16} /> Add {plan?.add.length ?? 0} task{plan?.add.length === 1 ? '' : 's'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

export function CalendarExportButton() {
  const { data, toast, sample } = useApp()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      tone="outline"
      className="small"
      disabled={busy || sample}
      onClick={() => {
        setBusy(true)
        try {
          exportCalendar(exportIcs(data.tasks.filter((t) => t.day && !t.template)))
          toast('Calendar file saved')
        } catch {
          toast('Couldn’t save the calendar file.')
        } finally {
          setBusy(false)
        }
      }}
    >
      Export .ics
    </Button>
  )
}
