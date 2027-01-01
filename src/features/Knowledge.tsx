import { useMemo, useState } from 'react'
import { BookOpen, Layers, Plus, Save, Search, Sparkles, Tag, Trash2 } from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { makeTask, newId } from '../lib/model.ts'
import { toggleDone } from '../lib/taskEngine.ts'
import { LibraryView } from './Library.tsx'
import { localDate, offset, formatDate } from '../lib/dates.ts'
import { noteFolders, type Flashcard, type Note } from '../lib/life.ts'
import { CanvasBoardPanel } from './Canvas.tsx'
import { NoteBody, type TaskBridge } from './NoteRender.tsx'
import { noteGraph } from '../lib/noteGraph.ts'
import { backlinkIndex, linkNoteTask, noteTitleLinks, outlineOf, setNoteTaskDone, taskSuffix, uniqueTitle } from '../lib/noteHtml.ts'

export function noteExcerpt(note: Note, n = 90) {
  return note.body.replace(/\s+/g, ' ').slice(0, n)
}
export function noteHeadings(body: string) {
  return body
    .split('\n')
    .filter((l) => /^#{1,3}\s/.test(l))
    .map((l) => l.replace(/^#+\s*/, ''))
}
export function noteLinks(body: string) {
  return [...body.matchAll(/\[\[([^\]]+)\]\]/g)].map((m) => m[1].trim())
}
// Gap-fill: turn "Term :: definition" lines into review cards.
export function cardsFromBody(note: Note): Flashcard[] {
  const lines = note.body.split('\n')
  const today = localDate(new Date())
  const cards: Flashcard[] = []
  lines.forEach((line, i) => {
    const m = line.match(/^\s*([^:]{2,80}?)\s*::\s*(.{1,200})$/)
    if (!m) return
    cards.push({
      id: newId(),
      noteId: note.id,
      front: m[1].trim(),
      back: m[2].trim(),
      line: i,
      due: today,
      interval: 0,
      ease: 2.5,
      reps: 0,
      lapses: 0,
      source: note.title,
    })
  })
  return cards
}
// A tiny SM-2 style scheduler: deterministic, owned by the app, stored locally.
export function reviewCard(card: Flashcard, grade: 0 | 1 | 2 | 3, today: string): Flashcard {
  const ease = Math.max(1.3, Math.min(2.8, card.ease + (0.05 - (3 - grade) * 0.14)))
  let interval = card.interval
  let reps = card.reps
  let lapses = card.lapses
  if (grade === 0) {
    lapses += 1
    interval = 0
    reps = 0
  } else {
    reps += 1
    interval = card.interval === 0 ? (grade === 3 ? 3 : 1) : Math.round(card.interval * ease)
  }
  const due = offset(today, Math.max(0, interval))
  return { ...card, ease: Math.round(ease * 100) / 100, interval, reps, lapses, due }
}
export function dueCards(cards: Flashcard[], today: string) {
  return cards.filter((c) => c.due <= today)
}
export function backlinks(notes: Note[], title: string) {
  const needle = '[[' + title + ']]'
  return notes.filter((n) => n.body.includes(needle))
}
export { backlinkIndex, outlineOf }

type View = 'notes' | 'cards' | 'graph' | 'canvas' | 'library'

// The command palette sets this to open one note when Knowledge mounts. It is read once and cleared.
export const pendingNoteOpen: { id: string | null } = { id: null }

export function KnowledgePage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample } = useApp()
  const [view, setView] = useState<View>('notes')
  const [folder, setFolder] = useState<string>('All notes')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Note | null>(() => {
    const id = pendingNoteOpen.id
    pendingNoteOpen.id = null
    return id ? (data.life?.notes ?? []).find((n) => n.id === id) ?? null : null
  })
  const [reviewing, setReviewing] = useState(false)

  const life = data.life
  const notes = life?.notes ?? []
  const cards = life?.flashcards ?? []
  const folders = useMemo(() => {
    const set = new Set<string>(noteFolders)
    for (const n of notes) set.add(n.folder)
    return [...set]
  }, [notes])

  const filtered = notes
    .filter((n) => folder === 'All notes' || n.folder === folder)
    .filter((n) => {
      if (!query.trim()) return true
      const q = query.toLowerCase()
      return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q))
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated.localeCompare(a.updated))

  const backlinkMap = useMemo(() => backlinkIndex(notes), [notes])
  const due = dueCards(cards, today)
  const currentReview = due[0]

  function saveNote(note: Note) {
    if (sample) return toast('Sample space is read-only. Switch to My journal.')
    update((d) => {
      if (!d.life) return d
      const exists = d.life.notes.some((n) => n.id === note.id)
      return {
        ...d,
        life: {
          ...d.life,
          notes: exists ? d.life.notes.map((n) => (n.id === note.id ? note : n)) : [...d.life.notes, note],
        },
      }
    })
    setEditing(null)
    toast('Note saved')
  }
  function removeNote(id: string) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => {
      if (!d.life) return d
      return {
        ...d,
        life: {
          ...d.life,
          notes: d.life.notes.filter((n) => n.id !== id),
          flashcards: d.life.flashcards.filter((c) => c.noteId !== id),
        },
      }
    })
    setEditing(null)
    toast('Note deleted')
  }
  function makeCards(note: Note) {
    if (sample) return toast('Sample space is read-only.')
    const fresh = cardsFromBody(note).filter((c) => !cards.some((x) => x.noteId === c.noteId && x.line === c.line))
    if (!fresh.length) return toast('Add lines like “Term :: definition” to make cards.')
    update((d) => (d.life ? { ...d, life: { ...d.life, flashcards: [...d.life.flashcards, ...fresh] } } : d))
    setView('cards')
    toast(`${fresh.length} card${fresh.length > 1 ? 's' : ''} added`)
  }
  function linkCount(title: string) {
    return backlinkMap.get(title)?.length ?? 0
  }
  // Opening a [[Note]] link: go to the note if it exists, otherwise offer to
  // create it with that title.
  function openTitle(title: string, from?: Note) {
    const target = notes.find((n) => n.title === title)
    if (target) {
      setEditing(target)
      return
    }
    setEditing({ ...blank(), title: uniqueTitle(title, notes.map((n) => n.title)), body: '', folder: from?.folder ?? blank().folder })
    toast(`New note “${title}”`)
  }
  function grade(g: 0 | 1 | 2 | 3) {
    if (!currentReview) return
    const next = reviewCard(currentReview, g, today)
    update((d) => (d.life ? { ...d, life: { ...d.life, flashcards: d.life.flashcards.map((c) => (c.id === next.id ? next : c)) } } : d))
    if (dueCards(cards.filter((c) => c.id !== next.id), today).length === 0) setReviewing(false)
  }

  const links = useMemo(() => {
    const edges: { from: string; to: string }[] = []
    for (const n of notes) for (const target of noteLinks(n.body)) if (notes.some((m) => m.title === target)) edges.push({ from: n.title, to: target })
    return edges
  }, [notes])

  const graph = useMemo(() => noteGraph(notes), [notes])
  function openNoteById(id: string) {
    const note = notes.find((n) => n.id === id)
    if (!note) return
    setView('notes')
    setEditing(note)
  }

  const blank = (): Note => ({
    id: newId(),
    title: '',
    body: '',
    folder: folder === 'All notes' ? 'Journal' : folder,
    tags: [],
    pinned: false,
    cover: 0,
    created: today,
    updated: today,
  })

  return (
    <div className="page knowledge-page">
      <header className="page-head">
        <div>
          <h1>
            <BookOpen size={28} /> Knowledge
          </h1>
          <p>Notes, backlinks and spaced-repetition cards stored on this device.</p>
        </div>
        <div className="actions">
          <Button onClick={() => setEditing(blank())}>
            <Plus size={16} /> New note
          </Button>
        </div>
      </header>
      {panels}
      <div className="segmented" role="tablist" aria-label="Knowledge views">
        <button role="tab" aria-selected={view === 'library'} className={view === 'library' ? 'on' : ''} onClick={() => setView('library')}>
          Library {(life?.books?.length ?? 0) ? `· ${life?.books?.length}` : ''}
        </button>
        <button role="tab" aria-selected={view === 'notes'} className={view === 'notes' ? 'on' : ''} onClick={() => setView('notes')}>
          Notes
        </button>
        <button role="tab" aria-selected={view === 'cards'} className={view === 'cards' ? 'on' : ''} onClick={() => setView('cards')}>
          <Layers size={15} /> Cards {cards.length ? `· ${cards.length}` : ''}
        </button>
        <button role="tab" aria-selected={view === 'graph'} className={view === 'graph' ? 'on' : ''} onClick={() => setView('graph')}>
          Graph
        </button>
        <button role="tab" aria-selected={view === 'canvas'} className={view === 'canvas' ? 'on' : ''} onClick={() => setView('canvas')}>
          Canvas
        </button>
      </div>

      {view === 'library' && <LibraryView />}
      {view === 'canvas' && (
        <CanvasBoardPanel noteTitles={notes.map((n) => ({ id: n.id, title: n.title || 'Untitled note' }))} />
      )}

      {view === 'notes' && (
        <div className="knowledge-layout">
          <aside className="folder-list card">
            {folders.map((f) => (
              <button key={f} className={f === folder ? 'on' : ''} onClick={() => setFolder(f)}>
                {f}
                <small>{f === 'All notes' ? notes.length : notes.filter((n) => n.folder === f).length}</small>
              </button>
            ))}
          </aside>
          <div className="stack">
            <label className="search-field">
              <Search size={16} />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes, tags and text" aria-label="Search notes" />
            </label>
            {!filtered.length ? (
              <section className="card empty">
                <h3>{notes.length ? 'No note matches that.' : 'Your vault is empty.'}</h3>
                <p>Write a note, use [[Note title]] for links, and “Term :: definition” lines to make study cards.</p>
                <Button onClick={() => setEditing(blank())}>
                  <Plus size={16} /> New note
                </Button>
              </section>
            ) : (
              <ul className="note-list">
                {filtered.map((n) => (
                  <li key={n.id} className="card" onClick={() => setEditing(n)} tabIndex={0} role="button">
                    <div className="spread">
                      <h3>{n.title || 'Untitled note'}</h3>
                      {n.pinned && <Sparkles size={14} />}
                    </div>
                    <p>{noteExcerpt(n)}</p>
                    <div className="note-meta">
                      <small>{n.folder}</small>
                      <small>Updated {formatDate(n.updated, { month: 'short', day: 'numeric' })}</small>
                      {n.tags.map((t) => (
                        <span key={t} className="pill tiny">
                          <Tag size={11} /> {t}
                        </span>
                      ))}
                      {linkCount(n.title) > 0 && <small>{linkCount(n.title)} backlink{linkCount(n.title) > 1 ? 's' : ''}</small>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {view === 'cards' && (
        <div className="stack">
          {!cards.length ? (
            <section className="card empty">
              <h3>No cards yet</h3>
              <p>In a note, write a line like “Mughal Empire :: 1526–1857” and press “Make cards”.</p>
            </section>
          ) : reviewing && currentReview ? (
            <section className="card review-card">
              <small>Card · due {formatDate(currentReview.due, { month: 'short', day: 'numeric' })}</small>
              <h2>{currentReview.front}</h2>
              <details>
                <summary>Show answer</summary>
                <p>{currentReview.back}</p>
              </details>
              <div className="row review-grades">
                {([
                  [0, 'Again'],
                  [1, 'Hard'],
                  [2, 'Good'],
                  [3, 'Easy'],
                ] as const).map(([gradeValue, label]) => (
                  <Button key={label} tone={gradeValue === 0 ? 'danger' : gradeValue === 3 ? 'pale' : undefined} onClick={() => grade(gradeValue)}>
                    {label}
                  </Button>
                ))}
              </div>
            </section>
          ) : (
            <section className="card">
              <div className="spread">
                <h3>{due.length ? `${due.length} card${due.length > 1 ? 's' : ''} due` : 'Nothing due today'}</h3>
                <Button disabled={!due.length} onClick={() => setReviewing(true)}>
                  Start review
                </Button>
              </div>
              <p>Cards are scheduled with a simple spaced-repetition rule and kept on this device.</p>
            </section>
          )}
          <ul className="card-list">
            {cards.slice(-30).map((c) => (
              <li key={c.id} className="card">
                <strong>{c.front}</strong>
                <small> · {c.back}</small>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === 'graph' && (
        <section className="card graph-card">
          <h3>Linked notes</h3>
          {graph.nodes.length === 0 ? (
            <p>No notes yet. Write a note, then mention another note’s title in [[brackets]] to link them.</p>
          ) : (
            <>
              <p className="hint small">
                {graph.nodes.length} notes, {graph.edges.length} links
                {graph.orphans ? `, ${graph.orphans} not linked yet` : ''}
                {graph.truncated ? `. Showing the first ${graph.nodes.length}.` : '.'} Choose a note to open it.
              </p>
              <svg className="graph-svg" viewBox="0 0 360 360" role="group" aria-label="Note link map">
                {graph.edges.map((e, i) => {
                  const a = graph.nodes.find((n) => n.id === e.from)!
                  const b = graph.nodes.find((n) => n.id === e.to)!
                  return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="graph-edge" />
                })}
                {graph.nodes.map((n) => {
                  const radius = Math.min(12, 5 + n.degree * 2)
                  return (
                    <g
                      key={n.id}
                      className={'graph-node' + (n.degree === 0 ? ' orphan' : '')}
                      role="button"
                      tabIndex={0}
                      aria-label={`${n.title}, ${n.degree} link${n.degree === 1 ? '' : 's'}`}
                      transform={`translate(${n.x} ${n.y})`}
                      onClick={() => openNoteById(n.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          openNoteById(n.id)
                        }
                      }}
                    >
                      <circle r={radius} />
                      <text y={-radius - 4} textAnchor="middle">
                        {n.title.length > 18 ? n.title.slice(0, 17) + '…' : n.title}
                      </text>
                    </g>
                  )
                })}
              </svg>
            </>
          )}
          {links.length > 0 && (
            <>
              <h4 className="small">Links as a list</h4>
              <ul className="link-list">
                {links.map((l, i) => (
                  <li key={i}>
                    <span>{l.from}</span>
                    <span aria-hidden> → </span>
                    <span>{l.to}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {editing && (
        <NoteEditor
          key={editing.id}
          note={editing}
          existing={notes}
          folders={folders}
          backlinks={backlinkMap.get(editing.title) ?? []}
          onChange={setEditing}
          onOpenTitle={(title) => openTitle(title, editing)}
          onSave={saveNote}
          onDelete={removeNote}
          onMakeCards={makeCards}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

function NoteEditor({
  note,
  existing,
  folders,
  backlinks: back,
  onChange,
  onOpenTitle,
  onSave,
  onDelete,
  onMakeCards,
  onClose,
}: {
  note: Note
  existing: Note[]
  folders: string[]
  backlinks: { id: string; title: string }[]
  onChange: (n: Note) => void
  onOpenTitle: (title: string) => void
  onSave: (n: Note) => void
  onDelete: (id: string) => void
  onMakeCards: (n: Note) => void
  onClose: () => void
}) {
  const [tagText, setTagText] = useState(note.tags.join(', '))
  const [mode, setMode] = useState<'write' | 'preview'>('write')
  const { data, update, sample, toast, today } = useApp()
  // Checklist lines in this note are linked to Plan tasks: the task is the
  // source of truth, and ticking the line updates both the task and the note.
  const taskBridge: TaskBridge = {
    state: (id) => data.tasks.find((t) => t.id === id)?.done,
    toggle: (line, done, taskId) => {
      if (sample) return toast('Sample space is read-only. Switch to My journal.')
      update((d) => ({
        ...d,
        tasks: taskId ? d.tasks.map((t) => (t.id === taskId && t.done !== done ? toggleDone(t) : t)) : d.tasks,
        life: d.life
          ? {
              ...d.life,
              notes: d.life.notes.map((n) => (n.id === note.id ? { ...n, body: setNoteTaskDone(n.body, line, done) } : n)),
            }
          : d.life,
      }))
      onChange({ ...note, body: setNoteTaskDone(note.body, line, done) })
    },
    link: (line) => {
      if (sample) return toast('Sample space is read-only. Switch to My journal.')
      const raw = note.body.replace(/\r\n?/g, '\n').split('\n')[line] ?? ''
      const title = taskSuffix(raw.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')).text || 'Untitled task'
      const id = newId()
      const task = makeTask({ id, title, category: 'Personal', notes: `From note “${note.title || 'Untitled note'}”` }, today)
      update((d) => ({
        ...d,
        tasks: [...d.tasks, task],
        life: d.life
          ? {
              ...d.life,
              notes: d.life.notes.map((n) => (n.id === note.id ? { ...n, body: linkNoteTask(n.body, line, id) } : n)),
            }
          : d.life,
      }))
      onChange({ ...note, body: linkNoteTask(note.body, line, id) })
      toast('Added to Plan')
    },
  }
  const links = noteTitleLinks(note.body)
  const headings = useMemo(() => outlineOf(note.body), [note.body])
  const titles = useMemo(() => existing.map((n) => n.title).filter(Boolean), [existing])
  return (
    <div className="editor-panel card" role="dialog" aria-label="Note editor">
      <div className="spread">
        <input
          className="title-input"
          value={note.title}
          placeholder="Note title"
          aria-label="Note title"
          maxLength={120}
          onChange={(e) => onChange({ ...note, title: e.target.value })}
        />
        <IconButton label="Close editor" onClick={onClose}>
          ✕
        </IconButton>
      </div>
      <div className="editor-meta">
        <select value={note.folder} onChange={(e) => onChange({ ...note, folder: e.target.value })} aria-label="Folder">
          {folders.filter((f) => f !== 'All notes').map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <label>
          <input type="checkbox" checked={note.pinned} onChange={(e) => onChange({ ...note, pinned: e.target.checked })} /> Pin
        </label>
        <input
          className="tag-input"
          value={tagText}
          placeholder="tags, comma separated"
          aria-label="Tags"
          onChange={(e) => {
            setTagText(e.target.value)
            onChange({ ...note, tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 20) })
          }}
        />
      </div>
      <div className="segmented editor-modes" role="tablist" aria-label="Editor mode">
        <button role="tab" aria-selected={mode === 'write'} className={mode === 'write' ? 'on' : ''} onClick={() => setMode('write')}>
          Write
        </button>
        <button role="tab" aria-selected={mode === 'preview'} className={mode === 'preview' ? 'on' : ''} onClick={() => setMode('preview')}>
          Preview
        </button>
      </div>
      {mode === 'write' ? (
        <textarea
          value={note.body}
          rows={12}
          placeholder={'Write freely. Use [[Note title]] to link, # heading for sections, > [!tip] for callouts, | a | b | for tables and "Term :: definition" for cards.'}
          aria-label="Note body"
          onChange={(e) => onChange({ ...note, body: e.target.value })}
        />
      ) : (
        <div className="note-preview" aria-label="Note preview" role="region">
          <NoteBody body={note.body} titles={titles} onOpen={(t) => onOpenTitle(t)} tasks={taskBridge} />
        </div>
      )}
      {headings.length > 0 && (
        <nav className="note-outline" aria-label="Note outline">
          {headings.map((h) => (
            <span key={h.line} className={'outline-item lvl-' + h.level}>
              {h.text}
            </span>
          ))}
        </nav>
      )}
      {back.length > 0 && (
        <p className="hint small backlink-line">
          Linked from:{' '}
          {back.map((b, i) => (
            <button key={b.id} type="button" className="wikilink" onClick={() => onOpenTitle(b.title)}>
              {b.title}
              {i < back.length - 1 ? ', ' : ''}
            </button>
          ))}
        </p>
      )}
      {links.length > 0 && (
        <p className="hint small">
          Links: {links.map((l) => (existing.some((n) => n.title === l) ? `✓ ${l}` : `◦ ${l}`)).join(', ')}
        </p>
      )}
      <div className="editor-actions">
        <Button onClick={() => onSave({ ...note, title: note.title.trim() || 'Untitled note', updated: localDate(new Date()) })}>
          <Save size={16} /> Save
        </Button>
        <Button tone="pale" onClick={() => onMakeCards(note)}>
          <Layers size={16} /> Make cards
        </Button>
        <Button tone="text" onClick={() => onDelete(note.id)}>
          <Trash2 size={16} /> Delete
        </Button>
      </div>
    </div>
  )
}
