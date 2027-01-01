// Markdown for notes, parsed into structured blocks instead of an HTML string
// so React renders it without any innerHTML. Based on Tiqo's lib/logic/note_html,
// note_gaps, note_table and note_refs (Tiqotiqo/Tiqo @ 96a1ae6, GPL-3.0-only):
// `> [!note]` callouts, GFM tables with alignment marks, fences, `==mark==`,
// `{{gap}}` cloze gaps, `[[Note|alias]]` links and `![[Note]]` embeds.

export type LinkKind = 'wiki' | 'external'
export type Inline =
  | { kind: 'text'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'strong' | 'em' | 'strike' | 'mark'; text: string }
  | { kind: 'gap'; text: string }
  | { kind: 'link'; text: string; href: string; link: LinkKind; exists?: boolean }

export type Align = 'none' | 'left' | 'center' | 'right'
/** A checklist line. `taskId` links it to a real Plan task via a trailing ` ^t-<id>`. */
export type TaskItem = { text: string; done: boolean; line: number; taskId?: string }

// A block id at the end of a checklist line, e.g. `- [ ] Buy milk ^t-3f9a1c0b2d4e`.
const TASK_SUFFIX = /\s\^t-([a-z0-9]{6,40})\s*$/
/** Splits a checklist line's text into the visible words and the linked task id. */
export function taskSuffix(text: string): { text: string; taskId?: string } {
  const m = TASK_SUFFIX.exec(text)
  if (!m) return { text: text.trim() }
  return { text: text.slice(0, m.index).trim(), taskId: m[1] }
}
export type Block =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'tasks'; items: TaskItem[] }
  | { type: 'code'; lang: string; text: string }
  | { type: 'quote'; callout: string; text: string }
  | { type: 'table'; head: string[]; aligns: Align[]; rows: string[][] }
  | { type: 'hr' }
  | { type: 'embed'; title: string }

/** Only links a note should be able to open: web, mail and wiki notes. */
export function safeHref(raw: string): string | null {
  const url = raw.trim()
  if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) return url
  return null
}

/** Splits a table row into cells, honouring escaped pipes. */
export function splitCells(line: string) {
  const cells: string[] = []
  let cur = ''
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '\\' && line[i + 1] === '|') {
      cur += '|'
      i++
      continue
    }
    if (ch === '|') {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += ch
  }
  cells.push(cur.trim())
  // A leading and trailing pipe produce empty ends.
  if (cells.length && cells[0] === '') cells.shift()
  if (cells.length && cells[cells.length - 1] === '') cells.pop()
  return cells
}

const alignMark = /^:?-+:?$/
/** Parses a GFM table, Tiqo's NoteTableData.parse. */
export function parseTable(lines: string[]): Extract<Block, { type: 'table' }> | null {
  const rows = lines.filter((l) => l.trim())
  if (rows.length < 2) return null
  const head = splitCells(rows[0])
  const marks = splitCells(rows[1])
  if (head.length !== marks.length || marks.some((m) => !alignMark.test(m))) return null
  const aligns: Align[] = marks.map((m) =>
    m.startsWith(':') ? (m.endsWith(':') ? 'center' : 'left') : m.endsWith(':') ? 'right' : 'none',
  )
  const body = rows.slice(2).map((l) => {
    const cells = splitCells(l)
    return head.map((_, i) => cells[i] ?? '')
  })
  return { type: 'table', head, aligns, rows: body }
}

const calloutHead = /^>\s*\[!(\w+)\][+-]?\s*(.*)$/

/** Parses the inline span of a line into text, marks, gaps, code and links. */
export function parseInline(text: string, noteTitles: string[] = []): Inline[] {
  const out: Inline[] = []
  const push = (kind: Inline['kind'], value: string) => {
    if (!value) return
    const last = out[out.length - 1]
    if (kind === 'text' && last && last.kind === 'text') last.text += value
    else out.push({ kind, text: value } as Inline)
  }
  let i = 0
  while (i < text.length) {
    const rest = text.slice(i)
    if (rest[0] === '`') {
      const close = rest.indexOf('`', 1)
      if (close > 1) {
        push('code', rest.slice(1, close))
        i += close + 1
        continue
      }
    }
    if (rest.startsWith('{{')) {
      const close = rest.indexOf('}}', 2)
      if (close > 2) {
        push('gap', rest.slice(2, close).trim())
        i += close + 2
        continue
      }
    }
    if (rest.startsWith('==') && rest[2] !== '=' && rest[2] !== ' ') {
      const close = rest.indexOf('==', 2)
      if (close > 2 && rest[close - 1] !== ' ') {
        push('mark', rest.slice(2, close))
        i += close + 2
        continue
      }
    }
    if (rest.startsWith('**') || rest.startsWith('__')) {
      const mark = rest.slice(0, 2)
      const close = rest.indexOf(mark, 2)
      if (close > 2) {
        push('strong', rest.slice(2, close))
        i += close + 2
        continue
      }
    }
    if (rest.startsWith('~~')) {
      const close = rest.indexOf('~~', 2)
      if (close > 2) {
        push('strike', rest.slice(2, close))
        i += close + 2
        continue
      }
    }
    if ((rest[0] === '*' || rest[0] === '_') && rest[1] !== ' ' && rest[1] !== rest[0]) {
      const mark = rest[0]
      const close = rest.indexOf(mark, 1)
      if (close > 1 && rest[close - 1] !== ' ') {
        push('em', rest.slice(1, close))
        i += close + 1
        continue
      }
    }
    if (rest.startsWith('[[')) {
      const close = rest.indexOf(']]', 2)
      if (close > 2) {
        const inner = rest.slice(2, close)
        const [target, alias] = inner.split('|')
        const title = target.trim()
        out.push({
          kind: 'link',
          text: alias?.trim() || title,
          href: title,
          link: 'wiki',
          exists: noteTitles.includes(title),
        })
        i += close + 2
        continue
      }
    }
    if (rest[0] === '[') {
      const closeLabel = rest.indexOf('](')
      if (closeLabel > 0) {
        const closeUrl = rest.indexOf(')', closeLabel + 2)
        if (closeUrl > closeLabel) {
          const label = rest.slice(1, closeLabel)
          const href = safeHref(rest.slice(closeLabel + 2, closeUrl))
          if (href) {
            out.push({ kind: 'link', text: label || href, href, link: 'external' })
            i += closeUrl + 1
            continue
          }
        }
      }
    }
    // Plain text up to the next character that could start a span.
    let j = i + 1
    while (j < text.length && !'`*_~[={\\'.includes(text[j])) j++
    push('text', text.slice(i, j))
    i = j
  }
  return out
}

/** Strips inline markup down to its words, for headings and outlines. */
export function plainText(text: string) {
  return parseInline(text)
    .map((s) => s.text)
    .join('')
}

/**
 * Parses a whole note body into blocks. Title existence is resolved later, by
 * the renderer, so parsing stays cacheable on the body alone.
 */
export function parseNote(markdown: string): Block[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()
    if (!trimmed) {
      i++
      continue
    }
    // Fenced code, with an optional language tag.
    const fence = /^\s*```(\w*)\s*$/.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trimStart().startsWith('```')) body.push(lines[i++])
      i++
      out.push({ type: 'code', lang: fence[1].toLowerCase(), text: body.join('\n') })
      continue
    }
    // Callout or plain quote.
    const call = calloutHead.exec(line)
    if (call) {
      const body: string[] = []
      if (call[2].trim()) body.push(call[2].trim())
      while (i + 1 < lines.length && lines[i + 1].startsWith('>')) body.push(lines[++i].replace(/^> ?/, ''))
      out.push({ type: 'quote', callout: call[1].toLowerCase(), text: body.join('\n') })
      i++
      continue
    }
    if (trimmed.startsWith('>')) {
      const body: string[] = [trimmed.replace(/^> ?/, '')]
      while (i + 1 < lines.length && lines[i + 1].startsWith('>')) body.push(lines[++i].replace(/^> ?/, ''))
      out.push({ type: 'quote', callout: '', text: body.join('\n') })
      i++
      continue
    }
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      out.push({ type: 'hr' })
      i++
      continue
    }
    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed)
    if (heading) {
      out.push({ type: 'heading', level: heading[1].length as 1 | 2 | 3 | 4, text: heading[2].trim() })
      i++
      continue
    }
    // An embedded note, Tiqo's `![[Title]]`.
    const embed = /^!\[\[([^\]|]+)(\|[^\]]*)?\]\]$/.exec(trimmed)
    if (embed) {
      out.push({ type: 'embed', title: embed[1].trim() })
      i++
      continue
    }
    // A task list, then a bullet or ordered list.
    if (/^\s*[-*+]\s+\[[ xX]\]\s+/.test(line)) {
      const items: TaskItem[] = []
      while (i < lines.length) {
        const m = /^\s*[-*+]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i])
        if (!m) break
        const parts = taskSuffix(m[2])
        items.push({ text: parts.text, done: m[1].toLowerCase() === 'x', line: i, ...(parts.taskId ? { taskId: parts.taskId } : {}) })
        i++
      }
      out.push({ type: 'tasks', items })
      continue
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length) {
        const m = /^\s*[-*+]\s+(.*)$/.exec(lines[i])
        if (!m || /^\s*[-*+]\s+\[[ xX]\]/.test(lines[i])) break
        items.push(m[1].trim())
        i++
      }
      out.push({ type: 'list', ordered: false, items })
      continue
    }
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length) {
        const m = /^\s*\d+[.)]\s+(.*)$/.exec(lines[i])
        if (!m) break
        items.push(m[1].trim())
        i++
      }
      out.push({ type: 'list', ordered: true, items })
      continue
    }
    // A table, detected by a header row followed by a marker row.
    if (line.includes('|') && i + 1 < lines.length && /^[\s|:-]+$/.test(lines[i + 1]) && lines[i + 1].includes('-')) {
      const rows: string[] = []
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(lines[i++])
      const table = parseTable(rows)
      if (table) out.push(table)
      else out.push({ type: 'paragraph', text: rows.join(' ') })
      continue
    }
    // A paragraph runs until a blank line or a line that starts another block.
    const para: string[] = [trimmed]
    i++
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^\s*(#{1,4}\s|>|```|[-*+]\s|\d+[.)]\s|!\[\[)/.test(lines[i]) &&
      !(/^(-{3,}|\*{3,})$/.test(lines[i].trim()))
    ) {
      para.push(lines[i].trim())
      i++
    }
    out.push({ type: 'paragraph', text: para.join(' ') })
  }
  return out
}

/** Headings in order, with their line number, for the outline panel. */
export function outlineOf(markdown: string) {
  return markdown
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line, index) => {
      const m = /^(#{1,4})\s+(.*)$/.exec(line.trim())
      return m ? { level: m[1].length as 1 | 2 | 3 | 4, text: plainText(m[2].trim()), line: index } : null
    })
    .filter((h): h is { level: 1 | 2 | 3 | 4; text: string; line: number } => h !== null)
}

/** Titles mentioned with `[[...]]` or embedded with `![[...]]`. */
export function noteTitleLinks(body: string) {
  const found = new Set<string>()
  for (const m of body.matchAll(/!?\[\[([^\]|]+)(\|[^\]]*)?\]\]/g)) found.add(m[1].trim())
  return [...found]
}

/** Which notes point at each title, ignoring self-links. */
export function backlinkIndex(notes: { id: string; title: string; body: string }[]) {
  const index = new Map<string, { id: string; title: string }[]>()
  for (const note of notes) {
    for (const target of noteTitleLinks(note.body)) {
      if (target === note.title) continue
      const list = index.get(target) ?? []
      list.push({ id: note.id, title: note.title || 'Untitled note' })
      index.set(target, list)
    }
  }
  return index
}

/** A free title, appending a number when a note already uses it. */
export function uniqueTitle(wanted: string, taken: string[]) {
  const base = wanted.trim() || 'Untitled note'
  if (!taken.includes(base)) return base
  for (let n = 2; n < 500; n++) {
    const next = `${base} ${n}`
    if (!taken.includes(next)) return next
  }
  return base
}

/** Sets the checkbox on one checklist line of a note body, leaving every other line as it was. */
export function setNoteTaskDone(body: string, line: number, done: boolean): string {
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  const m = /^(\s*[-*+]\s+)\[([ xX])\](\s+.*)$/.exec(lines[line] ?? '')
  if (!m) return body
  lines[line] = `${m[1]}[${done ? 'x' : ' '}]${m[3]}`
  return lines.join('\n')
}

/**
 * Links one checklist line to a Plan task by appending its block id. A line
 * that already has an id, or is not a checklist line, is returned unchanged.
 */
export function linkNoteTask(body: string, line: number, taskId: string): string {
  if (!/^[a-z0-9]{6,40}$/.test(taskId)) return body
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  const current = lines[line]
  if (current === undefined || !/^\s*[-*+]\s+\[[ xX]\]\s+/.test(current) || TASK_SUFFIX.test(current)) return body
  lines[line] = `${current.replace(/\s+$/, '')} ^t-${taskId}`
  return lines.join('\n')
}
