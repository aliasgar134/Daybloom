import { useState } from 'react'
import { Brain, BookHeart, HeartHandshake, Plus, ShieldCheck, Waves } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { formatDate } from '../lib/dates.ts'
import {
  recoveryBehaviors,
  recoveryEducation,
  recoveryGoals,
  recoveryMetrics,
  urgeStrategies,
  urgeWaves,
} from '../lib/maintenance.ts'

export function RecoveryPage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample, open } = useApp()
  const recovery = data.life?.recovery
  const [step, setStep] = useState<'intro' | 'profile' | 'home'>('intro')
  const [intensity, setIntensity] = useState(3)
  const [trigger, setTrigger] = useState('')
  const [resisted, setResisted] = useState(true)
  const [surfing, setSurfing] = useState(false)
  const [showEducation, setShowEducation] = useState(false)

  const stats = recoveryMetrics(recovery ?? { urges: [], plans: [], educationSeen: [], installed: false }, today)
  const installed = recovery?.installed ?? false

  function mutate(fn: (r: NonNullable<typeof recovery>) => NonNullable<typeof recovery>) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life ? { ...d, life: { ...d.life, recovery: fn(d.life.recovery) } } : d))
  }
  function beginProfile(form: HTMLFormElement) {
    const fd = new FormData(form)
    const goal = String(fd.get('goal') ?? '').trim()
    const behavior = String(fd.get('behavior') ?? '').trim()
    const months = Number(fd.get('months') ?? 0)
    const triggers = String(fd.get('triggers') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const desired = String(fd.get('desired') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (!goal || !behavior) return toast('Please fill in a goal and a behaviour.')
    mutate((r) => ({
      ...r,
      installed: true,
      profile: {
        goal,
        behavior,
        durationMonths: months > 0 && months <= 1200 ? months : undefined,
        triggers,
        concerns: [],
        desired,
        started: today,
        sleep: Number(fd.get('sleep') ?? 3) || undefined,
        mood: Number(fd.get('mood') ?? 3) || undefined,
        focus: Number(fd.get('focus') ?? 3) || undefined,
      },
    }))
    setStep('home')
    toast('Your private plan is set up')
  }
  function logUrge() {
    mutate((r) => ({
      ...r,
      urges: [
        ...r.urges,
        {
          id: newId(),
          day: today,
          time: String(new Date().getHours()).padStart(2, '0') + ':' + String(new Date().getMinutes()).padStart(2, '0'),
          intensity,
          resisted,
          trigger: trigger.trim() || undefined,
        },
      ],
    }))
    setTrigger('')
    setSurfing(false)
    toast(resisted ? 'Urge logged, you stayed with it' : 'Logged compassionately')
  }
  function markEducation(id: string) {
    mutate((r) => ({ ...r, educationSeen: r.educationSeen.includes(id) ? r.educationSeen : [...r.educationSeen, id] }))
  }
  const waves = urgeWaves(intensity)
  const maxWave = Math.max(...waves.map((w) => w.value), 1)

  return (
    <div className="page recovery-page">
      <header className="page-head">
        <div>
          <h1>
            <HeartHandshake size={28} /> Private recovery
          </h1>
          <p>An optional, private space to ride urges and reset — no diagnosis, no shame.</p>
        </div>
      </header>
      {panels}

      {(!installed || step === 'intro') && !installed && (
        <section className="card intro-card">
          <h2>Private by design</h2>
          <p>
            This space is optional and stays on your device. Nothing is shown on your lock screen or in notifications.
            If your phone has private lock protected, you can turn it on in Settings first.
          </p>
          <p className="hint small">
            Daybloom does not diagnose, never claims a damaged brain or body, and never gives fake recovery timelines.
            It helps you notice patterns and what actually works for you.
          </p>
          <div className="row">
            <Button onClick={() => setStep('profile')}>Set up my plan</Button>
            <Button tone="text" onClick={() => setShowEducation((v) => !v)}>
              <Brain size={15} /> Learn how habits work
            </Button>
            <Button tone="pale" onClick={() => open({ kind: 'private' })}>
              Open private lock
            </Button>
          </div>
        </section>
      )}

      {step === 'profile' && !installed && (
        <form
          className="card form recovery-form"
          onSubmit={(e) => {
            e.preventDefault()
            beginProfile(e.currentTarget)
          }}
        >
          <h2>A short, kind plan</h2>
          <label>
            What do you want?
            <select name="goal" defaultValue={recoveryGoals[0]}>
              {recoveryGoals.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </select>
          </label>
          <label>
            What would you like to change?
            <select name="behavior" defaultValue={recoveryBehaviors[0]}>
              {recoveryBehaviors.map((b) => (
                <option key={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            How long has this been going on (months)?
            <input name="months" type="number" min={0} max={1200} placeholder="e.g. 12" />
          </label>
          <label>
            Triggers you notice (comma separated)
            <input name="triggers" type="text" placeholder="late nights, boredom, stress" />
          </label>
          <label>
            What would you like more of? (comma separated)
            <input name="desired" type="text" placeholder="better focus, calmer mornings" />
          </label>
          <div className="quick-add">
            <Plus size={16} />
            <label>
              Sleep
              <input name="sleep" type="number" min={1} max={5} defaultValue={3} />
            </label>
            <label>
              Mood
              <input name="mood" type="number" min={1} max={5} defaultValue={3} />
            </label>
            <label>
              Focus
              <input name="focus" type="number" min={1} max={5} defaultValue={3} />
            </label>
          </div>
          <div className="form-footer">
            <Button type="submit">Save my plan</Button>
            <Button tone="text" type="button" onClick={() => setStep('intro')}>
              Back
            </Button>
          </div>
        </form>
      )}

      {installed && step !== 'profile' && (
        <div className="stack">
          <section className="card recovery-hero">
            <h2>{recovery?.profile?.goal || 'Private recovery'}</h2>
            <p className="hint small">
              Working on: {recovery?.profile?.behavior}. Started {recovery?.profile?.started ? formatDate(recovery.profile.started, { month: 'short', day: 'numeric' }) : 'today'}.
            </p>
            <div className="metric-row">
              <div>
                <strong>{stats.currentStreak}</strong>
                <small>days without a setback</small>
              </div>
              <div>
                <strong>{stats.resisted}</strong>
                <small>urges resisted in 30 days</small>
              </div>
              <div>
                <strong>{Math.round(stats.resistanceRate * 100)}%</strong>
                <small>resisted</small>
              </div>
            </div>
            {stats.topTrigger && <p className="hint small">Most common trigger lately: {stats.topTrigger}</p>}
          </section>

          <section className="card urge-card">
            <div className="spread">
              <h3>
                <Waves size={16} /> Urge right now?
              </h3>
              <Button tone="pale" className="small" onClick={() => setSurfing((v) => !v)}>
                {surfing ? 'Close' : 'Urge surf'}
              </Button>
            </div>
            {surfing && (
              <>
                <p className="hint small">
                  Breathe slowly and notice the wave. It usually fades in 10–20 minutes. This curve is an illustration — not a
                  measurement of your brain.
                </p>
                <img className="edu-art" src="/illustrations/urge-wave.svg" alt="An urge rises, peaks and fades over about twenty minutes" />
                <div className="urge-wave" aria-hidden>
                  {waves.map((w) => (
                    <i key={w.minutes} style={{ height: `${(w.value / maxWave) * 100}%` }} title={`${w.minutes} min`} />
                  ))}
                </div>
                <p className="hint small">Minutes 0 → 24</p>
              </>
            )}
            <label>
              Intensity {intensity}/5
              <input type="range" min={1} max={5} value={intensity} onChange={(e) => setIntensity(Number(e.target.value))} />
            </label>
            <label>
              Trigger (optional)
              <input value={trigger} onChange={(e) => setTrigger(e.target.value)} placeholder="boredom, late night, stress" />
            </label>
            <label className="row">
              <input type="checkbox" checked={resisted} onChange={(e) => setResisted(e.target.checked)} /> I resisted
            </label>
            <div className="row">
              <Button onClick={logUrge}>Log this urge</Button>
              <Button
                tone="text"
                onClick={() => {
                  update((d) =>
                    d.life
                      ? {
                          ...d,
                          life: {
                            ...d.life,
                            recovery: {
                              ...d.life.recovery,
                              plans: [
                                ...d.life.recovery.plans,
                                { id: newId(), title: 'Breathe and step away', steps: ['Four slow breaths', 'Stand up and drink water', 'Write what you are feeling', 'Come back after 10 minutes'] },
                              ],
                            },
                          },
                        }
                      : d,
                  )
                  toast('Coping plan added')
                }}
              >
                Add a coping plan
              </Button>
            </div>
          </section>

          {(recovery?.plans ?? []).length > 0 && (
            <section className="card">
              <h3>
                <ShieldCheck size={16} /> My coping plans
              </h3>
              <ul className="plan-list">
                {recovery!.plans.map((p) => (
                  <li key={p.id}>
                    <strong>{p.title}</strong>
                    <ol>
                      {p.steps.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                  </li>
                ))}
              </ul>
              <p className="hint small">Try one: {urgeStrategies[Math.floor(Math.random() * urgeStrategies.length)]}</p>
            </section>
          )}

          <section className="card">
            <div className="spread">
              <h3>
                <Brain size={16} /> Learn
              </h3>
              <Button tone="text" className="small" onClick={() => setShowEducation((v) => !v)}>
                {showEducation ? 'Hide' : 'Show'}
              </Button>
            </div>
            {showEducation && (
              <img className="edu-art" src="/illustrations/habit-loop.svg" alt="A cue leads to a routine, and the reward feeds back into the cue" />
            )}
            {showEducation && (
              <div className="edu-list">
                {recoveryEducation.map((e) => (
                  <article key={e.id} className="edu-card">
                    <h4>{e.title}</h4>
                    <p>{e.body}</p>
                    <small>Source: {e.source}</small>
                    <Button
                      tone={recovery?.educationSeen.includes(e.id) ? 'pale' : 'text'}
                      className="small"
                      onClick={() => markEducation(e.id)}
                    >
                      {recovery?.educationSeen.includes(e.id) ? 'Seen' : 'Mark as read'}
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="card support-card">
            <h3>
              <BookHeart size={16} /> If it feels heavy
            </h3>
            <p>
              If you feel unsafe, very distressed, or this is affecting daily life, talking to a doctor or a counsellor
              can help. You can log a setback here without judgement — a setback is information, not a failure.
            </p>
          </section>
        </div>
      )}
    </div>
  )
}
