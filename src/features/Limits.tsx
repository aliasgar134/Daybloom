import { useEffect, useState } from 'react'
import { Bell, Check, ChevronRight, Clock3, Pause, Plus, Timer, Wind } from 'lucide-react'
import {
  Button,
  CardTitle,
  DeleteControl,
  IconButton,
  LinkButton,
  Progress,
  Sheet,
} from '../components/common.tsx'
import { AppIcon } from '../components/AppIcon.tsx'
import { useApp, type Panel } from '../lib/context.tsx'
import { newId, type UsageApp } from '../lib/model.ts'
import { countdown, duration } from '../lib/dates.ts'
import { limitStats, matches, type AppLimit } from '../lib/limits.ts'
import { device } from '../lib/device.ts'
export function LimitsCard() {
  const { open, data, update, today, status, sample, alerts } = useApp()
  const { limits } = data
  const [details, show] = useState(false)
  const canNotify = !!device?.limitWatch && !sample && status === 'connected' && limits.some((l) => l.pkg)
  return (
    <section className="card info-card limits">
      <CardTitle
        icon={Timer}
        tone="green"
        title="Daily app limits"
        aside={
          <IconButton label="Add app limit" className="outlined" onClick={() => open({ kind: 'limit' })}>
            <Plus size={17} />
          </IconButton>
        }
      />
      {limits.length ? (
        <div className="budget-grid">
          {limits.map((l) => {
            const { minutes, reached, known, left } = limitStats(l, data.usage[today])
            return (
              <button className="app-limit" key={l.id} onClick={() => open({ kind: 'limit', limit: l })}>
                <AppIcon app={l} size={32} />
                <span>
                  <span className="spread">
                    <strong>
                      <span className="sr-only">Edit limit for </span>
                      {l.name}
                    </strong>
                    <span>
                      {known ? duration(minutes) : '—'} / {duration(l.minutes)}
                    </span>
                  </span>
                  <Progress total={l.minutes} value={minutes} tone={reached ? 'orange' : 'green'} />
                  <small>
                    {!known
                      ? 'No app time logged today'
                      : left < 0
                        ? duration(-left) + ' over today'
                        : reached
                          ? 'Limit reached'
                          : left > 0
                            ? duration(left) + ' left today'
                            : 'No use logged'}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            )
          })}
        </div>
      ) : (
        <p className="subtle">Choose an app and a daily time limit. Try reducing it by five minutes first.</p>
      )}
      <div className="row-actions-inline">
        <LinkButton onClick={() => open({ kind: 'limit' })} arrow={false}>
          <Plus size={15} />
          Set a limit
        </LinkButton>
        <LinkButton onClick={() => open({ kind: 'pause' })} arrow={false}>
          <Wind size={16} />
          Take a minute
        </LinkButton>
      </div>
      {canNotify && (
        <div className="notification-opt">
          {alerts ? (
            <label>
              <input
                type="checkbox"
                checked={data.limitReminders}
                onChange={(e) => update((d) => ({ ...d, limitReminders: e.target.checked }))}
              />
              Background limit alerts
            </label>
          ) : (
            <LinkButton arrow={false} onClick={() => open({ kind: 'settings' })}>
              <Bell size={15} />
              Set up notifications
            </LinkButton>
          )}
          <p className="hint">
            If enabled, Android checks limits on tracked apps about every 15 minutes. Battery settings may
            delay alerts.
          </p>
        </div>
      )}
      <button className="fine-toggle" aria-expanded={details} onClick={() => show(!details)}>
        How do limits work?
      </button>
      {details && (
        <p className="fine-note">
          Daybloom compares today’s usage with your limits whenever it syncs. It can remind you to take a
          break. To block an app, use Android Settings → Digital Wellbeing → App timers, if available.
        </p>
      )}
    </section>
  )
}
function recentApps(usage: ReturnType<typeof useApp>['data']['usage']) {
  const seen = new Map<string, UsageApp>()
  for (const day of Object.keys(usage).sort().reverse().slice(0, 14)) {
    for (const app of usage[day].apps) {
      const id = app.pkg || app.name.toLowerCase().trim()
      if (!seen.has(id)) seen.set(id, app)
    }
  }
  return [...seen.values()]
}
export function LimitSheet({ limit, app }: Extract<Panel, { kind: 'limit' }>) {
  const { data, today, update, close, toast } = useApp()
  const options = recentApps(data.usage)
  const initial = limit || app
  const [selected, pick] = useState(
    initial ? options.findIndex((a) => matches(a, initial)) : options.length ? 0 : -1,
  )
  const [custom, write] = useState(initial?.name || '')
  const [value, set] = useState(String(limit?.minutes ?? 30))
  const [error, err] = useState('')
  const chosen = options[selected] || {
    name: custom.trim(),
    pkg: initial && custom.trim() === initial.name ? initial.pkg : undefined,
  }
  const existing = data.limits.find((l) => matches(chosen, l))
  const id = existing?.id || limit?.id
  const preview: AppLimit = { id: id || '', name: chosen.name, minutes: Number(value), pkg: chosen.pkg }
  const { known, minutes } = limitStats(preview, data.usage[today])
  function save() {
    if (!chosen.name) return err('Choose an app or enter its name.')
    if (!existing && data.limits.length >= 200) return err('Remove an old limit first.')
    const next = { ...preview, id: id || newId() }
    update((d) => ({ ...d, limits: [...d.limits.filter((l) => l.id !== id), next] }))
    close()
    toast('Daily limit saved')
  }
  function remove(l: AppLimit) {
    update((d) => ({ ...d, limits: d.limits.filter((x) => x.id !== l.id) }))
    close()
    toast('Limit removed', () => update((d) => ({ ...d, limits: [...d.limits, l] })))
  }
  return (
    <Sheet title={limit ? 'Edit app limit' : 'Daily app limit'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {limit ? (
          <div className="with-icon limit-intro">
            <AppIcon app={limit} size={34} />
            <strong>{limit.name}</strong>
          </div>
        ) : (
          <>
            {options.length > 0 && (
              <label>
                Recently used apps
                <select
                  value={selected}
                  onChange={(e) => {
                    const i = Number(e.target.value)
                    pick(i)
                    write('')
                    set(
                      String(
                        i === -1 ? 30 : (data.limits.find((l) => matches(l, options[i]))?.minutes ?? 30),
                      ),
                    )
                  }}
                >
                  {options.map((a, i) => (
                    <option key={i} value={i}>
                      {a.name}
                    </option>
                  ))}
                  <option value={-1}>Other app</option>
                </select>
              </label>
            )}
            {selected < 0 && (
              <label>
                App name
                <input
                  value={custom}
                  onChange={(e) => write(e.target.value)}
                  maxLength={180}
                  placeholder="Match the name in your app log"
                  required
                />
              </label>
            )}
          </>
        )}
        <label>
          Daily minutes
          <input
            type="number"
            min={0}
            max={1440}
            step={1}
            inputMode="numeric"
            value={value}
            required
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <div className="chips">
          {[0, 15, 30, 45, 60, 90].map((n) => (
            <button type="button" key={n} aria-pressed={value === String(n)} onClick={() => set(String(n))}>
              {duration(n)}
            </button>
          ))}
        </div>
        {known && (
          <p className="fine-note">
            Today’s use · {duration(minutes)}
            {existing && !limit ? ' · Saving updates your existing limit.' : ''}
          </p>
        )}
        <p className="hint">
          Zero minutes means you want a day away from this app. Limits give reminders and never block access.
          Background alerts require an app selected from Android usage.
        </p>
        {device?.appTimer && chosen.pkg && (
          <LinkButton arrow={false} onClick={() => device?.appTimer?.(chosen.pkg!)}>
            <Clock3 size={16} />
            Open Android app timer settings
          </LinkButton>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-footer">
          {existing && <DeleteControl onDelete={() => remove(existing)} />}
          <Button type="submit">Save limit</Button>
        </div>
      </form>
    </Sheet>
  )
}
export function PauseGuide({ done }: { done?: () => void }) {
  const [until, set] = useState(0)
  const [left, tick] = useState(60)
  const [started, start] = useState(false)
  useEffect(() => {
    if (!until) return
    function update() {
      const remain = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      tick(remain)
      if (remain === 0) set(0)
    }
    const id = setInterval(update, 250)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', update)
    }
  }, [until])
  const text = !left
    ? 'Choose what you want to do next. You can put your phone down, stretch or come back later.'
    : left > 40
      ? 'Unclench your jaw and relax your shoulders. Breathe at a comfortable pace.'
      : left > 20
        ? 'Notice the urge without acting on it. Is it steady, growing or fading?'
        : 'Think of one small thing you would like to do away from your screen.'
  return (
    <div className="pause-guide">
      <div className={'pause-garden ' + (until ? 'growing' : '')}>
        <Wind size={32} />
        <strong>{countdown(left)}</strong>
      </div>
      <p aria-live="polite" className="subtle">
        {text}
      </p>
      {left === 0 && done ? (
        <Button onClick={done}>
          <Check size={17} />
          Done
        </Button>
      ) : (
        <Button
          tone="soft"
          onClick={() => {
            if (until) set(0)
            else {
              start(true)
              set(Date.now() + (left || 60) * 1000)
              tick(left || 60)
            }
          }}
        >
          {until ? <Pause size={16} /> : <Wind size={16} />}
          {until ? 'Pause' : !started ? 'Start a minute' : left === 0 ? 'Start again' : 'Resume'}
        </Button>
      )}
    </div>
  )
}
export function PauseSheet() {
  const { close, open } = useApp()
  return (
    <Sheet title="Take a minute">
      <div className="form">
        <PauseGuide done={close} />
        <div className="form-footer">
          <LinkButton arrow={false} onClick={() => open({ kind: 'focus', minutes: 10 })}>
            Set a 10-minute focus timer
          </LinkButton>
          <Button tone="text" onClick={close}>
            Close
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
