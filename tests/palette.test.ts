import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildPalette, matchScore, parseRecent, rememberRecent } from '../src/lib/palette.ts'

const base = { tasks: [], notes: [], habits: [], recent: [], today: '2027-01-01' }

test('matchScore needs every word and prefers word starts', () => {
  assert.notEqual(matchScore('Buy milk', 'milk buy'), null)
  assert.notEqual(matchScore('Buy milk', 'buy'), null)
  assert.equal(matchScore('Buy milk', 'eggs'), null)
  assert.equal(matchScore('Buy milk', ''), 0)
  assert.ok((matchScore('xmilk', 'milk') ?? 0) > (matchScore('milk', 'milk') ?? 0))
})

test('empty query lists remembered commands first and no dynamic results', () => {
  const items = buildPalette({ ...base, query: '', recent: ['page:habits'] })
  assert.equal(items[0].group, 'Recent')
  assert.equal(items[0].action.type, 'page')
  assert.ok(!items.some((i) => i.group === 'Tasks'))
})

test('a typed query offers quick add first and matches tasks, notes and habits', () => {
  const items = buildPalette({
    ...base,
    query: 'dentist',
    tasks: [{ id: 't1', title: 'Call dentist', day: '2027-01-02', done: false, notes: '' } as never],
    notes: [{ id: 'n1', title: 'Dentist list', folder: 'Personal', tags: [] } as never],
    habits: [{ id: 'h1', name: 'Floss', archived: false } as never],
  })
  assert.equal(items[0].id, 'add:task')
  assert.deepEqual(items.filter((i) => i.group === 'Tasks').map((i) => i.id), ['task:t1'])
  assert.deepEqual(items.filter((i) => i.group === 'Notes').map((i) => i.id), ['note:n1'])
  assert.equal(items.filter((i) => i.group === 'Habits').length, 0)
})

test('archived habits are not offered, and query text is capped', () => {
  const long = 'a'.repeat(500)
  const items = buildPalette({ ...base, query: long, habits: [{ id: 'h', name: 'a', archived: true } as never] })
  assert.ok(items.every((i) => i.group !== 'Habits'))
  assert.ok(items[0].action.type === 'captureTask' && (items[0].action as { text: string }).text.length <= 120)
})

test('recents are bounded, de-duplicated and malformed storage is ignored', () => {
  let list: string[] = []
  for (let i = 0; i < 12; i++) list = rememberRecent(list, 'page:' + i)
  assert.equal(list.length, 8)
  assert.equal(list[0], 'page:11')
  list = rememberRecent(list, 'page:5')
  assert.equal(list.filter((x) => x === 'page:5').length, 1)
  assert.deepEqual(parseRecent(null), [])
  assert.deepEqual(parseRecent('not json'), [])
  assert.deepEqual(parseRecent('{"recent":[1,"ok",""]}'), ['ok'])
})
