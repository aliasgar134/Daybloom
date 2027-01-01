// Replacement cards and limit options, in the real Limits page. DOM-flow evidence only.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { localDate } from '../../src/lib/dates.ts'
import { offset } from '../../src/lib/dates.ts'

const ok = check([])
const today = localDate()
const seed = {
  ...emptyData('Alex'),
  limits: [{ id: 'l1', name: 'Maps', pkg: 'com.maps', minutes: 30, rule: 'block' }],
  tasks: [
    { id: 'x1', title: 'Pay the electricity bill', category: 'Work', day: offset(today, -1), time: '08:00', duration: 15, important: true, done: false, notes: '' },
  ],
}
const app = boot(seed)
const { doc, $$, byText, sleep, waitFor, click, setValue, stored, label, openTool } = app

await openTool('Screen time')
await waitFor(() => doc.querySelector('.replacement'), 'replacement cards')
ok(doc.body.textContent.includes('Pay the electricity bill'), 'the most important open task is shown, from the real task list')

// Water: one tap adds 250 ml and is saved.
click(byText('button', 'Add 250 ml'))
await sleep(150)
ok(stored().health[today]?.water === 250, 'one tap adds 250 ml and is saved')

// Parking lot: a link is kept as text, and nothing opens.
const opened = []
app.w.open = (...args) => opened.push(args)
setValue(label('Write it down for later'), 'read https://example.com/post')
click(byText('button', 'Park it'))
await sleep(150)
ok(stored().parking?.[0]?.text === 'read https://example.com/post', 'the curiosity is parked as plain text')
ok(opened.length === 0, 'parking a link opens nothing')
ok(doc.body.textContent.includes('Links are shown as words, never opened'), 'the card says links are not opened')

// Empty input is refused with a reason.
setValue(label('Write it down for later'), '   ')
click(byText('button', 'Park it'))
await sleep(100)
ok(doc.body.textContent.includes('Write a few words to park.'), 'an empty park is refused with a reason')

// Essential flag on a limit is a weakening, so it waits like a loosening, and can be undone.
click(doc.querySelector('button.app-limit'))
await sleep(200)
const box = [...doc.querySelectorAll('input[type=checkbox]')].find((i) => i.closest('label')?.textContent.includes('Essential utility'))
ok(!!box, 'the limit sheet offers an essential utility choice')
click(box)
click(byText('button', 'Save limit'))
await sleep(250)
let st = stored()
ok(!st.limits[0].essential, 'marking essential does not apply at once')
ok((st.focus?.pending ?? []).some((p) => p.limit?.essential === true || p.next?.essential === true || JSON.stringify(p).includes('"essential":true')), 'the essential change waits in the pending queue')
const undoBtn = doc.querySelector('button[aria-label^="Undo loosening"]')
ok(!!undoBtn, 'the waiting essential change can be undone')
click(undoBtn)
await sleep(150)
ok((stored().focus?.pending ?? []).length === 0, 'undo clears the waiting essential change')

// Minimal view hides the replacement cards and keeps the limit list. It keeps the data.
click(byText('button', 'Minimal view'))
await sleep(150)
ok(!doc.querySelector('.replacement'), 'minimal view hides the replacement cards')
ok(stored().minimalView === true, 'minimal view is saved')
ok(!!doc.querySelector('.focus-guard'), 'minimal view keeps the focus guard')
ok(stored().parking?.length === 1, 'hiding the cards does not delete parked notes')
click(byText('button', 'Show all tools'))
await sleep(150)
ok(!!doc.querySelector('.replacement'), 'Show all tools brings the cards back')

app.w.close()
console.log('replacement flow finished')
