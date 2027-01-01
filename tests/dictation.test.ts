import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyHeard,
  classifyDictationError,
  createDictation,
  dictationCapability,
  isAndroidWebView,
  type RecognizerLike,
} from '../src/lib/dictation.ts'

const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0 Safari/537.36'
const WEBVIEW = 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/139.0 Mobile Safari/537.36'

// A fake recognizer that records its lifecycle so tests can drive events by hand.
function fakeRecognizer() {
  const r: RecognizerLike & { started: number; stopped: number; lang: string } = {
    lang: '',
    interimResults: false,
    continuous: true,
    onresult: null,
    onerror: null,
    onend: null,
    started: 0,
    stopped: 0,
    start() {
      this.started++
    },
    stop() {
      this.stopped++
    },
  }
  return r
}

test('capability: no recognizer API means typing is the only route', () => {
  const c = dictationCapability({ hasRecognizer: false, userAgent: CHROME })
  assert.equal(c.state, 'unsupported')
  assert.equal(c.needsConsent, false)
})

test('capability: the app WebView is reported as blocked, not as working', () => {
  assert.equal(isAndroidWebView(WEBVIEW), true)
  assert.equal(isAndroidWebView(CHROME), false)
  const c = dictationCapability({ hasRecognizer: true, userAgent: WEBVIEW })
  assert.equal(c.state, 'in-app-blocked')
  assert.match(c.detail, /does not request microphone/)
})

test('capability: a recognizer that may send audio out needs consent, and on-device recognition is labelled', () => {
  const net = dictationCapability({ hasRecognizer: true, userAgent: CHROME, localInstalled: false })
  assert.equal(net.state, 'network')
  assert.equal(net.needsConsent, true, 'network dictation must never start without consent')
  const unknown = dictationCapability({ hasRecognizer: true, userAgent: CHROME })
  assert.equal(unknown.state, 'network', 'without proof of on-device support it is treated as network')
  const local = dictationCapability({ hasRecognizer: true, userAgent: CHROME, localInstalled: true })
  assert.equal(local.state, 'local')
  assert.equal(local.needsConsent, false)
})

test('errors: each recogniser code maps to one honest outcome', () => {
  assert.equal(classifyDictationError('not-allowed'), 'denied')
  assert.equal(classifyDictationError('service-not-allowed'), 'denied')
  assert.equal(classifyDictationError('no-speech'), 'no-speech')
  assert.equal(classifyDictationError('audio-capture'), 'no-microphone')
  assert.equal(classifyDictationError('network'), 'network')
  assert.equal(classifyDictationError('aborted'), 'cancelled')
  assert.equal(classifyDictationError('something-new'), 'error')
  assert.equal(classifyDictationError(undefined), 'error')
})

test('session: interim text is shown, final text accumulates, and language is set', () => {
  const rec = fakeRecognizer()
  const heard: { final: string; interim: string }[] = []
  createDictation(() => rec, 'en-IN', { onHeard: (h) => heard.push(h), onError: () => {}, onEnd: () => {} })
  assert.equal(rec.lang, 'en-IN')
  assert.equal(rec.interimResults, true)
  assert.equal(rec.started, 1)
  rec.onresult!({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'ate two rotis' } }],
  })
  rec.onresult!({
    resultIndex: 1,
    results: [{ isFinal: true, 0: { transcript: 'ate two rotis' } }, { isFinal: false, 0: { transcript: 'spent 150' } }],
  })
  assert.deepEqual(heard.at(-1), { final: 'ate two rotis', interim: 'spent 150' })
})

test('session: a stale recogniser cannot write after stop, and a restart ignores the old one', () => {
  const first = fakeRecognizer()
  const events: string[] = []
  const a = createDictation(() => first, 'en-IN', {
    onHeard: (h) => events.push('a:' + h.final),
    onError: () => events.push('a:error'),
    onEnd: () => events.push('a:end'),
  })
  a.stop()
  assert.equal(first.stopped, 1)
  // Late events from the stopped recogniser must be dropped.
  first.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'late words' } }] })
  first.onerror!({ error: 'network' })
  first.onend!()
  assert.deepEqual(events as string[], [] as string[], 'nothing from a stopped session reaches the UI')
  assert.equal(a.isCurrent(), false)

  const second = fakeRecognizer()
  const b = createDictation(() => second, 'en-IN', {
    onHeard: (h) => events.push('b:' + h.final),
    onError: () => events.push('b:error'),
    onEnd: () => events.push('b:end'),
  })
  // The first recogniser fires again after the second has started.
  first.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'old' } }] })
  second.onresult!({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'new' } }] })
  assert.deepEqual(events as string[], ['b:new'])
  assert.equal(b.isCurrent(), true)
})

test('session: denied microphone reports denied and ends, with no recorded text', () => {
  const rec = fakeRecognizer()
  const out: string[] = []
  const s = createDictation(() => rec, 'en-IN', {
    onHeard: () => out.push('heard'),
    onError: (k) => out.push(k),
    onEnd: () => out.push('end'),
  })
  rec.onerror!({ error: 'not-allowed' })
  rec.onend!()
  assert.deepEqual(out, ['denied'], 'an error ends the session and the end event is not repeated')
  assert.equal(s.active, false)
})

test('session: a recognizer that throws on start reports an error rather than a false "listening"', () => {
  const out: string[] = []
  const s = createDictation(
    () => ({
      ...fakeRecognizer(),
      start() {
        throw new Error('not allowed here')
      },
    }),
    'en-IN',
    { onHeard: () => {}, onError: (k) => out.push(k), onEnd: () => {} },
  )
  assert.deepEqual(out, ['error'])
  assert.equal(s.active, false)
})

test('transcript: typed text is never overwritten by late speech, and heard text is kept for the user to accept', () => {
  const typed = applyHeard('ate two', 'ate two', 'rotis', true)
  assert.equal(typed.text, 'ate two', 'the user’s text stays exactly as typed')
  assert.equal(typed.pendingHeard, 'rotis', 'the speech waits on its own line')
  const untouched = applyHeard('', '', 'spent 150 on auto', false)
  assert.equal(untouched.text, 'spent 150 on auto')
  assert.equal(untouched.pendingHeard, '')
  const appended = applyHeard('ate two', 'ate two', 'rotis', false)
  assert.equal(appended.text, 'ate two rotis')
})
