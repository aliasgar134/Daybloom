import { useState } from 'react'
import { Armchair, Bus, Check, Coffee, Heart, Moon, Sparkles } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { windDownActive } from '../lib/friction.ts'
import { useApp } from '../lib/context.tsx'

const guides = [
  {
    label: 'Rest',
    icon: Armchair,
    text: 'Let a nonessential task wait. Choose one thing you’d enjoy, or do nothing for a while.',
  },
  {
    label: 'Travel',
    icon: Bus,
    text: 'An unfamiliar day can stay flexible. Keep the next stop in mind and leave room for a break.',
  },
  {
    label: 'Sick day',
    icon: Heart,
    text: 'It’s okay to set plans aside. Rest or ask someone for help. Get medical advice if you’re concerned.',
  },
] as const
const activities = [
  {
    name: 'Quiet',
    brief: 'Rest your eyes somewhere comfortable.',
    long: 'Put the phone down somewhere within reach and listen for the quietest sound nearby.',
    night: 'Soften the lights and put the screen face down if that feels good.',
  },
  {
    name: 'Company',
    brief: 'Think of someone who makes you feel at ease.',
    long: 'Ask someone you trust for a little company. A short hello is enough.',
    night: 'Leave a note for someone you’d like to talk to tomorrow.',
  },
  {
    name: 'Creativity',
    brief: 'Draw a shape or think of a colour you like.',
    long: 'Sketch something you can see or write one line for yourself.',
    night: 'Keep a book or notebook nearby and choose a page to start with.',
  },
  {
    name: 'Something fun',
    brief: 'Think of a small thing that makes you smile.',
    long: 'Choose a familiar, enjoyable activity that fits the time you have.',
    night: 'Pick something familiar and relaxing, like a favourite story.',
  },
] as const
// The choice changes only what this card suggests. It is deliberately
// component state while the shared day-mode contract is outstanding.
export function GentleChoice({
  energy,
  night = false,
  compact = false,
}: {
  energy?: number
  night?: boolean
  compact?: boolean
}) {
  const [pick, choose] = useState<number>()
  const [step, go] = useState(0)
  const low = energy !== undefined && energy <= 2
  const selected = pick === undefined ? undefined : activities[pick]
  const suggestion = selected && (low ? selected.brief : night ? selected.night : selected.long)
  return (
    <div className="db-choices-care">
      {!compact && <h3>What would feel good?</h3>}
      <div className="db-soft-options" role="group" aria-label="Break preference">
        {activities.map(({ name }, i) => (
          <button
            key={name}
            type="button"
            aria-pressed={pick === i}
            onClick={() => {
              choose(pick === i ? undefined : i)
              go(0)
            }}
          >
            {name}
          </button>
        ))}
      </div>
      {suggestion && (
        <div className="db-choice-reply" role="status">
          <p>
            {step === 0
              ? suggestion
              : step === 1
                ? 'Take your time. You can stop whenever you like.'
                : 'Notice how you feel. You can keep resting or return to your day.'}
          </p>
          {step < 2 ? (
            <Button tone="soft" onClick={() => go(step + 1)}>
              {step === 0 ? <Coffee size={16} /> : <Check size={16} />}
              {step === 0 ? 'Take a moment' : 'I’m back'}
            </Button>
          ) : (
            <Button
              tone="text"
              onClick={() => {
                go(0)
                choose(undefined)
              }}
            >
              Choose again
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
export function PaceGuide({ energy }: { energy?: number }) {
  const { now } = useApp()
  const [selected, select] = useState<number>()
  const active = selected === undefined ? undefined : guides[selected]
  const night = windDownActive(now, energy)
  const low = energy !== undefined && energy <= 2
  return (
    <div className="db-pace">
      <div>
        <div>
          <h3>{night ? 'A quieter evening' : low ? 'Take it gently' : 'Set your pace'}</h3>
          <p>
            {night
              ? 'Leave a little space before sleep.'
              : low
                ? 'You marked your energy as low. It’s okay to do less.'
                : 'Choose a lighter plan if it fits today.'}
          </p>
        </div>
      </div>
      <div className="db-soft-options db-mode" role="group" aria-label="Optional day guide">
        {guides.map(({ label, icon: Icon }, i) => (
          <button
            key={label}
            aria-pressed={selected === i}
            type="button"
            onClick={() => select(selected === i ? undefined : i)}
          >
            <Icon size={16} aria-hidden />
            {label}
          </button>
        ))}
      </div>
      {active && (
        <p className="db-current-guide" role="status">
          {active.text}
        </p>
      )}
      <p className="db-well-hint">For this visit only. Your tasks and goals stay as they are.</p>
      <details open={!!active || low || night} key={String(!!active || low || night)}>
        <summary>{night ? <Moon size={17} /> : <Sparkles size={17} />} Choose a break</summary>
        <GentleChoice energy={energy} night={night} compact />
      </details>
    </div>
  )
}
