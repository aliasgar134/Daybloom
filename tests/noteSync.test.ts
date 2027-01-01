import { test } from 'node:test'
import assert from 'node:assert/strict'
import { syncNotesToTasks, syncTaskMarkers } from '../src/lib/noteSync.ts'
import { setNoteTaskDone } from '../src/lib/noteHtml.ts'
import type { Note } from '../src/lib/life.ts'
import type { Task } from '../src/lib/model.ts'

const ID = 'aaaa11bb22cc'
const other = 'bbbb22cc33dd'
const task = (id: string, done: boolean, title = 'x'): Task =>
  ({ id, title, done, day: '2027-01-02', time: '', duration: 30, notes: '', category: 'Personal', important: false } as unknown as Task)
const note = (body: string, id = 'n1'): Note =>
  ({ id, title: 'N', body, folder: 'Inbox', tags: [], pinned: false, cover: 0, created: '2027-01-01', updated: '2027-01-01' } as Note)

test('Plan to note: completing a task ticks its linked line and nothing else', () => {
  const body = ['# Errands', 'Some prose [ ] not a task', '- [ ] Buy milk ^t-' + ID, '- [ ] Other thing', ''].join('\n')
  const notes = syncNotesToTasks([note(body)], [task(ID, false)], [task(ID, true)])
  assert.equal(notes[0].body, body.replace('- [ ] Buy milk', '- [x] Buy milk'))
})

test('Plan to note: reopening a task unticks the line and keeps CRLF endings', () => {
  const body = '- [x] Call ^t-' + ID + '\r\nplain line\r\n'
  const out = syncTaskMarkers(body, ID, false)
  assert.equal(out, '- [ ] Call ^t-' + ID + '\r\nplain line\r\n')
})

test('note to task still works through the note line, and the sync then agrees', () => {
  const body = '- [ ] Pay rent ^t-' + ID
  const ticked = setNoteTaskDone(body, 0, true)
  assert.equal(ticked, '- [x] Pay rent ^t-' + ID)
  // The bridge completes the task in the same write; the sync sees no new change.
  const before = [task(ID, false)]
  const after = [task(ID, true)]
  const notes = syncNotesToTasks([note(ticked)], before, after)
  assert.equal(notes[0].body, ticked, 'already matching, so the note is not rewritten')
})

test('the same change applied twice writes nothing the second time', () => {
  const notes = [note('- [ ] A ^t-' + ID)]
  const once = syncNotesToTasks(notes, [task(ID, false)], [task(ID, true)])
  const twice = syncNotesToTasks(once, [task(ID, false)], [task(ID, true)])
  assert.equal(twice[0].body, '- [x] A ^t-' + ID)
  assert.equal(syncTaskMarkers(once[0].body, ID, true), once[0].body)
})

test('code fences are never changed, even when they look like a linked line', () => {
  const body = ['```', '- [ ] fake ^t-' + ID, '```', '- [ ] real ^t-' + ID].join('\n')
  const out = syncTaskMarkers(body, ID, true)
  assert.equal(out, ['```', '- [ ] fake ^t-' + ID, '```', '- [x] real ^t-' + ID].join('\n'))
})

test('tilde and longer fences close only on a matching marker', () => {
  const body = ['~~~~', '```', '- [ ] in ^t-' + ID, '~~~~', '- [ ] out ^t-' + ID].join('\n')
  assert.equal(syncTaskMarkers(body, ID, true).split('\n')[4], '- [x] out ^t-' + ID)
  assert.equal(syncTaskMarkers(body, ID, true).split('\n')[2], '- [ ] in ^t-' + ID)
})

test('duplicate lines with the same id all follow the task, and a longer id with the same prefix does not', () => {
  const body = ['- [ ] one ^t-' + ID, '- [ ] two ^t-' + ID, '- [ ] near ^t-' + ID + 'ff'].join('\n')
  const out = syncTaskMarkers(body, ID, true).split('\n')
  assert.equal(out[0], '- [x] one ^t-' + ID)
  assert.equal(out[1], '- [x] two ^t-' + ID)
  assert.equal(out[2], '- [ ] near ^t-' + ID + 'ff')
})

test('a task that was removed writes nothing and does not delete user text', () => {
  const body = '- [ ] gone ^t-' + ID + '\nkeep me'
  const notes = syncNotesToTasks([note(body)], [task(ID, false)], [])
  assert.equal(notes[0].body, body)
})

test('a raw edit that the user made is not reverted when the task did not change', () => {
  const body = '- [x] hand ticked ^t-' + ID
  const tasks = [task(ID, false)]
  const notes = syncNotesToTasks([note(body)], tasks, tasks)
  assert.equal(notes[0].body, body)
})

test('unrelated edits in other notes are left alone, and the notes array is reused when nothing changes', () => {
  const a = note('- [ ] keep ^t-' + other, 'a')
  const b = note('- [ ] go ^t-' + ID, 'b')
  const out = syncNotesToTasks([a, b], [task(ID, false)], [task(ID, true)])
  assert.equal(out[0], a, 'untouched note keeps its object')
  assert.equal(out[1].body, '- [x] go ^t-' + ID)
  const same = [task(ID, true)]
  assert.equal(syncNotesToTasks(out, same, same), out)
})
