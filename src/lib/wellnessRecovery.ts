import type { CopingPlan, RecoveryProfile, RecoveryState, UrgeEvent } from './life.ts'
import type { Data } from './model.ts'

// Read and remove legacy records only. New reflections use the app's separate
// encrypted log. There is no write path here for notes, plans or new events.
type Removal =
  | { kind: 'profile'; item: RecoveryProfile }
  | { kind: 'plan'; index: number; item: CopingPlan }
  | { kind: 'event'; index: number; item: UrgeEvent }
  | { kind: 'all' }

export function removeLegacy(before: RecoveryState, target: Removal): RecoveryState | undefined {
  switch (target.kind) {
    case 'profile': {
      if (!before.profile || before.profile !== target.item) return
      const next = { ...before, installed: false }
      delete next.profile
      return next
    }
    case 'plan': {
      if (!Number.isInteger(target.index) || !target.item || before.plans[target.index] !== target.item) return
      const plans = before.plans.slice()
      plans.splice(target.index, 1)
      return { ...before, plans }
    }
    case 'event': {
      if (!Number.isInteger(target.index) || !target.item || before.urges[target.index] !== target.item) return
      const urges = before.urges.slice()
      urges.splice(target.index, 1)
      return { ...before, urges }
    }
    case 'all':
      return { installed: false, plans: [], urges: [], educationSeen: [] }
  }
}

// Check identity on both apply and undo, even when two events look identical.
// Carry all unrelated values from the latest journal, never an old snapshot.
export function legacyChange(before: RecoveryState, target: Removal) {
  const after = removeLegacy(before, target)
  if (!after) return
  function write(data: Data, from: RecoveryState, to: RecoveryState) {
    if (!data.life || data.life.recovery !== from) return data
    return { ...data, life: { ...data.life, recovery: to } }
  }
  return { apply: (data: Data) => write(data, before, after), undo: (data: Data) => write(data, after, before) }
}

export const moments = [
  { label: 'At bedtime', cue: 'I reach for my phone at bedtime' },
  { label: 'Under stress', cue: 'I notice tension or stress' },
  { label: 'Feeling bored', cue: 'I start looking for a distraction' },
  { label: 'Feeling alone', cue: 'I would like some company' },
  { label: 'An urge', cue: 'I feel an urge to go back to an app or site' },
]

export const alternatives = [
  { label: 'Quiet', action: 'pause and listen to the sounds around me', light: 'let my eyes rest' },
  { label: 'Connection', action: 'ask someone I trust for company', light: 'think of someone I feel safe with' },
  { label: 'Creativity', action: 'draw or write a few lines', light: 'picture a colour I like' },
  { label: 'Enjoyment', action: 'take a break with a story I enjoy', light: 'recall a favourite scene' },
]

export function copingIdea(moment: number, alternative: number, energy?: number) {
  if (!Number.isInteger(moment) || !Number.isInteger(alternative)) return
  const situation = moments[moment]
  const choice = alternatives[alternative]
  if (!situation || !choice) return
  const action = energy === 1 || energy === 2 ? choice.light : choice.action
  return `When ${situation.cue}, I can ${action}.`
}
