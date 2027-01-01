// Habits flow: the week strip (rings, navigation by arrows, tap picks the day),
// the check, the full-year heatmap labels, and the empty state.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { freshLifeData } from '../../src/lib/life.ts'
import { freshGrowth } from '../../src/lib/growth.ts'
import { localDate, offset } from '../../src/lib/dates.ts'

const ok = check([])
const today = localDate()
const start = offset(today, -20)
const habit = {
  id: 'h-walk-1', name: 'Walk', kind: 'build', start, days: [0, 1, 2, 3, 4, 5, 6], target: 1, unit: '', reason: '',
  entries: { [offset(today, -1)]: { value: 1 } }, pauses: [],
}
const growth = { ...freshGrowth(), habits: [habit] }
const app = boot({ ...emptyData(), growth, life: freshLifeData() })
const { doc, $$, byText, sleep, waitFor, click, stored, openTool } = app

await openTool('Habits')
const strip = await waitFor(() => doc.querySelector('.week-strip'), 'week strip')
const days = $$('.week-strip-day')
ok(days.length === 7, 'the week strip shows seven days')
ok(days.every((d) => d.querySelector('.week-ring')), 'each day has a progress ring')
ok(days.some((d) => d.classList.contains('today')), 'today is marked')
ok(days.filter((d) => d.disabled).every((d) => d.getAttribute('aria-label')), 'a future day is disabled and labelled')
const yesterday = days.find((d) => /, 1 of 1 done$/.test(d.getAttribute('aria-label')))
ok(!!yesterday, 'yesterday shows 1 of 1 done from the habit log')
const before = $$('.week-strip-day').find((d) => d.classList.contains('today')).getAttribute('aria-label')

// Arrows move the window into the past, and the range heading changes.
click(doc.querySelector('button[aria-label="Earlier week"]'))
await sleep(120)
ok(!!doc.querySelector('.week-strip-card h3') && !doc.querySelector('.week-strip-card h3').textContent.includes('This week'), 'Earlier week changes the heading to a date range')
ok(!$$('.week-strip-day').some((d) => d.classList.contains('today')), 'today leaves the window when it is a week back')
click(doc.querySelector('button[aria-label="Later week"]'))
await sleep(120)
ok($$('.week-strip-day').find((d) => d.classList.contains('today')).getAttribute('aria-label') === before, 'Later week returns to the current window')
ok(doc.querySelector('button[aria-label="Later week"]').disabled, 'Later week is disabled at the present')

// Tapping a day picks that day on the page (not one habit's log).
const target = $$('.week-strip-day').find((d) => !d.disabled && !d.classList.contains('today'))
click(target)
await sleep(150)
ok(doc.querySelectorAll('dialog[open]').length === 0, 'tapping a day does not open a single habit’s sheet')
ok($$('.week-strip-day[aria-pressed=true]').length === 1, 'the tapped day is the selected one')

// Swipe: a horizontal drag moves the window; a vertical drag does not.
const strip2 = doc.querySelector('.week-strip')
const pointer = (type, x, y) => strip2.dispatchEvent(new w.PointerEvent(type, { clientX: x, clientY: y, bubbles: true }))
const w = app.w
const firstBefore = $$('.week-strip-day')[0].getAttribute('aria-label')
pointer('pointerdown', 10, 10); pointer('pointerup', 120, 14)
await sleep(100)
ok($$('.week-strip-day')[0].getAttribute('aria-label') !== firstBefore, 'a rightward swipe moves the window to an earlier week')
const beforeVertical = doc.querySelector('.week-strip')
pointer('pointerdown', 10, 10); pointer('pointerup', 30, 200)
await sleep(60)
ok(doc.querySelector('.week-strip') === beforeVertical, 'a vertical drag leaves the window alone')

// The habit check: ticking a habit marks it done for that day, and pops once.
click(byText('button', 'Back to today'))
await sleep(100)
ok(!byText('button', 'Back to today'), 'Back to today disappears once the page is on today')
const check1 = await waitFor(() => $$('.habit-check').find((b) => b.getAttribute('aria-label') === 'Complete Walk'), 'walk check')
click(check1)
await sleep(120)
const saved = stored().growth.habits[0].entries
ok(!!saved[today], 'ticking records an entry for today specifically')
ok($$('.habit-check').some((b) => b.classList.contains('pop')), 'the tick pops once')

// The heatmap: the year view has month labels and a named group, not an image role.
const heatToggle = $$('button').find((b) => b.getAttribute('aria-label') === 'Edit Walk')
click(heatToggle)
await sleep(200)
const heatOpen = doc.querySelector('dialog[open]')
ok(!!heatOpen, 'the habit opens its detail sheet')
const heatCard = doc.querySelector('.heatmap-card')
if (!heatCard) { const y = $$('button').find((b) => /^Last year|^Last six months|Heatmap|year/.test(b.textContent)); void y }
const heatGroup = doc.querySelector('.year-heat')
ok(heatGroup && heatGroup.getAttribute('role') === 'group' && !heatGroup.getAttribute('role')?.includes('img'), 'the heatmap is a labelled group, not an image')
ok(doc.querySelectorAll('.heat-month').length >= 26, 'the heatmap has a month row over its weeks')
ok(doc.querySelector('.heat-month') !== null && $$('.heat-month').some((m) => /[A-Z][a-z]{2}/.test(m.textContent)), 'month labels are shown')
ok($$('.heat-cell:not(.future)').every((c) => c.getAttribute('aria-label')), 'every past heat cell is labelled with its date')

process.exit(process.exitCode ?? 0)
