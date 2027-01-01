// Drives the built client bundle in jsdom: capture bar, portion choices,
// double-tap guard, independent identical logs, undo precision.
import { JSDOM } from 'jsdom'
import { readFileSync } from 'node:fs'

const bundle = readFileSync('.tmp/client/client.js', 'utf8') + '\nwindow.DaybloomTest = DaybloomTest;'
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  url: 'http://localhost/',
  pretendToBeVisual: true,
  runScripts: 'dangerously',
})
const { window } = dom
for (const key of ['navigator', 'crypto']) {
  Object.defineProperty(globalThis, key, { value: window[key], configurable: true })
}
globalThis.window = window
globalThis.document = window.document
globalThis.HTMLElement = window.HTMLElement
globalThis.localStorage = window.localStorage
window.localStorage.setItem('daybloom.v1.mode', 'journal')
window.localStorage.setItem('daybloom.v1.mode', 'journal')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const root = window.document.getElementById('root')
window.addEventListener('unhandledrejection', (e) => console.log('REJECTION', e.reason && e.reason.message))
window.addEventListener('error', (e) => console.log('ERR', e.message))
window.eval(bundle)
window.DaybloomTest.mount(root)
await sleep(600)
console.log('catalog in window?', typeof window.fetch)

const input = () => root.querySelector('input[aria-label="Capture or ask Bloom"]')
const setValue = (el, value) => {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(el, value)
  el.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const click = (el) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
const text = () => root.textContent
const journal = () => JSON.parse(window.localStorage.getItem('daybloom.v1.journal') || '{}')

const results = []
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(ok ? 'ok  ' : 'FAIL', name, detail)
}

// 1. Review opens with portion choices for a bare dal, not a guessed amount.
setValue(input(), 'ate two rotis and dal')
input().form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
await sleep(120)
const review = root.querySelector('.review-panel')
check('review panel opens for the meal', Boolean(review))
const portion = root.querySelector('.portion-field select')
check('bare dal asks for a portion instead of assuming grams', Boolean(portion))
console.log('REVIEW HTML:', (review?.textContent||'').slice(0,400));
check('dal options name lentils, never beef', /cup/.test(portion?.textContent || '') && !/beef/i.test(text()))
const options = [...(portion?.querySelectorAll('option') || [])].filter((o) => o.value !== '')
check('portion options carry real gram weights', options.some((o) => /\d+ g/.test(o.textContent || '')), options.map((o) => o.textContent.trim()).join(' | '))
// Save is disabled until the portion is chosen.
const saveBtn = [...root.querySelectorAll('button')].find((b) => /Save records/i.test(b.textContent || ''))
check('save stays disabled while the portion is unanswered', Boolean(saveBtn?.disabled))

// 2. Pick a portion -> save becomes possible, then save.
portion.value = '0'
portion.dispatchEvent(new window.Event('change', { bubbles: true }))
await sleep(80)
const saveBtn2 = [...root.querySelectorAll('button')].find((b) => /Save records/i.test(b.textContent || ''))
check('save enabled after choosing a portion', Boolean(saveBtn2 && !saveBtn2.disabled))
click(saveBtn2)
await sleep(150)
let j = journal()
check('two food entries saved', (j.diet?.entries || []).length === 2, JSON.stringify((j.diet?.entries || []).map((e) => e.groups || e.code)))
const reply = root.querySelector('.capture-reply')
check('reply confirms the save', /Saved 2 records/.test(reply?.textContent || ''), reply?.textContent?.slice(0, 60))
check('confirmation id stored in transcript', (j.life?.transcript || []).some((t) => t.confirmationId && t.actions?.length))

// 3. Same sentence again -> a second, independent copy is allowed.
setValue(input(), 'ate two rotis and dal')
input().form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
await sleep(120)
const portion2 = root.querySelector('.portion-field select')
portion2.value = '0'
portion2.dispatchEvent(new window.Event('change', { bubbles: true }))
await sleep(60)
click([...root.querySelectorAll('button')].find((b) => /Save records/i.test(b.textContent || '')))
await sleep(150)
j = journal()
check('a second identical meal is logged independently', (j.diet?.entries || []).length === 4)

// 4. Undo the second batch only: the first meal stays.
click([...root.querySelectorAll('button')].find((b) => /Undo/i.test(b.textContent || '')))
await sleep(120)
j = journal()
check('undo removes only the batch it belongs to', (j.diet?.entries || []).length === 2, `${(j.diet?.entries || []).length} entries left`)


// 5. Double tap on Save must not write twice.
setValue(input(), 'spent 50 rupees on auto')
input().form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
await sleep(120)
const saveA = [...root.querySelectorAll('button')].find((b) => /Save records/i.test(b.textContent || ''))
click(saveA)
click(saveA)
await sleep(180)
j = journal()
check('a double tap on Save writes one expense', (j.ledger?.entries || []).length === 1, String((j.ledger?.entries || []).length))

// 6. The same expense said again later is a deliberate second entry.
setValue(input(), 'spent 50 rupees on auto')
input().form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }))
await sleep(120)
click([...root.querySelectorAll('button')].find((b) => /Save records/i.test(b.textContent || '')))
await sleep(180)
j = journal()
check('a deliberate identical expense on the same day is allowed', (j.ledger?.entries || []).length === 2)

// 7. Undo the latest batch only.
const undoBtns = [...root.querySelectorAll('button')].filter((b) => /Undo/i.test(b.textContent || ''))
click(undoBtns[undoBtns.length - 1])
await sleep(150)
j = journal()
check('undo leaves the earlier identical expense in place', (j.ledger?.entries || []).length === 1)

// 8. Sleep page renders duration-only nights honestly.
window.location.hash = '#sleep'
window.dispatchEvent(new window.HashChangeEvent('hashchange'))
await sleep(250)
console.log('SLEEP PAGE:', (root.textContent || '').slice(0, 120))

console.log(results.filter((r) => !r.ok).length === 0 ? 'ALL OK' : 'FAILURES: ' + results.filter((r) => !r.ok).map((r) => r.name).join('; '))
process.exit(results.some((r) => !r.ok) ? 1 : 0)
