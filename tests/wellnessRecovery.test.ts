import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyData } from '../src/lib/model.ts'
import { parseRecords } from '../src/lib/records.ts'
import type { RecoveryState } from '../src/lib/life.ts'
import { alternatives, copingIdea, legacyChange, moments, removeLegacy } from '../src/lib/wellnessRecovery.ts'

function example(): RecoveryState {
  const row = { id: 'event-a', day: '2027-01-01', time: '12:13', intensity: 2, resisted: false }
  return {
    installed: true,
    profile: { goal: 'Example', behavior: 'Example choice', triggers: [], concerns: [], desired: [] },
    plans: [{ id: 'plan-1', title: 'First example', steps: ['Example step'] }],
    urges: [row, { ...row, id: 'event-b' }],
    educationSeen: ['sleep'],
  }
}

test('a removal only applies to the selected legacy record and is reversible after an independent edit', () => {
  const data = emptyData()
  const before = example()
  data.life!.recovery = before
  const item = before.urges[1]
  assert.equal(removeLegacy(before, { kind: 'event', index: 0, item }), undefined)
  assert.equal(removeLegacy(before, { kind: 'event', index: 1, item: { ...item } }), undefined)
  const change = legacyChange(before, { kind: 'event', index: 1, item })!
  const next = change.apply(data)
  assert.deepEqual(next.life!.recovery.urges, [before.urges[0]])
  assert.equal(change.apply(next), next)
  const updated = { ...next, health: { '2027-01-02': { water: 250 } } }
  const undo = change.undo(updated)
  assert.equal(undo.health, updated.health)
  assert.equal(undo.life!.recovery, before)
  assert.deepEqual(parseRecords(JSON.stringify(undo)).life!.recovery, before)
  const newer = { ...updated, life: { ...updated.life!, recovery: example() } }
  assert.equal(change.undo(newer), newer)
  assert.equal(before.urges.length, 2)
})

test('legacy cleanup keeps other records, journal fields and the separate private store untouched', () => {
  const data = emptyData()
  const before = example()
  data.life!.recovery = before
  const cleared = removeLegacy(before, { kind: 'profile', item: before.profile! })!
  assert.equal(cleared.profile, undefined)
  assert.equal(cleared.installed, false)
  assert.equal(cleared.urges, before.urges)
  const less = removeLegacy(before, { kind: 'plan', index: 0, item: before.plans[0] })!
  assert.equal(less.plans.length, 0)
  assert.equal(less.profile, before.profile)
  const all = legacyChange(before, { kind: 'all' })!
  const clean = all.apply(data)
  assert.deepEqual(clean.life!.recovery, { installed: false, plans: [], urges: [], educationSeen: [] })
  assert.equal(clean.life!.transcript, data.life!.transcript)
  assert.equal(clean.diet, data.diet)
  assert.deepEqual(all.undo(clean), data)
})

test('coping ideas need explicit choices and respond to energy without deciding what happened', () => {
  const results = new Set<string>()
  for (const [index, trigger] of moments.entries()) {
    for (const [nth, choice] of alternatives.entries()) {
      const idea = copingIdea(index, nth)!
      assert.ok(idea.includes(trigger.cue) && idea.includes(choice.action))
      assert.equal(copingIdea(index, nth, 3), idea)
      assert.ok(copingIdea(index, nth, 1)!.includes(choice.light))
      assert.ok(copingIdea(index, nth, 2)!.includes(choice.light))
      results.add(idea)
    }
  }
  assert.equal(results.size, moments.length * alternatives.length)
  assert.equal(copingIdea(-1, 0), undefined)
  assert.equal(copingIdea(1, 1.5), undefined)
  assert.equal(copingIdea(0, Number.NaN), undefined)
})
