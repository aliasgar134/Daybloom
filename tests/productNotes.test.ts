import test from 'node:test'
import assert from 'node:assert/strict'
import { freshLifeData, freshNote, type Flashcard } from '../src/lib/life.ts'
import { beginNote, navigateNote, noteNavigation, noteProblem, rememberDraft, restoreNote } from '../src/lib/productNotes.ts'

const a = freshNote({ id: 'one', title: 'First note' })
const b = freshNote({ id: 'two', title: 'Second note' })

test('draft navigation is reversible, isolates tags and body and drops only the reverted draft', () => {
  const start = beginNote(a, true)
  const edit = rememberDraft(start, { ...a, tags: ['work'] }, a)
  const next = navigateNote(edit, b.id, 'open')
  const both = rememberDraft(next, { ...b, body: 'A draft' }, b)
  const back = navigateNote(both, null, 'back')
  assert.equal(back.active, a.id)
  assert.deepEqual(back.drafts.get(a.id)?.tags, ['work'])
  assert.equal(back.drafts.get(b.id)?.body, 'A draft')
  assert.equal(navigateNote(back, null, 'forward').active, b.id)
  const reverted = rememberDraft(back, a, a)
  assert.equal(reverted.drafts.size, 1)
  assert.equal(start.drafts.size, 0)
  assert.deepEqual(navigateNote(reverted, 'three', 'open').forward, [])
  assert.equal(beginNote(b, false).drafts.has(b.id), true)
})

test('duplicate saved titles remain editable and new collisions get an actionable error', () => {
  const dupe = { ...b, title: a.title }
  assert.equal(noteProblem({ ...dupe, body: 'edit' }, [a, dupe]), '')
  assert.match(noteProblem(dupe, [a, b]), /already/)
  assert.match(noteProblem({ ...b, body: 'a'.repeat(40001) }, [a]), /40,000/)
  assert.match(noteProblem({ ...b, tags: ['t'.repeat(51)] }, [a]), /50/)
  assert.match(noteProblem({ ...b, title: '   ' }, []), /title/)
})

test('outline selections preserve CRLF offsets and ignore links and headings in code fences', () => {
  const body = '# Start\r\n```ts\r\n## Example [[Noise]]\r\n```\r\n## Next\r\n[[Work|day]] [[Work]]\n~~~\n[[Sample]]\n~~~'
  const result = noteNavigation(body)
  assert.deepEqual(result.links, ['Work'])
  assert.deepEqual(result.headings.map(h => [h.text, h.line, h.offset]), [['Start', 0, 0], ['Next', 4, body.indexOf('## Next')]])
})

test('deletion undo restores study cards at their positions and keeps subsequent changes', () => {
  const card: Flashcard = { id: 'c1', noteId: a.id, front: 'Question', back: 'Answer', line: 3,
    interval: 0, ease: 2.5, reps: 0, lapses: 0, due: '2027-01-01' }
  const second = { ...card, id: 'c2', noteId: b.id }
  const later = { ...b, title: 'Updated after removing a note' }
  const life = { ...freshLifeData(), notes: [later], flashcards: [second] }
  const study = [{ card, index: 0 }]
  const restored = restoreNote(life, a, 0, study)
  assert.deepEqual(restored.notes, [a, later])
  assert.deepEqual(restored.flashcards, [card, second])
  assert.equal(restoreNote(restored, a, 0, study), restored)
  const conflict = { ...life, flashcards: [card] }
  assert.equal(restoreNote(conflict, a, 0, study), conflict)
})
