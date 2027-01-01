import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Loader2, Mic, MicOff, Pencil, RotateCcw, Sparkles, Undo2, X } from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { loadCatalogue } from '../lib/catalog.ts'
import { classify } from '../lib/intent.ts'
import {
  answerQuestion,
  applyPlan,
  confirmationIdFor,
  planIdFor,
  parsePlan,
  resolvePlan,
  undoReceipts,
  type BloomPlan,
  type DraftEvent,
} from '../lib/assistantBrain.ts'
import type { ActionReceipt, ParsedPlan, Transcript } from '../lib/life.ts'
import { newId } from '../lib/model.ts'
import { answer } from '../lib/assistant.ts'
import { journalAnswer } from '../lib/journalAssistant.ts'
import { localDate } from '../lib/dates.ts'

// planId identifies the reviewed sentence; confirmationId is created the moment
// the user first taps Save, so a double tap or a reload-and-tap carries the same
// id and cannot write the same records twice.
type Pending = { text: string; plan: BloomPlan; confirmationId?: string }
const recordIntents = new Set(['add'])

function eventLine(e: DraftEvent) {
  return e.label
}
function toParsed(plan: BloomPlan): ParsedPlan {
  return {
    summary: plan.summary,
    events: plan.events.map((e) => ({
      kind: e.kind,
      label: e.label,
      day: e.day,
      time: e.time,
      amount: e.amount === undefined ? undefined : e.amount / 100,
      unit: e.kind === 'expense' ? '₹' : undefined,
    })),
    questions: plan.questions,
    conflicts: plan.conflicts,
    confidence: plan.confidence,
  }
}

export type CaptureMode = 'capture' | 'ask'

// One input for voice, typing and quick capture. Recording phrases are turned
// into a reviewable, editable list before anything is saved.
export function BloomCapture({ compact = false, initialMode = 'capture' }: { compact?: boolean; initialMode?: CaptureMode }) {
  const { data, today, now, update, toast, sample } = useApp()
  const [text, setText] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<CaptureMode>(initialMode)
  const [reply, setReply] = useState('')
  const [listening, setListening] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  const [receipts, setReceipts] = useState<ActionReceipt[]>([])
  const [lastReply, setLastReply] = useState<{ text: string; at: number } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const recognition = useRef<{ stop: () => void } | null>(null)

  const store = useRef<Awaited<ReturnType<typeof loadCatalogue>>>([])
  useEffect(() => {
    let alive = true
    void loadCatalogue()
      .catch(() => [])
      .then((list) => {
        if (alive) store.current = list
      })
    return () => {
      alive = false
    }
  }, [])
  async function foods() {
    return store.current.length ? store.current : await loadCatalogue().catch(() => [])
  }

  const recordTranscript = (
    role: 'user' | 'bloom',
    body: string,
    parsed?: ParsedPlan,
    actions?: ActionReceipt[],
    ids?: { planId?: string; confirmationId?: string },
  ) => {
    if (sample) return
    const entry: Transcript = { id: newId(), day: today, at: Date.now(), text: body, role, parsed, actions, ...ids }
    update((d) => {
      if (!d.life) return d
      return { ...d, life: { ...d.life, transcript: [...d.life.transcript.slice(-400), entry] } }
    })
  }

  async function submit(q?: string) {
    const raw = (q ?? text).trim()
    if (!raw) return
    setText('')
    setBusy(true)
    setReply('')
    const day = localDate(now)
    const list = await foods()
    const plan = resolvePlan(parsePlan(raw, day), list, data)
    const intent = classify(raw)
    const looksLikeRecord = plan.events.length > 0 || recordIntents.has(intent) && /\b(add|log|record|note)\b/i.test(raw)
    recordTranscript('user', raw, undefined)
    if (looksLikeRecord && mode === 'capture') {
      if (!plan.events.length) {
        const question = plan.questions[0] ?? 'Tell me what happened, with a time, amount or quantity.'
        setReply(question)
        recordTranscript('bloom', question)
        setPending(null)
      } else {
        setPending({ text: raw, plan: { ...plan, planId: plan.planId ?? planIdFor(raw, day) } })
      }
    } else {
      const contexts = { data, stamp: day, now }
      const journalled = journalAnswer(raw, contexts, list)
      const response = journalled ?? answer(raw, contexts, list)
      const out = response.text || answerQuestion(raw, data, list)
      setReply(out)
      setLastReply({ text: response.text, at: Date.now() })
      recordTranscript('bloom', response.text)
    }
    setBusy(false)
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    void submit()
  }

  const saving = useRef(false)
  async function confirm() {
    if (!pending || saving.current) return
    saving.current = true
    try {
      const list = await foods()
      // One confirmation per reviewed plan. The id is created once and kept on
      // the pending plan, so a double tap or a retry after a reload re-uses it.
      const confirmationId = pending.confirmationId ?? confirmationIdFor(pending.plan)
      setPending({ ...pending, confirmationId })
      const result = applyPlan(data, pending.plan, today, list, now, confirmationId)
      update(() => result.data)
      recordTranscript('user', pending.text, toParsed(pending.plan), undefined, { planId: pending.plan.planId })
      // applyPlan already wrote the confirmation entry with its receipts into the
      // journal; recording it again here would duplicate the transcript line.
      setReply(result.message)
      setReceipts(result.receipts)
      setPending(null)
      if (result.receipts.length) toast(result.message, () => undo(result.receipts))
    } finally {
      saving.current = false
    }
  }

  function undo(rows: ActionReceipt[]) {
    // Undo removes only the records these receipts created. A second identical
    // entry saved in another confirmation carries a different target id and is
    // left untouched.
    update((d) => undoReceipts(d, rows))
    setReceipts([])
    setReply('Undone. Those records were removed.')
    recordTranscript('bloom', 'Undone. Those records were removed.')
  }

  function editEvent(i: number, patch: Partial<DraftEvent>) {
    if (!pending) return
    const events = pending.plan.events.map((e, k) => (k === i ? { ...e, ...patch } : e))
    setPending({ ...pending, plan: { ...pending.plan, events } })
  }

  function dropEvent(i: number) {
    if (!pending) return
    const events = pending.plan.events.filter((_, k) => k !== i)
    setPending({ ...pending, plan: { ...pending.plan, events } })
  }

  function startListening() {
    const w = window as unknown as { webkitSpeechRecognition?: new () => unknown; SpeechRecognition?: new () => unknown }
    const Recognition = w.SpeechRecognition || w.webkitSpeechRecognition
    if (!Recognition) {
      setUnsupported(true)
      return
    }
    try {
      const rec = new Recognition() as {
        lang: string
        interimResults: boolean
        continuous: boolean
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
        onerror: () => void
        onend: () => void
        start: () => void
        stop: () => void
      }
      rec.lang = navigator.language || 'en-IN'
      rec.interimResults = true
      rec.continuous = false
      rec.onresult = (e) => {
        const parts: string[] = []
        for (let i = 0; i < e.results.length; i++) parts.push(e.results[i][0].transcript)
        setText(parts.join(' '))
      }
      rec.onerror = () => setListening(false)
      rec.onend = () => setListening(false)
      rec.start()
      recognition.current = rec
      setListening(true)
      setUnsupported(false)
    } catch {
      setUnsupported(true)
      setListening(false)
    }
  }
  function stopListening() {
    recognition.current?.stop()
    recognition.current = null
    setListening(false)
  }

  return (
    <section className={'assistant-capture' + (compact ? ' compact' : '')}>
      <form className="chat-input capture-input" onSubmit={onSubmit}>
        <input
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={mode === 'capture' ? 'Say or type what happened, e.g. “ate 2 rotis and dal, spent ₹150”' : 'Ask about your records…'}
          aria-label="Capture or ask Bloom"
          maxLength={1000}
          autoComplete="off"
        />
        <IconButton
          type="button"
          label={listening ? 'Stop dictation' : 'Dictate'}
          onClick={listening ? stopListening : startListening}
        >
          {listening ? <MicOff size={19} /> : <Mic size={19} />}
        </IconButton>
        <IconButton label="Send" type="submit" disabled={!text.trim() || busy}>
          {busy ? <Loader2 size={19} /> : <Sparkles size={19} />}
        </IconButton>
      </form>
      <div className="capture-modes">
        <button className={mode === 'capture' ? 'on' : ''} onClick={() => setMode('capture')} type="button">
          Capture
        </button>
        <button className={mode === 'ask' ? 'on' : ''} onClick={() => setMode('ask')} type="button">
          Ask
        </button>
      </div>
      {unsupported && (
        <p className="hint small">
          Dictation is not available in this browser or WebView. You can type the same sentence — Bloom parses it the
          same way.
        </p>
      )}
      {pending && (
        <div className="review-panel card" role="region" aria-label="Review before saving">
          <div className="spread">
            <h3>Review before saving</h3>
            <IconButton label="Cancel" onClick={() => setPending(null)}>
              <X size={18} />
            </IconButton>
          </div>
          <p className="transcript">{pending.text}</p>
          <ul className="event-list">
            {pending.plan.events.map((e, i) => (
              <li key={i} className={e.uncertain ? 'needs' : ''}>
                <strong>{e.kind.replace('-', ' ')}</strong>
                <span>{eventLine(e)}</span>
                {e.day && <small>{e.day}</small>}
                {e.ambiguousTime && e.timeOptions?.length ? (
                  <label className="portion-field">
                    Start time
                    <select
                      defaultValue=""
                      aria-label="Start time"
                      onChange={(ev) => {
                        const picked = e.timeOptions?.[Number(ev.target.value)]
                        if (!picked) return
                        editEvent(i, { time: picked, uncertain: false, ambiguousTime: false, timeOptions: undefined })
                      }}
                    >
                      <option value="" disabled>
                        Pick one…
                      </option>
                      {e.timeOptions.map((t, k) => (
                        <option key={k} value={k}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  e.time && (
                    <input
                      type="time"
                      value={e.time}
                      aria-label="Time"
                      onChange={(ev) => editEvent(i, { time: ev.target.value })}
                    />
                  )
                )}
                {e.kind === 'food' && e.uncertain && e.portionOptions?.length ? (
                  <label className="portion-field">
                    Choose the amount
                    <select
                      defaultValue=""
                      aria-label="Portion"
                      onChange={(ev) => {
                        const chosen = e.portionOptions?.[Number(ev.target.value)]
                        if (!chosen) return
                        editEvent(i, {
                          foodItems: [...(e.foodItems ?? []), chosen],
                          uncertain: false,
                          question: undefined,
                          portionOptions: undefined,
                        })
                      }}
                    >
                      <option value="" disabled>
                        Pick one…
                      </option>
                      {e.portionOptions.map((o, k) => (
                        <option key={k} value={k}>
                          {o.unit} · {o.grams} g
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
                {e.kind === 'food' && e.uncertain && !e.portionOptions?.length && (
                  <label className="grams-field">
                    Grams
                    <input
                      type="number"
                      min={1}
                      max={4000}
                      onChange={(ev) => {
                        const grams = Number(ev.target.value)
                        if (!grams) return
                        if (e.foodItems?.length) editEvent(i, { foodItems: [{ ...e.foodItems[0], grams }], uncertain: false })
                        else editEvent(i, { uncertain: false, question: undefined })
                      }}
                    />
                  </label>
                )}
                <IconButton label="Edit" onClick={() => input.current?.focus()}>
                  <Pencil size={15} />
                </IconButton>
                <IconButton label="Remove item" onClick={() => dropEvent(i)}>
                  <X size={15} />
                </IconButton>
              </li>
            ))}
          </ul>
          {pending.plan.conflicts.length > 0 && (
            <ul className="warnings">
              {pending.plan.conflicts.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          )}
          {pending.plan.questions.length > 0 && (
            <ul className="questions">
              {pending.plan.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          )}
          <div className="row">
            <Button onClick={() => void confirm()} disabled={!pending.plan.events.some((e) => !e.uncertain)}>
              <Check size={16} /> Save records
            </Button>
            <Button tone="text" onClick={() => setPending(null)} type="button">
              Keep talking
            </Button>
          </div>
        </div>
      )}
      {reply && (
        <div className="capture-reply" role="status">
          <p>{reply}</p>
          {receipts.length > 0 && (
            <Button tone="text" className="small" onClick={() => undo(receipts)} type="button">
              <Undo2 size={15} /> Undo
            </Button>
          )}
          <button
            className="small link"
            type="button"
            onClick={() => {
              setReply('')
              setLastReply(null)
            }}
          >
            <RotateCcw size={14} /> Clear
          </button>
          {lastReply && <small>Answered on this device · {new Date(lastReply.at).toLocaleTimeString()}</small>}
        </div>
      )}
    </section>
  )
}
