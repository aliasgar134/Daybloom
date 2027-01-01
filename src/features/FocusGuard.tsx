import { useEffect, useState, type ReactNode } from 'react'
import { Clock3, Hourglass, ShieldCheck } from 'lucide-react'
import { Button, CardTitle, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { type AppLimit } from '../lib/limits.ts'
import type { Data } from '../lib/model.ts'
import {
  applyDue,
  askBreak,
  breakMinuteOptions,
  cancelAsk,
  confirmBreak,
  endBreak,
  extendBreak,
  extensionMinuteOptions,
  initialFocus,
  maxExtensionsPerBreak,
  override,
  resolveFocus,
  undoPending,
  type FocusState,
} from '../lib/focusRules.ts'
import { describeCorrelation, correlate, focusDay, focusSleepPairs } from '../lib/focusScore.ts'
import { dayOf } from '../lib/focusRules.ts'

const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

/** Applies what is due and keeps the stored state in step with the clock. Returns the same
 * object when nothing changes, so a periodic run does not re-render needlessly. */
export function housekeep(d: Data, now: number): Data {
  const before = d.focus ?? initialFocus()
  const resolved = resolveFocus(before, now)
  const due = applyDue(resolved, now, d.limits)
  const changed =
    JSON.stringify(due.state) !== JSON.stringify(before) || due.limits !== d.limits
  return changed ? { ...d, focus: due.state, limits: due.limits } : d
}

function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

function limitName(limits: AppLimit[], id: string, next: AppLimit | null) {
  return limits.find((l) => l.id === id)?.name ?? next?.name ?? 'a limit'
}

export function FocusGuard() {
  const { data, update, toast } = useApp()
  const now = useNow(1000)
  const [minutes, setMinutes] = useState<number>(10)
  const [answer, setAnswer] = useState('')
  const [reason, setReason] = useState('')

  // On load, and every 15 seconds, bring the stored state in line with the clock.
  useEffect(() => {
    update((d) => housekeep(d, Date.now()))
    const id = setInterval(() => update((d) => housekeep(d, Date.now())), 15_000)
    return () => clearInterval(id)
  }, [update])

  const state: FocusState = resolveFocus(data.focus ?? initialFocus(), now)
  const say = (text: string) => {
    setReason(text)
    if (text) toast(text)
  }

  function ask() {
    const r = askBreak(data.focus ?? initialFocus(), Date.now(), minutes)
    if (!r.ok) return say(r.reason)
    setAnswer('')
    say('Wait for the countdown, then answer the question to start your break.')
    update((d) => {
      const res = askBreak(resolveFocus(d.focus ?? initialFocus(), Date.now()), Date.now(), minutes)
      return res.ok ? { ...d, focus: res.state } : d
    })
  }
  function confirm() {
    const n = Number(answer)
    const r = confirmBreak(data.focus ?? initialFocus(), Date.now(), n)
    if (!r.ok) return say(r.reason)
    setAnswer('')
    say('Break started.')
    update((d) => {
      const res = confirmBreak(d.focus ?? initialFocus(), Date.now(), n)
      return res.ok ? { ...d, focus: res.state } : d
    })
  }
  function extend(by: number) {
    const r = extendBreak(data.focus ?? initialFocus(), Date.now(), by)
    if (!r.ok) return say(r.reason)
    say(`Break extended by ${by} minutes.`)
    update((d) => {
      const res = extendBreak(d.focus ?? initialFocus(), Date.now(), by)
      return res.ok ? { ...d, focus: res.state } : d
    })
  }
  function stopBreak() {
    say('Break ended.')
    update((d) => ({ ...d, focus: endBreak(d.focus ?? initialFocus(), Date.now()) }))
  }
  function cancel() {
    say('Break request cancelled.')
    update((d) => ({ ...d, focus: cancelAsk(d.focus ?? initialFocus(), Date.now()) }))
  }
  function access(kind: 'emergency' | 'essential') {
    say(`${kind === 'emergency' ? 'Emergency' : 'Essential'} access started for 10 minutes. It is logged.`)
    update((d) => ({ ...d, focus: override(d.focus ?? initialFocus(), Date.now(), kind) }))
  }
  function undo(id: string) {
    say('Loosening cancelled. The limit stays as it was.')
    update((d) => ({ ...d, focus: undoPending(d.focus ?? initialFocus(), id) }))
  }

  const waitLeft = state.mode === 'asking' ? Math.max(0, Math.ceil(((state.confirmAt ?? 0) - now) / 1000)) : 0
  const pending = state.pending
  let body: ReactNode
  if (state.mode === 'guarded') {
    body = (
      <>
        <p className="subtle">
          Focus is guarded. Breaks need a short wait and a quiz, and they end on their own.
        </p>
        <div className="form-row">
          <label>
            Break length
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              {breakMinuteOptions.map((m) => (
                <option key={m} value={m}>
                  {m} minutes
                </option>
              ))}
            </select>
          </label>
          <Button tone="soft" onClick={ask}>
            <Hourglass size={16} /> Ask for a break
          </Button>
        </div>
      </>
    )
  } else if (state.mode === 'asking') {
    body = (
      <>
        <p>
          Your {state.askMinutes}-minute break starts after the wait and a correct answer.{' '}
          {waitLeft > 0 ? `Wait ${waitLeft} more seconds.` : 'You can answer now.'}
        </p>
        <div className="form-row">
          <label>
            {state.quiz?.question}
            <input
              type="number"
              inputMode="numeric"
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              aria-describedby="break-quiz-hint"
            />
          </label>
          <Button onClick={confirm} disabled={waitLeft > 0 || answer.trim() === ''}>
            Start break
          </Button>
          <Button tone="text" onClick={cancel}>
            Cancel
          </Button>
        </div>
        <p id="break-quiz-hint" className="hint">Type the number. A wrong answer keeps the request open.</p>
      </>
    )
  } else if (state.mode === 'break') {
    const left = Math.max(0, Math.ceil(((state.endsAt ?? 0) - now) / 60_000))
    const extensionsLeft = maxExtensionsPerBreak - (state.extensions ?? 0)
    body = (
      <>
        <p>
          Break until {clock(state.endsAt ?? now)} · {left} min left. It returns to guarded focus by itself.
        </p>
        <div className="form-row">
          {extensionsLeft > 0 &&
            extensionMinuteOptions.map((m) => (
              <Button key={m} tone="soft" onClick={() => extend(m)}>
                +{m} min
              </Button>
            ))}
          <Button tone="text" onClick={stopBreak}>
            End break now
          </Button>
        </div>
        <p className="hint">
          {extensionsLeft > 0 ? `${extensionsLeft} extension${extensionsLeft === 1 ? '' : 's'} left for this break.` : 'No extensions left for this break.'}
        </p>
      </>
    )
  } else {
    body = (
      <p>
        {state.overrideReason === 'essential' ? 'Essential' : 'Emergency'} access until {clock(
          (state.overrides.at(-1) ?? now) + 10 * 60_000,
        )}. Only the time is logged.
      </p>
    )
  }

  return (
    <section className="focus-guard" aria-labelledby="focus-guard-title">
      <h3 id="focus-guard-title">
        <ShieldCheck size={18} /> Focus guard
      </h3>
      {body}
      {state.mode !== 'override' && (
        <div className="form-row">
          <Button tone="text" onClick={() => access('emergency')}>
            Emergency access
          </Button>
          <Button tone="text" onClick={() => access('essential')}>
            Essential access
          </Button>
        </div>
      )}
      <p className="hint">
        Emergency and essential access are always available. They are logged by time only. Daybloom never locks Android
        settings or stops an app from being removed. Android usage limits are reminders in Daybloom: they cannot block
        other apps on this phone.
      </p>
      {reason && (
        <p role="status" className="hint">
          {reason}
        </p>
      )}
      {pending.length > 0 && (
        <div className="pending-list">
          <h4>Loosening waiting to take effect</h4>
          <ul>
            {pending.map((p) => (
              <li key={p.id}>
                <span>
                  {limitName(data.limits, p.limitId, p.next)}: {p.next ? 'a looser limit' : 'removal'} at {clock(p.effectiveAt)}
                </span>{' '}
                <IconButton label={`Undo loosening for ${limitName(data.limits, p.limitId, p.next)}`} onClick={() => undo(p.id)}>
                  <Clock3 size={14} /> Undo
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

/** Accessible hour strip for one app: a labelled image plus the peak hour as text. */
export function HourStrip({ hourly, name }: { hourly?: number[]; name: string }) {
  if (!hourly || hourly.length !== 24) return <span className="hint">Hourly unknown</span>
  const peak = Math.max(...hourly)
  const peakHour = hourly.indexOf(peak)
  const label =
    `${name} by hour: ` +
    hourly.map((m, h) => (m > 0 ? `${String(h).padStart(2, '0')}:00 ${m} min` : null)).filter(Boolean).join(', ')
  return (
    <div className="hour-strip" role="img" aria-label={label || `${name}: no time in any hour`}>
      {hourly.map((m, h) => (
        <span key={h} className="hour-cell" style={{ height: `${peak ? Math.max(2, Math.round((m / peak) * 24)) : 2}px` }} />
      ))}
      <small className="hint">Peak {String(peakHour).padStart(2, '0')}:00 · {peak} min</small>
    </div>
  )
}

/** Focus score for today and the sleep association over the last 30 days. */
export function FocusScoreCard() {
  const { data, today } = useApp()
  const day = focusDay(data, today)
  const stamps: string[] = []
  const base = new Date(today + 'T12:00:00')
  for (let i = 0; i < 30; i++) {
    const d = new Date(base)
    d.setDate(base.getDate() - i)
    stamps.push(dayOf(d.getTime()))
  }
  const sleep = correlate(focusSleepPairs(data, stamps))
  const why: Record<string, string> = {
    'no-phone-data': 'No phone time for today, so no score.',
    'no-labels': 'Label your apps as productive, neutral or distracted to get a score.',
    'no-focus-and-no-distraction': 'No focus or distracted time logged today.',
  }
  return (
    <section className="card focus-score" aria-labelledby="focus-score-title">
      <CardTitle title="Focus score" icon={ShieldCheck} tone="purple" />
      <h3 id="focus-score-title" className="sr-only">Focus score</h3>
      {day.score !== null ? (
        <p>
          <strong>{day.score}</strong> / 100 · {day.focusedMinutes} focused min, {day.distractedMinutes} distracted min.
          The score is 100 × focused ÷ (focused + distracted). It is a personal guide, not a measure of health.
        </p>
      ) : (
        <p className="subtle">{why[day.reason ?? ''] ?? 'Not enough data for a score.'}</p>
      )}
      <p className="hint">{describeCorrelation(sleep, 'Sleep and focus score, same day')}</p>
    </section>
  )
}
