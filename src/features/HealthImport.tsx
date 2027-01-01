import { useEffect, useState } from 'react'
import { ChevronDown, HeartPulse } from 'lucide-react'
import { device } from '../lib/device.ts'
import { duration, prettyCount, waterAmount } from '../lib/dates.ts'
import type { Health } from '../lib/model.ts'
import { Button, LinkButton } from '../components/common.tsx'

type Totals = Pick<Health, 'steps' | 'water' | 'sleep'>
type Response = Totals & { date?: string; error?: 'permission' | 'unavailable' }
const rows = [
  { key: 'steps', label: 'Steps', max: 300000, format: prettyCount },
  { key: 'sleep', label: 'Sleep', max: 1440, format: duration },
  { key: 'water', label: 'Hydration', max: 30000, format: waterAmount },
] as const
const unavailable = 'Couldn’t read Health Connect. Check access or enter your totals by hand.'

export function HealthImport({ day, onFill }: { day: string; onFill: (totals: Totals) => void }) {
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [values, setValues] = useState<Totals>({})
  const [include, setInclude] = useState<Totals>({})
  useEffect(() => {
    if (!pending) return
    function receive(event: Event) {
      const info = (event as CustomEvent<Response>).detail
      if (!info || (info.date && day !== info.date)) return
      setPending(false)
      const readings: Totals = {}
      for (const row of rows) {
        const n = info[row.key]
        if (n != null && Number.isInteger(n) && n >= 0 && n <= row.max) readings[row.key] = n
      }
      setValues(readings)
      setInclude(readings)
      setNotice(
        info.error === 'permission'
          ? 'No permission granted. You can still log your day by hand.'
          : Object.keys(readings).length
            ? info.error
              ? 'Some totals were unavailable. Choose what to use.'
              : 'Choose the totals you want to use.'
            : info.error
              ? unavailable
              : 'No readings found. Check app permissions and your health data for this day.',
      )
    }
    window.addEventListener('bloom-health', receive)
    const timeout = setTimeout(() => {
      setPending(false)
      setNotice(unavailable)
    }, 120000)
    return () => {
      window.removeEventListener('bloom-health', receive)
      clearTimeout(timeout)
    }
  }, [day, pending])
  function read() {
    setNotice('')
    setPending(true)
    setValues({})
    setInclude({})
    // Run after React subscribes, including on devices that reply immediately.
  }
  useEffect(() => {
    if (pending)
      try {
        device?.importHealth(day)
      } catch {
        setPending(false)
        setNotice(unavailable)
      }
  }, [pending, day])
  const found = Object.keys(values).length > 0
  return (
    <details className="health-import">
      <summary>
        <HeartPulse size={18} />
        Import from Health Connect
        <ChevronDown size={17} />
      </summary>
      <p>
        Review steps and drinks for this day, plus sleep from 6 pm the night before to noon. Only the totals
        you allow are read. Hydration includes all logged drinks.
      </p>
      {notice && <p role="status">{notice}</p>}
      {found && (
        <div className="reading-options">
          {rows.map((row) => {
            const value = values[row.key]
            return value == null ? null : (
              <label key={row.key}>
                <input
                  type="checkbox"
                  checked={include[row.key] != null}
                  onChange={(e) =>
                    setInclude({ ...include, [row.key]: e.target.checked ? value : undefined })
                  }
                />
                {row.label} <strong>{row.format(value)}</strong>
              </label>
            )
          })}
        </div>
      )}
      <div className="actions">
        {found ? (
          <Button
            className="small"
            disabled={Object.values(include).every((x) => x == null)}
            onClick={() => {
              onFill(include)
              setValues({})
              setNotice('Fields filled in. Review them below, then save the check-in.')
            }}
          >
            Fill check-in
          </Button>
        ) : (
          <Button className="small" disabled={pending} onClick={read}>
            {pending ? 'Reading…' : 'Read totals'}
          </Button>
        )}
        <LinkButton arrow={false} onClick={() => device?.healthSettings()}>
          Manage access
        </LinkButton>
      </div>
    </details>
  )
}
