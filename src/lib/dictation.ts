// Voice dictation for the capture bar, kept free of React so it can be tested.
//
// What this module can and cannot promise:
// - It only uses the browser's existing SpeechRecognition. It asks for no new
//   Android permission, downloads no model and calls no paid API.
// - Chromium's recognizer sends audio to a network service unless the on-device
//   recognizer is installed. That is reported as "network", and the UI must get
//   explicit consent before it starts. Nothing is sent silently.
// - Android System WebView does not grant the microphone to this app (the app
//   does not request RECORD_AUDIO), so dictation is reported as unavailable there.

export type Recognizability = 'local' | 'network' | 'unsupported' | 'in-app-blocked'

export type DictationCapability = {
  state: Recognizability
  label: string
  detail: string
  // Only "network" needs consent before the microphone opens.
  needsConsent: boolean
}

export type DictationEnv = {
  hasRecognizer: boolean
  userAgent: string
  // Result of SpeechRecognition.available({processLocally:true}) when the browser
  // offers it, otherwise undefined.
  localInstalled?: boolean
}

// Android WebView marks itself with "; wv" and/or a "Version/x.y" token next to
// the Chrome token. Both are treated as "this app's own WebView".
export function isAndroidWebView(ua: string): boolean {
  return /\bAndroid\b/i.test(ua) && (/;\s*wv\)/i.test(ua) || /\bVersion\/\d/.test(ua))
}

export function dictationCapability(env: DictationEnv): DictationCapability {
  if (!env.hasRecognizer) {
    return {
      state: 'unsupported',
      label: 'Dictation not available',
      detail: 'This browser has no speech recognition. Type the sentence; Bloom reads it the same way.',
      needsConsent: false,
    }
  }
  if (isAndroidWebView(env.userAgent)) {
    return {
      state: 'in-app-blocked',
      label: 'Dictation not available in the app',
      detail: 'The app does not request microphone access, so the WebView cannot listen. Type the sentence instead.',
      needsConsent: false,
    }
  }
  if (env.localInstalled === true) {
    return {
      state: 'local',
      label: 'On-device dictation',
      detail: 'Speech is recognised on this device.',
      needsConsent: false,
    }
  }
  return {
    state: 'network',
    label: 'Network dictation',
    detail: 'The browser sends your audio to its speech service to recognise it. Allow that once to use it, or type instead.',
    needsConsent: true,
  }
}

// ----------------------------------------------------------------- errors ---

export type DictationError = 'denied' | 'no-speech' | 'no-microphone' | 'network' | 'cancelled' | 'error'

// Maps the Web Speech error codes to the few outcomes the UI words differently.
export function classifyDictationError(code: string | undefined): DictationError {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'denied'
    case 'no-speech':
      return 'no-speech'
    case 'audio-capture':
      return 'no-microphone'
    case 'network':
      return 'network'
    case 'aborted':
      return 'cancelled'
    default:
      return 'error'
  }
}

export const dictationMessage: Record<DictationError, string> = {
  denied: 'Microphone access was refused. Nothing was recorded. Type the sentence instead.',
  'no-speech': 'No speech was heard. Try again, or type the sentence.',
  'no-microphone': 'No microphone was found. Type the sentence instead.',
  network: 'The speech service could not be reached. Nothing was sent. Type the sentence instead.',
  cancelled: 'Dictation was stopped. Whatever you had is still in the box.',
  error: 'Dictation stopped unexpectedly. Type the sentence instead.',
}

// ------------------------------------------------------------- session ---

// The subset of the Web Speech API the session uses. The real object matches this
// shape; tests pass a fake.
export type RecognizerLike = {
  lang: string
  interimResults: boolean
  continuous: boolean
  onresult: ((e: RecognitionEventLike) => void) | null
  onerror: ((e: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort?: () => void
}

export type RecognitionEventLike = {
  resultIndex: number
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
}

export type DictationHandlers = {
  // Called with only the text recognised since the session started.
  onHeard: (heard: { final: string; interim: string }) => void
  onError: (kind: DictationError) => void
  onEnd: () => void
}

export type DictationSession = {
  readonly token: number
  readonly active: boolean
  stop: () => void
  // True while this session is still the one the UI is listening to.
  isCurrent: () => boolean
}

// One recognizer per session. Every callback checks its own token first, so a
// late event from an old recognizer (after stop, restart or unmount) is dropped
// instead of writing into a newer transcript.
export function createDictation(
  makeRecognizer: () => RecognizerLike,
  lang: string,
  handlers: DictationHandlers,
): DictationSession {
  const token = ++tokenCounter
  let active = true
  let finalText = ''
  const rec = makeRecognizer()
  rec.lang = lang
  rec.interimResults = true
  rec.continuous = false
  const alive = () => active && token === tokenCounter
  rec.onresult = (e) => {
    if (!alive()) return
    let final = finalText
    let interim = ''
    for (let i = e.resultIndex ?? 0; i < e.results.length; i++) {
      const r = e.results[i]
      const text = r[0]?.transcript ?? ''
      if (r.isFinal) final = (final + ' ' + text).trim()
      else interim = (interim + ' ' + text).trim()
    }
    finalText = final
    handlers.onHeard({ final, interim })
  }
  rec.onerror = (e) => {
    if (!alive()) return
    handlers.onError(classifyDictationError(e?.error))
    finish()
  }
  rec.onend = () => {
    if (!alive()) return
    finish()
    handlers.onEnd()
  }
  function finish() {
    active = false
  }
  try {
    rec.start()
  } catch {
    active = false
    handlers.onError('error')
  }
  return {
    token,
    get active() {
      return active
    },
    stop() {
      if (!active) return
      active = false
      try {
        rec.stop()
      } catch {
        /* already stopped */
      }
    },
    isCurrent: () => alive(),
  }
}
let tokenCounter = 0

// ----------------------------------------------------------- transcript ---

// While listening, the text box belongs to the user once they have typed. Heard
// text then goes to a separate line the user can accept, instead of overwriting.
export function applyHeard(current: string, heardAtStart: string, heard: string, userEdited: boolean): {
  text: string
  pendingHeard: string
} {
  if (userEdited) return { text: current, pendingHeard: heard }
  const prefix = heardAtStart.trim()
  const text = (prefix ? prefix + ' ' : '') + heard
  return { text: text.trim(), pendingHeard: '' }
}
