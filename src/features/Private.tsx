import { useEffect, useRef, useState } from 'react'
import { BookOpen, ChevronRight, EyeOff, LockKeyhole, ShieldCheck, Wind } from 'lucide-react'
import {
  Button,
  DateSwitch,
  DeleteControl,
  IconButton,
  LinkButton,
  Sheet,
  SymbolTile,
} from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { device } from '../lib/device.ts'
import { formatDate, offset } from '../lib/dates.ts'
import {
  privateKey,
  feelings,
  kinds,
  newSession,
  seal,
  unlock,
  type Session,
  type Reflection,
} from '../lib/private.ts'
import { PauseGuide } from './Limits.tsx'
type View = 'menu' | 'guide' | 'pause' | 'open' | 'log' | 'clear'

function Guide() {
  return (
    <div className="private-guide">
      <h3>Porn and your body</h3>
      <p>
        Arousal can briefly change your breathing, heart rate and genital blood flow. A viewing session or a
        number of days watched cannot tell you that your body has been harmed.
      </p>
      <h3>What to pay attention to</h3>
      <p>
        Late nights can leave you short on sleep. You might also notice changes in attention, mood, intimacy
        or how much time you have for other things. Many factors can affect these areas. A pattern in your
        notes does not prove what caused it.
      </p>
      <p>
        Research on sexual function is mixed. Watching porn alone has not been shown to cause erectile
        dysfunction. A clinician can help with ongoing difficulties, pain or other symptoms.
      </p>
      <h3>When to ask for support</h3>
      <p>
        Frequency alone cannot diagnose an addiction. If it feels hard to stop or it is interfering with
        school, work, relationships or wellbeing, a qualified mental health professional can help. You can
        also talk to someone you trust.
      </p>
      <h3>One change to try</h3>
      <p>
        Notice when the urge shows up. Pause for a minute, put your phone out of reach and see what helps. If
        it happens at night, try charging your phone outside the bedroom. A difficult day does not erase your
        progress.
      </p>
      <p className="hint">
        Sources include Mayo Clinic, “Compulsive sexual behavior”, and Grubbs & Gola, Journal of Sexual
        Medicine (2019), PubMed 30621919.
      </p>
    </div>
  )
}

function readVault() {
  try {
    return localStorage.getItem(privateKey)
  } catch {
    return undefined
  }
}
export function PrivateSheet({ guide = false }: { guide?: boolean }) {
  const { close, open, today, sample } = useApp()
  const [view, setView] = useState<View>(guide ? 'guide' : 'menu')
  const [saved, setSaved] = useState(readVault)
  const [session, setSession] = useState<Session | null>(null)
  const [day, selectDay] = useState(today)
  const [password, write] = useState('')
  const [confirm, repeat] = useState('')
  const [busy, wait] = useState(false)
  const [error, notify] = useState('')
  const [message, show] = useState('')
  const active = useRef(false)
  const closePanel = useRef(close)
  closePanel.current = close
  const existing = session?.entries.find((e) => e.day === day)
  const available = crypto.subtle && saved !== undefined
  useEffect(() => {
    active.current = true
    device?.privateMode?.(true)
    const hide = () => {
      active.current = false
      closePanel.current()
    }
    const handle = () => {
      if (document.hidden) hide()
    }
    let timer = window.setTimeout(hide, 180000)
    const reset = () => {
      clearTimeout(timer)
      timer = window.setTimeout(hide, 180000)
    }
    document.addEventListener('visibilitychange', handle)
    window.addEventListener('bloom-hidden', hide)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pointerdown', reset)
    window.addEventListener('keydown', reset)
    return () => {
      active.current = false
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', handle)
      window.removeEventListener('bloom-hidden', hide)
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pointerdown', reset)
      window.removeEventListener('keydown', reset)
      device?.privateMode?.(false)
    }
  }, [])
  function go(next: View) {
    setView(next)
    notify('')
    show('')
    write('')
    repeat('')
    if (next !== 'log') setSession(null)
  }
  async function login() {
    if (busy || !available || sample) return
    if (saved === null && (password.trim().length < 10 || password !== confirm)) {
      notify(password.trim().length < 10 ? 'Use at least 10 characters.' : 'The passphrases don’t match.')
      return
    }
    wait(true)
    notify('')
    try {
      const result = saved ? await unlock(password, saved) : await newSession(password)
      if (!active.current) return
      if (!saved) {
        const raw = await seal(result)
        if (!active.current) return
        if (readVault() !== null) throw new Error('Already exists')
        localStorage.setItem(privateKey, raw)
        setSaved(raw)
      }
      setSession(result)
      go('log')
    } catch {
      notify(
        saved
          ? 'Couldn’t unlock. Check the passphrase and try again.'
          : 'Couldn’t create your private log. Check storage and reopen it.',
      )
    } finally {
      wait(false)
    }
  }
  async function store(entry?: Reflection) {
    if (!session || busy) return
    const entries = session.entries.filter((e) => e.day !== day)
    if (entry) entries.push(entry)
    const next = { ...session, entries: entries.sort((a, b) => b.day.localeCompare(a.day)) }
    wait(true)
    notify('')
    show('')
    try {
      const raw = await seal(next)
      if (!active.current) return
      if (saved !== readVault()) {
        notify('These entries changed in another window. Close and unlock again.')
        return
      }
      localStorage.setItem(privateKey, raw)
      setSaved(raw)
      setSession(next)
      show(entry ? 'Check-in saved and encrypted.' : 'Entry deleted.')
    } catch {
      notify('Couldn’t save. Check your available storage.')
    } finally {
      wait(false)
    }
  }
  function clear() {
    if (confirm !== 'DELETE') return
    try {
      if (saved !== readVault()) {
        notify('Your log changed in another window. Close and try again.')
        return
      }
      localStorage.removeItem(privateKey)
      setSaved(null)
      go('menu')
    } catch {
      notify('Couldn’t remove the log.')
    }
  }
  return (
    <Sheet key={view} title="Private check-in" onBack={view === 'menu' ? undefined : () => go('menu')}>
      <div className="form private-sheet">
        {view === 'menu' && (
          <>
            <p className="subtle">
              Explore a concern at your own pace. You can read the guide or take a break without saving
              anything.
            </p>
            <div>
              <button className="list-line" onClick={() => go('guide')}>
                <SymbolTile icon={BookOpen} tone="purple" />
                <span>
                  <strong>Porn and your health</strong>
                  <small>What is known and when to get help</small>
                </span>
                <ChevronRight size={16} />
              </button>
              <button className="list-line" onClick={() => go('pause')}>
                <SymbolTile icon={Wind} tone="green" />
                <span>
                  <strong>Pause an urge</strong>
                  <small>A guided minute</small>
                </span>
                <ChevronRight size={16} />
              </button>
              <button className="list-line" onClick={() => go('open')}>
                <SymbolTile icon={LockKeyhole} tone="orange" />
                <span>
                  <strong>{saved ? 'Unlock private log' : 'Keep a private log'}</strong>
                  <small>Optional, protected by your passphrase</small>
                </span>
                <ChevronRight size={16} />
              </button>
            </div>
            <p className="hint">
              Daybloom never reads your browsing history. This panel closes when you leave the app or after
              three minutes of inactivity.
            </p>
          </>
        )}
        {view === 'guide' && (
          <>
            <Guide />
            <div className="row-actions-inline">
              <LinkButton onClick={() => go('pause')}>Take a minute</LinkButton>
              <LinkButton arrow={false} onClick={() => go('open')}>
                Private log
              </LinkButton>
            </div>
          </>
        )}
        {view === 'pause' && <PauseGuide done={() => go('menu')} />}
        {view === 'open' &&
          (sample ? (
            <>
              <p className="subtle">
                Private logging is available in your own journal. You can read the guide and use the
                one-minute pause here.
              </p>
              <Button onClick={() => open({ kind: 'settings', section: 'profile' })}>
                Open journal settings
              </Button>
            </>
          ) : !available ? (
            <p role="alert">Encrypted storage is unavailable here. You can still use the guide and pause.</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                login()
              }}
              autoComplete="off"
              className="private-columns"
            >
              <h3>{saved ? 'Unlock private log' : 'Create a private log'}</h3>
              <p className="subtle">
                These check-ins are encrypted on this device and kept out of Bloom AI, notifications and
                backups. Closing this panel locks them. Clearing app data erases them. A forgotten passphrase
                cannot be recovered.
              </p>
              <label>
                Passphrase
                <input
                  type="password"
                  value={password}
                  onChange={(e) => write(e.target.value)}
                  autoComplete="off"
                  required
                  maxLength={256}
                  placeholder={saved ? 'Enter your passphrase' : 'At least 10 characters'}
                />
              </label>
              {!saved && (
                <label>
                  Repeat passphrase
                  <input
                    type="password"
                    autoComplete="off"
                    value={confirm}
                    onChange={(e) => repeat(e.target.value)}
                    required
                    maxLength={256}
                  />
                </label>
              )}
              <Button type="submit" disabled={busy}>
                <LockKeyhole size={16} />
                {busy ? 'Please wait…' : saved ? 'Unlock' : 'Create log'}
              </Button>
              {saved && (
                <Button tone="text" onClick={() => go('clear')} disabled={busy}>
                  Erase private log
                </Button>
              )}
            </form>
          ))}
        {view === 'clear' && (
          <>
            <h3>Erase the entire private log?</h3>
            <p className="subtle">
              All private entries on this device will be permanently removed. The rest of your journal stays
              as it is.
            </p>
            <label>
              Type DELETE to confirm
              <input
                autoComplete="off"
                maxLength={6}
                value={confirm}
                onChange={(e) => repeat(e.target.value)}
              />
            </label>
            <Button tone="danger" disabled={confirm !== 'DELETE'} onClick={clear}>
              Permanently erase
            </Button>
          </>
        )}
        {view === 'log' && session && (
          <>
            <div className="spread">
              <DateSwitch
                value={day}
                onChange={(d) => {
                  selectDay(d)
                  show('')
                  notify('')
                }}
              />
              <IconButton label="Lock and close" onClick={close}>
                <EyeOff size={20} />
              </IconButton>
            </div>
            <EntryForm key={day + !!existing} day={day} entry={existing} submit={store} busy={busy} />
            {message && (
              <p className="fine-note" role="status">
                {message}
              </p>
            )}
            <Overview
              entries={session.entries}
              today={today}
              pick={(d) => {
                selectDay(d)
                show('')
                notify('')
              }}
            />
            <Button tone="soft" onClick={close}>
              <LockKeyhole size={16} />
              Lock and close
            </Button>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {view !== 'log' && (
          <div className="spread form-footer">
            <span className="hint with-icon">
              <ShieldCheck size={16} />
              On this device
            </span>
            <Button tone="soft" onClick={close}>
              Close privately
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  )
}

function EntryForm({
  entry,
  day,
  busy,
  submit,
}: {
  entry?: Reflection
  day: string
  busy: boolean
  submit: (entry?: Reflection) => void
}) {
  const [kind, choose] = useState<Reflection['kind'] | ''>(entry?.kind || '')
  const [effects, record] = useState<Reflection['effects']>(entry?.effects || [])
  const [note, write] = useState(entry?.note || '')
  function toggle(item: (typeof feelings)[number]) {
    if (effects.includes(item)) record(effects.filter((f) => f !== item))
    else if (item === 'No clear impact') record([item])
    else record([...effects.filter((f) => f !== 'No clear impact'), item])
  }
  return (
    <form
      className="private-columns"
      onSubmit={(e) => {
        e.preventDefault()
        if (kind) submit({ day, kind, effects, note: note.trim() })
      }}
    >
      <fieldset disabled={busy}>
        <legend>What did you notice?</legend>
        <div className="habit-log-options">
          {kinds.map((k) => (
            <button type="button" key={k} aria-pressed={k === kind} onClick={() => choose(k)}>
              {k}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Anything else on your mind?</legend>
        <div className="chips">
          {feelings.map((f) => (
            <button type="button" key={f} aria-pressed={effects.includes(f)} onClick={() => toggle(f)}>
              {f}
            </button>
          ))}
        </div>
      </fieldset>
      <label>
        Private note <small className="hint">(optional)</small>
        <textarea
          maxLength={500}
          rows={3}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={note}
          disabled={busy}
          onChange={(e) => write(e.target.value)}
          placeholder="What helped, or what might help next time?"
        />
      </label>
      <div className="spread">
        {entry && <DeleteControl onDelete={() => submit()} />}
        <Button type="submit" disabled={!kind || busy}>
          {busy ? 'Saving…' : entry ? 'Update check-in' : 'Save privately'}
        </Button>
      </div>
    </form>
  )
}
function Overview({
  entries,
  today,
  pick,
}: {
  entries: Reflection[]
  today: string
  pick: (d: string) => void
}) {
  const recent = entries.filter((e) => e.day >= offset(today, -29) && e.day <= today)
  if (!entries.length)
    return <p className="hint">Save one check-in per day. You can edit or delete it any time.</p>
  const counts = feelings
    .map((f) => [f, recent.filter((e) => e.effects.includes(f)).length] as const)
    .filter(([, n]) => n)
  return (
    <div className="private-history">
      <h3>Last 30 days</h3>
      <p className="subtle">
        {recent.length} days logged · {recent.filter((e) => e.kind === 'Urge passed').length} days an urge
        passed
      </p>
      {counts.length > 0 && <p className="subtle">{counts.map(([k, v]) => k + ' ' + v).join(' · ')}</p>}
      <p className="hint">
        These counts reflect what you noticed. They can’t identify a medical effect or a cause.
      </p>
      <h3>Recent entries</h3>
      {entries.slice(0, 7).map((e) => (
        <button type="button" key={e.day} className="list-line" onClick={() => pick(e.day)}>
          <span>{formatDate(e.day, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          <strong>{e.kind}</strong>
          <ChevronRight size={16} />
        </button>
      ))}
    </div>
  )
}
