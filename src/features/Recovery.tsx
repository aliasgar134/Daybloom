import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { BookOpen, ChevronRight, HeartHandshake, Leaf, LockKeyhole, X } from 'lucide-react'
import { Button, LinkButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { device } from '../lib/device.ts'
import { alternatives, copingIdea, moments } from '../lib/wellnessRecovery.ts'
import { WellnessArt } from './WellnessArt.tsx'
import { WellnessGuide } from './WellnessGuideArt.tsx'
import { LegacyReview } from './WellnessLegacy.tsx'
import './wellnessRecovery.css'

const prompts = [
  ['Notice', 'Let your hands rest. Notice what you feel without needing to explain it.'],
  ['Make space', 'You could set the phone down and notice a sound or colour around you.'],
  ['Choose', 'Decide what would help now. You can keep resting, return to your day or ask for support.'],
]

function Pause({ finish }: { finish: () => void }) {
  const [step, move] = useState(0)
  return (
    <section className="card db-recovery-pause">
      <div className="db-well-split">
        <div aria-live="polite">
          <small>Step {step + 1} of {prompts.length} · At your pace</small>
          <h2>{prompts[step][0]}</h2>
          <p>{prompts[step][1]}</p>
        </div>
        <WellnessArt scene="meadow" />
      </div>
      <div className="db-well-actions">
        <Button onClick={() => step === prompts.length - 1 ? finish() : move(step + 1)}>
          {step === prompts.length - 1 ? 'Finish pause' : 'Next step'}
        </Button>
        {step > 0 && <Button tone="text" onClick={() => move(step - 1)}>Back</Button>}
      </div>
      <p className="db-well-hint">Urges can change at different speeds. You can stop at any time.</p>
    </section>
  )
}

function CopingPlan() {
  const { data, today, sample } = useApp()
  const [moment, pick] = useState<number>()
  const [activity, choose] = useState<number>()
  const energy = sample ? undefined : data.health[today]?.energy
  const idea = moment !== undefined && activity !== undefined ? copingIdea(moment, activity, energy) : undefined
  return (
    <section className="card db-coping">
      <h2>Make a small plan</h2>
      <p className="db-well-hint">Choose a moment and something you’d enjoy. Nothing here is saved.</p>
      <fieldset>
        <legend>When might a pause help?</legend>
        <div className="db-soft-options">
          {moments.map((item, i) => (
            <button key={item.label} type="button" aria-pressed={moment === i}
              onClick={() => pick(moment === i ? undefined : i)}>{item.label}</button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>What would feel good?</legend>
        <div className="db-soft-options">
          {alternatives.map((item, i) => (
            <button key={item.label} type="button" aria-pressed={activity === i}
              onClick={() => choose(activity === i ? undefined : i)}>{item.label}</button>
          ))}
        </div>
      </fieldset>
      <div aria-live="polite">
        {idea && (
          <div className="db-coping-result">
            <h3>Your idea</h3>
            <p>{idea}</p>
            {(energy === 1 || energy === 2) && <p className="db-well-hint">A lighter option based on today’s energy check-in.</p>}
            <p className="db-well-hint">If that feels difficult, you can ask someone you trust for company.</p>
          </div>
        )}
      </div>
      {(moment !== undefined || activity !== undefined) && (
        <Button tone="text" onClick={() => { pick(undefined); choose(undefined) }}>Clear choices</Button>
      )}
    </section>
  )
}

type View = 'pause' | 'plan' | 'guide' | 'review'

// The same screen-protection bridge and hide events as the private sheet.
// Drop the entire component state on hide. No entered text crosses routes.
function ProtectedView({ view, exit }: { view: View; exit: () => void }) {
  const region = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = region.current
    const hide = () => {
      if (element) element.hidden = true
      exit()
    }
    if (document.hidden) {
      hide()
      return
    }
    device?.privateMode?.(true)
    let timer = window.setTimeout(hide, 180000)
    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(hide, 180000)
    }
    const visibility = () => {
      if (document.hidden) hide()
    }
    const keyboard = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide()
      else reset()
    }
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', hide)
    window.addEventListener('bloom-hidden', hide)
    window.addEventListener('pointerdown', reset)
    window.addEventListener('keydown', keyboard)
    element?.focus({ preventScroll: true })
    element?.scrollIntoView?.({ block: 'start' })
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('bloom-hidden', hide)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('keydown', keyboard)
      device?.privateMode?.(false)
    }
  }, [exit])
  return (
    <div ref={region} className="db-recovery-view" tabIndex={-1} role="region" aria-label="Personal space">
      <div className="db-recovery-tools">
        <p className="db-well-hint">Closes when you leave or after three minutes of inactivity.</p>
        <Button tone="soft" onClick={exit}><X size={16}/>Close</Button>
      </div>
      {view === 'pause' && <Pause finish={exit} />}
      {view === 'plan' && <CopingPlan />}
      {view === 'guide' && <WellnessGuide />}
      {view === 'review' && <LegacyReview />}
    </div>
  )
}

export function RecoveryPage({ panels }: { panels?: React.ReactNode }) {
  const { open, navigate, panel } = useApp()
  const [view, select] = useState<View>()
  const origin = useRef('')
  const exit = useCallback(() => {
    select(undefined)
    if (!document.hidden) {
      const previous = origin.current
      requestAnimationFrame(() => {
        if (!document.hidden && document.activeElement === document.body && previous) {
          document.getElementById(previous)?.focus()
        }
      })
    }
  }, [])
  useLayoutEffect(() => {
    if (panel) select(undefined)
  }, [panel])
  function show(name: View, sender: HTMLButtonElement) {
    origin.current = sender.id
    select(name)
  }
  return (
    <div className="page db-well-page db-recovery-page">
      <header className="page-head">
        <div>
          <h1>Recovery</h1>
          <p>A moment for yourself</p>
        </div>
        <LinkButton onClick={() => navigate('health')}>Health</LinkButton>
      </header>
      {panels}
      {view && !panel ? <ProtectedView view={view} exit={exit}/> : (
        <div className="page-grid">
          <div className="stack">
            <section className="card db-recovery-welcome">
              <div className="db-well-split">
                <div>
                  <h2>Take a pause</h2>
                  <p>You can start wherever you are. No score, target or streak to protect.</p>
                </div>
                <WellnessArt scene="meadow" />
              </div>
              <div className="db-well-actions">
                <Button id="db-start-pause" onClick={e => show('pause', e.currentTarget)}>
                  <Leaf size={16}/>Start a pause
                </Button>
                <Button id="db-start-plan" tone="outline" onClick={e => show('plan', e.currentTarget)}>Make a plan</Button>
              </div>
              <p className="db-well-hint">Your choices clear when you close this space.</p>
            </section>
            <button id="db-start-guide" type="button" className="card db-guide-link"
              onClick={e => show('guide', e.currentTarget)}>
              <BookOpen size={23} aria-hidden/>
              <span><strong>Habits and the body</strong><small>Illustrated guide to cues and responses</small></span>
              <ChevronRight size={18} aria-hidden/>
            </button>
          </div>
          <div className="stack">
            <section className="card db-recovery-lock">
              <LockKeyhole size={23} aria-hidden/>
              <h2>Private check-in</h2>
              <p>Keep personal notes in the passphrase-protected log. It stays on this device and is excluded from regular backups.</p>
              <Button tone="soft" onClick={() => open({ kind: 'private' })}>Open private log</Button>
              <p className="db-well-hint">
                Use the private log for sensitive details. Ordinary Capture saves submitted text before you
                confirm a suggestion. Cancelling can leave that text in your journal and regular backups.
              </p>
              <Button id="db-start-review" tone="text" onClick={e => show('review', e.currentTarget)}>
                Review older records
              </Button>
            </section>
            <section className="card db-recovery-support">
              <HeartHandshake size={24} aria-hidden/>
              <h2>Want support?</h2>
              <p>If a habit feels hard to manage or gets in the way of daily life, a person you trust or a qualified professional can help.</p>
            </section>
          </div>
        </div>
      )}
    </div>
  )
}
