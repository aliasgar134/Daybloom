import { useMemo, useState } from 'react'
import { FileText } from 'lucide-react'
import { Button, Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { applyCanvasImport, planCanvasImport } from '../lib/canvasIo.ts'
import { newId } from '../lib/model.ts'

// Shows what a JSON Canvas file would add before anything is written. The
// import either creates a new board or adds to an existing one; neither
// replaces a card that is already there.
export function CanvasImportSheet({ text, name }: { text: string; name: string }) {
  const { data, update, today, toast, close, sample } = useApp()
  const boards = data.life?.boards ?? []
  const notes = data.life?.notes ?? []
  const [target, setTarget] = useState(boards[0]?.id ?? '')
  const plan = useMemo(
    () =>
      planCanvasImport(text, {
        notes: notes.map((n) => ({ id: n.id, title: n.title || 'Untitled note' })),
        boards,
        target: boards.find((b) => b.id === target),
        name: name.replace(/\.(canvas|json)$/i, ''),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [text, name, notes, boards, target],
  )
  const targetBoard = boards.find((b) => b.id === target)

  function commit(mode: 'new' | 'merge') {
    if (sample) return toast('Sample space is read-only.')
    if (!plan.ok || plan.cards.length === 0) return
    update((d) => {
      if (!d.life) return d
      const boardsNow = d.life.boards ?? []
      const next =
        mode === 'new'
          ? applyCanvasImport(boardsNow, plan, { kind: 'new', id: newId(), today })
          : applyCanvasImport(boardsNow, plan, { kind: 'merge', boardId: target, today })
      return { ...d, life: { ...d.life, boards: next } }
    })
    close()
    toast(`Imported ${plan.cards.length} card${plan.cards.length === 1 ? '' : 's'}`)
  }

  return (
    <Sheet title="Import canvas">
      <div className="form">
        {!plan.ok ? (
          <p className="error" role="alert">
            {plan.error}
          </p>
        ) : (
          <section className="import-preview" aria-label="Canvas import preview">
            <div className="spread">
              <h3>
                <FileText size={16} /> {name}
              </h3>
              <span className="pill tiny">{plan.cards.length} cards</span>
            </div>
            {plan.duplicateOf && (
              <p className="hint small" role="status">
                This file was already imported. Importing again adds a copy with new ids.
              </p>
            )}
            <ul className="import-notes hint small">
              <li>
                {plan.links.length} link{plan.links.length === 1 ? '' : 's'} between cards
              </li>
              {plan.report.noteCards > 0 && <li>{plan.report.noteCards} linked to existing notes (the notes are not copied)</li>}
              {plan.report.linkCards > 0 && <li>{plan.report.linkCards} web links, shown as links and never fetched</li>}
              {plan.report.fileNames > 0 && <li>{plan.report.fileNames} local file names kept as text; files are not opened</li>}
              {plan.report.groups > 0 && <li>{plan.report.groups} groups imported as cards</li>}
              {plan.report.skippedNodes > 0 && <li>{plan.report.skippedNodes} items skipped: unknown type, bad id or unsafe path</li>}
              {plan.report.skippedEdges > 0 && <li>{plan.report.skippedEdges} links skipped: missing card, duplicate or self link</li>}
              {plan.report.overCap > 0 && <li>{plan.report.overCap} cards over the 400-card board limit were not imported</li>}
              {plan.report.truncatedText > 0 && <li>{plan.report.truncatedText} long texts were cut to 5,000 characters</li>}
              {plan.report.droppedLabels > 0 && <li>{plan.report.droppedLabels} link labels were dropped (not supported yet)</li>}
            </ul>
            {boards.length > 0 && (
              <label>
                Add to an existing board instead
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} · {b.cards.length} cards
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>
        )}
        <div className="form-footer">
          <Button tone="text" onClick={close}>
            Cancel
          </Button>
          <Button tone="pale" disabled={!plan.ok || plan.cards.length === 0} onClick={() => commit('merge')}>
            Add to “{targetBoard?.name ?? 'board'}”
          </Button>
          <Button disabled={!plan.ok || plan.cards.length === 0} onClick={() => commit('new')}>
            Import as new board
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
