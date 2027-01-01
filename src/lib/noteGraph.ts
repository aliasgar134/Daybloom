// Linked-note graph: nodes are notes, edges are [[wiki links]] that resolve to a
// note title. Pure and bounded, so a large journal cannot freeze the view.
import { noteTitleLinks } from './noteHtml.ts'

export const MAX_GRAPH_NODES = 200

export type GraphNode = { id: string; title: string; degree: number; x: number; y: number }
export type GraphEdge = { from: string; to: string }
export type NoteGraph = { nodes: GraphNode[]; edges: GraphEdge[]; orphans: number; truncated: boolean }

export function noteGraph(notes: { id: string; title: string; body: string }[], size = 360): NoteGraph {
  const named = notes.filter((n) => n.title.trim())
  const truncated = named.length > MAX_GRAPH_NODES
  const pool = truncated ? named.slice(0, MAX_GRAPH_NODES) : named
  // First note with a title wins, so two notes with the same title cannot split a link.
  const byTitle = new Map<string, string>()
  for (const n of pool) if (!byTitle.has(n.title)) byTitle.set(n.title, n.id)

  const seen = new Set<string>()
  const edges: GraphEdge[] = []
  const degree = new Map<string, number>()
  for (const n of pool) {
    for (const target of noteTitleLinks(n.body)) {
      const to = byTitle.get(target)
      if (!to || to === n.id) continue
      const key = n.id < to ? n.id + '|' + to : to + '|' + n.id
      if (seen.has(key)) continue
      seen.add(key)
      edges.push({ from: n.id, to })
      degree.set(n.id, (degree.get(n.id) ?? 0) + 1)
      degree.set(to, (degree.get(to) ?? 0) + 1)
    }
  }

  // Order notes so linked ones sit next to each other on the ring: start from the
  // best-connected note and walk its neighbours breadth-first, then the rest by title.
  const adjacent = new Map<string, string[]>()
  for (const e of edges) {
    adjacent.set(e.from, [...(adjacent.get(e.from) ?? []), e.to])
    adjacent.set(e.to, [...(adjacent.get(e.to) ?? []), e.from])
  }
  const titleOf = new Map(pool.map((n) => [n.id, n.title]))
  const order: string[] = []
  const placed = new Set<string>()
  const starts = [...pool]
    .map((n) => n.id)
    .sort((a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || (titleOf.get(a)! < titleOf.get(b)! ? -1 : 1))
  for (const start of starts) {
    if (placed.has(start)) continue
    const queue = [start]
    placed.add(start)
    while (queue.length) {
      const id = queue.shift()!
      order.push(id)
      for (const next of (adjacent.get(id) ?? []).sort()) {
        if (!placed.has(next)) {
          placed.add(next)
          queue.push(next)
        }
      }
    }
  }

  const r = size / 2 - 28
  const cx = size / 2
  const nodes: GraphNode[] = order.map((id, i) => {
    const angle = (2 * Math.PI * i) / Math.max(1, order.length) - Math.PI / 2
    return {
      id,
      title: titleOf.get(id)!,
      degree: degree.get(id) ?? 0,
      x: round(cx + r * Math.cos(angle)),
      y: round(cx + r * Math.sin(angle)),
    }
  })
  const orphans = nodes.filter((n) => n.degree === 0).length
  return { nodes, edges, orphans, truncated }
}

const round = (n: number) => Math.round(n * 10) / 10
