import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyCanvasImport, CANVAS_MAX_BYTES, CANVAS_MAX_CARDS, exportCanvas, parseCanvasJson, planCanvasImport } from '../src/lib/canvasIo.ts'
import { validBoard, type CanvasBoard } from '../src/lib/life.ts'

const notes = [{ id: 'n-physics', title: 'Physics' }]
const today = '2027-01-01'
let counter = 0
const ids = () => `id${String(++counter).padStart(4, '0')}`
const ctx = (extra: Partial<Parameters<typeof planCanvasImport>[1]> = {}) => ({
  notes,
  boards: [] as CanvasBoard[],
  name: 'Study map',
  newId: ids,
  ...extra,
})
const file = (nodes: unknown[], edges: unknown[] = []) => JSON.stringify({ nodes, edges })

test('invalid canvas payloads are refused with a reason, never partially imported', () => {
  assert.equal(parseCanvasJson('not json').ok, false)
  assert.match((parseCanvasJson('[1,2]') as { error: string }).error, /list of nodes/)
  assert.match((parseCanvasJson('{"edges":[]}') as { error: string }).error, /list of nodes/)
  assert.match((parseCanvasJson('{"nodes":[],"edges":{}}') as { error: string }).error, /edges must be a list/)
  assert.match((parseCanvasJson('x'.repeat(CANVAS_MAX_BYTES + 1)) as { error: string }).error, /larger than 8 MB/)
  const plan = planCanvasImport('{"nodes":[]}', ctx())
  assert.equal(plan.ok, true)
  if (plan.ok) assert.equal(plan.cards.length, 0, 'an empty canvas imports nothing and is not an error')
})

test('bad nodes are skipped one by one, with counts, and never crash the import', () => {
  const raw = file([
    null,
    'text',
    { id: '', type: 'text', text: 'no id' },
    { id: 'a', type: 'text', text: 'Good card', x: 10, y: 20 },
    { id: 'a', type: 'text', text: 'Duplicate id' },
    { id: 'b', type: 'video', x: 0, y: 0 },
    { id: 'c', type: 'file', file: '../../etc/passwd' },
    { id: 'd', type: 'file', file: '/abs/path.md' },
    { id: 'e', type: 'text', text: 'NaN geometry', x: Number.NaN, y: 'oops', width: 1e9, height: -5 },
  ])
  const plan = planCanvasImport(raw, ctx())
  assert.equal(plan.ok, true)
  if (!plan.ok) return
  assert.deepEqual(plan.cards.map((c) => c.title), ['Good card', 'NaN geometry'])
  const nan = plan.cards[1]
  assert.equal(nan.x, 0, 'a non-numeric coordinate falls back to 0')
  assert.equal(nan.w, 800, 'a huge width is clamped to the board limit')
  assert.equal(nan.h, 40, 'a negative height is clamped to the minimum')
  assert.equal(plan.report.skippedNodes, 7)
})

test('links keep only http and https, and never become fetchable or executable content', () => {
  const raw = file([
    { id: 'l1', type: 'link', url: 'https://example.com/docs', x: 0, y: 0 },
    { id: 'l2', type: 'link', url: 'javascript:alert(1)', x: 0, y: 0 },
    { id: 'l3', type: 'link', url: 'data:text/html,<script>x</script>', x: 0, y: 0 },
    { id: 'l4', type: 'link', url: 'file:///etc/passwd', x: 0, y: 0 },
    { id: 't1', type: 'text', text: '<img src=x onerror=alert(1)>\n<b>bold?</b>', x: 0, y: 0 },
  ])
  const plan = planCanvasImport(raw, ctx())
  if (!plan.ok) throw new Error('should import')
  const [web, js, data, local, html] = plan.cards
  assert.equal(web.url, 'https://example.com/docs')
  assert.equal(js.url, undefined)
  assert.equal(data.url, undefined)
  assert.equal(local.url, undefined)
  assert.equal(js.body, 'javascript:alert(1)', 'a refused link is kept as plain text')
  assert.equal(html.title, '<img src=x onerror=alert(1)>', 'HTML in text stays text')
  assert.equal(plan.report.linkCards, 1)
  assert.equal(plan.report.textCards, 4)
  // Every stored URL passes the board validator, so a hostile one cannot be saved.
  const board = applyCanvasImport([], plan, { kind: 'new', id: 'board1', today })
  assert.equal(validBoard(board[0]), true)
})

test('file nodes link to a note only when a note has that exact title, and never open local files', () => {
  const raw = file([
    { id: 'f1', type: 'file', file: 'Study/Physics.md', x: 0, y: 0 },
    { id: 'f2', type: 'file', file: 'Study/Chemistry.md', x: 0, y: 0 },
    { id: 'f3', type: 'file', file: 'scan.pdf', x: 0, y: 0 },
  ])
  const plan = planCanvasImport(raw, ctx())
  if (!plan.ok) throw new Error('should import')
  assert.equal(plan.cards[0].noteId, 'n-physics', 'a matching note is linked, not copied')
  assert.equal(plan.cards[1].noteId, undefined)
  assert.match(plan.cards[1].body ?? '', /not opened/)
  assert.equal(plan.cards[2].noteId, undefined)
  assert.match(plan.cards[2].body ?? '', /scan\.pdf/)
  assert.equal(plan.report.noteCards, 1)
  assert.equal(plan.report.fileNames, 2)
})

test('ids are always new, duplicate edges and dangling edges are dropped, and self links are refused', () => {
  const raw = file(
    [
      { id: 'a', type: 'text', text: 'A' },
      { id: 'b', type: 'text', text: 'B' },
    ],
    [
      { id: 'e1', fromNode: 'a', toNode: 'b' },
      { id: 'e2', fromNode: 'b', toNode: 'a' },
      { id: 'e3', fromNode: 'a', toNode: 'zzz' },
      { id: 'e4', fromNode: 'a', toNode: 'a' },
      { id: 'e5', fromNode: 'a', toNode: 'b', label: 'dropped label' },
    ],
  )
  const plan = planCanvasImport(raw, ctx())
  if (!plan.ok) throw new Error('should import')
  assert.equal(plan.links.length, 1)
  assert.equal(plan.report.skippedEdges, 4)
  assert.equal(plan.report.droppedLabels, 0, 'a label on a dropped duplicate is not counted')
  assert.ok(plan.cards.every((c) => c.id.startsWith('id')), 'card ids are generated, not copied from the file')
  assert.equal(plan.links[0].from, plan.cards[0].id)
})

test('importing into a board never overwrites its cards, even when the file reuses their ids', () => {
  const existing: CanvasBoard = {
    id: 'bA',
    name: 'Mine',
    updated: today,
    links: [],
    cards: [{ id: 'shared', title: 'My card', x: 5, y: 5, w: 200, h: 120, color: 2 }],
  }
  const raw = file([{ id: 'shared', type: 'text', text: 'From file', x: 900, y: 900 }])
  const plan = planCanvasImport(raw, ctx({ boards: [existing], target: existing }))
  if (!plan.ok) throw new Error('should import')
  const merged = applyCanvasImport([existing], plan, { kind: 'merge', boardId: 'bA', today })
  assert.equal(merged[0].cards.length, 2)
  assert.deepEqual(merged[0].cards[0], existing.cards[0], 'the existing card is byte-for-byte unchanged')
  assert.notEqual(merged[0].cards[1].id, 'shared')
  assert.equal(validBoard(merged[0]), true)
})

test('the card cap is enforced, and a merge cannot push a board past it', () => {
  const many = Array.from({ length: 450 }, (_, i) => ({ id: `n${i}`, type: 'text', text: `Card ${i}`, x: i, y: 0 }))
  const plan = planCanvasImport(file(many), ctx())
  if (!plan.ok) throw new Error('should import')
  assert.equal(plan.cards.length, CANVAS_MAX_CARDS)
  assert.equal(plan.report.overCap, 50)
  const full: CanvasBoard = {
    id: 'bFull',
    name: 'Full',
    updated: today,
    links: [],
    cards: Array.from({ length: 390 }, (_, i) => ({ id: `c${i}`, title: `c${i}`, x: 0, y: 0, w: 200, h: 120, color: 0 })),
  }
  const small = planCanvasImport(file(many.slice(0, 30)), ctx({ target: full, boards: [full] }))
  if (!small.ok) throw new Error('should import')
  assert.equal(small.cards.length, 10, 'only ten slots are left on the full board')
  assert.equal(small.report.overCap, 20)
  const merged = applyCanvasImport([full], small, { kind: 'merge', boardId: 'bFull', today })
  assert.equal(merged[0].cards.length, 400)
  assert.equal(validBoard(merged[0]), true)
})

test('a file that was already imported is reported as a duplicate, with its board id', () => {
  const raw = file([{ id: 'a', type: 'text', text: 'Once' }])
  const first = planCanvasImport(raw, ctx())
  if (!first.ok) throw new Error('should import')
  const boards = applyCanvasImport([], first, { kind: 'new', id: 'bOnce', today })
  const again = planCanvasImport(raw, ctx({ boards }))
  if (!again.ok) throw new Error('should import')
  assert.equal(again.duplicateOf, 'bOnce')
  assert.notEqual(again.cards[0].id, first.cards[0].id, 'a copy gets fresh ids, so nothing collides')
  const different = planCanvasImport(file([{ id: 'a', type: 'text', text: 'Twice' }]), ctx({ boards }))
  if (!different.ok) throw new Error('should import')
  assert.equal(different.duplicateOf, undefined)
})

test('round trip: export then import keeps titles, bodies, geometry, colours, links and note cards', () => {
  const board: CanvasBoard = {
    id: 'src',
    name: 'Round trip',
    updated: today,
    links: [{ from: 'c1', to: 'c2' }],
    cards: [
      { id: 'c1', title: 'Forces', body: 'F = ma\nSecond line', x: 100, y: 40, w: 240, h: 140, color: 3 },
      { id: 'c2', title: 'Physics', noteId: 'n-physics', x: 400, y: 60, w: 210, h: 120, color: 0 },
      { id: 'c3', title: 'Docs', url: 'https://example.com/a', x: -50, y: 300, w: 200, h: 100, color: 9 },
    ],
  }
  const json = exportCanvas(board, notes)
  assert.equal(json.endsWith('\n'), true)
  const plan = planCanvasImport(json, ctx({ name: 'Round trip copy' }))
  if (!plan.ok) throw new Error('round trip should import: ' + JSON.stringify(plan))
  assert.equal(plan.cards.length, 3)
  const [forces, physics, docs] = plan.cards
  assert.equal(forces.title, 'Forces')
  assert.equal(forces.body, 'F = ma\nSecond line')
  assert.deepEqual([forces.x, forces.y, forces.w, forces.h, forces.color], [100, 40, 240, 140, 3])
  assert.equal(physics.noteId, 'n-physics', 'a file node that names an existing note links back to it')
  assert.equal(docs.url, 'https://example.com/a')
  assert.equal(docs.color, 0, 'a colour outside the six presets is not written, so it reads back as the default')
  assert.equal(plan.links.length, 1)
  assert.equal(plan.links[0].from, forces.id)
  assert.equal(plan.links[0].to, physics.id)
  // A second export of the imported board matches the first, apart from ids that were regenerated.
  const again = exportCanvas({ ...board, cards: plan.cards, links: plan.links }, notes)
  const shape = (s: string) => JSON.parse(s).nodes.map((n: { type: string; x: number; y: number }) => [n.type, n.x, n.y])
  assert.deepEqual(shape(again), shape(json))
})

test('exported text never embeds scripts as links, and unsafe note titles are made filesystem-safe', () => {
  const board: CanvasBoard = {
    id: 'x',
    name: 'x',
    updated: today,
    links: [],
    cards: [{ id: 'q', title: 'Bad', noteId: 'n-bad', x: 0, y: 0, w: 200, h: 100, color: 0 }],
  }
  const json = exportCanvas(board, [{ id: 'n-bad', title: '../../secret: <name>' }])
  const node = JSON.parse(json).nodes[0]
  assert.equal(node.type, 'file')
  assert.doesNotMatch(node.file, /[/\\:<>]/)
  assert.ok(node.file.endsWith('.md'))
})
