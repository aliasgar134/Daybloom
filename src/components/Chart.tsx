import { useState } from 'react'
import { duration, formatDate } from '../lib/dates.ts'
import { trend } from '../lib/stats.ts'

export type Point = { label: string; day: string; value?: number }
export function Chart({
  points,
  week,
  onDate,
  tint = 'green',
  format = duration,
  goal,
  description = 'Screen time',
}: {
  points: Point[]
  week: boolean
  onDate?: (day: string) => void
  tint?: string
  format?: (n: number) => string
  goal?: number
  description?: string
}) {
  const [hover, setHover] = useState<number | undefined>(undefined)
  const [pinned, pin] = useState<number | undefined>(undefined)
  const [cursor, setCursor] = useState(0)
  const active = hover ?? pinned
  const ceiling = trend([...points.map((p) => p.value), goal], week ? 180 : 30)
  const chosen = active === undefined ? null : points[active]
  const text = (p: Point) =>
    (p.day ? formatDate(p.day, { weekday: 'short', month: 'short', day: 'numeric' }) : p.label) +
    ' · ' +
    (p.value == null ? 'No log' : format(p.value))
  return (
    <div
      className={`chart ${week ? 'week' : 'hour'} ${tint}`}
      onMouseLeave={() => setHover(undefined)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          pin(undefined)
          setHover(undefined)
        }
      }}
    >
      <div className="chart-grid" aria-hidden="true">
        {[3, 2, 1, 0].map((n) => (
          <div key={n} style={{ bottom: (n * 100) / 3 + '%' }}>
            <span>{n === 0 ? '0' : format(Math.round((ceiling * n) / 3))}</span>
          </div>
        ))}
      </div>
      <div className="chart-bars" role="group" aria-label={description}>
        {points.map((p, i) => (
          <button
            key={i}
            type="button"
            className={active === i ? 'bar selected' : 'bar'}
            aria-label={text(p) + (onDate ? ' · Open day' : '')}
            tabIndex={i === Math.min(cursor, points.length - 1) ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                pin(undefined)
                setHover(undefined)
                return
              }
              const last = points.length - 1
              const next =
                e.key === 'ArrowLeft'
                  ? Math.max(0, i - 1)
                  : e.key === 'ArrowRight'
                    ? Math.min(last, i + 1)
                    : e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? last
                        : null
              if (next == null) return
              e.preventDefault()
              e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button.bar')[next]?.focus()
            }}
            onMouseEnter={() => setHover(i)}
            onFocus={(e) => {
              setCursor(i)
              if (CSS.supports('selector(:focus-visible)') && e.target.matches(':focus-visible')) setHover(i)
            }}
            onClick={() => {
              if (p.day && onDate) onDate(p.day)
              else {
                setHover(undefined)
                pin(pinned === i ? undefined : i)
              }
            }}
          >
            <span
              className={`bar-fill ${p.value == null ? 'absent' : p.value / ceiling > 0.54 ? 'tall' : p.value / ceiling > 0.26 ? 'mid' : 'low'}`}
              style={{
                height: p.value === undefined ? '3px' : (p.value / ceiling) * 100 + '%',
                minHeight: p.value ? '3px' : '0px',
              }}
            />
            {(week || [0, 6, 12, 18, 23].includes(i)) && <span className="chart-label">{p.label}</span>}
          </button>
        ))}
        {chosen && active !== undefined && (
          <div
            role="tooltip"
            className="chart-tooltip"
            style={{
              left: `clamp(54px, ${((active + 0.5) / points.length) * 100}%, 100% - 53px)`,
              bottom: ((chosen.value || 0) / ceiling) * 100 + '%',
            }}
          >
            {text(chosen)}
          </div>
        )}
      </div>
    </div>
  )
}
