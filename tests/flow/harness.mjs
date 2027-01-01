// jsdom harness: boots the built app with a seeded journal. Not a browser, so it
// is DOM-flow evidence only, not visual QA.
import { JSDOM } from 'jsdom'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

export const flowOut = process.env.DAYBLOOM_FLOW_OUT || path.join(process.env.TMPDIR || os.tmpdir(), 'daybloom-flow')

export function boot(seed) {
  const bundle = fs.readFileSync(path.join(flowOut, 'client.js'), 'utf8')
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/', runScripts: 'dangerously', pretendToBeVisual: true,
  })
  const w = dom.window
  w.HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  w.HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  w.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
  w.scrollTo = () => {}
  w.console.error = (...a) => { if (!String(a[0]).includes('not wrapped in act')) process.stderr.write('[console.error] ' + a.map(String).join(' ').slice(0, 300) + '\n') }
  w.localStorage.setItem('daybloom.v1.journal', JSON.stringify(seed))
  w.localStorage.setItem('daybloom.v1.mode', 'journal')
  w.process = { env: { NODE_ENV: 'production' } }
  w.eval(bundle)
  w.DaybloomClient.mount(w.document.getElementById('root'))
  const doc = w.document
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const $$ = (sel) => [...doc.querySelectorAll(sel)]
  const byText = (sel, text) => $$(sel).find((el) => el.textContent.trim().replace(/\s+/g, ' ') === text || el.getAttribute('aria-label') === text)
  async function waitFor(fn, label, ms = 4000) {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) {
      const v = fn()
      if (v) return v
      await sleep(50)
    }
    throw new Error('timeout: ' + label)
  }
  const click = (el) => { if (!el) throw new Error('missing element'); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })) }
  // React tracks input values itself, so set them through the native setter.
  const setValue = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? w.HTMLSelectElement.prototype : w.HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v)
    el.dispatchEvent(new w.Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  }
  const fileInput = (accept) => doc.querySelector(`input[type=file][accept="${accept}"]`)
  const pickFile = (input, name, content, type = 'text/plain') => {
    const file = new w.File([content], name, { type })
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    input.dispatchEvent(new w.Event('change', { bubbles: true }))
  }
  const stored = (key = 'daybloom.v1.journal') => JSON.parse(w.localStorage.getItem(key))
  const label = (text) => $$('label').find((l) => l.textContent.trim().startsWith(text))?.querySelector('input,select,textarea')
  const openTool = async (name) => {
    click(await waitFor(() => $$('button').find((b) => b.getAttribute('aria-label') === 'All tools'), 'all tools'))
    await sleep(150)
    click(await waitFor(() => $$('button').find((b) => b.textContent.trim() === name), name + ' tile'))
    await sleep(250)
  }
  const tab = (name) => click(await_(() => $$('[role=tab]').find((b) => b.textContent.trim().startsWith(name)), name + ' tab'))
  return { w, doc, $$, byText, sleep, waitFor, click, setValue, pickFile, fileInput, stored, label, openTool, tab }
}

// Synchronous lookup used by tab(); fails loudly when the element is missing.
function await_(fn, label) {
  const v = fn()
  if (!v) throw new Error('missing ' + label)
  return v
}

export function check(results) {
  return (ok, msg) => {
    results.push({ ok, msg })
    console.log((ok ? 'ok   ' : 'FAIL ') + msg)
    if (!ok) process.exitCode = 1
  }
}
