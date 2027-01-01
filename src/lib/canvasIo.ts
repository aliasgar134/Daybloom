// Canvas import and export in the open JSON Canvas format (nodes and edges).
//
// Tiqo reads this format in lib/logic/canvas_import.dart (Tiqotiqo/Tiqo @ 96a1ae6,
// GPL-3.0-only); this is a TypeScript port of its rules: a size cap, node and
// edge caps, unique ids, clamped geometry, and only http(s) links. Daybloom adds
// its own limits (cards per board, text length) and never stores HTML.
//
// Nothing here fetches a URL, opens a file path or runs content. A file node
// becomes a card that links to a note only when a note with that title exists.
// Every imported card and link gets a new id, so importing can never overwrite
// an existing card even when the file reuses the same ids.
import { newId } from './model.ts'
import { validHttpUrl, validBoard, type CanvasBoard, type CanvasCard } from './life.ts'
import { stableId } from './icsImport.ts'

export const CANVAS_MAX_BYTES = 8 * 1024 * 1024
export const CANVAS_MAX_NODES = 2000
export const CANVAS_MAX_EDGES = 4000
export const CANVAS_MAX_CARDS = 400
export const CANVAS_MAX_LINKS = 800
const MAX_TITLE = 120
const MAX_BODY = 5000
const PRESET_COLORS = ['1', '2', '3', '4', '5', '6']

export type CanvasNoteRef = { id: string; title: string }
export type CanvasReport = {
  nodes: number
  edges: number
  skippedNodes: number
  skippedEdges: number
  textCards: number
  linkCards: number
  noteCards: number
  groups: number
  fileNames: number
  truncatedText: number
  droppedLabels: number
  overCap: number
}
export type CanvasImportPlan =
  | {
      ok: true
      name: string
      hash: string
      cards: CanvasCard[]
      links: { from: string; to: string }[]
      duplicateOf?: string
      report: CanvasReport
    }
  | { ok: false; error: string }

type JsonRecord = Record<string, unknown>
const isRecord = (v: unknown): v is JsonRecord => typeof v === 'object' && v !== null && !Array.isArray(v)
const clampNum = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback
const idText = (v: unknown, max = 200) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null)

/** The first line of text as a card title, without newlines. */
function firstLine(text: string) {
  const line = text.split('\n').find((l) => l.trim().length > 0) ?? ''
  return line.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE)
}

export function canvasHash(text: string) {
  return 'cv-' + stableId(text)
}

/**
 * Reads a JSON Canvas document. Refuses anything that is not an object with
 * `nodes` and `edges` arrays, or that is too large. Extra keys are ignored.
 */
export function parseCanvasJson(text: string): { ok: true; doc: JsonRecord } | { ok: false; error: string } {
  if (text.length > CANVAS_MAX_BYTES) return { ok: false, error: 'That canvas file is larger than 8 MB.' }
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    return { ok: false, error: 'That file is not valid JSON, so it is not a canvas.' }
  }
  if (!isRecord(doc) || !Array.isArray(doc.nodes)) return { ok: false, error: 'A canvas needs a list of nodes.' }
  if (doc.edges !== undefined && !Array.isArray(doc.edges)) return { ok: false, error: 'Canvas edges must be a list.' }
  return { ok: true, doc }
}

/**
 * Builds the cards and links an import would add, without changing anything.
 * `target` is the board a merge would add to; its cards count toward the cap.
 */
export function planCanvasImport(
  text: string,
  ctx: { notes: CanvasNoteRef[]; boards: CanvasBoard[]; target?: CanvasBoard; name: string; newId?: () => string },
): CanvasImportPlan {
  const parsed = parseCanvasJson(text)
  if (!parsed.ok) return parsed
  const fresh = ctx.newId ?? newId
  const rawNodes = parsed.doc.nodes as unknown[]
  const rawEdges = (Array.isArray(parsed.doc.edges) ? parsed.doc.edges : []) as unknown[]
  const report: CanvasReport = {
    nodes: 0,
    edges: 0,
    skippedNodes: 0,
    skippedEdges: 0,
    textCards: 0,
    linkCards: 0,
    noteCards: 0,
    groups: 0,
    fileNames: 0,
    truncatedText: 0,
    droppedLabels: 0,
    overCap: 0,
  }
  const room = CANVAS_MAX_CARDS - (ctx.target?.cards.length ?? 0)
  const roomLinks = CANVAS_MAX_LINKS - (ctx.target?.links.length ?? 0)
  const mapped = new Map<string, string>() // file node id -> new card id
  const cards: CanvasCard[] = []
  const seen = new Set<string>()
  const noteByTitle = new Map(ctx.notes.map((n) => [n.title.trim().toLowerCase(), n.id]))

  for (const raw of rawNodes.slice(0, CANVAS_MAX_NODES)) {
    if (!isRecord(raw)) {
      report.skippedNodes++
      continue
    }
    const id = idText(raw.id)
    if (!id || seen.has(id)) {
      report.skippedNodes++
      continue
    }
    seen.add(id)
    const base = {
      x: clampNum(raw.x, -20000, 20000, 0),
      y: clampNum(raw.y, -20000, 20000, 0),
      w: clampNum(raw.width, 80, 800, 260),
      h: clampNum(raw.height, 40, 600, 160),
      color: typeof raw.color === 'string' && PRESET_COLORS.includes(raw.color) ? PRESET_COLORS.indexOf(raw.color) : 0,
    }
    let card: Omit<CanvasCard, 'id'> | null = null
    if (raw.type === 'text') {
      const full = typeof raw.text === 'string' ? raw.text : ''
      const body = full.slice(0, MAX_BODY)
      if (full.length > MAX_BODY) report.truncatedText++
      const title = firstLine(body) || 'Text card'
      const rest = body.slice(body.indexOf('\n') + 1).trim()
      card = { ...base, title, body: body.includes('\n') ? rest : '' }
      report.textCards++
    } else if (raw.type === 'group') {
      card = { ...base, title: (idText(raw.label, 300) ? firstLine(String(raw.label)) : '') || 'Group', body: '' }
      report.groups++
    } else if (raw.type === 'link') {
      const url = typeof raw.url === 'string' ? raw.url.trim() : ''
      if (validHttpUrl(url)) {
        card = { ...base, title: new URL(url).hostname.slice(0, MAX_TITLE), url }
        report.linkCards++
      } else {
        // A link that is not http or https is kept as plain text, never as a link.
        card = { ...base, title: 'Link', body: url.slice(0, MAX_BODY) }
        report.textCards++
      }
    } else if (raw.type === 'file') {
      const file = typeof raw.file === 'string' ? raw.file.replace(/\\/g, '/').slice(0, 1000) : ''
      const name = file.split('/').pop() ?? ''
      if (!name || file.startsWith('/') || /^[a-z]:/i.test(file) || file.split('/').some((p) => p === '..')) {
        report.skippedNodes++
        seen.delete(id)
        continue
      }
      const stem = name.replace(/\.md$/i, '')
      const noteId = /\.md$/i.test(name) ? noteByTitle.get(stem.trim().toLowerCase()) : undefined
      if (noteId) {
        card = { ...base, noteId, title: stem.slice(0, MAX_TITLE) }
        report.noteCards++
      } else {
        // Local files are never opened. The name is kept as text so nothing is lost silently.
        card = { ...base, title: stem.slice(0, MAX_TITLE) || 'File', body: `Linked file (not opened): ${name}`.slice(0, MAX_BODY) }
        report.fileNames++
      }
    } else {
      report.skippedNodes++
      seen.delete(id)
      continue
    }
    if (cards.length >= room) {
      report.overCap++
      continue
    }
    const newCardId = fresh()
    mapped.set(id, newCardId)
    cards.push({ id: newCardId, ...card })
    report.nodes++
  }

  const links: { from: string; to: string }[] = []
  const pairs = new Set<string>()
  for (const raw of rawEdges.slice(0, CANVAS_MAX_EDGES)) {
    const a = isRecord(raw) ? idText(raw.fromNode) : null
    const b = isRecord(raw) ? idText(raw.toNode) : null
    const from = a ? mapped.get(a) : undefined
    const to = b ? mapped.get(b) : undefined
    if (!from || !to || from === to || links.length >= roomLinks) {
      report.skippedEdges++
      continue
    }
    const key = from < to ? `${from}|${to}` : `${to}|${from}`
    if (pairs.has(key)) {
      report.skippedEdges++
      continue
    }
    pairs.add(key)
    if (isRecord(raw) && typeof raw.label === 'string' && raw.label.length > 0) report.droppedLabels++
    links.push({ from, to })
    report.edges++
  }
  const hash = canvasHash(text)
  const duplicate = ctx.boards.find((b) => b.importedFrom === hash)
  return {
    ok: true,
    name: ctx.name.trim().slice(0, 120) || 'Imported canvas',
    hash,
    cards,
    links,
    duplicateOf: duplicate?.id,
    report,
  }
}

/**
 * Applies a plan. `new` adds a board; `merge` appends to an existing board and
 * leaves its cards and links exactly as they were. Returns the board list
 * unchanged if the result would not pass validBoard.
 */
export function applyCanvasImport(
  boards: CanvasBoard[],
  plan: Extract<CanvasImportPlan, { ok: true }>,
  mode: { kind: 'new'; id: string; today: string } | { kind: 'merge'; boardId: string; today: string },
): CanvasBoard[] {
  if (mode.kind === 'new') {
    const board: CanvasBoard = {
      id: mode.id,
      name: plan.name,
      cards: plan.cards,
      links: plan.links,
      updated: mode.today,
      importedFrom: plan.hash,
    }
    return validBoard(board) ? [...boards, board] : boards
  }
  return boards.map((b) => {
    if (b.id !== mode.boardId) return b
    const next: CanvasBoard = {
      ...b,
      cards: [...b.cards, ...plan.cards],
      links: [...b.links, ...plan.links],
      updated: mode.today,
    }
    return validBoard(next) ? next : b
  })
}

const safeFileStem = (title: string) => (title.replace(/[\\/:*?"<>|\n\r]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Untitled note').slice(0, 120)

/** Writes a board as JSON Canvas. Note cards become file nodes named after the note. */
export function exportCanvas(board: CanvasBoard, notes: CanvasNoteRef[]): string {
  const titles = new Map(notes.map((n) => [n.id, n.title]))
  const nodes = board.cards.map((c) => {
    const geometry = { x: c.x, y: c.y, width: c.w, height: c.h }
    const color = c.color < PRESET_COLORS.length ? { color: PRESET_COLORS[c.color] } : {}
    if (c.noteId) {
      const title = titles.get(c.noteId) ?? c.title
      return { id: c.id, type: 'file', file: `${safeFileStem(title)}.md`, ...geometry, ...color }
    }
    if (c.url && validHttpUrl(c.url)) return { id: c.id, type: 'link', url: c.url, ...geometry, ...color }
    const text = c.body ? `${c.title}\n${c.body}` : c.title
    return { id: c.id, type: 'text', text, ...geometry, ...color }
  })
  const edges = board.links.map((l, i) => ({ id: `e${i + 1}`, fromNode: l.from, toNode: l.to }))
  return JSON.stringify({ nodes, edges }, null, 2) + '\n'
}
