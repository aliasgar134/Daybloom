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
import {
  dayNames,
  defaultReleaseMinutes,
  limitDays,
  limitDecision,
  limitRules,
  limitStats,
  matches,
  ruleFor,
  scheduleText,
  windowText,
  type AppLimit,
  type LimitRule,
  type LimitSupport,
} from '../lib/limits.ts'
import { device, limitSupport } from '../lib/device.ts'
import { FocusGuard, ReplacementCards } from './FocusGuard.tsx'
import { classifyChange, queueWeaken, resolveFocus, initialFocus } from '../lib/focusRules.ts'
export function LimitsCard() {
  const { open, data, update, today, status, sample, alerts } = useApp()
  const { limits } = data
  const [details, show] = useState(false)
  const support = limitSupport()
  const canNotify = !!device?.limitWatch && !sample && status === 'connected' && limits.some((l) => l.pkg)
  return (
    <section className="card info-card limits">
      <CardTitle
        icon={Timer}
        tone="green"
        title="Daily app limits"
        aside={
          <span className="row-actions">
            <Button tone="soft" aria-pressed={!!data.minimalView} onClick={() => update((d) => ({ ...d, minimalView: !d.minimalView }))}>
              {data.minimalView ? 'Show all tools' : 'Minimal view'}
            </Button>
            <IconButton label="Add app limit" className="outlined" onClick={() => open({ kind: 'limit' })}>
              <Plus size={17} />
            </IconButton>
          </span>
        }
      />
      <FocusGuard />
      {!data.minimalView && <ReplacementCards />}
      <p className="hint">
        Android app limits here are reminders inside Daybloom. They cannot block other apps on this phone.
      </p>
      {limits.length ? (
        <div className="budget-grid">
          {limits.map((l) => {
            const { minutes, reached, known, left, opens, opensKnown } = limitStats(l, data.usage[today])
            const decision = limitDecision(l, data.usage[today], support)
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
                      {known ? duration(minutes) : '—'}
                      {l.minutes > 0 || !l.opens ? ` / ${duration(l.minutes)}` : ''}
                      {l.hourMinutes ? ` · hour ${limitStats(l, data.usage[today]).hourKnown ? 'peak ' + limitStats(l, data.usage[today]).hourPeak : '?'} / ${l.hourMinutes} min` : ''}
                      {l.opens ? ` · ${opensKnown ? opens : '?'} / ${l.opens} opens` : ''}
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
                  <small className="limit-meta">
                    {scheduleText(l)} · {ruleText(ruleFor(l), support)}
                    {decision.state === 'released' ? ' · released for now' : ''}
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
          Daybloom compares today’s usage with your limits whenever it syncs. A limit can remind you, show
          Daybloom’s own pause screen, or block a supported app. Blocking only works when this phone lets
          Daybloom see what is open; otherwise the limit stays a warning and the screen says so. You can
          release a limit for a few minutes at any time, and Daybloom never tries to stop you changing or
          removing it.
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
function ruleText(rule: LimitRule, support: LimitSupport) {
  if (rule === 'block') return support.block ? 'blocks on this phone' : 'block — warning only here'
  if (rule === 'nudge') return support.nudge ? 'pause screen' : 'pause screen — warning only here'
  return 'reminders'
}

const windowPresets: { label: string; from: number; to: number }[] = [
  { label: 'All day', from: 0, to: 1440 },
  { label: 'Evening', from: 18 * 60, to: 23 * 60 },
  { label: 'Night', from: 22 * 60, to: 6 * 60 },
  { label: 'Work hours', from: 9 * 60, to: 18 * 60 },
]

export function LimitSheet({ limit, app }: Extract<Panel, { kind: 'limit' }>) {
  const { data, today, update, close, toast } = useApp()
  const options = recentApps(data.usage)
  const initial = limit || app
  const [selected, pick] = useState(
    initial ? options.findIndex((a) => matches(a, initial)) : options.length ? 0 : -1,
  )
  const [custom, write] = useState(initial?.name || '')
  const [value, set] = useState(String(limit?.minutes ?? 30))
  const [opens, setOpens] = useState(limit?.opens ? String(limit.opens) : '')
  const [hourMinutes, setHourMinutes] = useState(limit?.hourMinutes ? String(limit.hourMinutes) : '')
  const [delay, setDelay] = useState(60)
  const [error, err] = useState('')
  const [rule, pickRule] = useState<LimitRule>(limit ? ruleFor(limit) : 'remind')
  const [days, pickDays] = useState<number[]>(limit ? limitDays(limit) : [0, 1, 2, 3, 4, 5, 6])
  const [windows, pickWindows] = useState<{ from: number; to: number }[]>(
    limit?.windows?.length ? limit.windows : [{ from: 0, to: 1440 }],
  )
  const [cooldown, setCooldown] = useState(String(limit?.cooldownMinutes ?? 15))
  const [essential, pickEssential] = useState(!!limit?.essential)
  const support = limitSupport()
  const chosen = options[selected] || {
    name: custom.trim(),
    pkg: initial && custom.trim() === initial.name ? initial.pkg : undefined,
  }
  const existing = data.limits.find((l) => matches(chosen, l))
  const id = existing?.id || limit?.id
  const preview: AppLimit = {
    id: id || '',
    name: chosen.name,
    minutes: Number(value),
    opens: Number(opens) || undefined,
    hourMinutes: Number(hourMinutes) || undefined,
    pkg: chosen.pkg,
    rule,
    days,
    windows,
    cooldownMinutes: Number(cooldown) || 0,
    essential,
  }
  const decision = limitDecision(preview, data.usage[today], support)
  const { known, minutes, opens: opensToday, opensKnown } = limitStats(preview, data.usage[today])
  function save() {
    if (!chosen.name) return err('Choose an app or enter its name.')
    if (!existing && data.limits.length >= 200) return err('Remove an old limit first.')
    if (!days.length) return err('Pick at least one day for this limit.')
    if (windows.some((w) => !(w.from >= 0 && w.to <= 1440 && w.from < w.to)))
      return err('Each time window needs a start before its end.')
    if (existing && ruleFor(existing) !== rule)
      // Changing the rule drops any release that belonged to the old rule.
      delete existing.releasedUntil
    const next = {
      ...preview,
      id: id || newId(),
      ...(existing?.releasedUntil ? { releasedUntil: existing.releasedUntil } : {}),
    }
    const change = existing && id ? classifyChange(existing, next) : 'stronger'
    if (existing && change === 'weaker') {
      const at = Date.now()
      const queued = queueWeaken(resolveFocus(data.focus ?? initialFocus(), at), at, { limitId: existing.id, next }, delay, newId())
      if (!queued.ok) return err(queued.reason)
      update((d) => {
        const r = queueWeaken(resolveFocus(d.focus ?? initialFocus(), Date.now()), Date.now(), { limitId: existing.id, next }, delay, newId())
        return r.ok ? { ...d, focus: r.state } : d
      })
      close()
      toast(`Loosening saved. It takes effect in ${delay >= 60 ? delay / 60 + ' hour' + (delay === 60 ? '' : 's') : delay + ' minutes'} unless you undo it.`)
      return
    }
    update((d) => ({ ...d, limits: [...d.limits.filter((l) => l.id !== id), next] }))
    close()
    toast('Daily limit saved')
  }
  function remove(l: AppLimit) {
    const at = Date.now()
    const queued = queueWeaken(resolveFocus(data.focus ?? initialFocus(), at), at, { limitId: l.id, next: null }, 60, newId())
    if (!queued.ok) return toast(queued.reason)
    update((d) => {
      const r = queueWeaken(resolveFocus(d.focus ?? initialFocus(), Date.now()), Date.now(), { limitId: l.id, next: null }, 60, newId())
      return r.ok ? { ...d, focus: r.state } : d
    })
    close()
    toast('Removal takes effect in 1 hour. Undo it in Daily app limits.')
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
        <label>
          Opens per day (optional)
          <input
            type="number"
            min={0}
            max={500}
            step={1}
            inputMode="numeric"
            value={opens}
            placeholder="No opens limit"
            onChange={(e) => setOpens(e.target.value)}
          />
        </label>
        <p className="fine-note">
          Opens are estimated from real app changes on Android, not counted per screen. If Usage Access is off or the
          phone does not report them, the opens limit stays unknown and never fires.
        </p>
        <label>
          Most minutes in any one hour (optional)
          <input
            type="number"
            min={1}
            max={60}
            step={1}
            inputMode="numeric"
            value={hourMinutes}
            placeholder="No hourly limit"
            onChange={(e) => setHourMinutes(e.target.value)}
          />
        </label>
        <p className="fine-note">
          Hourly limits need per-app hour data from Android. Without it, this shows unknown and never fires.
        </p>
        {existing && (
          <label>
            If you loosen this limit, the change waits
            <select value={delay} onChange={(e) => setDelay(Number(e.target.value))}>
              {[10, 60, 180, 720].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}`}
                </option>
              ))}
            </select>
          </label>
        )}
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
            {opensKnown ? ` · ${opensToday} ${opensToday === 1 ? 'open' : 'opens'} (estimated)` : ' · opens unknown'}
            {existing && !limit ? ' · Saving updates your existing limit.' : ''}
          </p>
        )}
        <label>
          What happens when the limit is reached?
          <select value={rule} onChange={(e) => pickRule(e.target.value as LimitRule)}>
            {limitRules.map((r) => (
              <option key={r.id} value={r.id}>
                {r.label}
              </option>
            ))}
          </select>
        </label>
        <p className="fine-note">{limitRules.find((r) => r.id === rule)?.note}</p>
        <label className="check-row">
          <input type="checkbox" checked={essential} onChange={(e) => pickEssential(e.target.checked)} /> Essential utility (for example a dialer or maps)
        </label>
        <p className="fine-note">
          An essential app is never paused or blocked by Daybloom. At most it gets a reminder. Only you choose this.
        </p>
        {rule !== 'remind' && !support.block && !support.nudge && (
          <p className="hint" role="status">
            This phone has not reported that it can enforce a limit, so this stays a reminder. Daybloom will not
            claim to block an app it cannot block.
          </p>
        )}
        {rule === 'block' && support.block && (
          <p className="hint" role="status">
            Blocking uses the same usage access permission already granted. You can still release a limit from
            Daybloom, and nothing here tries to stop you changing or uninstalling it.
          </p>
        )}
        <fieldset className="chips day-picker">
          <legend>Days</legend>
          {dayNames.map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(i)}
              onClick={() => pickDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}
            >
              {d}
            </button>
          ))}
        </fieldset>
        <fieldset className="window-picker">
          <legend>When the limit applies</legend>
          <div className="chips">
            {windowPresets.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={windows.length === 1 && windows[0].from === p.from && windows[0].to === p.to}
                onClick={() => pickWindows([{ from: p.from, to: p.to }])}
              >
                {p.label}
              </button>
            ))}
          </div>
          {windows.map((w, i) => (
            <div className="window-row" key={i}>
              <input
                type="time"
                aria-label={`Window ${i + 1} start`}
                value={String(Math.floor(w.from / 60)).padStart(2, '0') + ':' + String(w.from % 60).padStart(2, '0')}
                onChange={(e) => {
                  const [h, m] = e.target.value.split(':').map(Number)
                  pickWindows(windows.map((x, j) => (j === i ? { from: h * 60 + m, to: x.to } : x)))
                }}
              />
              <span>to</span>
              <input
                type="time"
                aria-label={`Window ${i + 1} end`}
                value={
                  w.to === 1440 ? '24:00' : String(Math.floor(w.to / 60)).padStart(2, '0') + ':' + String(w.to % 60).padStart(2, '0')
                }
                onChange={(e) => {
                  const [h, m] = e.target.value.split(':').map(Number)
                  pickWindows(windows.map((x, j) => (j === i ? { from: x.from, to: h * 60 + m } : x)))
                }}
              />
              <small>{windowText(w)}</small>
            </div>
          ))}
        </fieldset>
        {rule !== 'remind' && (
          <label>
            Cooldown minutes after the limit is passed
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={240}
              value={cooldown}
              onChange={(e) => setCooldown(e.target.value)}
            />
          </label>
        )}
        <p className="fine-note" role="status">
          Right now: {scheduleText(preview)} · {ruleText(ruleFor(preview), support)} ·{' '}
          {decision.state === 'off'
            ? 'outside the schedule'
            : decision.state === 'released'
              ? 'released until the timer ends'
              : decision.note || 'within the limit'}
        </p>
        <p className="hint">
          Zero minutes means you want a day away from this app. Limits always let you back in: a release lasts a
          few minutes and returns by itself. Background alerts require an app selected from Android usage.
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
        {existing?.releasedUntil && existing.releasedUntil > Date.now() && (
          <p className="fine-note" role="status">
            Released until {new Date(existing.releasedUntil).toLocaleTimeString()} —{' '}
            <button
              type="button"
              className="link small"
              onClick={() => {
                update((d) => ({
                  ...d,
                  limits: d.limits.map((l) => (l.id === existing.id ? { ...l, releasedUntil: undefined } : l)),
                }))
                toast('Release ended')
              }}
            >
              end the release now
            </button>
          </p>
        )}
        <div className="form-footer">
          {existing && (
            <Button
              type="button"
              tone="text"
              className="small"
              onClick={() => {
                const until = Date.now() + defaultReleaseMinutes * 60_000
                update((d) => ({
                  ...d,
                  limits: d.limits.map((l) => (l.id === existing.id ? { ...l, releasedUntil: until } : l)),
                }))
                toast(`Released for ${defaultReleaseMinutes} minutes`)
              }}
            >
              Release for {defaultReleaseMinutes} minutes
            </Button>
          )}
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
