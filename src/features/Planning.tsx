import { useEffect, useMemo, useState } from 'react'
import {
  AlarmClock,
  CalendarDays,
  CheckSquare,
  Circle,
  Columns3,
  Grid2x2,
  ListChecks,
  Plus,
  Sunrise,
  Sunset,
} from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate } from '../lib/dates.ts'
import { makeTask, type Task } from '../lib/model.ts'
import {
  applyTemplate,
  effectiveStatus,
  hasBlocker,
  progressOf,
  quadrants,
  quickParse,
  quadrantOf,
  smartLists,
  statusLabels,
  taskStatuses,
  templates,
  reorderTask,
  taskRank,
  toggleDone,
  toggleSubtask,
} from '../lib/taskEngine.ts'
import { runs } from '../lib/growth.ts'

type View = 'list' | 'board' | 'matrix' | 'templates'
const views: { id: View; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'board', label: 'Board' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'templates', label: 'Templates' },
]

type Reorder = { up: () => void; down: () => void; first: boolean; last: boolean }

function BoardCard({ task }: { task: Task }) {
  const { data, update, today } = useApp()
  const [dragging, setDragging] = useState(false)
  const { moveTask } = useBoard()
  function start(e: React.DragEvent) {
    e.dataTransfer.setData('text/daybloom-task', task.id)
    e.dataTransfer.effectAllowed = 'move'
    setDragging(true)
  }
  function finish(e: React.DragEvent, status?: (typeof taskStatuses)[number]) {
    e.preventDefault()
    setDragging(false)
    const id = e.dataTransfer.getData('text/daybloom-task') || task.id
    if (status) moveTask(data.tasks.find((t) => t.id === id) || task, status)
  }
  return (
    <li
      className={'board-card' + (dragging ? ' dragging' : '')}
      draggable
      onDragStart={start}
      onDragEnd={() => setDragging(false)}
      onDragOver={(e) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
      }}
      onDrop={(e) => finish(e)}
    >
      <strong>{task.title}</strong>
      <small>
        {task.day === today ? 'Today' : formatDate(task.day, { month: 'short', day: 'numeric' })}
        {task.time ? ` · ${task.time}` : ''}
      </small>
      <div className="row">
        {taskStatuses
          .filter((s) => s !== effectiveStatus(task))
          .map((s) => (
            <Button
              key={s}
              tone="text"
              className="small"
              aria-label={`Move ${task.title} to ${statusLabels[s]}`}
              onClick={() => update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, status: s, done: s === 'done' } : t)) }))}
            >
              {statusLabels[s]}
            </Button>
          ))}
      </div>
    </li>
  )
}

// Board drag state lives in the page so a drop can be handled by a column.
function useBoard() {
  const { update } = useApp()
  const moveTask = (task: Task, status: (typeof taskStatuses)[number]) =>
    update((d) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, status, done: status === 'done' } : t)),
    }))
  return { moveTask }
}

function TaskRow({ task, reorder }: { task: Task; reorder?: Reorder }) {
  const { data, update, today, toast } = useApp()
  const progress = progressOf(task)
  const blocked = hasBlocker(data.tasks, task)
  const [open, setOpen] = useState(false)
  const patch = (next: Task) => update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === next.id ? next : t)) }))
  return (
    <li className={'task-row' + (task.done ? ' done' : '')}>
      <button
        className="check-btn"
        aria-label={task.done ? `Mark ${task.title} not done` : `Complete ${task.title}`}
        onClick={() => patch(toggleDone(task))}
      >
        {task.done ? <CheckSquare size={18} /> : <Circle size={18} />}
      </button>
      <div className="task-main">
        <button className="task-title" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <span>{task.title}</span>
          <span className={'pill tiny cat-' + task.category.toLowerCase()}>{task.category}</span>
          {task.time && <small>{task.time}</small>}
          {task.day !== today && <small>{formatDate(task.day, { month: 'short', day: 'numeric' })}</small>}
          {blocked && <span className="pill tiny warn">blocked</span>}
          {task.pinned && <span className="pill tiny">pinned</span>}
        </button>
        {open && (
          <div className="task-detail">
            {task.notes && <p>{task.notes}</p>}
            {(task.subtasks ?? []).length > 0 && (
              <ul className="subtasks">
                {task.subtasks!.map((s) => (
                  <li key={s.id}>
                    <label>
                      <input type="checkbox" checked={s.done} onChange={() => patch(toggleSubtask(task, s.id))} /> {s.title}
                    </label>
                  </li>
                ))}
              </ul>
            )}
            {progress > 0 && progress < 1 && <small>{Math.round(progress * 100)}% of subtasks done</small>}
            <div className="row">
              {reorder && (
                <>
                  <Button
                    tone="text"
                    className="small"
                    disabled={reorder.first}
                    aria-label={`Move ${task.title} up`}
                    onClick={reorder.up}
                  >
                    ↑ Move up
                  </Button>
                  <Button
                    tone="text"
                    className="small"
                    disabled={reorder.last}
                    aria-label={`Move ${task.title} down`}
                    onClick={reorder.down}
                  >
                    ↓ Move down
                  </Button>
                </>
              )}
              <Button
                tone="text"
                className="small"
                onClick={() => {
                  update((d) => ({ ...d, tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, pinned: !t.pinned } : t)) }))
                  toast(task.pinned ? 'Unpinned' : 'Pinned')
                }}
              >
                {task.pinned ? 'Unpin' : 'Pin'}
              </Button>
              {taskStatuses.slice(0, 3).map((s) => (
                <Button
                  key={s}
                  tone={effectiveStatus(task) === s ? 'pale' : 'text'}
                  className="small"
                  onClick={() => patch({ ...task, status: s, done: false })}
                >
                  {statusLabels[s]}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </li>
  )
}

type Filter = 'today' | 'upcoming' | 'overdue' | 'all' | 'pinned' | 'blocked'
const storedKey = 'daybloom.plan.view'

/** The Plan view and filter survive a reload, like Tiqo's saved views. */
function useSavedView() {
  const [state, setState] = useState<{ view: View; filter: Filter }>(() => {
    try {
      const raw = localStorage.getItem(storedKey)
      if (raw) {
        const parsed = JSON.parse(raw) as { view?: string; filter?: string }
        const view = views.some((v) => v.id === parsed.view) ? (parsed.view as View) : 'list'
        const filter = (['today', 'upcoming', 'overdue', 'all', 'pinned', 'blocked'] as const).includes(
          parsed.filter as Filter,
        )
          ? (parsed.filter as Filter)
          : 'today'
        return { view, filter }
      }
    } catch {
      /* first run */
    }
    return { view: 'list' as View, filter: 'today' as Filter }
  })
  useEffect(() => {
    try {
      localStorage.setItem(storedKey, JSON.stringify(state))
    } catch {
      /* storage full or blocked */
    }
  }, [state])
  return [state, setState] as const
}

export function PlanningPage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample } = useApp()
  const [saved, setSaved] = useSavedView()
  const view = saved.view
  const filter = saved.filter
  const setView = (next: View) => setSaved({ view: next, filter })
  const setFilter = (next: Filter) => setSaved({ view, filter: next })
  const [quick, setQuick] = useState('')
  const lists = useMemo(() => smartLists(data, today), [data, today])
  const open = data.tasks.filter((t) => !t.done)
  const visible =
    filter === 'today'
      ? open.filter((t) => t.day === today)
      : filter === 'upcoming'
        ? open.filter((t) => t.day > today)
        : filter === 'overdue'
          ? lists.overdue
          : filter === 'pinned'
            ? lists.pinned
            : filter === 'blocked'
              ? lists.blocked
              : open

  // Sections keep their first appearance order; inside a section the rank,
  // day and time decide, matching the keyboard reorder.
  function grouped(tasks: Task[]) {
    const map = new Map<string, Task[]>()
    for (const t of tasks.slice().sort((a, b) => Number(b.pinned) - Number(a.pinned) || taskRank(a, b))) {
      const key = t.section || 'No section'
      const list = map.get(key) ?? []
      list.push(t)
      map.set(key, list)
    }
    return [...map.entries()]
  }
  function reorder(id: string, direction: -1 | 1) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => ({ ...d, tasks: reorderTask(d.tasks, id, direction) }))
  }

  function addQuick() {
    const parsed = quickParse(quick, today)
    if (!parsed) return
    if (sample) return toast('Sample space is read-only.')
    const task = makeTask(
      {
        title: parsed.title,
        day: parsed.day,
        time: parsed.time,
        duration: parsed.duration,
        important: parsed.important,
        priority: parsed.priority,
        category: parsed.category,
        tags: parsed.tags,
      },
      parsed.day,
    )
    update((d) => ({ ...d, tasks: [...d.tasks, task] }))
    setQuick('')
    toast('Task added')
  }

  function addTemplate(id: string) {
    if (sample) return toast('Sample space is read-only.')
    const fresh = applyTemplate(id, today)
    if (!fresh.length) return
    update((d) => ({ ...d, tasks: [...d.tasks, ...fresh] }))
    toast(`${fresh.length} tasks added`)
  }

  function moveTask(task: Task, status: (typeof taskStatuses)[number]) {
    update((d) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.id === task.id ? { ...t, status, done: status === 'done' } : t)),
    }))
  }

  return (
    <div className="page planning-page">
      <header className="page-head">
        <div>
          <h1>
            <ListChecks size={28} /> Plan
          </h1>
          <p>Quick entry, sections, dependencies and four ways to look at the same list.</p>
        </div>
      </header>
      {panels}
      <div className="quick-add">
        <Plus size={18} />
        <input
          value={quick}
          onChange={(e) => setQuick(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addQuick()
          }}
          placeholder="Quick add: “Revise physics @6pm ~45m #Study !! *tomorrow”"
          aria-label="Quick add task"
          maxLength={200}
        />
        <Button onClick={addQuick} disabled={!quick.trim()}>
          Add
        </Button>
      </div>
      <p className="hint small">Tokens: @time · ~duration · #category · ! priority · *day</p>
      <div className="segmented" role="tablist" aria-label="Plan views">
        {views.map((v) => (
          <button key={v.id} role="tab" aria-selected={view === v.id} className={view === v.id ? 'on' : ''} onClick={() => setView(v.id)}>
            {v.label}
          </button>
        ))}
      </div>

      {view === 'list' && (
        <>
          <div className="chip-row">
            {(['today', 'upcoming', 'overdue', 'pinned', 'blocked', 'all'] as const).map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? 'All open' : f[0].toUpperCase() + f.slice(1)}
                <small>
                  {f === 'today' ? open.filter((t) => t.day === today).length : f === 'all' ? open.length : lists[f as keyof typeof lists].length}
                </small>
              </button>
            ))}
          </div>
          {!visible.length ? (
            <section className="card empty">
              <h3>Nothing here.</h3>
              <p>Type a task above, or open Templates to add a ready-made routine.</p>
            </section>
          ) : (
            grouped(visible).map(([section, items]) => (
              <section key={section} className="task-section">
                {section !== 'No section' && (
                  <h3 className="section-title">
                    {section} <small>{items.length}</small>
                  </h3>
                )}
                <ul className="task-list">
                  {items.map((t, i) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      reorder={{
                        up: () => reorder(t.id, -1),
                        down: () => reorder(t.id, 1),
                        first: i === 0,
                        last: i === items.length - 1,
                      }}
                    />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}

      {view === 'board' && (
        <div className="board">
          {taskStatuses.map((status) => {
            const column = open.filter((t) => effectiveStatus(t) === status)
            return (
              <section
                key={status}
                className="board-col card"
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  const id = e.dataTransfer.getData('text/daybloom-task')
                  const found = open.find((t) => t.id === id)
                  if (found) moveTask(found, status)
                }}
              >
                <h3>
                  <Columns3 size={15} /> {statusLabels[status]} <small>{column.length}</small>
                </h3>
                <ul>
                  {column.map((t) => (
                    <BoardCard key={t.id} task={t} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}

      {view === 'matrix' && (
        <div className="matrix">
          {quadrants.map((q) => {
            const cells = open.filter((t) => quadrantOf(t, today) === q.id)
            return (
              <section key={q.id} className="card matrix-cell">
                <h3>
                  <Grid2x2 size={15} /> {q.title} <small>{q.hint}</small>
                </h3>
                {cells.length ? (
                  <ul className="task-list compact">
                    {cells.map((t) => (
                      <TaskRow key={t.id} task={t} />
                    ))}
                  </ul>
                ) : (
                  <p className="hint small">Nothing in this quadrant.</p>
                )}
              </section>
            )
          })}
        </div>
      )}

      {view === 'templates' && (
        <div className="stack">
          {templates.map((t) => (
            <section key={t.id} className="card template-card">
              <div className="spread">
                <div>
                  <h3>{t.name}</h3>
                  <p>{t.hint}</p>
                </div>
                <Button onClick={() => addTemplate(t.id)}>
                  <Plus size={16} /> Use
                </Button>
              </div>
              <ul>
                {t.tasks.map((task) => (
                  <li key={task.title}>
                    <CheckSquare size={14} /> {task.title}
                    <small> · {task.category} · {task.duration ?? 15} min</small>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <section className="card habit-glance">
        <h3>
          <AlarmClock size={16} /> Today at a glance
        </h3>
        <div className="glance-row">
          <div>
            <Sunrise size={16} /> <small>Woke at</small>
            <strong>{(data.health[today] as (typeof data.health)[string] & { wake?: string })?.wake ?? '—'}</strong>
          </div>
          <div>
            <Sunset size={16} /> <small>Evening check-in</small>
            <strong>{data.health[today]?.mood ? 'Done' : 'Due'}</strong>
          </div>
          <div>
            <CalendarDays size={16} /> <small>Habits running</small>
            <strong>{data.growth.habits.filter((h) => !h.archived && runs(h, today).current > 0).length}</strong>
          </div>
        </div>
      </section>
      <section className="card stack">
        <h3>Add a task with more detail</h3>
        <p className="hint small">Open the full editor to add subtasks, a section, a reminder and a repeat.</p>
        <Button
          tone="pale"
          onClick={() => {
            const draft = makeTask({ title: '', day: today }, today)
            update((d) => ({ ...d, tasks: [...d.tasks, draft] }))
            toast('Draft task added to today')
          }}
        >
          <Plus size={16} /> Add draft to today
        </Button>
      </section>
    </div>
  )
}
