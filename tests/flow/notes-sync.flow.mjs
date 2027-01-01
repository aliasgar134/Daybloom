// Plan to note sync: ticking a task in the Plan ticks the linked line in the
// raw note text, and only that line. A note's own edits and code fences stay.
import { boot, check } from './harness.mjs'
import { emptyData, makeTask } from '../../src/lib/model.ts'
import { freshLifeData } from '../../src/lib/life.ts'
import { localDate } from '../../src/lib/dates.ts'

const ok = check([])
const TASK = 'aaaa11bb22cc'
const body = [
  '# Errands',
  'My own line, kept as typed.',
  `- [ ] Buy milk ^t-${TASK}`,
  '```',
  `- [ ] Buy milk ^t-${TASK}`,
  '```',
  '- [ ] Unlinked item',
].join('\n')
const today = localDate()
const task = { ...makeTask({ id: TASK, title: 'Buy milk', category: 'Personal', duration: 15, notes: '' }, today), day: today, done: false }
const life = { ...freshLifeData(), notes: [{ id: 'n1', title: 'Errands', body, folder: 'Inbox', tags: [], pinned: false, cover: 0, created: '2027-01-01', updated: '2027-01-01' }] }
const app = boot({ ...emptyData(), tasks: [task], life })
const { doc, $$, sleep, waitFor, click, stored } = app

// Plan side: tick the task on the Today page, which lists today's tasks.
const tick = await waitFor(() => $$('button.tick').find((b) => b.getAttribute('aria-label') === 'Buy milk'), 'task tick')
click(tick)
await sleep(300)
let raw = stored().life.notes[0].body
const lines = raw.split('\n')
ok(lines[2] === `- [x] Buy milk ^t-${TASK}`, 'ticking the task in the Plan ticks its linked line in the raw note')
ok(lines[4] === `- [ ] Buy milk ^t-${TASK}`, 'the same text inside a code fence is not changed')
ok(lines[1] === 'My own line, kept as typed.' && lines[6] === '- [ ] Unlinked item', 'unrelated lines are unchanged')
ok(stored().tasks.find((t) => t.id === TASK).done === true, 'the task itself is done')

// Un-tick from the Plan: the line goes back to unticked.
click($$('button.tick').find((b) => b.getAttribute('aria-label') === 'Buy milk'))
await sleep(300)
raw = stored().life.notes[0].body
ok(raw.split('\n')[2] === `- [ ] Buy milk ^t-${TASK}`, 'unticking in the Plan unticks the line again')
ok(raw.split('\n')[4] === `- [ ] Buy milk ^t-${TASK}`, 'the fenced copy still did not change')

process.exit(process.exitCode ?? 0)
