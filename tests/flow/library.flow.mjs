// Library flow: add by hand, duplicate warning, add from a file, reader pages,
// a different file, bookmark, filter, and removing a registration.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { freshLifeData } from '../../src/lib/life.ts'

const results = []
const ok = check(results)
const seed = { ...emptyData(), life: freshLifeData() }
const app = boot(seed)
const { doc, $$, byText, sleep, waitFor, click, setValue, pickFile, fileInput, stored, label, openTool, w } = app

await openTool('Knowledge') // reached from the tool list
click(await waitFor(() => $$('[role=tab]').find((b) => b.textContent.trim().startsWith('Library')), 'library tab'))
await sleep(150)
ok($$('.library').length === 1, 'the Library tab opens')
ok(!!$$('.empty-state').find((e) => /No books yet/.test(e.textContent)), 'an empty library says so and does not show a fake book')

// 1. Add by hand
click(byText('button', 'Add by hand'))
await sleep(150)
setValue(label('Title'), 'Dune')
setValue(label('Author'), 'Frank Herbert')
setValue(label('Total pages'), '120')
click(byText('button', 'Save'))
await sleep(300)
let lib = stored().life.books
ok(lib.length === 1 && lib[0].title === 'Dune' && lib[0].pages === 120, 'a book added by hand is saved with its page count')
ok(lib[0].file === undefined, 'a book added by hand stores no file')

// 2. Duplicate title and author is warned, and blocked until "add anyway"
click(byText('button', 'Add by hand'))
await sleep(150)
setValue(label('Title'), '  dune ')
setValue(label('Author'), 'FRANK herbert')
await sleep(60)
ok(/already in your library/.test(doc.querySelector('dialog[open]')?.textContent ?? ''), 'a duplicate title and author is warned in the sheet')
click(byText('button', 'Save'))
await sleep(200)
ok(stored().life.books.length === 1, 'the duplicate is not saved without confirmation')
click(doc.querySelector('dialog[open] input[type=checkbox]'))
await sleep(40)
click(byText('button', 'Save'))
await sleep(300)
ok(stored().life.books.length === 2, 'ticking “add anyway” keeps both')
// Close the sheet that remains open, if any
const close = doc.querySelector('dialog[open] button[aria-label="Close"], dialog[open] button.close')
if (close) click(close)
await sleep(100)

// 3. Add from a file: name becomes the title and the fingerprint is kept
const text = Array.from({ length: 240 }, (_, i) => `Paragraph ${i + 1}. ` + 'Some words here to make the page long enough. '.repeat(3)).join('\n\n')
click(byText('button', 'Add a file'))
await sleep(40)
pickFile(fileInput('.txt,.md,.markdown,.pdf,.epub'), 'Foundation.txt', text)
await sleep(300)
const dialog = doc.querySelector('dialog[open]')
ok(dialog && label('Title')?.value === 'Foundation', 'a picked text file opens the sheet with its name as the title')
click(byText('button', 'Save'))
await sleep(300)
lib = stored().life.books
const fnd = lib.find((b) => b.title === 'Foundation')
ok(fnd && fnd.file && fnd.file.name === 'Foundation.txt' && /^[0-9a-f]{8}$/.test(fnd.file.hash), 'the file is registered by fingerprint')
ok(!JSON.stringify(stored().life).includes('Paragraph 17.'), 'the file text is not stored in the journal')

// 4. The same file again is recognised
click(byText('button', 'Add a file'))
await sleep(40)
pickFile(fileInput('.txt,.md,.markdown,.pdf,.epub'), 'Copy of Foundation.txt', text)
await sleep(300)
ok(doc.querySelectorAll('dialog[open]').length === 0 && stored().life.books.length === 3, 'the same file under a new name is not added twice, and no sheet opens for it')

// 5. A file of a type the library does not take is refused
click(byText('button', 'Add a file'))
await sleep(40)
pickFile(fileInput('.txt,.md,.markdown,.pdf,.epub'), 'script.html', '<p>x</p>', 'text/html')
await sleep(200)
ok(stored().life.books.length === 3, 'an HTML file is refused')

// 6. Reader: choose the file, page through, bookmark
const row = $$('.library-open').find((b) => b.getAttribute('aria-label') === 'Open Foundation')
click(row)
await sleep(150)
click(byText('button', 'Choose the file'))
await sleep(40)
pickFile(fileInput('.txt,.md,.markdown'), 'Foundation.txt', text)
await sleep(300)
ok(/Page 1 of \d+/.test(doc.querySelector('.reader-nav')?.textContent ?? ''), 'the reader shows the page count')
ok(!!doc.querySelector('article.book-page p'), 'the page text is rendered as text paragraphs')
click(byText('button', 'Next'))
await sleep(120)
lib = stored().life.books
ok(lib.find((b) => b.title === 'Foundation').page === 2, 'moving to the next page saves progress')
click(byText('button', 'Bookmark this page'))
await sleep(120)
ok(stored().life.books.find((b) => b.title === 'Foundation').marks.length === 1, 'a bookmark is saved for the page')
click(byText('button', 'Bookmarked'))
await sleep(40)
ok(stored().life.books.find((b) => b.title === 'Foundation').marks.length === 1, 'bookmarking the same page again adds nothing')

// 7. A different file (same name, different text) does not take over the progress
const before = JSON.stringify(stored().life.books.find((b) => b.title === 'Foundation').page)
const fileBox = doc.querySelector('dialog[open] input[type=file][accept=".txt,.md,.markdown"]')
pickFile(fileBox, 'Foundation.txt', text + '\n\nAn edited copy.')
await sleep(300)
ok(/not the file registered/.test(doc.querySelector('dialog[open] [role=status]')?.textContent ?? ''), 'a different file is refused with a reason')
ok(JSON.stringify(stored().life.books.find((b) => b.title === 'Foundation').page) === before, 'progress is unchanged by the different file')
const closeBtn = doc.querySelector('dialog[open] button[aria-label="Close"], dialog[open] button.close')
if (closeBtn) click(closeBtn)
await sleep(120)

// 8. Search and status filters
click(byText('button', 'Library') ?? $$('[role=tab]').find((b) => b.textContent.includes('Library')))
await sleep(120)
const search = doc.querySelector('.library-search input')
setValue(search, 'herbert')
await sleep(80)
ok($$('.library-card').length === 2, 'search by author narrows the list to the two Herbert books (Dune, and its duplicate)')
setValue(search, '')
await sleep(60)
click(byText('button', 'Finished'))
await sleep(60)
ok($$('.library-card').length === 0, 'the Finished filter hides books that are not finished')
click(byText('button', 'All'))
await sleep(60)
ok($$('.library-card').length === 3, 'All shows all three books again')

// 9. Remove a registration: the file itself is not touched, and the book is gone
click(byText('button', 'Open Foundation') ?? $$('.library-open').find((b) => b.getAttribute('aria-label') === 'Open Foundation'))
await sleep(120)
click(byText('button', 'Edit details'))
await sleep(120)
click(byText('button', 'Remove from library'))
await sleep(60)
ok(/Your file is not changed/.test(doc.querySelector('dialog[open]')?.textContent ?? ''), 'removal states that the file is not changed')
click(byText('button', 'Confirm remove'))
await sleep(300)
ok(!stored().life.books.some((b) => b.title === 'Foundation'), 'the registration is removed')
ok(stored().life.books.length === 2 && !stored().life.books.some((b) => b.title === 'Foundation'), 'the two other books remain')

process.exit(process.exitCode ?? 0)
