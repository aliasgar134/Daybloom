import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react'
import { Download, Frame, Link2, Minus, Plus, PlusCircle, Trash2, Unlink, Upload } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { localDate } from '../lib/dates.ts'
import { freshBoard, type CanvasBoard, type CanvasCard } from '../lib/life.ts'
import { CANVAS_MAX_BYTES, exportCanvas } from '../lib/canvasIo.ts'
import { exportCanvasFile } from '../lib/device.ts'
import { safeHref } from '../lib/noteHtml.ts'

// A free-form board: notes as cards you can drag, link and zoom around. The
// whole board is stored in the journal (boards[]), so a layout survives a reload.
// Cards never leave the workspace bounds enforced by validBoard.

const MIN_ZOOM = 0.4
const MAX_ZOOM = 2
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

export function CanvasBoardPanel({ noteTitles }: { noteTitles?: { id: string; title: string }[] }) {
  const { data, update, today, toast, sample, open } = useApp()
  const boards = data.life?.boards ?? []
  const [boardId, setBoardId] = useState(boards[0]?.id ?? '')
  const board = boards.find((b) => b.id === boardId) ?? boards[0]
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [selected, setSelected] = useState<string>('')
  const [linkFrom, setLinkFrom] = useState<string>('')
  const stage = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; startX: number; startY: number; originX: number; originY: number } | null>(null)
  const panDrag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  // A JSON Canvas file is read here and handed to the import sheet; nothing is written until the user confirms.
  async function pickFile(file: File) {
    if (file.size > CANVAS_MAX_BYTES) return toast('That canvas file is larger than 8 MB.')
    if (!/\.(canvas|json)$/i.test(file.name) && !/json/i.test(file.type)) return toast('Choose a .canvas file.')
    try {
      const text = await file.text()
      open({ kind: 'canvasImport', text, name: file.name })
    } catch {
      toast('That file could not be read.')
    }
  }
  function exportBoard() {
    if (!board) return
    exportCanvasFile(exportCanvas(board, (data.life?.notes ?? []).map((n) => ({ id: n.id, title: n.title || 'Untitled note' }))), board.name)
    toast('Canvas exported')
  }

  useEffect(() => {
    if (boardId && boards.some((b) => b.id === boardId)) return
    setBoardId(boards[0]?.id ?? '')
  }, [boards, boardId])

  // Opening a board restores the view the user left it at.
  useEffect(() => {
    const saved = boards.find((b) => b.id === boardId)
    if (!saved) return
    setZoom(saved.zoom ?? 1)
    setPan({ x: saved.panX ?? 0, y: saved.panY ?? 0 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId])

  const saveView = (z: number, p: { x: number; y: number }) => {
    if (sample || !board) return
    update((d) => {
      if (!d.life) return d
      return {
        ...d,
        life: {
          ...d.life,
          boards: (d.life.boards ?? []).map((b) =>
            b.id === board.id ? { ...b, zoom: z, panX: p.x, panY: p.y, updated: localDate(new Date()) } : b,
          ),
        },
      }
    })
  }
  const changeZoom = (z: number) => {
    const next = clamp(Math.round(z * 10) / 10, MIN_ZOOM, MAX_ZOOM)
    setZoom(next)
    saveView(next, pan)
  }
  const resetView = () => {
    setPan({ x: 0, y: 0 })
    setZoom(1)
    saveView(1, { x: 0, y: 0 })
  }

  const notes = noteTitles ?? (data.life?.notes ?? []).map((n) => ({ id: n.id, title: n.title || 'Untitled note' }))

  function mutate(fn: (b: CanvasBoard) => CanvasBoard) {
    if (sample) {
      toast('Sample space is read-only.')
      return
    }
    if (!board) return
    update((d) => {
      if (!d.life) return d
      const next = fn(board)
      const stamped = { ...next, updated: localDate(new Date()) }
      return { ...d, life: { ...d.life, boards: d.life.boards.map((b) => (b.id === board.id ? stamped : b)) } }
    })
  }

  function createBoard() {
    if (sample) return toast('Sample space is read-only.')
    const created: CanvasBoard = { ...freshBoard(`Board ${boards.length + 1}`, today), id: newId() }
    update((d) => (d.life ? { ...d, life: { ...d.life, boards: [...(d.life.boards ?? []), created] } } : d))
    setBoardId(created.id)
    setPan({ x: 0, y: 0 })
    setZoom(1)
    toast('Board created')
  }

  function addNote(noteId: string) {
    const note = (data.life?.notes ?? []).find((n) => n.id === noteId)
    if (!note || !board) return
    if (board.cards.some((c) => c.noteId === noteId)) return toast('That note is already on this board.')
    const card: CanvasCard = {
      id: newId(),
      noteId,
      title: note.title || 'Untitled note',
      x: 40 + (board.cards.length % 4) * 230,
      y: 40 + Math.floor(board.cards.length / 4) * 150,
      w: 210,
      h: 120,
      color: note.cover % 6,
    }
    mutate((b) => ({ ...b, cards: [...b.cards, card] }))
  }

  function addBlank() {
    if (!board) return
    const card: CanvasCard = {
      id: newId(),
      title: 'New card',
      x: 60 + (board.cards.length % 5) * 200,
      y: 60 + Math.floor(board.cards.length / 5) * 140,
      w: 190,
      h: 110,
      color: board.cards.length % 6,
    }
    mutate((b) => ({ ...b, cards: [...b.cards, card] }))
  }

  function renameCard(id: string, title: string) {
    mutate((b) => ({ ...b, cards: b.cards.map((c) => (c.id === id ? { ...c, title: title.slice(0, 120) } : c)) }))
  }

  function deleteCard(id: string) {
    mutate((b) => ({
      ...b,
      cards: b.cards.filter((c) => c.id !== id),
      links: b.links.filter((l) => l.from !== id && l.to !== id),
    }))
    if (selected === id) setSelected('')
    if (linkFrom === id) setLinkFrom('')
  }

  function link(a: string, b: string) {
    if (a === b || !board) return
    const exists = board.links.some((l) => (l.from === a && l.to === b) || (l.from === b && l.to === a))
    if (exists) return toast('Those cards are already linked.')
    mutate((board) => ({ ...board, links: [...board.links, { from: a, to: b }] }))
    setLinkFrom('')
  }

  function startCardDrag(e: ReactPointerEvent, card: CanvasCard) {
    e.stopPropagation()
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    drag.current = { id: card.id, startX: e.clientX, startY: e.clientY, originX: card.x, originY: card.y }
    setSelected(card.id)
  }

  function moveCard(e: ReactPointerEvent) {
    if (!drag.current) return
    const d = drag.current
    const dx = (e.clientX - d.startX) / zoom
    const dy = (e.clientY - d.startY) / zoom
    const x = clamp(Math.round(d.originX + dx), -20000, 20000)
    const y = clamp(Math.round(d.originY + dy), -20000, 20000)
    mutate((b) => ({ ...b, cards: b.cards.map((c) => (c.id === d.id ? { ...c, x, y } : c)) }))
  }

  function endDrag() {
    if (drag.current) {
      setSelected(drag.current.id)
      drag.current = null
    }
    if (panDrag.current) {
      panDrag.current = null
      saveView(zoom, pan)
    }
  }

  function startPan(e: ReactPointerEvent) {
    if ((e.target as HTMLElement).closest('.canvas-card')) return
    panDrag.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
  }
  function movePan(e: ReactPointerEvent) {
    if (!panDrag.current) return
    const d = panDrag.current
    setPan({ x: d.panX + (e.clientX - d.x), y: d.panY + (e.clientY - d.y) })
  }

  function wheel(e: ReactWheelEvent) {
    if (!e.ctrlKey && !e.metaKey) return
    e.preventDefault()
    changeZoom(zoom + (e.deltaY < 0 ? 0.1 : -0.1))
  }

  const center = useMemo(() => ({ x: 420, y: 260 }), [])
  const cardById = useMemo(() => new Map((board?.cards ?? []).map((c) => [c.id, c])), [board])

  return (
    <section className="card canvas-panel">
      <div className="spread">
        <div>
          <h2>
            <Frame size={18} /> Canvas board
          </h2>
          <p className="hint small">
            Drag a card to move it. Drag the background to pan. Zoom with the buttons or Ctrl/⌘ + scroll. Cards and
            links are saved with your journal, so the layout is there when you come back.
          </p>
        </div>
        <div className="actions">
          <input
            ref={fileInput}
            type="file"
            accept=".canvas,application/json"
            hidden
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void pickFile(file)
            }}
          />
          <Button tone="text" className="small" onClick={() => fileInput.current?.click()} disabled={sample}>
            <Upload size={15} /> Import canvas
          </Button>
          <select aria-label="Board" value={board?.id ?? ''} onChange={(e) => setBoardId(e.target.value)}>
            {boards.length === 0 && <option value="">No boards yet</option>}
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} · {b.cards.length} cards
              </option>
            ))}
          </select>
          <Button tone="pale" className="small" onClick={createBoard}>
            <PlusCircle size={15} /> New board
          </Button>
        </div>
      </div>

      {!board ? (
        <p className="hint">No boards yet. Create one to arrange your notes as cards.</p>
      ) : (
        <>
          <div className="canvas-toolbar row-actions-inline">
            <label className="drop-select">
              Add note
              <select
                aria-label="Add note to board"
                value=""
                onChange={(e) => {
                  addNote(e.target.value)
                  e.target.value = ''
                }}
              >
                <option value="">Choose a note…</option>
                {notes
                  .filter((n) => !board.cards.some((c) => c.noteId === n.id))
                  .map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title}
                    </option>
                  ))}
              </select>
            </label>
            <Button tone="pale" className="small" onClick={addBlank}>
              <Plus size={15} /> Blank card
            </Button>
            <Button tone="text" className="small" onClick={exportBoard}>
              <Download size={15} /> Export canvas
            </Button>
            <Button tone="text" className="small" onClick={() => changeZoom(zoom - 0.1)}>
              <Minus size={15} /> Zoom out
            </Button>
            <span aria-live="polite">{Math.round(zoom * 100)}%</span>
            <Button tone="text" className="small" onClick={() => changeZoom(zoom + 0.1)}>
              <Plus size={15} /> Zoom in
            </Button>
            <Button
              tone="text"
              className="small"
              onClick={resetView}
            >
              Reset view
            </Button>
          </div>

          <div
            className="canvas-stage"
            ref={stage}
            role="application"
            aria-label={`${board.name}, ${board.cards.length} cards`}
            onPointerDown={startPan}
            onPointerMove={(e) => {
              movePan(e)
              moveCard(e)
            }}
            onPointerUp={endDrag}
            onPointerLeave={endDrag}
            onWheel={wheel}
          >
            <div
              className="canvas-world"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: `${center.x}px ${center.y}px`,
              }}
            >
              <svg className="canvas-links" aria-hidden="true">
                {board.links.map((l, i) => {
                  const a = cardById.get(l.from)
                  const b = cardById.get(l.to)
                  if (!a || !b) return null
                  const x1 = a.x + a.w / 2
                  const y1 = a.y + a.h / 2
                  const x2 = b.x + b.w / 2
                  const y2 = b.y + b.h / 2
                  return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />
                })}
              </svg>
              {board.cards.map((c) => (
                <div
                  key={c.id}
                  className={'canvas-card' + (selected === c.id ? ' selected' : '')}
                  style={{ left: c.x, top: c.y, width: c.w, minHeight: c.h, ['--card-tone' as string]: c.color }}
                  onPointerDown={(e) => startCardDrag(e, c)}
                  role="group"
                  aria-label={`Card ${c.title}`}
                >
                  <input
                    className="canvas-title"
                    value={c.title}
                    aria-label="Card title"
                    onChange={(e) => renameCard(c.id, e.target.value)}
                    onPointerDown={(e) => e.stopPropagation()}
                  />
                  {c.body && <p className="canvas-body">{c.body}</p>}
                  {c.url && safeHref(c.url) && (
                    <a
                      className="canvas-link"
                      href={safeHref(c.url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      onPointerDown={(e) => e.stopPropagation()}
                    >
                      {c.url.replace(/^https?:\/\//, '').slice(0, 80)}
                    </a>
                  )}
                  <div className="canvas-actions">
                    <button
                      type="button"
                      aria-label={linkFrom === c.id ? 'Cancel link' : 'Link to another card'}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (linkFrom && linkFrom !== c.id) link(linkFrom, c.id)
                        else setLinkFrom(c.id)
                      }}
                    >
                      <Link2 size={14} />
                    </button>
                    <button
                      type="button"
                      aria-label="Delete card"
                      onClick={(e) => {
                        e.stopPropagation()
                        deleteCard(c.id)
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {board.links.length > 0 && (
            <ul className="note-list canvas-link-list">
              {board.links.map((l, i) => {
                const a = cardById.get(l.from)
                const b = cardById.get(l.to)
                return (
                  <li key={i}>
                    <span>
                      {a?.title ?? 'Removed'} → {b?.title ?? 'Removed'}
                    </span>
                    <button
                      type="button"
                      className="link small"
                      onClick={() =>
                        mutate((board) => ({ ...board, links: board.links.filter((_, k) => k !== i) }))
                      }
                    >
                      <Unlink size={14} /> Unlink
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </section>
  )
}
