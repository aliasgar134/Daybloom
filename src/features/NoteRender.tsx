import { useMemo } from 'react'
import { parseInline, parseNote, type Block, type Inline } from '../lib/noteHtml.ts'

/**
 * Two-way link between a note's checklist and the Plan. `state` is the live
 * task (undefined when the linked task no longer exists); `toggle` flips it;
 * `link` creates a Plan task for an unlinked line.
 */
export type TaskBridge = {
  state: (taskId: string) => boolean | undefined
  toggle: (line: number, done: boolean, taskId?: string) => void
  link?: (line: number) => void
}

// Renders a note body without any innerHTML: every node the parser produces
// becomes an ordinary React element, so a note can never inject markup.
export function NoteBody({
  body,
  titles,
  onOpen,
  tasks,
}: {
  body: string
  titles: string[]
  onOpen: (title: string) => void
  tasks?: TaskBridge
}) {
  const blocks = useMemo(() => parseNote(body), [body])
  if (!blocks.length) return <p className="hint small">This note is empty.</p>
  return (
    <div className="note-render">
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} titles={titles} onOpen={onOpen} tasks={tasks} />
      ))}
    </div>
  )
}

function InlineRun({ text, titles, onOpen }: { text: string; titles: string[]; onOpen: (t: string) => void }) {
  const parts = useMemo(() => parseInline(text, titles), [text, titles])
  return (
    <>
      {parts.map((part, i) => (
        <InlineView key={i} part={part} onOpen={onOpen} />
      ))}
    </>
  )
}

function InlineView({ part, onOpen }: { part: Inline; onOpen: (t: string) => void }) {
  switch (part.kind) {
    case 'text':
      return <>{part.text}</>
    case 'code':
      return <code>{part.text}</code>
    case 'strong':
      return <strong>{part.text}</strong>
    case 'em':
      return <em>{part.text}</em>
    case 'strike':
      return <s>{part.text}</s>
    case 'mark':
      return <mark>{part.text}</mark>
    case 'gap':
      return (
        <mark className="gap" title="Cloze gap">
          {part.text}
        </mark>
      )
    case 'link':
      return part.link === 'wiki' ? (
        <button
          type="button"
          className={'wikilink' + (part.exists ? '' : ' missing')}
          data-note={part.href}
          title={part.exists ? `Open ${part.href}` : `Create ${part.href}`}
          onClick={() => onOpen(part.href)}
        >
          {part.text}
        </button>
      ) : (
        <a href={part.href} target="_blank" rel="noreferrer noopener">
          {part.text}
        </a>
      )
  }
}

function BlockView({
  block,
  titles,
  onOpen,
  tasks,
}: {
  block: Block
  titles: string[]
  onOpen: (t: string) => void
  tasks?: TaskBridge
}) {
  switch (block.type) {
    case 'heading': {
      const size = block.level
      return (
        <p className={'md-heading md-h' + size} role="heading" aria-level={size}>
          <InlineRun text={block.text} titles={titles} onOpen={onOpen} />
        </p>
      )
    }
    case 'paragraph':
      return (
        <p>
          <InlineRun text={block.text} titles={titles} onOpen={onOpen} />
        </p>
      )
    case 'list':
      return block.ordered ? (
        <ol>
          {block.items.map((item, i) => (
            <li key={i}>
              <InlineRun text={item} titles={titles} onOpen={onOpen} />
            </li>
          ))}
        </ol>
      ) : (
        <ul>
          {block.items.map((item, i) => (
            <li key={i}>
              <InlineRun text={item} titles={titles} onOpen={onOpen} />
            </li>
          ))}
        </ul>
      )
    case 'tasks':
      return (
        <ul className="md-tasks">
          {block.items.map((item, i) => {
            // A linked line shows the Plan task's state, which is the source of truth.
            const live = item.taskId && tasks ? tasks.state(item.taskId) : undefined
            const done = live ?? item.done
            const missing = item.taskId !== undefined && live === undefined
            return (
              <li key={i} className={missing ? 'task-missing' : undefined} data-linked={item.taskId ? 'true' : undefined}>
                {tasks && (item.taskId ? !missing : true) ? (
                  <button
                    type="button"
                    className="md-task-check"
                    role="checkbox"
                    aria-checked={done}
                    aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${item.text}`}
                    onClick={() => tasks.toggle(item.line, !done, item.taskId)}
                  >
                    {done ? '☑' : '☐'}
                  </button>
                ) : (
                  <span aria-hidden>{missing ? '–' : done ? '☑' : '☐'}</span>
                )}{' '}
                <InlineRun text={item.text} titles={titles} onOpen={onOpen} />
                {missing && <small className="subtle"> · task removed from Plan</small>}
                {tasks?.link && !item.taskId && (
                  <button type="button" className="link small md-task-add" onClick={() => tasks.link!(item.line)}>
                    Add to Plan
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )
    case 'code':
      return (
        <pre className="md-code">
          <code data-lang={block.lang || undefined}>{block.text}</code>
        </pre>
      )
    case 'quote':
      return (
        <blockquote className={'md-quote' + (block.callout ? ' callout callout-' + block.callout : '')}>
          {block.callout && <span className="callout-kind">{block.callout}</span>}
          {block.text.split('\n').map((line, i) => (
            <p key={i}>
              <InlineRun text={line} titles={titles} onOpen={onOpen} />
            </p>
          ))}
        </blockquote>
      )
    case 'table':
      return (
        <div className="md-table-wrap">
          <table>
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} style={{ textAlign: block.aligns[i] === 'none' ? undefined : block.aligns[i] }}>
                    <InlineRun text={cell} titles={titles} onOpen={onOpen} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j} style={{ textAlign: block.aligns[j] === 'none' ? undefined : block.aligns[j] }}>
                      <InlineRun text={cell} titles={titles} onOpen={onOpen} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'embed':
      return (
        <button type="button" className="note-embed" onClick={() => onOpen(block.title)}>
          {titles.includes(block.title) ? '↘ ' : '+ '}
          {block.title}
        </button>
      )
    case 'hr':
      return <hr />
  }
}
