import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight,
  ArrowUp,
  CalendarClock,
  ChevronRight,
  CircleHelp,
  HeartPulse,
  ListPlus,
  LockKeyhole,
  RefreshCw,
  Smartphone,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react'
import { Button, IconButton, Sheet, SymbolTile } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { adjustHealth } from '../lib/model.ts'
import { recommendations, type Tip } from '../lib/coach.ts'
import { answer, type Action } from '../lib/assistant.ts'
import { sensitive, specificFoodQuestion } from '../lib/journalAssistant.ts'
import { loadCatalogue } from '../lib/catalog.ts'
import { Salad, Sprout, Wallet, Flag } from 'lucide-react'
import { clock } from '../lib/dates.ts'

function useTips() {
  const { now, data, today } = useApp()
  const tips = recommendations({ data, now, stamp: today })
  const [pos, set] = useState(0)
  return { tip: tips[pos % tips.length], next: () => set(pos + 1) }
}
export function BloomCard() {
  const { tip } = useTips()
  const { navigate } = useApp()
  return (
    <section className="card bloom-card">
      <div className="bloom-title">
        <Sparkles fill="currentColor" size={23} />
        <h2>Bloom AI</h2>
      </div>
      <p>{tip.text}</p>
      <Button tone="purple" onClick={() => navigate('bloom')}>
        Ask Bloom
        <ArrowRight size={16} />
      </Button>
    </section>
  )
}
export function BloomPage() {
  const { today, now, data, update, open, messages, setMessages, navigate, toast } = useApp()
  const [query, setQuery] = useState('')
  const chat = useRef<HTMLDivElement>(null)
  const { tip, next } = useTips()
  const [voted, setVoted] = useState<string>('')
  const [confirm, setConfirm] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const el = chat.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages])
  function send(q: string) {
    if (!q.trim()) return
    if (sensitive(q)) {
      setQuery('')
      open({ kind: 'private', guide: true })
      return
    }
    const text = q.trim()
    const journal = { data, stamp: today, now }
    const lookup = specificFoodQuestion(text)
    const response = {
      role: 'bloom' as const,
      ...(lookup ? { text: 'Checking the food library…' } : answer(text, journal)),
    }
    setMessages((current) => [...current.slice(-38), { role: 'user', text }, response])
    if (lookup) {
      // Resolve only this reply. Clearing chat or changing journal discards
      // the placeholder and no late response can appear in another space.
      void loadCatalogue()
        .catch(() => [])
        .then((foods) => {
          const reply = answer(text, journal, foods)
          setMessages((current) =>
            current.map((item) => (item === response ? { role: 'bloom', ...reply } : item)),
          )
        })
    }
    setQuery('')
    setConfirm(false)
  }
  function onSubmit(e: FormEvent) {
    e.preventDefault()
    send(query)
  }
  function finishAction(i: number, text: string) {
    setMessages(
      messages.map((m, k) => (k === i ? { ...m, action: undefined, text: m.text + '\n\n' + text } : m)),
    )
  }
  function act(action: Action, i: number) {
    switch (action.kind) {
      case 'draft':
        return open(action.panel)
      case 'journal':
        return navigate(action.page)
      case 'task': {
        if (
          action.original &&
          !data.tasks.some(
            (t) =>
              t.id === action.draft.id && !t.done && JSON.stringify(t) === JSON.stringify(action.original),
          )
        )
          return finishAction(i, 'That task has changed. Ask me to check again.')
        open({ kind: 'task', task: action.draft })
        return
      }
      case 'focus':
        return open({ kind: 'focus', minutes: action.minutes, taskId: action.taskId })
      case 'goals':
        return open({ kind: 'settings', section: 'goals' })
      case 'screen':
      case 'tasks':
      case 'health':
        return navigate(action.kind)
      case 'about':
      case 'checkin':
      case 'usage':
        return open({ kind: action.kind })
      case 'apply': {
        const changes = action.changes
        if (
          changes.some(
            (p) =>
              p.task.day !== today || !data.tasks.some((t) => JSON.stringify(t) === JSON.stringify(p.task)),
          )
        ) {
          finishAction(i, 'Your schedule has changed. Ask for a fresh plan.')
          return
        }
        update((d) => ({
          ...d,
          tasks: d.tasks.map((t) => {
            const p = changes.find((c) => c.task.id === t.id)
            return p ? { ...t, day: p.day, time: p.time } : t
          }),
        }))
        finishAction(i, 'Plan applied to your tasks.')
        toast('Plan applied', () => {
          update((d) => ({
            ...d,
            tasks: d.tasks.map((t) => {
              const old = changes.find((c) => c.task.id === t.id)?.task
              return old ? { ...t, time: old.time, day: old.day } : t
            }),
          }))
          setMessages(messages)
        })
        return
      }
      case 'log': {
        if (
          action.date !== today ||
          JSON.stringify(action.before) !== JSON.stringify(data.health[today] || {})
        ) {
          finishAction(i, 'Your check-in changed. Ask me to update it again.')
          return
        }
        update((d) => adjustHealth(d, today, action.changes))
        finishAction(i, 'Saved to Health.')
        toast('Check-in saved', () => {
          update((d) => ({ ...d, health: { ...d.health, [today]: action.before } }))
          setMessages(messages)
        })
        return
      }
    }
  }
  function takeTip(t: Tip) {
    if (t.kind === 'slow') return send('Make today easier')
    if (t.kind === 'checkin' || t.kind === 'water') return open({ kind: 'checkin' })
    if (t.kind === 'sleep' || (t.kind === 'movement' && !t.taskId))
      return open({
        kind: 'task',
        task: {
          title: t.kind === 'movement' ? 'Take a walk' : 'Phone-free wind-down',
          category: t.kind === 'movement' ? 'Health' : 'Mindfulness',
          duration: t.minutes,
        },
      })
    open({ kind: 'focus', minutes: t.minutes, taskId: t.taskId })
  }
  function vote(liked: boolean) {
    update((d) => ({
      ...d,
      feedback: [...d.feedback.slice(-99), { kind: tip.kind, context: tip.context, liked }],
    }))
    setVoted(tip.kind)
    toast(liked ? 'Bloom will suggest more like this' : 'Bloom will suggest this less often')
  }
  return (
    <div className="page bloom-page">
      <header className="page-head">
        <div>
          <h1>
            <Sparkles size={30} fill="currentColor" />
            Bloom AI
          </h1>
          <p className="with-icon">
            <LockKeyhole size={14} />
            Private on this device
          </p>
        </div>
        <div className="actions">
          {messages.length > 0 &&
            (confirm ? (
              <Button
                tone="danger"
                className="small"
                onClick={() => {
                  setMessages([])
                  setConfirm(false)
                  toast('Chat cleared')
                }}
              >
                Clear chat?
              </Button>
            ) : (
              <IconButton className="outlined" label="Clear chat" onClick={() => setConfirm(true)}>
                <Trash2 size={18} />
              </IconButton>
            ))}
          <IconButton className="outlined" label="About Bloom" onClick={() => open({ kind: 'about' })}>
            <CircleHelp size={21} />
          </IconButton>
        </div>
      </header>
      <div className="bloom-layout">
        <section className="card chat">
          <div
            className="conversation"
            role="log"
            aria-label="Conversation with Bloom"
            ref={chat}
            aria-live="polite"
          >
            {!messages.length ? (
              <div className="chat-intro">
                <h2>Hi{data.name ? ', ' + data.name.split(' ')[0] : ''}. How can I help?</h2>
                <p>Ask about your habits or plan a day that fits your energy.</p>
              </div>
            ) : (
              messages.map((m, i) => (
                <div key={i} className={'message ' + m.role}>
                  {m.role === 'bloom' && (
                    <span className="bloom-avatar">
                      <Sparkles size={17} fill="currentColor" />
                    </span>
                  )}
                  <div>
                    <span className="sr-only">{m.role === 'user' ? 'You' : 'Bloom'} </span>
                    {m.text}
                    {m.action && (
                      <Button tone="pale" className="small" onClick={() => act(m.action!, i)}>
                        {m.action.label}
                        <ArrowRight size={15} />
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
            {!messages.length && (
              <div className="prompts">
                <button onClick={() => send('Plan my day')}>
                  <CalendarClock />
                  Plan my day
                  <ChevronRight />
                </button>
                <button onClick={() => send('Help me cut down on screen time')}>
                  <Smartphone />
                  Cut my screen time
                  <ChevronRight />
                </button>
                <button onClick={() => send('I’m tired. Make today easier.')}>
                  <HeartPulse />
                  Make today easier
                  <ChevronRight />
                </button>
                <button
                  onClick={() => {
                    setQuery('Add a task to ')
                    input.current?.focus()
                  }}
                >
                  <ListPlus />
                  Draft a new task
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
          {messages.length > 0 && (
            <div className="chat-chips">
              {['Plan my day', 'My screen time', 'My health', 'What’s next?'].map((label) => (
                <button key={label} onClick={() => send(label)}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={onSubmit} className="chat-input">
            <input
              ref={input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Ask Bloom about your day…"
              aria-label="Ask Bloom"
              maxLength={400}
              autoComplete="off"
            />
            <IconButton label="Send message" disabled={!query.trim()} type="submit">
              <ArrowUp size={21} />
            </IconButton>
          </form>
        </section>
        <aside className="stack">
          <section className="card tip-panel">
            <div className="spread">
              <h2>For you</h2>
              <IconButton label="Another suggestion" onClick={next}>
                <RefreshCw size={17} />
              </IconButton>
            </div>
            <p>{tip.text}</p>
            <Button tone="purple" onClick={() => takeTip(tip)}>
              {tip.title}
              <ArrowRight size={16} />
            </Button>
            <div className="tip-vote">
              <small>{voted === tip.kind ? 'Feedback saved' : 'Was this helpful?'}</small>
              <IconButton label="Helpful" disabled={voted === tip.kind} onClick={() => vote(true)}>
                <ThumbsUp size={16} />
              </IconButton>
              <IconButton label="Not helpful" disabled={voted === tip.kind} onClick={() => vote(false)}>
                <ThumbsDown size={16} />
              </IconButton>
            </div>
          </section>
          <section className="card info-card more-prompts">
            <h2>Explore your journal</h2>
            {(
              [
                [Wallet, 'How much did I spend this month?'],
                [Salad, 'What did I eat today?'],
                [Sprout, 'Which habits are left?'],
                [Flag, 'Help me plan the new year'],
              ] as const
            ).map(([Icon, title]) => (
              <button
                key={title}
                className="list-line"
                onClick={() => {
                  send(title)
                  chat.current?.scrollIntoView({ block: 'center' })
                }}
              >
                <Icon size={18} />
                <span>{title}</span>
                <ChevronRight size={15} />
              </button>
            ))}
          </section>
          <section className="card chat-info">
            <SymbolTile tone="purple" icon={Sparkles} />
            <p>
              Bloom uses your check-ins and habits for planning. Review suggestions before saving. For medical
              advice, ask a clinician.
            </p>
          </section>
        </aside>
      </div>
    </div>
  )
}
export function AboutBloom() {
  const { data, today, update, toast, close } = useApp()
  return (
    <Sheet title="About Bloom">
      <div className="form about">
        <img className="sheet-art" src="/illustrations/twilight.webp" alt="" />
        <h3>A planner that learns your preferences</h3>
        <p>
          Bloom runs on this device. A small text classifier recognizes common planning questions in English.
          A scheduling tool uses your task times, energy, mood and sleep to propose breaks. Thumbs up and down
          help a local model rank suggestions.
        </p>
        <p>
          It can misunderstand requests. Check dates, times and amounts before saving. Bloom doesn’t diagnose
          conditions or provide medical advice.
        </p>
        <h3>Things to try</h3>
        <ul>
          <li>Plan my day</li>
          <li>Add a walk at {clock('18:00')} tomorrow</li>
          <li>I drank 250 ml of water</li>
          <li>Which app did I use most?</li>
          <li>I spent ₹150 on games</li>
          <li>What did I eat today?</li>
          <li>How much did I spend this month?</li>
          <li>Help me plan the new year</li>
        </ul>
        <p>
          Chat clears when you reload. Saved feedback stays in this journal.{' '}
          {data.health[today]?.energy
            ? 'Your energy check-in is included in today’s plan.'
            : 'Add an energy check-in to personalize today’s plan.'}
        </p>
        <div className="form-footer">
          {data.feedback.length > 0 && (
            <Button
              tone="text"
              onClick={() => {
                update((d) => ({ ...d, feedback: [] }))
                toast('Feedback reset')
                close()
              }}
            >
              Reset feedback
            </Button>
          )}
          <Button onClick={close}>Done</Button>
        </div>
      </div>
    </Sheet>
  )
}
