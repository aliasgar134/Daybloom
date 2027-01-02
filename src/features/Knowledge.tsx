import { useId, useMemo, useState } from 'react'
import { BookOpen, Layers, Plus, Search, Pin, Tag } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { LibraryView } from './Library.tsx'
import { localDate, offset, formatDate } from '../lib/dates.ts'
import { noteFolders, validCard, type Flashcard, type Note } from '../lib/life.ts'
import { CanvasBoardPanel } from './Canvas.tsx'
import { NoteWorkspace } from './ProductNotes.tsx'
import { outsideCode, restoreNote } from '../lib/productNotes.ts'
import { noteGraph } from '../lib/noteGraph.ts'
import { backlinkIndex, outlineOf } from '../lib/noteHtml.ts'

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
  const lines = outsideCode(note.body).split('\n')
  const today = localDate(new Date())
  const cards: Flashcard[] = []
  lines.forEach((line, i) => {
    const m = line.match(/^\s*([^:]{2,80}?)\s*::\s*(.{1,200})$/)
    if (!m || !m[1].trim() || !m[2].trim()) return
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
  interval = Math.min(3650, Math.max(0, interval))
  reps = Math.min(reps, 10000)
  lapses = Math.min(lapses, 10000)
  const due = offset(today, interval)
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
  const [limit, setLimit] = useState(50)
  const tabsId = useId()

  const life = data.life
  const notes = life?.notes ?? []
  const cards = life?.flashcards ?? []
  const folders = useMemo(() => {
    const set = new Set<string>(noteFolders)
    for (const n of notes) set.add(n.folder)
    return [...set]
  }, [notes])

  const counts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const n of notes) counts.set(n.folder, (counts.get(n.folder) || 0) + 1)
    return counts
  }, [notes])
  const filtered = useMemo(() => notes
    .filter((n) => folder === 'All notes' || n.folder === folder)
    .filter((n) => {
      if (!query.trim()) return true
      const q = query.trim().toLowerCase()
      return n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q) || n.tags.some((t) => t.toLowerCase().includes(q))
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated.localeCompare(a.updated)), [notes, folder, query])

  const linkNotes = useMemo(() => notes.map(n => ({ id: n.id, title: n.title, body: outsideCode(n.body) })), [notes])
  const backlinkMap = useMemo(() => backlinkIndex(linkNotes), [linkNotes])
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
    toast('Note saved')
  }
  function removeNote(id: string) {
    if (sample) return toast('Sample space is read-only.')
    const index = notes.findIndex(n => n.id === id)
    if (index < 0) return
    const previous = notes[index]
    const study = cards.flatMap((card, index) => card.noteId === id ? [{ card, index }] : [])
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
    if (previous.folder === folder && counts.get(folder) === 1) setFolder('All notes')
    toast('Note deleted', () => update(d => {
      if (!d.life) return d
      const restored = restoreNote(d.life, previous, index, study)
      return restored === d.life ? d : { ...d, life: restored }
    }))
  }
  function makeCards(note: Note) {
    if (sample) return toast('Sample space is read-only.')
    const used = new Set(cards.filter(c => c.noteId === note.id).map(c => c.line))
    const fresh = cardsFromBody(note).filter(c => !used.has(c.line))
    if (!fresh.length) return 'Use “Term :: definition” on a new line to make a study card.'
    if (!fresh.every(validCard) || cards.length + fresh.length > 50000)
      return 'Check the source lines and the limit of 50,000 study cards.'
    update((d) => (d.life ? { ...d, life: { ...d.life, flashcards: [...d.life.flashcards, ...fresh] } } : d))
    setEditing(null)
    setView('cards')
    toast(`${fresh.length} card${fresh.length > 1 ? 's' : ''} added`)
  }
  function linkCount(title: string) {
    return backlinkMap.get(title)?.length ?? 0
  }
  function grade(g: 0 | 1 | 2 | 3) {
    if (!currentReview || sample) return
    const next = reviewCard(currentReview, g, today)
    if (!validCard(next)) return toast('That review date is outside the journal range.')
    update((d) => (d.life ? { ...d, life: { ...d.life, flashcards: d.life.flashcards.map((c) => (c.id === next.id ? next : c)) } } : d))
    if (next.due > today && due.length <= 1) setReviewing(false)
  }

  const graph = useMemo(() => noteGraph(view === 'graph' ? linkNotes : []), [view, linkNotes])
  const nodes = useMemo(() => new Map(graph.nodes.map(n => [n.id, n])), [graph])
  const links = graph.edges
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
            <BookOpen size={28} aria-hidden="true" /> Knowledge
          </h1>
          <p>Notes, backlinks and spaced-repetition cards stored on this device.</p>
        </div>
        <div className="actions">
          <Button disabled={sample} onClick={() => setEditing(blank())}>
            <Plus size={16} aria-hidden="true" /> New note
          </Button>
        </div>
      </header>
      {panels}
      <div className="segmented db-knowledge-tabs" role="tablist" aria-label="Knowledge views"
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
          const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'))
          const i = tabs.indexOf(e.target as HTMLButtonElement)
          if (i < 0) return
          e.preventDefault()
          const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 :
            (i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length
          tabs[next].focus()
          tabs[next].click()
        }}>
        {(['library', 'notes', 'cards', 'graph', 'canvas'] as const).map(entry => {
          const total = entry === 'cards' ? cards.length : entry === 'library' ? life?.books?.length : 0
          return <button key={entry} type="button" role="tab" id={tabsId + entry} aria-controls={tabsId}
            tabIndex={entry === view ? 0 : -1} aria-selected={entry === view}
            className={entry === view ? 'on' : ''} onClick={() => setView(entry)}>
            {entry === 'cards' && <Layers size={15} aria-hidden="true" />}
            {entry[0].toUpperCase() + entry.slice(1)}{total ? ' · ' + total : ''}
          </button>
        })}
      </div>

      <div role="tabpanel" className="db-knowledge-panel" id={tabsId} aria-labelledby={tabsId + view} tabIndex={0}>
      {view === 'library' && <LibraryView />}
      {view === 'canvas' && (
        <CanvasBoardPanel noteTitles={notes.map((n) => ({ id: n.id, title: n.title || 'Untitled note' }))} />
      )}

      {view === 'notes' && (
        <div className="knowledge-layout">
          <aside className="folder-list card" aria-label="Note folders">
            {folders.map(f => (
              <button key={f} type="button" aria-pressed={f === folder} className={f === folder ? 'on' : ''}
                onClick={() => { setLimit(50); setFolder(f) }}>
                {f}
                <small>{f === 'All notes' ? notes.length : counts.get(f) || 0}</small>
              </button>
            ))}
          </aside>
          <div className="stack">
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input type="search" value={query} onChange={e => { setLimit(50); setQuery(e.target.value) }}
                placeholder="Find a note or tag" aria-label="Search notes" />
            </label>
            <div className="db-note-count">
              <span role="status">{filtered.length} {filtered.length === 1 ? 'note' : 'notes'}</span>
              {(folder !== 'All notes' || query) && (
                <button type="button" onClick={() => { setFolder('All notes'); setQuery(''); setLimit(50) }}>Clear filters</button>
              )}
            </div>
            {!filtered.length ? (
              <section className="card empty">
                <h2>{notes.length ? 'No matching notes' : 'Your first page'}</h2>
                <p>{notes.length ? 'Try another folder or a shorter search.' :
                  'Write a thought. Link it with [[Note title]] or use “Term :: definition” to make study cards.'}</p>
                {!sample && !notes.length && <Button onClick={() => setEditing(blank())}>
                  <Plus size={16} aria-hidden="true" /> Write your first note
                </Button>}
              </section>
            ) : (
              <ul className="note-list">
                {filtered.slice(0, limit).map(n => (
                  <li key={n.id} className="card">
                    <button type="button" className="db-open-note" onClick={() => setEditing(n)}
                      aria-label={'Open ' + (n.title || 'Untitled note') + ' in ' + n.folder}>
                      <span className="spread">
                        <strong>{n.title || 'Untitled note'}</strong>
                        {n.pinned && <Pin size={16} aria-label="Pinned" />}
                      </span>
                      <span className="db-excerpt">{noteExcerpt(n) || 'Empty note'}</span>
                      <span className="note-meta">
                        <small>{n.folder}</small>
                        <small>Updated {formatDate(n.updated, { month: 'short', day: 'numeric' })}</small>
                        {n.tags.map((t, i) => (
                          <span key={i} className="pill tiny">
                            <Tag size={11} aria-hidden="true" /> {t}
                          </span>
                        ))}
                        {linkCount(n.title) > 0 && <small>{linkCount(n.title)} backlink{linkCount(n.title) > 1 ? 's' : ''}</small>}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {filtered.length > limit && <Button tone="soft" onClick={() => setLimit(limit + 50)}>Show more notes</Button>}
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
            <section key={currentReview.id + currentReview.lapses} className="card review-card">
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
                  <Button key={label} disabled={sample} tone={gradeValue === 0 ? 'danger' : gradeValue === 3 ? 'pale' : undefined} onClick={() => grade(gradeValue)}>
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
                  const a = nodes.get(e.from)!
                  const b = nodes.get(e.to)!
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
                    <button type="button" onClick={() => openNoteById(l.from)}>{nodes.get(l.from)?.title}</button>
                    <span aria-hidden> → </span>
                    <button type="button" onClick={() => openNoteById(l.to)}>{nodes.get(l.to)?.title}</button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      </div>
      {editing && (
        <NoteWorkspace key={editing.id} initial={editing} notes={notes} folders={folders}
          onSave={saveNote} onDelete={removeNote} onMakeCards={makeCards} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}
