import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addBookmark, addReading, bookFormatOf, checkBookFile, decodeText, filterBooks, findDuplicate, fingerprintBytes,
  matchBookFile, MAX_BOOK_FILE_BYTES, MAX_TEXT_PAGES, paginateText, progressOf, removeBookmark, setPage, totalMinutes,
  validLibrary, validLibraryBook, type LibraryBook,
  readBounded,
} from '../src/lib/library.ts'
import { validLifeData, freshLifeData } from '../src/lib/life.ts'

const enc = (s: string) => new TextEncoder().encode(s)
const TODAY = '2027-01-01'
const book = (over: Partial<LibraryBook> = {}): LibraryBook => ({
  id: 'b1', title: 'Dune', author: 'Frank Herbert', format: 'txt', tags: ['scifi'], status: 'toRead', page: 0, pages: 0,
  rating: 0, marks: [], log: {}, notes: '', added: TODAY, updated: TODAY, ...over,
})

// ---------------------------------------------------------- import ---

test('import: a text file is checked for type, emptiness and size, and fingerprinted', () => {
  const ok = checkBookFile('Dune.txt', enc('Chapter one.'))
  assert.ok(ok.ok)
  assert.equal(ok.format, 'txt')
  assert.equal(ok.size, 12)
  assert.match(ok.hash, /^[0-9a-f]{8}$/)
  assert.equal(checkBookFile('notes.exe', enc('x')).ok, false)
  assert.equal(checkBookFile('empty.txt', new Uint8Array(0)).ok, false)
  const big = new Uint8Array(MAX_BOOK_FILE_BYTES + 1)
  const tooBig = checkBookFile('big.txt', big)
  assert.equal(tooBig.ok, false)
  assert.match(tooBig.ok ? '' : tooBig.reason, /2 MB/)
})

test('import: PDF and EPUB are accepted as registrations, with no reader claimed', () => {
  assert.equal(bookFormatOf('paper.PDF'), 'pdf')
  assert.equal(bookFormatOf('novel.epub'), 'epub')
  assert.equal(bookFormatOf('page.html'), null, 'HTML is refused')
  assert.equal(bookFormatOf('run.md.exe'), null, 'a double extension is refused')
  assert.equal(checkBookFile('novel.epub', enc('PK..')).ok, true)
})

test('import: a file is identified by content, not by its name', () => {
  assert.equal(fingerprintBytes(enc('same words')), fingerprintBytes(enc('same words')))
  assert.notEqual(fingerprintBytes(enc('same words')), fingerprintBytes(enc('other words')))
  assert.equal(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x48, 0x69])), 'Hi', 'BOM is removed')
})

// ------------------------------------------------------- duplicates ---

test('duplicate: the same file is found by fingerprint even under a new title', () => {
  const file = checkBookFile('a.txt', enc('body'))
  assert.ok(file.ok)
  const existing = book({ file: { name: 'a.txt', size: file.size, hash: file.hash } })
  const dup = findDuplicate([existing], { title: 'Something else', author: '', file: { hash: file.hash, size: file.size } })
  assert.equal(dup?.reason, 'file')
})

test('duplicate: the same title and author is found even without a file, ignoring case and spacing', () => {
  const dup = findDuplicate([book()], { title: '  dune ', author: 'FRANK   herbert' })
  assert.equal(dup?.reason, 'title')
  assert.equal(findDuplicate([book()], { title: 'Dune Messiah', author: 'Frank Herbert' }), null)
})

test('duplicate: the same title by a different author is a different book', () => {
  assert.equal(findDuplicate([book()], { title: 'Dune', author: 'Someone Else' }), null)
})

// ---------------------------------------------------------- progress ---

test('progress: the page stays inside the book, and reaching the last page finishes it', () => {
  const b = book({ pages: 10 })
  assert.equal(setPage(b, -4, TODAY).page, 0)
  assert.equal(setPage(b, 99, TODAY).page, 10)
  const mid = setPage(b, 4, TODAY)
  assert.equal(mid.status, 'reading')
  assert.equal(mid.started, TODAY)
  assert.equal(progressOf(mid), 0.4)
  const done = setPage(b, 10, '2027-02-01')
  assert.equal(done.status, 'finished')
  assert.equal(done.finished, '2027-02-01')
  assert.equal(progressOf(done), 1)
})

test('progress: an unknown page count gives no fraction rather than a wrong one', () => {
  const b = setPage(book({ pages: 0 }), 37, TODAY)
  assert.equal(b.page, 37)
  assert.equal(b.status, 'reading')
  assert.equal(progressOf(b), 0)
})

test('progress: reading minutes are summed per day, capped per session, and never negative', () => {
  let b = addReading(book(), '2027-01-01', 45)
  b = addReading(b, '2027-01-01', 500)
  b = addReading(b, '2027-01-02', -20)
  assert.equal(b.log['2027-01-01'], 45 + 240)
  assert.equal(b.log['2027-01-02'] ?? 0, 0)
  assert.equal(totalMinutes(b), 285)
})

test('bookmarks: one per page, bounded in label length, and removable', () => {
  let b = addBookmark(book(), { id: 'm1', page: 5, label: 'x'.repeat(300), at: TODAY })
  assert.equal(b.marks[0].label.length, 120)
  assert.equal(addBookmark(b, { id: 'm2', page: 5, label: 'again', at: TODAY }).marks.length, 1)
  assert.equal(removeBookmark(b, 'm1').marks.length, 0)
})

// ------------------------------------------------------ missing file ---

test('missing file: a registered book with no file picked is "missing", not a match', () => {
  const b = book({ file: { name: 'a.txt', size: 12, hash: 'deadbeef' } })
  assert.equal(matchBookFile(b, null), 'missing')
  assert.equal(matchBookFile(b, { size: 12, hash: 'deadbeef' }), 'match')
})

test('missing file: a different file with the same name does not take over the progress', () => {
  const b = book({ file: { name: 'a.txt', size: 12, hash: 'deadbeef' } })
  assert.equal(matchBookFile(b, { size: 13, hash: 'deadbeef' }), 'different')
  assert.equal(matchBookFile(b, { size: 12, hash: 'cafebabe' }), 'different')
})

test('missing file: a book registered by hand with no file needs no file to be tracked', () => {
  assert.equal(matchBookFile(book(), null), 'none')
})

// --------------------------------------------------------- text pages ---

test('text: pages break at blank lines where possible and never split a word in half', () => {
  const para = 'word '.repeat(200).trim()
  const text = [para, para, para].join('\n\n')
  const pages = paginateText(text, 600)
  assert.ok(pages.length >= 3)
  assert.ok(pages.every((p) => p.length <= 600))
  assert.ok(pages.join(' ').split(/\s+/).every((w) => w === 'word' || w === ''), 'no word was cut')
})

test('text: a very long file is bounded to MAX_TEXT_PAGES pages', () => {
  const text = 'a'.repeat(1800 * (MAX_TEXT_PAGES + 50))
  assert.equal(paginateText(text).length, MAX_TEXT_PAGES)
})

test('text: an empty file gives one empty page', () => {
  assert.deepEqual(paginateText('   \n  '), [''])
})

// ------------------------------------------------------------ recovery ---

test('recovery: an older journal with no library still loads, and an empty library is allowed', () => {
  const d = freshLifeData() as unknown as Record<string, unknown>
  delete d.books
  assert.equal(validLifeData(d), true, 'no books field')
  assert.equal(validLifeData({ ...freshLifeData(), books: [] }), true)
})

test('recovery: a damaged book is refused by the validator and never half-loaded', () => {
  const good = book()
  assert.equal(validLibraryBook(good), true)
  assert.equal(validLibraryBook({ ...good, status: 'lost' }), false)
  assert.equal(validLibraryBook({ ...good, page: -1 }), false)
  assert.equal(validLibraryBook({ ...good, cover: 'javascript:alert(1)' }), false)
  assert.equal(validLibraryBook({ ...good, file: { name: 'a', size: 1, hash: 'ZZ' } }), false)
  assert.equal(validLibrary([good, good]), false, 'duplicate ids are refused')
  assert.equal(validLifeData({ ...freshLifeData(), books: [{ ...good, status: 'lost' }] }), false)
})

// ------------------------------------------------- backup and privacy ---

test('backup: a library survives a JSON round trip, and holds only the fingerprint, never the file', () => {
  const file = checkBookFile('a.txt', enc('the whole text of the book'))
  assert.ok(file.ok)
  const b = setPage(book({ file: { name: 'a.txt', size: file.size, hash: file.hash }, pages: 3 }), 2, TODAY)
  const life = { ...freshLifeData(), books: [b] }
  const copy = JSON.parse(JSON.stringify(life))
  assert.equal(validLifeData(copy), true)
  assert.deepEqual(copy.books[0].file, { name: 'a.txt', size: file.size, hash: file.hash })
  assert.ok(!JSON.stringify(copy).includes('the whole text of the book'), 'no file text is stored')
})

test('filters: search spans title, author, tags and notes; status and tag narrow the list', () => {
  const list = [
    book({ id: 'a', title: 'Dune', author: 'Herbert', tags: ['scifi'] }),
    book({ id: 'b', title: 'Emma', author: 'Austen', tags: ['classic'], status: 'finished', notes: 'slow start' }),
  ]
  assert.deepEqual(filterBooks(list, { query: 'herbert' }).map((b) => b.id), ['a'])
  assert.deepEqual(filterBooks(list, { query: 'slow' }).map((b) => b.id), ['b'])
  assert.deepEqual(filterBooks(list, { status: 'finished' }).map((b) => b.id), ['b'])
  assert.deepEqual(filterBooks(list, { tag: 'scifi' }).map((b) => b.id), ['a'])
  assert.equal(filterBooks(list, { query: 'dune austen' }).length, 0, 'every word must match')
})

// ------------------------------------------------------------- reading ---

function fakeFile(bytes: Uint8Array, claimed = bytes.length) {
  let reads = 0
  return {
    size: claimed,
    get reads() {
      return reads
    },
    arrayBuffer: async () => {
      reads++
      return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
    },
  }
}

test('reading: an oversize file is refused from its size before any bytes are read', async () => {
  const f = fakeFile(new Uint8Array(4), MAX_BOOK_FILE_BYTES + 1)
  const r = await readBounded(f, MAX_BOOK_FILE_BYTES, 'Choose a file under 2 MB.')
  assert.equal(r.ok, false)
  assert.equal(f.reads, 0, 'a huge file is never loaded into memory')
})

test('reading: a file that lies about its size is still caught after reading', async () => {
  const f = fakeFile(new Uint8Array(20), 5)
  const r = await readBounded(f, 10, 'too big')
  assert.deepEqual(r, { ok: false, reason: 'too big' })
})

test('reading: a failed read gives a message, not an unhandled rejection', async () => {
  const broken = {
    size: 10,
    arrayBuffer: async () => {
      throw new Error('NotReadableError')
    },
  }
  const r = await readBounded(broken, MAX_BOOK_FILE_BYTES, 'too big')
  assert.equal(r.ok, false)
  assert.match(r.ok ? '' : r.reason, /could not be read/)
})

test('reading: a normal file comes back as bytes', async () => {
  const r = await readBounded(fakeFile(new TextEncoder().encode('hello')), MAX_BOOK_FILE_BYTES, 'too big')
  assert.equal(r.ok, true)
  assert.equal(r.ok && new TextDecoder().decode(r.bytes), 'hello')
})
