import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw, Timer as TimerIcon, Leaf, Check } from 'lucide-react'
import { Button, IconButton, Sheet } from '../components/common.tsx'
import { timerLeft, useApp } from '../lib/context.tsx'
import { countdown, duration } from '../lib/dates.ts'
import { dailyTasks, putTask, type Timer } from '../lib/model.ts'
import { device } from '../lib/device.ts'
export function useRemaining(timer?: Timer) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!timer?.endsAt) return
    const id = setInterval(() => tick((v) => v + 1), 500)
    return () => clearInterval(id)
  }, [timer?.endsAt])
  return timer ? timerLeft(timer) : 0
}
export function FocusButton({ mini = false }: { mini?: boolean }) {
  const { data, open } = useApp()
  const left = useRemaining(data.timer)
  if (!data.timer && mini) return null
  return (
    <Button className={mini ? 'live-timer' : 'focus-btn'} onClick={() => open({ kind: 'focus' })}>
      {data.timer ? (
        <>
          <TimerIcon size={17} />
          {countdown(left)}
        </>
      ) : (
        <>
          <Play size={15} strokeWidth={2.3} fill="currentColor" />
          Start focus
        </>
      )}
    </Button>
  )
}
export function FocusSheet({ minutes, taskId }: { minutes?: number; taskId?: string }) {
  const { data, today, update, close, sample, alerts } = useApp()
  const { timer } = data
  const [selected, setSelected] = useState(String(timer ? timer.seconds / 60 : minutes || 25))
  const [link, setLink] = useState(timer?.taskId || taskId || '')
  const [confirm, ask] = useState(false)
  const left = useRemaining(timer)
  const [custom, setCustom] = useState(false)
  const valid = Number.isInteger(Number(selected)) && +selected >= 1 && +selected <= 120
  const tasks = dailyTasks(data, today).filter((t) => !t.done || t.id === link)
  const matching = data.tasks.find((t) => t.id === link)
  if (matching && !tasks.some((t) => t.id === link)) tasks.unshift(matching)
  function begin() {
    if (!valid) return
    const t: Timer = timer || {
      seconds: +selected * 60,
      remaining: +selected * 60,
      taskId: link || undefined,
      endsAt: null,
    }
    update((d) => ({ ...d, timer: { ...t, endsAt: Date.now() + t.remaining * 1000 } }))
  }
  const pause = () => {
    if (timer && timerLeft(timer) > 0)
      update((d) => ({ ...d, timer: { ...timer, remaining: timerLeft(timer), endsAt: null } }))
  }
  function stop() {
    update((d) => ({ ...d, timer: undefined }))
    ask(false)
  }
  const remaining = timer ? left : valid ? +selected * 60 : 0
  return (
    <Sheet title="Focus timer" className="focus-sheet">
      <div className="focus-setup">
        <div className="focus-ring">
          <svg viewBox="0 0 210 210" width="210" height="210">
            <circle cx={105} cy={105} r={98} fill="none" stroke="#e5ede4" strokeWidth={8} />
            <circle
              cx={105}
              cy={105}
              r={98}
              fill="none"
              pathLength="100"
              stroke="#347b55"
              strokeWidth={8}
              strokeDasharray={`${timer ? (remaining / timer.seconds) * 100 : 100} 101`}
              strokeLinecap="round"
              transform="rotate(-90 105 105)"
            />
          </svg>
          <Leaf size={22} />
          <strong role="timer">{countdown(remaining)}</strong>
          <span>{timer ? (timer.endsAt ? 'Focusing' : 'Paused') : 'Ready to focus'}</span>
        </div>
        {!timer ? (
          <>
            <div className="chips">
              {[10, 25, 45, 60].map((m) => (
                <button
                  key={m}
                  aria-pressed={!custom && Number(selected) === m}
                  onClick={() => {
                    setSelected(String(m))
                    setCustom(false)
                  }}
                >
                  {m} min
                </button>
              ))}
              <button
                aria-pressed={custom || ![10, 25, 45, 60].includes(+selected)}
                onClick={() => setCustom(true)}
              >
                Custom
              </button>
            </div>
            {(custom ||
              (!!minutes &&
                ![10, 25, 45, 60].includes(minutes) &&
                ![10, 25, 45, 60].includes(+selected))) && (
              <label>
                Minutes (1–120)
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={120}
                  step={1}
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                />
              </label>
            )}
            <label>
              Focus on
              <select value={link} onChange={(e) => setLink(e.target.value)}>
                <option value="">Open focus</option>
                {tasks.map((t) => (
                  <option value={t.id} key={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
            <Button onClick={begin} disabled={!valid}>
              <Play size={16} fill="currentColor" />
              Start session
            </Button>
          </>
        ) : (
          <>
            <h3>{matching?.title || 'Open focus'}</h3>
            {confirm ? (
              <div className="focus-actions">
                <Button tone="soft" onClick={() => ask(false)}>
                  Keep going
                </Button>
                <Button tone="danger" onClick={stop}>
                  End session
                </Button>
              </div>
            ) : (
              <div className="focus-actions">
                <IconButton label="End focus early" className="outlined" onClick={() => ask(true)}>
                  <RotateCcw size={19} />
                </IconButton>
                {timer.endsAt ? (
                  <Button onClick={pause}>
                    <Pause size={16} fill="currentColor" />
                    Pause
                  </Button>
                ) : (
                  <Button onClick={begin}>
                    <Play fill="currentColor" size={16} />
                    Resume
                  </Button>
                )}
                <Button tone="soft" onClick={close}>
                  Minimize
                </Button>
              </div>
            )}
            <p className="subtle">
              {confirm
                ? 'Ending early won’t save this session.'
                : 'You can put your phone down. The timer keeps your place.'}
            </p>
          </>
        )}
        {device && !sample && (!alerts || !data.reminders) && (
          <label className="notify-line">
            <input
              type="checkbox"
              checked={false}
              onChange={() =>
                alerts ? update((d) => ({ ...d, reminders: true })) : device?.requestNotifications()
              }
            />
            Notify me about timers and scheduled tasks
          </label>
        )}
      </div>
    </Sheet>
  )
}
export function TimerDone() {
  const { data, update, close } = useApp()
  const session = data.sessions[0]
  const task = session && data.tasks.find((t) => t.id === session.taskId && !t.done)
  return (
    <Sheet title="Session complete">
      <div className="form">
        <img className="sheet-art" alt="" src="/illustrations/meadow.webp" />
        <h3>
          {duration(session.minutes)} of focus{session.task ? ' on ' + session.task : ''}.
        </h3>
        <p className="subtle">Saved to Health. Take a moment away from your screen.</p>
        {task && (
          <Button
            onClick={() => {
              update((d) => putTask(d, { ...task, done: true }))
              close()
            }}
          >
            <Check size={18} />
            Mark task done
          </Button>
        )}
        <Button tone={task ? 'soft' : 'primary'} onClick={close}>
          Done
        </Button>
      </div>
    </Sheet>
  )
}
