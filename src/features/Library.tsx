import { useEffect, useMemo, useRef, useState } from 'react'
import { BookMarked, BookOpen, Bookmark, FileText, Plus, Trash2, X } from 'lucide-react'
import { Button, Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import {
  ACCEPTED_BOOK_TYPES, addBookmark, addReading, checkBookFile, decodeText, filterBooks, findDuplicate, matchBookFile,
  MAX_BOOK_FILE_BYTES, MAX_BOOKS, paginateText, readBounded, progressOf, readableFormat, removeBookmark, setPage, totalMinutes, type BookStatus, type LibraryBook,
} from '../lib/library.ts'
import { coverDataUrl, MAX_COVER_FILE_BYTES } from '../lib/habitCover.ts'
import { makeTask, newId } from '../lib/model.ts'

const statusLabel: Record<BookStatus, string> = { toRead: 'To read', reading: 'Reading', finished: 'Finished', dropped: 'Dropped' }
const formatLabel: Record<string, string> = { txt: 'Text', md: 'Markdown', pdf: 'PDF', epub: 'EPUB', other: 'Other' }

/** Writes the library list. Sample space is read-only, like the rest of the journal. */
function useLibrary() {
  const { data, update, sample, toast, today } = useApp()
  const books = data.life?.books ?? []
  const write = (fn: (list: LibraryBook[]) => LibraryBook[]) => {
    if (sample) return toast('Sample space is read-only. Switch to My journal.')
    update((d) => (d.life ? { ...d, life: { ...d.life, books: fn(d.life.books ?? []) } } : d))
  }
  return { books, write, sample, toast, today, update, data }
}

export function LibraryView() {
  const { books } = useLibrary()
  const { open, toast } = useApp()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<BookStatus | ''>('')
  const [tag, setTag] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const tags = useMemo(() => [...new Set(books.flatMap((b) => b.tags))].sort(), [books])
  const shown = filterBooks(books, { query, status, tag })

  async function pickFile(file: File) {
    const read = await readBounded(file, MAX_BOOK_FILE_BYTES, 'Choose a file under 2 MB.')
    if (!read.ok) return toast(read.reason)
    const check = checkBookFile(file.name, read.bytes)
    if (!check.ok) return toast(check.reason)
    const dup = findDuplicate(books, { title: '', author: '', file: { hash: check.hash, size: check.size } })
    if (dup) return toast(`Already in your library as “${dup.book.title}”.`)
    open({
      kind: 'bookEdit',
      draft: { title: file.name.replace(/\.[^.]+$/, '').slice(0, 300), format: check.format, file: { name: file.name.slice(0, 260), size: check.size, hash: check.hash } },
    })
  }

  return (
    <section className="library" aria-label="Library">
      <div className="library-tools">
        <label className="library-search">
          <span className="sr-only">Search books</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, author, tags, notes"
          />
        </label>
        <div className="chip-row" role="group" aria-label="Status filter">
          {(['', 'toRead', 'reading', 'finished', 'dropped'] as const).map((s) => (
            <button key={s || 'all'} type="button" aria-pressed={status === s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
              {s ? statusLabel[s] : 'All'}
            </button>
          ))}
        </div>
        {tags.length > 0 && (
          <label>
            Tag
            <select value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">Any tag</option>
              {tags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="actions">
          <Button tone="pale" className="small" onClick={() => fileInput.current?.click()} disabled={books.length >= MAX_BOOKS}>
            <FileText size={15} /> Add a file
          </Button>
          <Button className="small" onClick={() => open({ kind: 'bookEdit' })} disabled={books.length >= MAX_BOOKS}>
            <Plus size={15} /> Add by hand
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept={ACCEPTED_BOOK_TYPES.join(',')}
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void pickFile(f)
            }}
          />
        </div>
        <p className="hint small">
          Files are read only when you choose them. Daybloom keeps a fingerprint of each file, not a copy. Removing a book never deletes your file.
        </p>
      </div>
      {books.length === 0 ? (
        <div className="empty-state card">
          <BookMarked size={28} aria-hidden="true" />
          <h3>No books yet</h3>
          <p>Add a text or Markdown file to read it here, or add a PDF or EPUB by hand to track progress.</p>
        </div>
      ) : shown.length === 0 ? (
        <p className="empty-state card">No book matches these filters.</p>
      ) : (
        <ul className="library-grid">
          {shown.map((b) => {
            const pct = Math.round(progressOf(b) * 100)
            return (
              <li key={b.id} className="card library-card">
                <button type="button" className="library-open" onClick={() => open({ kind: 'bookRead', id: b.id })} aria-label={`Open ${b.title}`}>
                  <span className="library-cover" aria-hidden="true">
                    {b.cover ? <img src={b.cover} alt="" /> : <BookOpen size={20} />}
                  </span>
                  <span className="library-text">
                    <strong>{b.title}</strong>
                    <small>{b.author || 'Unknown author'} · {formatLabel[b.format]} · {statusLabel[b.status]}</small>
                    <span
                      className="progress"
                      role="progressbar"
                      aria-label={`${b.title} progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                      aria-valuetext={b.pages > 0 ? `page ${b.page} of ${b.pages}` : `${pct}%`}
                    >
                      <i style={{ width: pct + '%' }} />
                    </span>
                    <small>
                      {b.pages > 0 ? `Page ${b.page} of ${b.pages}` : b.page > 0 ? `Page ${b.page}` : 'Not started'}
                      {totalMinutes(b) > 0 ? ` · ${totalMinutes(b)} min read` : ''}
                      {b.marks.length > 0 ? ` · ${b.marks.length} bookmark${b.marks.length === 1 ? '' : 's'}` : ''}
                    </small>
                  </span>
                </button>
                {b.tags.length > 0 && (
                  <small className="library-tags">{b.tags.map((t) => `#${t}`).join(' ')}</small>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function BookEditSheet({ id, draft }: { id?: string; draft?: Partial<LibraryBook> }) {
  const { books, write, today, toast, update, data } = useLibrary()
  const { close } = useApp()
  const existing = id ? books.find((b) => b.id === id) : undefined
  const base = existing ?? ({ ...draft } as Partial<LibraryBook>)
  const [title, setTitle] = useState(base.title ?? '')
  const [author, setAuthor] = useState(base.author ?? '')
  const [format, setFormat] = useState<LibraryBook['format']>(base.format ?? 'other')
  const [tags, setTags] = useState((base.tags ?? []).join(', '))
  const [status, setStatus] = useState<BookStatus>(base.status ?? 'toRead')
  const [pages, setPages] = useState(String(base.pages ?? 0))
  const [rating, setRating] = useState(String(base.rating ?? 0))
  const [notes, setNotes] = useState(base.notes ?? '')
  const [noteId, setNoteId] = useState(base.noteId ?? '')
  const [cover, setCover] = useState(base.cover)
  const [coverNote, setCoverNote] = useState('')
  const [addAnyway, setAddAnyway] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const coverInput = useRef<HTMLInputElement>(null)
  const notesList = data.life?.notes ?? []

  const dup = existing
    ? null
    : findDuplicate(books, { title, author, file: base.file })
  const fileDup = dup?.reason === 'file'

  async function pickCover(file: File) {
    const read = await readBounded(file, MAX_COVER_FILE_BYTES, 'Choose an image under about 250 KB.')
    if (!read.ok) return setCoverNote(read.reason)
    const r = coverDataUrl(read.bytes)
    if (!r.ok) return setCoverNote(r.reason)
    setCover(r.src)
    setCoverNote('Cover set. It is stored on this device only.')
  }

  function save() {
    const cleanTitle = title.trim().slice(0, 300)
    if (!cleanTitle) return toast('Give the book a title.')
    if (fileDup) return toast('This file is already in your library.')
    if (dup && !existing && !addAnyway) return toast('A book with this title and author is already here. Tick “add anyway” to keep both.')
    const count = Math.max(0, Math.min(1_000_000, Math.floor(Number(pages) || 0)))
    const ratingValue = Math.max(0, Math.min(5, Math.floor(Number(rating) || 0)))
    const tagList = tags.split(',').map((t) => t.trim().slice(0, 40)).filter(Boolean).slice(0, 30)
    const stamp = today
    write((list) => {
      if (existing) {
        return list.map((b) => {
          if (b.id !== existing.id) return b
          let next: LibraryBook = { ...b, title: cleanTitle, author: author.trim().slice(0, 200), format, tags: tagList, rating: ratingValue, cover, notes: notes.slice(0, 4000), noteId: noteId || undefined, updated: stamp, pages: count }
          if (next.status !== status) next = { ...next, status, finished: status === 'finished' ? stamp : undefined }
          return next
        })
      }
      const fresh: LibraryBook = {
        id: newId(),
        title: cleanTitle,
        author: author.trim().slice(0, 200),
        format,
        tags: tagList,
        status,
        page: 0,
        pages: count,
        rating: ratingValue,
        cover,
        file: base.file,
        noteId: noteId || undefined,
        marks: [],
        log: {},
        notes: notes.slice(0, 4000),
        added: stamp,
        updated: stamp,
        finished: status === 'finished' ? stamp : undefined,
        started: status === 'reading' ? stamp : undefined,
      }
      return [...list, fresh]
    })
    close()
    toast(existing ? 'Book updated' : 'Book added to your library')
  }

  // Removes the registration only. The file is not touched: Daybloom never held it.
  function remove() {
    if (!existing) return
    write((list) => list.filter((b) => b.id !== existing.id))
    close()
    toast('Removed from your library. Your file was not changed.')
  }

  function addToPlan() {
    if (!existing) return
    const title = `Read ${existing.title}${existing.page ? ` (p. ${existing.page})` : ''}`
    update((d) => ({ ...d, tasks: [...d.tasks, makeTask({ id: newId(), title, category: 'Personal', duration: 30, notes: 'From your library' }, today)] }))
    toast('Reading task added to today')
  }

  return (
    <Sheet title={existing ? 'Edit book' : 'New book'}>
      <div className="form">
        {fileDup && <p className="error" role="alert">This file is already in your library. Open that book instead.</p>}
        {!existing && dup && !fileDup && (
          <p className="hint" role="status">
            A book called “{dup.book.title}” by {dup.book.author || 'an unknown author'} is already in your library.
            <label className="row">
              <input type="checkbox" checked={addAnyway} onChange={(e) => setAddAnyway(e.target.checked)} /> Add anyway
            </label>
          </p>
        )}
        <label>
          Title
          <input value={title} maxLength={300} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Author <small className="hint">(optional)</small>
          <input value={author} maxLength={200} onChange={(e) => setAuthor(e.target.value)} />
        </label>
        <label>
          Format
          <select value={format} onChange={(e) => setFormat(e.target.value as LibraryBook['format'])}>
            {Object.entries(formatLabel).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        {format === 'pdf' || format === 'epub' ? (
          <p className="hint small">Daybloom does not include a {formatLabel[format]} viewer. You can track progress here by hand.</p>
        ) : null}
        <label>
          Tags <small className="hint">(comma separated)</small>
          <input value={tags} onChange={(e) => setTags(e.target.value)} />
        </label>
        <label>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value as BookStatus)}>
            {(Object.keys(statusLabel) as BookStatus[]).map((s) => (
              <option key={s} value={s}>
                {statusLabel[s]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Total pages <small className="hint">(0 if unknown)</small>
          <input type="number" min={0} max={1000000} value={pages} onChange={(e) => setPages(e.target.value)} />
        </label>
        <label>
          Rating
          <select value={rating} onChange={(e) => setRating(e.target.value)}>
            {[0, 1, 2, 3, 4, 5].map((r) => (
              <option key={r} value={r}>
                {r === 0 ? 'Not rated' : `${r} of 5`}
              </option>
            ))}
          </select>
        </label>
        <label>
          Linked note <small className="hint">(optional)</small>
          <select value={noteId} onChange={(e) => setNoteId(e.target.value)}>
            <option value="">No note</option>
            {notesList.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title || 'Untitled note'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Notes
          <textarea value={notes} maxLength={4000} rows={3} onChange={(e) => setNotes(e.target.value)} />
        </label>
        <div className="row">
          <Button tone="pale" className="small" onClick={() => coverInput.current?.click()}>
            Choose a cover photo…
          </Button>
          {cover && (
            <Button tone="text" className="small" onClick={() => setCover(undefined)}>
              Remove cover
            </Button>
          )}
          <input
            ref={coverInput}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void pickCover(f)
            }}
          />
        </div>
        {coverNote && (
          <p className="hint small" role="status">
            {coverNote}
          </p>
        )}
        {base.file && (
          <p className="hint small">Registered file: {base.file.name}. Daybloom keeps only its fingerprint.</p>
        )}
        <div className="form-footer">
          {existing && (
            <>
              <Button tone="text" onClick={addToPlan}>
                Add reading to today’s plan
              </Button>
              {confirmRemove ? (
                <Button tone="danger" onClick={remove}>
                  <Trash2 size={15} /> Confirm remove
                </Button>
              ) : (
                <Button tone="danger" onClick={() => setConfirmRemove(true)}>
                  <Trash2 size={15} /> Remove from library
                </Button>
              )}
            </>
          )}
          <Button onClick={save} disabled={fileDup}>
            Save
          </Button>
        </div>
        {confirmRemove && <p className="hint small">This removes the book from your library only. Your file is not changed.</p>}
      </div>
    </Sheet>
  )
}

export function BookReadSheet({ id }: { id: string }) {
  const { books, write, today } = useLibrary()
  const { open } = useApp()
  const book = books.find((b) => b.id === id)
  const [pages, setPagesList] = useState<string[] | null>(null)
  const [fileNote, setFileNote] = useState('')
  const [pendingFile, setPendingFile] = useState<{ size: number; hash: string; name: string } | null>(null)
  const [jump, setJump] = useState('')
  const [mark, setMark] = useState('')
  const start = useRef(Date.now())
  const fileInput = useRef<HTMLInputElement>(null)
  // Reading time is counted while this sheet is open, and saved when it closes.
  useEffect(() => {
    const began = start.current
    return () => {
      const minutes = Math.floor((Date.now() - began) / 60000)
      if (minutes >= 1) write((list) => list.map((b) => (b.id === id ? addReading(b, localDay(), minutes) : b)))
    }
    // The session starts once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (!book) return <Sheet title="Book"><p>That book is no longer in your library.</p></Sheet>
  const readable = readableFormat(book.format)
  const total = pages ? pages.length : book.pages
  const current = Math.min(Math.max(1, book.page || 1), Math.max(1, total || 1))

  function update(next: LibraryBook) {
    write((list) => list.map((b) => (b.id === next.id ? next : b)))
  }
  function goto(page: number) {
    const count = pages ? pages.length : book!.pages
    const target = count ? Math.max(1, Math.min(count, Math.floor(page))) : Math.max(0, Math.floor(page))
    update(setPage(book!, target, today, count))
  }

  async function chooseFile(file: File) {
    const read = await readBounded(file, MAX_BOOK_FILE_BYTES, 'Choose a file under 2 MB.')
    if (!read.ok) return setFileNote(read.reason)
    const bytes = read.bytes
    const check = checkBookFile(file.name, bytes)
    if (!check.ok) return setFileNote(check.reason)
    const match = matchBookFile(book!, { size: check.size, hash: check.hash })
    if (match === 'different') {
      setFileNote('This is not the file registered for this book, so reading progress was not applied. Choose the same file, or remove the registration.')
      return
    }
    if (match === 'none') {
      setPendingFile({ name: file.name.slice(0, 260), size: check.size, hash: check.hash })
      setFileNote('This book was added without a file. Attach this file to it to read here?')
      setPagesList(check.format === 'txt' || check.format === 'md' ? paginateText(decodeText(bytes)) : null)
      return
    }
    if (check.format === 'txt' || check.format === 'md') {
      setPagesList(paginateText(decodeText(bytes)))
      setFileNote('')
    } else {
      setFileNote('That file type cannot be shown here. Track progress by hand below.')
    }
  }

  function attach() {
    if (!pendingFile || !pages) return
    write((list) => list.map((b) => (b.id === book!.id ? { ...b, file: { name: pendingFile.name, size: pendingFile.size, hash: pendingFile.hash }, pages: pages.length, updated: today } : b)))
    setPendingFile(null)
    setFileNote('File attached. Progress now applies to it.')
  }

  const text = pages && pages[current - 1] !== undefined ? pages[current - 1] : ''
  const bookmarkHere = book.marks.find((m) => m.page === current)

  return (
    <Sheet title={book.title} className="reader-sheet">
      <div className="reader">
        <p className="hint small">
          {book.author || 'Unknown author'} · {formatLabel[book.format]} · {totalMinutes(book)} min read
        </p>
        {readable ? (
          pages ? (
            <>
              <nav className="reader-nav" aria-label="Pages">
                <Button tone="pale" className="small" onClick={() => goto(current - 1)} disabled={current <= 1}>
                  Previous
                </Button>
                <span aria-live="polite">
                  Page {current} of {pages.length}
                </span>
                <Button tone="pale" className="small" onClick={() => goto(current + 1)} disabled={current >= pages.length}>
                  Next
                </Button>
              </nav>
              <article className="book-page" aria-label={`Page ${current}`}>
                {text.split('\n\n').map((para, i) => (
                  <p key={i}>{para}</p>
                ))}
              </article>
              <div className="row">
                <label>
                  Go to page
                  <input type="number" min={1} max={pages.length} value={jump} onChange={(e) => setJump(e.target.value)} />
                </label>
                <Button tone="text" className="small" onClick={() => jump && goto(Number(jump))}>
                  Go
                </Button>
              </div>
              <div className="row">
                <Button tone="pale" className="small" onClick={() => update(addBookmark(book, { id: newId(), page: current, label: mark || `Page ${current}`, at: today }))} disabled={!!bookmarkHere}>
                  <Bookmark size={15} /> {bookmarkHere ? 'Bookmarked' : 'Bookmark this page'}
                </Button>
                <input aria-label="Bookmark label" placeholder="Label (optional)" maxLength={120} value={mark} onChange={(e) => setMark(e.target.value)} />
              </div>
            </>
          ) : (
            <div className="empty-state card">
              <FileText size={24} aria-hidden="true" />
              <p>Choose the file you registered to read it here. Daybloom does not copy it.</p>
              <Button onClick={() => fileInput.current?.click()}>Choose the file</Button>
            </div>
          )
        ) : (
          <div className="empty-state card">
            <BookOpen size={24} aria-hidden="true" />
            <p>
              Daybloom does not include a {formatLabel[book.format]} viewer, so this book is not shown here. Track your progress by hand below.
            </p>
          </div>
        )}
        {readable && (
          <input
            ref={fileInput}
            type="file"
            accept=".txt,.md,.markdown"
            hidden
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void chooseFile(f)
            }}
          />
        )}
        {readable && pages && (
          <Button tone="text" className="small" onClick={() => fileInput.current?.click()}>
            Choose another file…
          </Button>
        )}
        {fileNote && (
          <p className="hint" role="status">
            {fileNote}
            {pendingFile && pages && (
              <Button tone="pale" className="small" onClick={attach}>
                Attach this file
              </Button>
            )}
          </p>
        )}
        <fieldset className="manual-progress">
          <legend>Progress</legend>
          <label>
            Page you reached
            <input
              type="number"
              min={0}
              max={1000000}
              value={book.page}
              onChange={(e) => goto(Number(e.target.value) || 0)}
            />
          </label>
          <label>
            Total pages <small className="hint">(0 if unknown)</small>
            <input
              type="number"
              min={0}
              max={1000000}
              value={book.pages}
              onChange={(e) => update({ ...book, pages: Math.max(0, Math.min(1000000, Math.floor(Number(e.target.value) || 0))), updated: today })}
            />
          </label>
          <p className="hint small" aria-live="polite">
            {book.status === 'finished' ? 'Finished' : `${Math.round(progressOf(book) * 100)}% read`}
          </p>
        </fieldset>
        {book.marks.length > 0 && (
          <ul className="bookmarks" aria-label="Bookmarks">
            {book.marks
              .slice()
              .sort((a, b) => a.page - b.page)
              .map((m) => (
                <li key={m.id}>
                  <button type="button" className="link" onClick={() => goto(m.page)}>
                    {m.label} · p. {m.page}
                  </button>
                  <button type="button" aria-label={`Remove bookmark ${m.label}`} className="icon-only" onClick={() => update(removeBookmark(book, m.id))}>
                    <X size={14} />
                  </button>
                </li>
              ))}
          </ul>
        )}
        <div className="row">
          <Button tone="text" className="small" onClick={() => open({ kind: 'bookEdit', id: book.id })}>
            Edit details
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

function localDay() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
