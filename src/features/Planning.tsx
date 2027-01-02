// Tiqo-inspired local task views. Daybloom keeps the same editor, action menu,
// plan-step links and note synchronisation in Plan, Calendar and Today.
import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDown, ArrowUp, CalendarDays, ChevronDown, Columns3, Flag, Grid2x2,
  ListChecks, Pencil, Pin, Plus, Search, Sprout, X,
} from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate, labelDay } from '../lib/dates.ts'
import { type Task } from '../lib/model.ts'
import {
  blockers, effectiveStatus, quadrants, quadrantOf, smartLists, statusLabels, taskStatuses,
  templates, reorderTask, toggleSubtask, type TaskStatus,
} from '../lib/taskEngine.ts'
import { applyTaskEdits, planGroups, planOrder, withStatus, type TaskEdit } from '../lib/productPlan.ts'
import { TaskRow } from './Tasks.tsx'
import { PlanQuickAdd, ReviewRollover, Routine } from './ProductPlan.tsx'

type View = 'list' | 'board' | 'matrix' | 'templates'
const views: { id: View; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'board', label: 'Board' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'templates', label: 'Templates' },
]

type Reorder = { first: boolean; last: boolean; move: (id: string, target: -1 | 1 | string) => void }
const dragKey = 'text/daybloom-task'

function useTaskChange() {
  const { update, toast } = useApp()
  return (before: Task, after: Task, message: string) => {
    const edits = [{ before, after }]
    update(d => applyTaskEdits(d, edits))
    toast(message, () => update(d => applyTaskEdits(d, edits, true)))
  }
}

function BoardCard({ task }: { task: Task }) {
  const { today, open } = useApp()
  const [dragging, setDragging] = useState(false)
  const change = useTaskChange()
  return (
    <li className={'board-card' + (dragging ? ' dragging' : '')} draggable
      onDragStart={e => {
        e.dataTransfer.setData(dragKey, task.id)
        e.dataTransfer.effectAllowed = 'move'
        setDragging(true)
      }}
      onDragEnd={() => setDragging(false)}>
      <button type="button" aria-label={'Edit ' + task.title} onClick={() => open({ kind: 'task', task })}>
        <strong>{task.title}</strong><Pencil size={15} aria-hidden="true" />
      </button>
      <small>{labelDay(task.day, today)}{task.time && ' · ' + task.time}</small>
      <select value={effectiveStatus(task)} aria-label={'Status of ' + task.title} onChange={e => {
        const status = e.target.value as TaskStatus
        change(task, withStatus(task, status), 'Moved to ' + statusLabels[status])
      }}>
        {taskStatuses.map(s => <option key={s} value={s}>{statusLabels[s]}</option>)}
      </select>
    </li>
  )
}

function PlanRow({ task, reorder }: { task: Task; reorder?: Reorder }) {
  const { data, today, open } = useApp()
  const change = useTaskChange()
  const [expanded, setExpanded] = useState(false)
  const blocked = blockers(data.tasks, task)
  const steps = task.subtasks ?? []
  const count = steps.filter(s => s.done).length
  const state = effectiveStatus(task)
  const [drag, setDrag] = useState(false)
  return (
    <li className={'db-item' + (drag ? ' db-target' : '')}
      draggable={!!reorder}
      onDragStart={e => {
        if (!reorder) return
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData(dragKey, task.id)
      }}
      onDragOver={e => {
        if (!reorder || !e.dataTransfer.types.includes(dragKey)) return
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => {
        e.preventDefault()
        setDrag(false)
        const from = e.dataTransfer.getData(dragKey)
        if (from && from !== task.id) reorder?.move(from, task.id)
      }}
      onKeyDown={e => {
        if (!reorder || !e.altKey || !['ArrowUp', 'ArrowDown'].includes(e.key) || e.target instanceof HTMLSelectElement) return
        e.preventDefault()
        reorder.move(task.id, e.key === 'ArrowUp' ? -1 : 1)
      }}>
      <TaskRow task={task} compact />
      <button className="db-row-detail" type="button" aria-expanded={expanded} aria-label={'Details for ' + task.title}
        aria-keyshortcuts={reorder ? 'Alt+ArrowUp Alt+ArrowDown' : undefined} onClick={() => setExpanded(!expanded)}>
        {task.pinned && <span><Pin size={13} /> Pinned</span>}
        {task.important && <span className="db-priority"><Flag size={13} /> Important</span>}
        {task.day !== today && <span>{labelDay(task.day, today)}</span>}
        <span>{task.durationEstimated ? 'Est. ' : ''}{task.duration} min</span>
        {state !== 'todo' && <span>{statusLabels[state]}</span>}
        {steps.length > 0 && <span>{count}/{steps.length} steps</span>}
        {blocked.length > 0 && <span className="db-priority">Blocked</span>}
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="db-item-body">
          {task.notes && <p>{task.notes}</p>}
          {task.tags?.length ? <p>{task.tags.map(t => '#' + t).join(' ')}</p> : null}
          {blocked.map(b => (
            <button key={b.id} type="button" className="db-disclosure" onClick={() => open({ kind: 'task', task: b })}>
              Waiting for {b.title}
            </button>
          ))}
          {steps.map(s => <label key={s.id} className="db-choice">
            <input type="checkbox" checked={s.done} onChange={() => change(task, toggleSubtask(task, s.id), 'Checklist updated')} />
            {s.title}
          </label>)}
          <div className="db-row-controls">
            <select value={state} aria-label={'Status of ' + task.title}
              onChange={e => change(task, withStatus(task, e.target.value as TaskStatus), 'Status updated')}>
              {taskStatuses.map(s => <option value={s} key={s}>{statusLabels[s]}</option>)}
            </select>
            <Button tone="soft" onClick={() => change(task, { ...task, pinned: !task.pinned }, task.pinned ? 'Unpinned' : 'Pinned')}>
              <Pin size={16} aria-hidden="true" /> {task.pinned ? 'Unpin' : 'Pin'}
            </Button>
            {reorder && <>
              <IconButton disabled={reorder.first} label={`Move ${task.title} up`} onClick={() => reorder.move(task.id, -1)}>
                <ArrowUp size={18} />
              </IconButton>
              <IconButton disabled={reorder.last} label={`Move ${task.title} down`} onClick={() => reorder.move(task.id, 1)}>
                <ArrowDown size={18} />
              </IconButton>
            </>}
          </div>
        </div>
      )}
    </li>
  )
}

const filters = ['today', 'upcoming', 'overdue', 'pinned', 'blocked', 'done', 'all'] as const
type Filter = (typeof filters)[number]
const storedKey = 'daybloom.plan.view'

/** The Plan view and filter survive a reload, like Tiqo's saved views. */
function useSavedView() {
  const [state, setState] = useState<{ view: View; filter: Filter }>(() => {
    try {
      const raw = localStorage.getItem(storedKey)
      if (raw) {
        const parsed = JSON.parse(raw) as { view?: string; filter?: string }
        const view = views.some((v) => v.id === parsed.view) ? (parsed.view as View) : 'list'
        const filter = filters.includes(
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
  const { data, update, today, toast, open, navigate } = useApp()
  const [{ view, filter }, setSaved] = useSavedView()
  const [search, setSearch] = useState('')
  const [flagged, setFlagged] = useState(false)
  const [finding, setFinding] = useState(false)
  const [pageSize, setPageSize] = useState(50)
  const change = useTaskChange()
  const lists = useMemo(() => smartLists(data, today), [data, today])
  const records = useMemo(() => data.tasks.filter(t => !t.template), [data.tasks])
  const todayTasks = records.filter(t => t.day === today)
  const completed = todayTasks.filter(t => t.done).length
  const term = search.trim().toLowerCase()
  const pool = records.filter(t => (!flagged || t.important) &&
    (!term || [t.title, t.notes, t.section, t.category, ...(t.tags ?? [])].some(field => field?.toLowerCase().includes(term))))
  const pending = pool.filter(t => !t.done)
  const blocked = new Set(lists.blocked.map(t => t.id))
  const groups: Record<Filter, Task[]> = {
    today: pool.filter(t => t.day === today),
    upcoming: pending.filter(t => t.day > today),
    overdue: pending.filter(t => t.day < today),
    pinned: pending.filter(t => t.pinned),
    blocked: pending.filter(t => blocked.has(t.id)),
    done: pool.filter(t => t.done),
    all: pool,
  }
  const visible = groups[filter]
  const sections = planGroups(visible)
  const reveal = (day: string) => {
    setSaved({ view: 'list', filter: day > today ? 'upcoming' : day === today ? 'today' : 'overdue' })
    setSearch('')
    setFlagged(false)
    setPageSize(50)
  }
  const more = (total: number) => total > pageSize && (
    <button type="button" className="db-disclosure" onClick={() => setPageSize(n => n + 50)}>Show more ({total - pageSize})</button>
  )
  function reorder(id: string, target: -1 | 1 | string) {
    const ordered = reorderTask(data.tasks, id, target, new Set(visible.map(t => t.id)))
    if (ordered === data.tasks) return
    const edits: TaskEdit[] = []
    ordered.forEach((after, i) => {
      const before = data.tasks[i]
      if (before !== after) edits.push({ before, after })
    })
    update(d => applyTaskEdits(d, edits))
    toast('Order saved', () => update(d => applyTaskEdits(d, edits, true)))
  }
  let shown = 0
  return (
    <div className="page planning-page">
      <header className="db-plan-head">
        <div>
          <h1>Plan</h1>
          <p>{formatDate(today)}{todayTasks.length ? ` · ${completed} of ${todayTasks.length} done` : ''}</p>
        </div>
        <Button onClick={() => open({ kind: 'task' })}><Plus size={18} aria-hidden="true" /> Add task</Button>
      </header>
      {panels}
      <div className="db-plan-grid">
        <div className="db-plan-main">
          <PlanQuickAdd reveal={reveal} />
          <div role="group" className="db-views" aria-label="Plan views">
            {views.map(v => (
              <button type="button" key={v.id} aria-pressed={view === v.id} onClick={() => { setPageSize(50); setSaved({ view: v.id, filter }) }}>
                {v.label}
              </button>
            ))}
          </div>
          {view !== 'templates' && <>
            <div className="db-find-line">
              <strong>{view === 'list' ? 'Task list' : view === 'board' ? 'All statuses' : 'Open tasks'}</strong>
              <IconButton label="Important tasks only" aria-pressed={flagged} onClick={() => setFlagged(!flagged)}>
                <Flag size={17} aria-hidden="true" />
              </IconButton>
              <IconButton label={finding ? 'Close search' : 'Search tasks'} aria-expanded={finding}
                onClick={() => { setFinding(!finding); setSearch('') }}>
                {finding ? <X size={18} /> : <Search size={18} />}
              </IconButton>
            </div>
            {finding && <input type="search" className="db-search" aria-label="Find tasks" placeholder="Find a title, section or tag" value={search}
              onChange={e => { setPageSize(50); setSearch(e.target.value) }} />}
          </>}
          {view === 'list' && <>
            <div className="db-filter" role="group" aria-label="Filter tasks">
              {filters.map(f => {
                const name = f[0].toUpperCase() + f.slice(1)
                return (
                  <button key={f} type="button" aria-label={name} aria-pressed={filter === f}
                    onClick={() => { setPageSize(50); setSaved({ view, filter: f }) }}>
                    {name} <small>{groups[f].length}</small>
                  </button>
                )
              })}
            </div>
            <ReviewRollover key={today} overdue={lists.overdue} reveal={reveal} />
            {!visible.length && (
              <div className="card db-no-tasks">
                <ListChecks size={25} aria-hidden="true" />
                <h3>{term || flagged ? 'No matching tasks' : filter === 'overdue' ? 'All caught up' : filter === 'today' ? 'Your day is open' : 'No tasks in this view'}</h3>
                <p>{term || flagged ? 'Try a different search or clear the important filter.' : 'Add a task above or choose a routine from Templates.'}</p>
              </div>
            )}
            {sections.map(([section, items]) => {
              const slice = items.slice(0, Math.max(0, pageSize - shown))
              shown += slice.length
              return slice.length > 0 && (
                <section key={section} className="task-section">
                  {section && <h3 className="section-title">{section} <small>{items.length}</small></h3>}
                  <ul className="db-rows">
                    {slice.map((task, i) => (
                      <PlanRow key={task.id} task={task} reorder={{
                        first: !i || !!items[i - 1].pinned !== !!task.pinned,
                        last: i === items.length - 1 || !!items[i + 1].pinned !== !!task.pinned,
                        move: reorder,
                      }} />
                    ))}
                  </ul>
                </section>
              )
            })}
            {more(visible.length)}
          </>}
          {view === 'board' && (
            <div className="board db-board">
              {taskStatuses.map(status => {
                const column = pool.filter(t => effectiveStatus(t) === status).sort(planOrder)
                return (
                  <section key={status} className="board-col card" aria-label={statusLabels[status]}
                    onDragOver={e => { if (e.dataTransfer.types.includes(dragKey)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move' } }}
                    onDrop={e => {
                      e.preventDefault()
                      const id = e.dataTransfer.getData(dragKey)
                      const t = pool.find(task => task.id === id)
                      if (t && effectiveStatus(t) !== status) change(t, withStatus(t, status), 'Moved to ' + statusLabels[status])
                    }}>
                    <h3><Columns3 size={16} aria-hidden="true" /> {statusLabels[status]} <small>{column.length}</small></h3>
                    <ul>{column.slice(0, pageSize).map(t => <BoardCard key={t.id} task={t} />)}</ul>
                    {!column.length && <p className="db-fine">No tasks here yet.</p>}
                    {more(column.length)}
                  </section>
                )
              })}
            </div>
          )}
          {view === 'matrix' && (
            <div className="matrix db-board">
              {quadrants.map(q => {
                const cells = pending.filter(t => quadrantOf(t, today) === q.id).sort(planOrder)
                return (
                  <section key={q.id} className="card matrix-cell">
                    <h3><Grid2x2 size={16} aria-hidden="true" /> {q.title}</h3>
                    <p className="db-fine">{q.hint}</p>
                    {cells.length ? <ul className="db-rows">
                      {cells.slice(0, pageSize).map(t => <PlanRow key={t.id} task={t} />)}
                    </ul> : <p className="db-fine">No tasks in this quadrant.</p>}
                    {more(cells.length)}
                  </section>
                )
              })}
            </div>
          )}
          {view === 'templates' && (
            <div className="db-board">{templates.map(t => <Routine key={t.id} template={t} reveal={reveal} />)}</div>
          )}
        </div>
        <aside className="db-plan-side" aria-label="Planning shortcuts">
          <Button tone="soft" onClick={() => navigate('calendar')}><CalendarDays size={17} aria-hidden="true" /> Calendar</Button>
          <Button tone="soft" onClick={() => navigate('habits')}><Sprout size={17} aria-hidden="true" /> Habits</Button>
          <p className="db-fine">Open a task’s details to pin it or change its order. With a keyboard, use Alt and the up or down arrow within a section.</p>
        </aside>
      </div>
    </div>
  )
}
