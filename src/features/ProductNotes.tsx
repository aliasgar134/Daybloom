import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, Layers, Save, Trash2, X } from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate } from '../lib/dates.ts'
import type { Note } from '../lib/life.ts'
import { makeTask, newId } from '../lib/model.ts'
import { backlinkIndex, linkNoteTask, setNoteTaskDone, taskSuffix } from '../lib/noteHtml.ts'
import { beginNote, navigateNote, noteNavigation, noteProblem, outsideCode, rememberDraft } from '../lib/productNotes.ts'
import { applyTaskEdits } from '../lib/productPlan.ts'
import { toggleDone } from '../lib/taskEngine.ts'
import { NoteBody, type TaskBridge } from './NoteRender.tsx'
import './productNotes.css'

type NoteWorkspaceProps = {
  initial: Note
  folders: string[]
  notes: Note[]
  onClose: () => void
  onSave: (note: Note) => void
  onDelete: (id: string) => void
  onMakeCards: (note: Note) => void | string
}

export function NoteWorkspace({ initial, notes, folders, onClose, onSave, onDelete, onMakeCards }: NoteWorkspaceProps) {
  const { today, sample } = useApp()
  const [session, setSession] = useState(() => beginNote(initial, notes.some(n => n.id === initial.id)))
  const [confirm, setConfirm] = useState<'discard' | 'remove' | null>(null)
  const [choices, setChoices] = useState<Note[]>([])
  const [error, setError] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const saved = useMemo(() => new Map(notes.map(n => [n.id, n])), [notes])
  const lookup = (id: string) => session.drafts.get(id) ?? saved.get(id)
  const note = lookup(session.active) ?? initial
  const count = session.drafts.size
  const dirty = session.drafts.has(note.id)
  const stored = saved.get(note.id)
  const trail = session.back.at(-1)
  const next = session.forward.at(-1)
  const titles = useMemo(() => {
    const map = new Map<string, Note[]>()
    for (const n of notes) {
      const group = map.get(n.title) ?? []
      group.push(n)
      map.set(n.title, group)
    }
    return map
  }, [notes])
  const index = useMemo(() => backlinkIndex(notes.map(n => ({ ...n, body: outsideCode(n.body) }))), [notes])
  const backlinks = index.get(note.title) ?? []

  useEffect(() => {
    const el = dialog.current!
    const focus = document.activeElement
    if (typeof el.showModal === 'function') el.showModal()
    else el.setAttribute('open', '')
    document.body.classList.add('has-modal')
    return () => {
      el.close?.()
      document.body.classList.remove('has-modal')
      if (focus instanceof HTMLElement && focus.isConnected) focus.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    const el = dialog.current
    if (!el) return
    el.scrollTop = 0
    el.querySelector<HTMLElement>('.db-note-message button, .title-input')?.focus({ preventScroll: true })
  }, [note.id, confirm, choices])
  useEffect(() => {
    if (!count) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [count])

  useEffect(() => {
    if (error) dialog.current?.querySelector<HTMLElement>('[role=alert]')?.focus()
  }, [error])

  function close() {
    if (choices.length) return setChoices([])
    if (confirm) return setConfirm(null)
    if (count) return setConfirm('discard')
    onClose()
  }
  function go(id: string, direction: 'open' | 'back' | 'forward' = 'open') {
    if (!lookup(id)) return setError('This note is no longer available.')
    setError('')
    setChoices([])
    setConfirm(null)
    setSession(navigateNote(session, id, direction))
  }
  function openTitle(title: string) {
    const matches = (titles.get(title) ?? []).map(n => lookup(n.id) ?? n)
    const ids = new Set(matches.map(n => n.id))
    for (const n of session.drafts.values()) if (n.title === title && !ids.has(n.id)) matches.push(n)
    if (matches.length > 1) return setChoices(matches)
    if (matches.length === 1) return go(matches[0].id)
    if (sample) return setError('Switch to your journal to create a linked note.')
    if (!title || title.length > 220) return setError('Use a link title of 1 to 220 characters.')
    const created: Note = { id: newId(), title, folder: note.folder, created: today, updated: today,
      body: '', pinned: false, cover: 0, tags: [] }
    setError('')
    setSession(rememberDraft(navigateNote(session, created.id, 'open'), created))
  }
  function change(value: Note) {
    setError('')
    setSession(prev => rememberDraft(prev, value, saved.get(value.id)))
  }
  function finish(remove: boolean) {
    if (sample) return setError('Sample space is read-only.')
    if (remove) {
      if (stored) onDelete(note.id)
    } else {
      const value = { ...note, title: note.title.trim(), updated: today }
      const message = noteProblem(value, notes)
      if (message) return setError(message)
      onSave(value)
    }
    const drafts = new Map(session.drafts)
    drafts.delete(note.id)
    const back = session.back.filter(id => id !== note.id && lookup(id))
    const previous = remove && !drafts.size ? undefined : back.pop() ?? [...drafts.keys()].at(-1)
    if (!previous) return onClose()
    setSession({ active: previous, drafts, back, forward: [] })
    setError('')
    setConfirm(null)
  }

  return (
    <dialog ref={dialog} className="db-note-sheet" aria-label="Note editor"
      onCancel={e => { e.preventDefault(); close() }}>
      <div className="db-note-top">
        <IconButton label="Back to previous note" disabled={!trail} onClick={() => trail && go(trail, 'back')}>
          <ArrowLeft size={19} />
        </IconButton>
        <IconButton label="Forward to next note" disabled={!next} onClick={() => next && go(next, 'forward')}>
          <ArrowRight size={19} />
        </IconButton>
        <span aria-live="polite">{count ? count + (count === 1 ? ' draft' : ' drafts') : 'Saved notes'}</span>
        <IconButton label="Close editor" onClick={close}><X size={20} /></IconButton>
      </div>
      {confirm && (
        <div className="db-note-message" role="alert">
          <strong>{confirm === 'remove' ? 'Delete this note and its study cards?' :
            'Discard ' + count + (count === 1 ? ' unsaved draft?' : ' unsaved drafts?')}</strong>
          <Button tone="soft" onClick={() => setConfirm(null)}>Keep editing</Button>
          <Button tone="danger" onClick={() => confirm === 'remove' ? finish(true) : onClose()}>
            {confirm === 'remove' ? 'Delete note' : 'Discard changes'}
          </Button>
        </div>
      )}
      {choices.length > 0 && (
        <div className="db-note-message">
          <strong>Choose a matching note</strong>
          {choices.map(n => <button key={n.id} type="button" className="db-disclosure" onClick={() => go(n.id)}>
            {n.title} · {n.folder} · {formatDate(n.updated, { day: 'numeric', month: 'short' })} · {n.body.slice(0, 60)}
          </button>)}
          <Button tone="text" onClick={() => setChoices([])}>Cancel</Button>
        </div>
      )}
      {!confirm && !choices.length && <>
        {(trail || count > Number(dirty)) && (
          <div className="db-note-trail" role="group" aria-label="Note navigation">
            {trail && <button type="button" onClick={() => go(trail, 'back')}>← {lookup(trail)?.title || 'Previous note'}</button>}
            {Array.from(session.drafts.values()).filter(n => n.id !== note.id && n.id !== trail).map(n => (
              <button type="button" key={n.id} onClick={() => go(n.id)}>Draft · {n.title || 'Untitled'}</button>
            ))}
          </div>
        )}
        <NoteEditor key={note.id} note={note} existing={notes} folders={folders} dirty={dirty}
          onChange={change} onOpenTitle={openTitle} onError={setError} />
        {backlinks.length > 0 && (
          <div className="db-note-links">
            <strong>Linked from</strong>
            {backlinks.map(b => <button key={b.id} type="button" className="wikilink" onClick={() => go(b.id)}>{b.title}</button>)}
          </div>
        )}
        {error && <p role="alert" tabIndex={-1} className="db-problem">{error}</p>}
        <div className="editor-actions">
          <Button disabled={sample} onClick={() => finish(false)}><Save size={16} aria-hidden="true" /> Save</Button>
          <Button tone="pale" disabled={sample} onClick={() => {
            if (count) return setError('Save or discard your drafts before making cards.')
            const message = onMakeCards(note)
            if (message) setError(message)
          }}><Layers size={16} aria-hidden="true" /> Make cards</Button>
          {stored && <Button tone="text" disabled={sample} onClick={() => setConfirm('remove')}>
            <Trash2 size={16} aria-hidden="true" /> Delete
          </Button>}
        </div>
      </>}
    </dialog>
  )
}

function NoteEditor({ note, existing, folders, dirty, onChange, onOpenTitle, onError }: {
  note: Note
  existing: Note[]
  folders: string[]
  dirty: boolean
  onChange: (note: Note) => void
  onOpenTitle: (title: string) => void
  onError: (message: string) => void
}) {
  const { data, update, sample, today } = useApp()
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const [tags, setTags] = useState(note.tags.join(', '))
  const textarea = useRef<HTMLTextAreaElement>(null)
  const { links, headings } = useMemo(() => noteNavigation(note.body), [note.body])
  const titles = useMemo(() => existing.map(n => n.title).filter(Boolean), [existing])
  function jump(position: number) {
    setMode('write')
    requestAnimationFrame(() => {
      const el = textarea.current
      if (!el) return
      el.focus()
      // Textareas use LF in their value even for imported CRLF documents.
      const start = note.body.slice(0, position).replace(/\r\n?/g, '\n').length
      const end = el.value.indexOf('\n', start)
      el.setSelectionRange(start, end < 0 ? el.value.length : end)
    })
  }
  const taskBridge: TaskBridge = {
    state: id => data.tasks.find(t => t.id === id)?.done,
    toggle(line, done, taskId) {
      if (sample) return onError('Sample space is read-only.')
      if (!taskId) {
        onChange({ ...note, body: setNoteTaskDone(note.body, line, done) })
        return
      }
      if (dirty) return onError('Save these changes before updating a linked task.')
      const before = data.tasks.find(t => t.id === taskId)
      if (!before || before.done === done) return
      update(d => applyTaskEdits(d, [{ before, after: toggleDone(before) }]))
    },
    link(line) {
      if (sample) return onError('Sample space is read-only.')
      if (dirty) return onError('Save the note first so the task links to the correct line.')
      const raw = note.body.split(/\r\n?|\n/)[line] ?? ''
      const title = taskSuffix(raw.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')).text
      if (!title || title.length > 160) return onError('Use 1 to 160 characters for the checklist item.')
      if (data.tasks.length >= 50000) return onError('There’s no more room for tasks.')
      const id = newId()
      const body = linkNoteTask(note.body, line, id)
      if (body === note.body || body.length > 40000) return onError('There isn’t enough room to link this line.')
      const done = /^\s*[-*+]\s+\[[xX]\]/.test(raw)
      const task = makeTask({ id, title, done, category: 'Personal' }, today)
      update(d => {
        if (!d.life || !d.life.notes.includes(note)) return d
        return {
          ...d, tasks: [...d.tasks, task],
          life: { ...d.life, notes: d.life.notes.map(n => n.id === note.id ? { ...n, body, updated: today } : n) },
        }
      })
    },
  }
  return (
    <div className="editor-panel">
      <input className="title-input" value={note.title} maxLength={220} aria-label="Note title" placeholder="Note title"
        onChange={e => onChange({ ...note, title: e.target.value })} />
      <div className="editor-meta">
        <select value={note.folder} onChange={e => onChange({ ...note, folder: e.target.value })} aria-label="Folder">
          {folders.filter(f => f !== 'All notes').map(f => <option key={f}>{f}</option>)}
        </select>
        <label className="db-choice"><input type="checkbox" checked={note.pinned}
          onChange={e => onChange({ ...note, pinned: e.target.checked })} /> Pin</label>
        <input className="tag-input" value={tags} placeholder="Tags, comma separated" aria-label="Tags"
          onChange={e => {
            setTags(e.target.value)
            onChange({ ...note, tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean) })
          }} />
      </div>
      <div className="db-editor-modes" role="group" aria-label="Editor mode">
        {(['write', 'preview'] as const).map(m => <button key={m} type="button" aria-pressed={mode === m}
          onClick={() => setMode(m)}>{m === 'write' ? 'Write' : 'Preview'}</button>)}
      </div>
      {headings.length > 0 && (
        <details>
          <summary>Outline <ChevronDown size={16} aria-hidden="true" /></summary>
          <nav className="note-outline" aria-label="Note outline">
            {headings.map(h => <button type="button" key={h.line} className={'outline-item lvl-' + h.level}
              onClick={() => jump(h.offset)}>{h.text}</button>)}
          </nav>
        </details>
      )}
      {mode === 'write' ? (
        <textarea ref={textarea} rows={11} maxLength={40000} value={note.body} aria-label="Note body"
          onChange={e => onChange({ ...note, body: e.target.value })}
          placeholder="Write a note. Link another with [[Note title]], or add a heading with #." />
      ) : (
        <div className="note-preview" aria-label="Note preview" role="region">
          <NoteBody body={note.body} titles={titles} onOpen={onOpenTitle} tasks={taskBridge} />
        </div>
      )}
      {links.length > 0 && mode === 'write' && (
        <div className="db-note-links">
          <strong>Links</strong>
          {links.map(title => <button type="button" className="wikilink" key={title} onClick={() => onOpenTitle(title)}>
            {titles.includes(title) ? title : 'Create ' + title}
          </button>)}
        </div>
      )}
    </div>
  )
}
