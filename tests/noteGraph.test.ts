import { test } from 'node:test'
import assert from 'node:assert/strict'
import { noteGraph, MAX_GRAPH_NODES } from '../src/lib/noteGraph.ts'

const note = (id: string, title: string, body = '') => ({ id, title, body })

test('edges come from wiki links that resolve to a note title, once per pair', () => {
  const g = noteGraph([
    note('a', 'Alpha', 'see [[Beta]] and [[Beta]] again'),
    note('b', 'Beta', 'back to [[Alpha]]'),
    note('c', 'Gamma', 'links to [[Missing]] only'),
  ])
  assert.equal(g.edges.length, 1, 'a two-way link is one edge, and an unresolved link is none')
  assert.equal(g.orphans, 1, 'Gamma has no resolved link')
  assert.equal(g.nodes.find((n) => n.id === 'a')!.degree, 1)
})

test('self links and links to an embedded image-style target do not make edges to oneself', () => {
  const g = noteGraph([note('a', 'Alpha', 'I am [[Alpha]] and ![[Alpha]]')])
  assert.equal(g.edges.length, 0)
})

test('two notes with the same title do not split a link between them', () => {
  const g = noteGraph([note('a', 'Dup', ''), note('b', 'Dup', ''), note('c', 'Other', '[[Dup]]')])
  assert.deepEqual(g.edges, [{ from: 'c', to: 'a' }], 'the first note with the title is the target')
})

test('layout is deterministic and every node sits on the view', () => {
  const notes = [note('a', 'A', '[[B]]'), note('b', 'B', ''), note('c', 'C', '[[A]]')]
  const one = noteGraph(notes)
  const two = noteGraph([...notes].reverse())
  assert.deepEqual(one.nodes.map((n) => [n.id, n.x, n.y]), two.nodes.map((n) => [n.id, n.x, n.y]))
  for (const n of one.nodes) {
    assert.ok(n.x >= 0 && n.x <= 360 && n.y >= 0 && n.y <= 360, 'inside the 360px view')
  }
})

test('a large journal is bounded, and the truncation is reported', () => {
  const many = Array.from({ length: MAX_GRAPH_NODES + 25 }, (_, i) => note('n' + i, 'T' + i, '[[T0]]'))
  const g = noteGraph(many)
  assert.equal(g.nodes.length, MAX_GRAPH_NODES)
  assert.equal(g.truncated, true)
})

test('notes without a title are left out rather than drawn as blank nodes', () => {
  const g = noteGraph([note('a', '   ', '[[Beta]]'), note('b', 'Beta', '')])
  assert.equal(g.nodes.length, 1)
  assert.equal(g.edges.length, 0)
})
