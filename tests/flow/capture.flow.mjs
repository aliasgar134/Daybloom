// Capture flow: typed sentence to review to save to undo, with no speech API.
// jsdom has no SpeechRecognition, so the dictate control must say so and stay off.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { freshLifeData } from '../../src/lib/life.ts'
import { localDate, offset } from '../../src/lib/dates.ts'

const results = []
const ok = check(results)
const app = boot({ ...emptyData(), life: freshLifeData() })
const { doc, $$, byText, sleep, waitFor, click, setValue, stored } = app
const today = localDate()
const tomorrow = offset(today, 1)

const input = await waitFor(() => doc.querySelector('input[aria-label="Capture or ask Bloom"]'), 'capture input')
// The capability is probed asynchronously, so wait for the status to settle.
const status = await waitFor(() => $$('.dictation-status').find((s) => /Dictation not available/.test(s.textContent)), 'dictation status', 3000)
const dictate = doc.querySelector('button[aria-label="Dictate"]')
ok(!!dictate && dictate.disabled, 'Dictate is disabled where the browser has no speech recognition')
ok(!!status && /type/i.test(status.textContent), 'the status says dictation is not available, and names typing as the route')

// Type the mixed sentence and send it.
const sentence = 'ate two rotis, spent 150 rupees on lunch, study physics at 7pm tomorrow for 45 min'
setValue(input, sentence)
click(doc.querySelector('button[aria-label="Send"]'))
const review = await waitFor(() => doc.querySelector('[role=region][aria-label="Review before saving"]'), 'review panel')
const items = $$('[role=region][aria-label="Review before saving"] .event-list li')
ok(items.length >= 2, 'the review lists each part of the sentence as its own item')
ok(/Study physics/.test(review.textContent), 'the study task is in the review, not folded into a spend')
ok(/150|₹150/.test(review.textContent), 'the spend shows its amount in the review')

// Save once and check the journal.
click(byText('button', 'Save records'))
await sleep(200)
const saved = stored()
const tasks = saved.tasks ?? []
const study = tasks.find((t) => /Study physics/i.test(t.title))
ok(!!study, 'the study task is saved as a real task')
ok(study && study.day === tomorrow, 'the task is saved for tomorrow')
ok(study && study.time === '19:00' && study.duration === 45, 'the task keeps its time and 45-minute duration')
const ledger = saved.ledger?.entries ?? []
ok(ledger.some((e) => e.amount === 15000 && e.day === today), 'the ₹150 spend is saved for today')
const confirmed = (saved.life?.transcript ?? []).filter((t) => t.confirmationId)
ok(confirmed.length === 1, 'exactly one confirmation is recorded in the transcript')
ok(!doc.querySelector('[role=region][aria-label="Review before saving"]'), 'the review closes after saving')

// Undo from the toast removes the records this save made.
const undo = await waitFor(() => $$('button').find((b) => b.textContent.trim() === 'Undo'), 'undo button', 2000).catch(() => null)
if (undo) {
  click(undo)
  await sleep(150)
  const after = stored()
  ok(!(after.tasks ?? []).some((t) => /Study physics/i.test(t.title)), 'undo removes the saved task')
  ok(!(after.ledger?.entries ?? []).some((e) => e.amount === 15000), 'undo removes the saved spend')
} else {
  ok(false, 'an Undo control appears after saving')
}

process.exit(results.some((r) => !r.ok) ? 1 : 0)
