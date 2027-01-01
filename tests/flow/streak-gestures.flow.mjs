// Streak card gestures and empty state, in jsdom (DOM flow, not visual QA).
// Pointer input is dispatched as MouseEvents with clientX/clientY, which is what
// React reads for pointer events in this environment.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { freshLifeData } from '../../src/lib/life.ts'
import { freshGrowth } from '../../src/lib/growth.ts'
import { localDate, offset } from '../../src/lib/dates.ts'

const ok = check([])
const today = localDate()

// ---- 1. empty state on a journal with no habits
{
  const app = boot({ ...emptyData(), life: freshLifeData(), growth: freshGrowth() })
  const { doc, waitFor, sleep, click, openTool } = app
  await openTool('Habits')
  await waitFor(() => doc.querySelector('.habit-empty'), 'empty state')
  ok(/No habits yet/.test(doc.querySelector('.habit-empty h2')?.textContent ?? ''), 'an empty journal says "No habits yet"')
  ok(!/No habits due on this day/.test(doc.body.textContent), 'the summary does not claim habits are due')
  click(doc.querySelector('.habit-empty button'))
  await sleep(150)
  ok(!!doc.querySelector('dialog[open]'), 'the empty state’s New habit button opens the habit editor')
}

// ---- 2. gestures on a real habit card
{
  const habit = {
    id: 'h-read-1', name: 'Read', kind: 'build', start: offset(today, -10), days: [0, 1, 2, 3, 4, 5, 6], target: 1, unit: '', reason: '',
    entries: {}, pauses: [],
  }
  const app = boot({ ...emptyData(), life: freshLifeData(), growth: { ...freshGrowth(), habits: [habit] } })
  const { doc, w, waitFor, sleep, openTool } = app
  await openTool('Habits')
  const check1 = await waitFor(() => doc.querySelector('.habit-check[aria-label="Complete Read"]'), 'read check')
  const fire = (el, type, x = 10, y = 10) => el.dispatchEvent(new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }))
  const stored = () => JSON.parse(w.localStorage.getItem('daybloom.v1.journal')).growth.habits[0].entries
  const done = () => Object.keys(stored()).length > 0 && Object.values(stored()).some((e) => e.done || e.value)

  // Tap: a quick press and release is the normal action (complete).
  fire(check1, 'pointerdown'); fire(check1, 'pointerup'); fire(check1, 'click')
  await sleep(120)
  ok(doc.querySelector('.habit-check[aria-label="Complete Read"]') === null ? true : !!doc.querySelector('.habit-check.done') || done(), 'a tap completes the habit')
  ok(doc.querySelector('dialog[open]') === null, 'a tap does not open the detail sheet')

  // Undo from the toast restores the prior state.
  const undo = await waitFor(() => [...doc.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Undo'), 'undo', 1000).catch(() => null)
  ok(!!undo, 'completing a habit offers Undo')
  if (undo) {
    undo.dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
    await sleep(120)
    ok(!done(), 'Undo clears the completion again')
  }
}
{
  const habit = {
    id: 'h-read-2', name: 'Stretch', kind: 'build', start: offset(today, -10), days: [0, 1, 2, 3, 4, 5, 6], target: 1, unit: '', reason: '',
    entries: {}, pauses: [],
  }
  const app = boot({ ...emptyData(), life: freshLifeData(), growth: { ...freshGrowth(), habits: [habit] } })
  const { doc, w, waitFor, sleep, openTool } = app
  await openTool('Habits')
  const btn = await waitFor(() => doc.querySelector('.habit-check[aria-label="Complete Stretch"]'), 'stretch check')
  const fire = (el, type, x = 10, y = 10) => el.dispatchEvent(new w.MouseEvent(type, { clientX: x, clientY: y, bubbles: true, cancelable: true, button: 0 }))
  const entries = () => JSON.parse(w.localStorage.getItem('daybloom.v1.journal')).growth.habits[0].entries

  // Long press: holding opens the habit's detail sheet and does not complete it.
  fire(btn, 'pointerdown')
  await sleep(600)
  fire(btn, 'pointerup')
  fire(btn, 'click')
  await sleep(150)
  ok(!!doc.querySelector('dialog[open]'), 'a long press opens the habit detail sheet')
  ok(Object.keys(entries()).length === 0, 'a long press does not also complete the habit')
  // Close through the sheet's own control, so React state and the dialog agree.
  const close = [...doc.querySelectorAll('dialog[open] button')].find((b) => /close/i.test(b.getAttribute('aria-label') ?? b.textContent))
  close?.dispatchEvent(new w.MouseEvent('click', { bubbles: true }))
  await sleep(150)
  ok(!doc.querySelector('dialog[open]'), 'the sheet closes through its own control')

  // A drag (scroll) cancels the press: no sheet, no completion.
  const btn2 = doc.querySelector('.habit-check[aria-label="Complete Stretch"]')
  fire(btn2, 'pointerdown', 10, 10)
  fire(btn2, 'pointermove', 60, 10)
  await sleep(600)
  fire(btn2, 'pointerup', 60, 10)
  fire(btn2, 'click')
  await sleep(120)
  ok(!doc.querySelector('dialog[open]'), 'a drag past the slop never opens the detail sheet')
  ok(Object.keys(entries()).length === 0, 'a drag does not complete the habit either')

  // Keyboard: Shift+Enter is the keyboard route to the same detail sheet.
  btn2.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }))
  await sleep(120)
  ok(!!doc.querySelector('dialog[open]'), 'Shift+Enter opens the detail sheet from the keyboard')
  ok(btn2.getAttribute('aria-keyshortcuts') === 'Shift+Enter', 'the shortcut is announced to assistive technology')
}

process.exit(process.exitCode ?? 0)
