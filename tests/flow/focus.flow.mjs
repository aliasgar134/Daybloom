// Focus guard flow, run in the jsdom harness. The app runs in its own window, so a fake
// clock is installed on that window’s Date.now. That lets the wait, expiry and delayed
// edits be exercised without real waiting. Reloads boot the app again from the saved
// journal, so persistence is tested too. DOM-flow evidence only, not visual QA.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { localDate } from '../../src/lib/dates.ts'

const ok = check([])
const today = localDate()
const hourly = Array.from({ length: 24 }, (_, h) => (h === 9 ? 7 : h === 10 ? 5 : 0))

// Installs a controllable clock on the app window. Returns advance(ms).
function fakeClock(w, start = 0) {
  const real = w.Date.now.bind(w.Date)
  let offset = start
  w.Date.now = () => real() + offset
  return { advance: (ms) => (offset += ms), offset: () => offset }
}

const seed = {
  ...emptyData('Alex'),
  version: 2,
  limits: [{ id: 'l1', name: 'Reels', pkg: 'com.v', minutes: 30, rule: 'remind', hourMinutes: 10 }],
  appLabels: { 'pkg:com.v': 'distracted' },
  usage: {
    [today]: {
      minutes: 40,
      source: 'device',
      partial: true,
      updatedAt: Date.now(),
      apps: [
        { name: 'Reels', pkg: 'com.v', minutes: 12, opens: 4, hourly },
        { name: 'Notes', pkg: 'com.n', minutes: 28, opens: 2 },
      ],
    },
  },
}

let app = boot(seed)
let clock = fakeClock(app.w)
const { doc, $$, byText, sleep, waitFor, click, setValue, stored, label, openTool } = app

// 1. The Screen page shows the guard, the warning-only notice, and the hour and partial facts.
await openTool('Screen time')
await waitFor(() => doc.querySelector('.focus-guard'), 'focus guard card')
ok(doc.body.textContent.includes('Android app limits here are reminders inside Daybloom'), 'the card says external limits are reminders only')
ok(doc.querySelector('.focus-guard').textContent.includes('Focus is guarded'), 'the default state is guarded')
ok(doc.body.textContent.includes('Some activity is missing or capped'), 'a partial day is labelled')
ok(doc.body.textContent.includes('hour ? / 10 min'), 'a partial day cannot claim the true hour peak')
ok(doc.querySelector('.hour-strip[role=img]')?.getAttribute('aria-label')?.includes('09:00 7 min'), 'the hour strip has a text label')
ok(!doc.body.textContent.includes('Peak 09:00'), 'incomplete activity cannot establish the peak')
ok(doc.body.textContent.includes('Observed · 09:00'), 'the highest observed bar is labelled as incomplete')
ok(doc.body.textContent.includes('Hourly unknown'), 'an app with no hours says unknown, not a guess')

// 2. Ask for a break. The start button stays disabled until the wait has passed.
click(byText('button', 'Ask for a break'))
await sleep(150)
let persisted = stored().focus
ok(persisted?.mode === 'asking', 'the ask is saved as asking')
const startBtn = () => byText('button', 'Start break')
ok(startBtn()?.disabled === true, 'Start break is disabled during the wait')
ok(doc.body.textContent.includes('Wait'), 'the wait countdown is shown')

// 3. A wrong answer is refused and the request stays open.
const quizInput = () => $$('.focus-guard input')[0]
setValue(quizInput(), String(persisted.quiz.answer + 1))
clock.advance(21_000)
await sleep(1100)
ok(startBtn()?.disabled === false, 'after the wait the answer box opens')
click(startBtn())
await sleep(150)
ok(stored().focus.mode === 'asking', 'a wrong answer keeps the request open')
ok(doc.body.textContent.includes('That answer is not right'), 'the wrong answer is explained')

// 4. The right answer starts the break, which is saved with an end time.
setValue(quizInput(), String(persisted.quiz.answer))
click(startBtn())
await sleep(150)
persisted = stored().focus
ok(persisted.mode === 'break', 'the right answer starts the break')
ok(persisted.endsAt - persisted.startedAt === 10 * 60_000, 'the break lasts the chosen 10 minutes')

// A closed jsdom window no longer exposes storage. Snapshot before closing
// and use the new window's event constructors and input setters after reload.
function reload() {
  const journal = app.stored()
  app.w.close()
  app = boot(journal)
}
// 5. Reload mid-break: the break is still running from saved times.
reload()
clock = fakeClock(app.w, clock.offset())
await app.openTool('Screen time')
await app.waitFor(() => app.doc.querySelector('.focus-guard'), 'guard after reload')
ok(app.doc.querySelector('.focus-guard').textContent.includes('Break until'), 'a reload mid-break keeps the break')

// 6. Extend once (limited to two), then override for an emergency.
app.click(app.byText('button', '+5 min'))
await app.sleep(150)
ok(app.stored().focus.extensions === 1, 'one extension is recorded')
app.click(app.byText('button', 'Emergency access'))
await app.sleep(150)
const overridden = app.stored().focus
ok(overridden.mode === 'override', 'emergency access switches to an override')
ok(overridden.overrides.length === 1, 'the override is logged once')
ok(overridden.breaksToday === 1, 'the override did not use up a break')
ok(app.doc.body.textContent.includes('Emergency access started'), 'the override is announced in plain words')

// 7. Expiry: after the override ends, the guard returns by itself, even after a reload.
clock.advance(11 * 60_000)
reload()
clock = fakeClock(app.w, clock.offset())
await app.openTool('Screen time')
await app.waitFor(() => app.doc.querySelector('.focus-guard'), 'guard after expiry')
ok(app.doc.querySelector('.focus-guard').textContent.includes('Focus is guarded'), 'the override ends and returns to guarded by itself')

// 8. Delayed edit: loosening the limit waits, and can be undone before it takes effect.
app.click(app.doc.querySelector('button[aria-label="Daily limit for Reels"]'))
await app.sleep(200)
app.setValue(app.label('Daily minutes'), '60')
app.click(app.byText('button', 'Save limit'))
await app.sleep(200)
let state = app.stored()
ok(state.focus.pending.length === 1, 'a loosening is queued, not applied')
ok(state.limits[0].minutes === 30, 'the limit is still 30 while the loosening waits')
ok(app.doc.body.textContent.includes('Loosening saved'), 'the wait is announced')
const undo = app.doc.querySelector('button[aria-label="Undo loosening for Reels"]')
ok(!!undo, 'the waiting change can be undone from the card')
app.click(undo)
await app.sleep(150)
ok(app.stored().focus.pending.length === 0, 'undo removes the waiting change')

// Queue again and let the wait end. The change applies once, and a reload keeps it.
app.click(app.doc.querySelector('button[aria-label="Daily limit for Reels"]'))
await app.sleep(200)
app.setValue(app.label('Daily minutes'), '60')
app.click(app.byText('button', 'Save limit'))
await app.sleep(200)
clock.advance(61 * 60_000)
await sleep(0)
await app.sleep(200)
reload()
clock = fakeClock(app.w, clock.offset())
await app.openTool('Screen time')
await app.waitFor(() => app.doc.querySelector('.focus-guard'), 'guard after wait')
await app.sleep(300)
state = app.stored()
ok(state.limits[0].minutes === 60, 'the loosening applies once the wait has ended, and survives reload')
ok(state.focus.pending.length === 0, 'nothing is left waiting')

// 9. Tightening is immediate: it saves straight away.
app.click(app.doc.querySelector('button[aria-label="Daily limit for Reels"]'))
await app.sleep(200)
app.setValue(app.label('Daily minutes'), '20')
app.click(app.byText('button', 'Save limit'))
await app.sleep(200)
ok(app.stored().limits[0].minutes === 20, 'tightening applies at once')

app.w.close()
console.log('focus flow finished')
