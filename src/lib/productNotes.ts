import { validNote, type Flashcard, type LifeData, type Note } from './life.ts'
import { noteTitleLinks, outlineOf } from './noteHtml.ts'

export type NoteSession = {
  active: string
  back: string[]
  forward: string[]
  drafts: Map<string, Note>
}

export function beginNote(note: Note, saved: boolean): NoteSession {
  return { active: note.id, back: [], forward: [], drafts: new Map(saved ? [] : [[note.id, note]]) }
}

export function navigateNote(session: NoteSession, id: string | null, direction: 'open' | 'back' | 'forward') {
  const target = direction === 'open' ? id : session[direction].at(-1)
  if (!target || target === session.active) return session
  const back = direction === 'back' ? session.back.slice(0, -1) : [...session.back, session.active].slice(-100)
  const forward = direction === 'back' ? [...session.forward, session.active].slice(-100) :
    direction === 'forward' ? session.forward.slice(0, -1) : []
  return { ...session, active: target, back, forward }
}

export function rememberDraft(session: NoteSession, note: Note, stored?: Note) {
  const drafts = new Map(session.drafts)
  const same = stored && stored.title === note.title && stored.body === note.body && stored.pinned === note.pinned && stored.folder === note.folder
    && stored.tags.length === note.tags.length && stored.tags.every((tag, i) => tag === note.tags[i])
  if (same) drafts.delete(note.id)
  else drafts.set(note.id, note)
  return { ...session, drafts }
}

export function noteProblem(note: Note, notes: Note[]) {
  const existing = notes.find(n => n.id === note.id)
  if (!note.title.trim()) return 'Give this note a title.'
  if (note.body.length > 40000) return 'The body can hold up to 40,000 characters.'
  if (note.title.length > 220) return 'The title can hold up to 220 characters.'
  if (note.tags.length > 40 || note.tags.some(t => t.length > 50)) return 'Use up to 40 tags of 50 characters each.'
  if (!existing && notes.length >= 20000) return 'This journal can hold up to 20,000 notes.'
  if (existing?.title !== note.title && notes.some(n => n.id !== note.id && n.title === note.title))
    return 'A note already has this title. Choose another so links reach the right note.'
  return validNote(note) ? '' : 'Check this note’s title, folder and dates before saving.'
}

// Keep line numbers stable so a heading jump lands in the original text.
// Examples in fenced code are not navigation targets or new backlinks.
export function outsideCode(body: string) {
  let fence = ''
  return body.split(/\r\n?|\n/).map(line => {
    const mark = line.trim().match(/^(`{3,}|~{3,})/)?.[0]
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) fence = ''
      return ''
    }
    if (mark) { fence = mark; return '' }
    return line
  }).join('\n')
}
export function noteNavigation(body: string) {
  const clean = outsideCode(body)
  const lines = body.split(/\r\n?|\n/)
  let position = 0
  const offsets = lines.map(line => {
    const at = position
    position += line.length + (body.startsWith('\r\n', at + line.length) ? 2 : 1)
    return at
  })
  return {
    headings: outlineOf(clean).map(h => ({ ...h, offset: offsets[h.line] })),
    links: noteTitleLinks(clean).filter(Boolean),
  }
}

// Restore a deleted note in its original position without replacing later edits.
export function restoreNote(life: LifeData, note: Note, index: number, study: { card: Flashcard; index: number }[]) {
  if (life.notes.some(n => n.id === note.id) || life.notes.length >= 20000 ||
      life.flashcards.length + study.length > 50000) return life
  const ids = new Set(life.flashcards.map(c => c.id))
  if (study.some(({ card }) => ids.has(card.id))) return life
  const notes = [...life.notes]
  notes.splice(index, 0, note)
  const flashcards = [...life.flashcards]
  for (const entry of study) flashcards.splice(entry.index, 0, entry.card)
  return { ...life, notes, flashcards }
}
