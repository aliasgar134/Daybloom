// Linked-note graph in jsdom: nodes are real buttons that open their note.
import { boot, check } from './harness.mjs'
import { emptyData } from '../../src/lib/model.ts'
import { freshLifeData } from '../../src/lib/life.ts'

const ok = check([])
const notes = [
  { id: 'n-alpha', title: 'Alpha', body: 'Read [[Beta]] first.', folder: 'Journal', tags: [], pinned: false, cover: 0, created: '2027-01-01', updated: '2027-01-01' },
  { id: 'n-beta', title: 'Beta', body: 'Back to [[Alpha]].', folder: 'Journal', tags: [], pinned: false, cover: 0, created: '2027-01-01', updated: '2027-01-01' },
  { id: 'n-gamma', title: 'Gamma', body: 'Standing alone.', folder: 'Journal', tags: [], pinned: false, cover: 0, created: '2027-01-01', updated: '2027-01-01' },
]
const app = boot({ ...emptyData(), life: { ...freshLifeData(), notes } })
const { doc, $$, waitFor, sleep, click, openTool, tab } = app

await openTool('Knowledge')
await sleep(100)
click(await waitFor(() => $$('[role=tab]').find((b) => b.textContent.trim().startsWith('Graph')), 'graph tab'))
await sleep(100)
const nodes = $$('.graph-node')
ok(nodes.length === 3, 'every note is a node in the graph')
ok(nodes.every((n) => n.getAttribute('role') === 'button' && n.getAttribute('tabindex') === '0'), 'nodes are keyboard-reachable buttons')
ok(!!$$('.graph-node.orphan').find((n) => /Gamma/.test(n.getAttribute('aria-label'))), 'a note with no links is marked as an orphan')
ok(!!$$('.graph-edge').length, 'the two linked notes are joined by an edge')
ok(/1 links?/.test(doc.querySelector('.graph-card').textContent) || /\b1 link\b/.test(doc.querySelector('.graph-card').textContent) || /1 link,/.test(doc.querySelector('.graph-card').textContent), 'the summary counts the links')
ok(!!doc.querySelector('.graph-card .link-list'), 'the text list of links is still there as the accessible alternative')

// Enter on a node opens its note.
const beta = nodes.find((n) => /^Beta/.test(n.getAttribute('aria-label')))
beta.dispatchEvent(new app.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
await sleep(150)
ok(!doc.querySelector('.graph-card'), 'opening a note leaves the graph view')
const titleField = doc.querySelector('input[value="Beta"], input[aria-label="Title"]') || $$('input').find((i) => i.value === 'Beta')
ok(!!titleField, 'the note “Beta” is open for editing')
process.exit(process.exitCode ?? 0)
