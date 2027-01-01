// A local library of books and documents.
//
// Daybloom keeps the registration, not the file: a book stores its title,
// author, tags, progress, bookmarks, reading log and a fingerprint of the file
// it was registered from. The file itself stays where the user keeps it, is
// read only when the user picks it, and is never copied into the journal.
// Removing a book removes the registration only.
//
// Reading is supported for plain text and Markdown files, which are decoded and
// split into pages here. PDF and EPUB can be registered and tracked by hand, but
// this app does not include a renderer for them, so they are not shown.

export type BookStatus = 'toRead' | 'reading' | 'finished' | 'dropped'
export type BookFormat = 'txt' | 'md' | 'pdf' | 'epub' | 'other'
export type Bookmark = { id: string; page: number; label: string; at: string }
export type LibraryBook = {
  id: string
  title: string
  author: string
  format: BookFormat
  tags: string[]
  status: BookStatus
  /** Last page reached (1-based). 0 means not started. */
  page: number
  /** Total pages: counted from a text file, or typed in for other formats. 0 means unknown. */
  pages: number
  rating: number
  /** Photo cover as a PNG, JPEG or WebP data URL. */
  cover?: string
  /** Fingerprint of the registered file. The file itself is not stored. */
  file?: { name: string; size: number; hash: string }
  /** A Knowledge note about this book. */
  noteId?: string
  marks: Bookmark[]
  /** Minutes read, keyed by day. */
  log: Record<string, number>
  notes: string
  started?: string
  finished?: string
  added: string
  updated: string
}

export const MAX_BOOKS = 500
export const MAX_BOOK_FILE_BYTES = 2 * 1024 * 1024
export const MAX_BOOKMARKS = 200
export const PAGE_CHARS = 1800
export const MAX_TEXT_PAGES = 2000
export const ACCEPTED_BOOK_TYPES = ['.txt', '.md', '.markdown', '.pdf', '.epub'] as const

// ----------------------------------------------------------- files ---

/** Which format a file name is, or null when it is not one this library accepts. */
export function bookFormatOf(name: string): BookFormat | null {
  const n = name.toLowerCase()
  if (n.endsWith('.txt')) return 'txt'
  if (n.endsWith('.md') || n.endsWith('.markdown')) return 'md'
  if (n.endsWith('.pdf')) return 'pdf'
  if (n.endsWith('.epub')) return 'epub'
  return null
}

/** Whether this format can be read inside Daybloom (as opposed to tracked by hand). */
export function readableFormat(f: BookFormat): boolean {
  return f === 'txt' || f === 'md'
}

/** 32-bit FNV-1a over the bytes, as 8 hex characters. Stable across sessions. */
export function fingerprintBytes(bytes: Uint8Array): string {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}

/** Decodes text bytes as UTF-8 without throwing on bad input. A BOM is removed. */
export function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes).replace(/^\uFEFF/, '')
}

/**
 * Splits text into pages of roughly PAGE_CHARS, breaking at a blank line or a
 * line end where possible. Bounded: a very long file gets at most MAX_TEXT_PAGES
 * pages, the last one holding the rest.
 */
export function paginateText(text: string, size = PAGE_CHARS): string[] {
  const clean = text.replace(/\r\n?/g, '\n').trim()
  if (!clean) return ['']
  const pages: string[] = []
  let rest = clean
  while (rest.length > size && pages.length < MAX_TEXT_PAGES - 1) {
    let cut = rest.lastIndexOf('\n\n', size)
    if (cut < size / 2) cut = rest.lastIndexOf('\n', size)
    if (cut < size / 2) cut = size
    pages.push(rest.slice(0, cut).trimEnd())
    rest = rest.slice(cut).trimStart()
  }
  pages.push(rest)
  return pages
}

export type FileCheck = { ok: true; format: BookFormat; size: number; hash: string } | { ok: false; reason: string }

/**
 * Checks a picked file before it is registered or opened: its type, its size,
 * and its fingerprint. Empty and oversize files are refused with a reason.
 */
export function checkBookFile(name: string, bytes: Uint8Array): FileCheck {
  const format = bookFormatOf(name)
  if (!format) return { ok: false, reason: 'Choose a .txt, .md, .pdf or .epub file.' }
  if (bytes.length === 0) return { ok: false, reason: 'That file is empty.' }
  if (bytes.length > MAX_BOOK_FILE_BYTES) return { ok: false, reason: 'Choose a file under 2 MB.' }
  return { ok: true, format, size: bytes.length, hash: fingerprintBytes(bytes) }
}

export type FileMatch = 'match' | 'different' | 'none'

/**
 * Compares a file the user picked now with the fingerprint of the registered file.
 * 'none' means the book was registered without a file. 'different' means reading
 * progress must not be applied to this file.
 */
export function matchBookFile(book: LibraryBook, file: { size: number; hash: string } | null): FileMatch | 'missing' {
  if (!book.file) return 'none'
  if (!file) return 'missing'
  return file.hash === book.file.hash && file.size === book.file.size ? 'match' : 'different'
}

// --------------------------------------------------------- records ---

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()

/** A book already in the library with the same file, or the same title and author. */
export function findDuplicate(
  books: LibraryBook[],
  candidate: { title: string; author: string; file?: { hash: string; size: number } },
): { book: LibraryBook; reason: 'file' | 'title' } | null {
  if (candidate.file) {
    const same = books.find((b) => b.file && b.file.hash === candidate.file!.hash && b.file.size === candidate.file!.size)
    if (same) return { book: same, reason: 'file' }
  }
  const t = norm(candidate.title)
  const a = norm(candidate.author)
  const same = books.find((b) => norm(b.title) === t && norm(b.author) === a)
  return same ? { book: same, reason: 'title' } : null
}

export function progressOf(book: LibraryBook): number {
  if (book.status === 'finished') return 1
  if (book.pages <= 0) return 0
  return Math.min(1, Math.max(0, book.page / book.pages))
}

/** Sets the reading position, keeping it inside the book. Starts and finishes follow the page. */
export function setPage(book: LibraryBook, page: number, today: string, pages = book.pages): LibraryBook {
  const total = Math.max(0, Math.floor(pages))
  const clamped = Math.max(0, Math.min(Math.floor(page), total || Math.floor(page)))
  const next: LibraryBook = { ...book, page: clamped, pages: total, updated: today }
  if (clamped > 0 && book.status === 'toRead') next.status = 'reading'
  if (clamped > 0 && !next.started) next.started = today
  if (total > 0 && clamped >= total) {
    next.status = 'finished'
    next.finished = today
    next.page = total
  }
  return next
}

export function addBookmark(book: LibraryBook, mark: { page: number; label: string; at: string; id: string }): LibraryBook {
  const label = mark.label.trim().slice(0, 120)
  if (book.marks.some((m) => m.page === mark.page)) return book
  const marks = [...book.marks, { id: mark.id, page: mark.page, label, at: mark.at }].slice(-MAX_BOOKMARKS)
  return { ...book, marks }
}

export function removeBookmark(book: LibraryBook, id: string): LibraryBook {
  return { ...book, marks: book.marks.filter((m) => m.id !== id) }
}

/** Adds reading minutes to a day. Each session is capped so a forgotten timer cannot add hours. */
export function addReading(book: LibraryBook, day: string, minutes: number): LibraryBook {
  const add = Math.max(0, Math.min(240, Math.round(minutes)))
  if (add === 0) return book
  return { ...book, log: { ...book.log, [day]: Math.min(1440, (book.log[day] ?? 0) + add) } }
}

export function totalMinutes(book: LibraryBook): number {
  return Object.values(book.log).reduce((n, m) => n + m, 0)
}

/** Search across title, author, tags and notes, with optional status and tag filters. */
export function filterBooks(
  books: LibraryBook[],
  f: { query?: string; status?: BookStatus | ''; tag?: string },
): LibraryBook[] {
  const q = norm(f.query ?? '')
  const words = q ? q.split(' ') : []
  return books.filter((b) => {
    if (f.status && b.status !== f.status) return false
    if (f.tag && !b.tags.includes(f.tag)) return false
    if (!words.length) return true
    const hay = norm([b.title, b.author, b.notes, ...b.tags].join(' '))
    return words.every((w) => hay.includes(w))
  })
}

// ------------------------------------------------------- validation ---

const str = (s: unknown, n: number): s is string => typeof s === 'string' && s.length <= n
const int = (n: unknown, low: number, high: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= low && n <= high
const day = (s: unknown): s is string => str(s, 10) && /^\d{4}-\d{2}-\d{2}$/.test(s)
const plain = (a: unknown): a is Record<string, unknown> => typeof a === 'object' && a !== null && !Array.isArray(a)
const statuses = ['toRead', 'reading', 'finished', 'dropped']
const formats = ['txt', 'md', 'pdf', 'epub', 'other']

export function validLibraryBook(b: unknown): b is LibraryBook {
  if (!plain(b)) return false
  const logOk =
    plain(b.log) &&
    Object.keys(b.log).length <= 800 &&
    Object.entries(b.log).every(([k, v]) => day(k) && int(v, 0, 1440))
  const marksOk =
    Array.isArray(b.marks) &&
    b.marks.length <= MAX_BOOKMARKS &&
    b.marks.every((m) => plain(m) && str(m.id, 80) && int(m.page, 0, 1_000_000) && str(m.label, 120) && day(m.at))
  const fileOk =
    b.file === undefined ||
    (plain(b.file) && str(b.file.name, 260) && int(b.file.size, 0, MAX_BOOK_FILE_BYTES) && str(b.file.hash, 8) && /^[0-9a-f]{8}$/.test(b.file.hash as string))
  const coverOk =
    b.cover === undefined || (str(b.cover, 350_000) && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(b.cover))
  return (
    str(b.id, 100) &&
    !!b.id &&
    str(b.title, 300) &&
    str(b.author, 200) &&
    formats.includes(b.format as string) &&
    Array.isArray(b.tags) &&
    b.tags.length <= 30 &&
    b.tags.every((t) => str(t, 40)) &&
    statuses.includes(b.status as string) &&
    int(b.page, 0, 1_000_000) &&
    int(b.pages, 0, 1_000_000) &&
    (b.page as number) <= (b.pages as number) + (b.pages === 0 ? 1_000_000 : 0) &&
    int(b.rating, 0, 5) &&
    coverOk &&
    fileOk &&
    (b.noteId === undefined || (str(b.noteId, 100) && !!b.noteId)) &&
    marksOk &&
    logOk &&
    str(b.notes, 4000) &&
    (b.started === undefined || day(b.started)) &&
    (b.finished === undefined || day(b.finished)) &&
    day(b.added) &&
    day(b.updated)
  )
}

export function validLibrary(list: unknown): list is LibraryBook[] {
  if (!Array.isArray(list) || list.length > MAX_BOOKS) return false
  if (new Set(list.map((b) => (plain(b) ? b.id : undefined))).size !== list.length) return false
  return list.every(validLibraryBook)
}

// Size is checked from the File before anything is read into memory, and a failed
// read (file moved, permission lost) becomes a message rather than a silent reject.
export async function readBounded(
  file: { size: number; arrayBuffer: () => Promise<ArrayBuffer> },
  max: number,
  tooBig: string,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; reason: string }> {
  if (file.size > max) return { ok: false, reason: tooBig }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    // The reported size can lie; the real byte count is checked again.
    if (bytes.length > max) return { ok: false, reason: tooBig }
    return { ok: true, bytes }
  } catch {
    return { ok: false, reason: 'That file could not be read. It may have been moved or access was lost. Choose it again.' }
  }
}
