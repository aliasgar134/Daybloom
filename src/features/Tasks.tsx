import { useEffect, useRef, useState, type FormEvent } from 'react'
import {
  CalendarDays,
  Check,
  CheckCheck,
  CircleCheckBig,
  Clock3,
  Ellipsis,
  Flag,
  ListChecks,
  Pencil,
  Play,
  Plus,
  Repeat2,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  Button,
  CardTitle,
  DeleteControl,
  Empty,
  IconButton,
  LinkButton,
  Sheet,
  Segments,
  DropSelect,
} from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { ProductToday } from './ProductReceipt.tsx'
import { TaskDetails } from './ProductPlan.tsx'
import { applyTaskEdits, conflictsWithSeries, planOrder, restoreRemoved, seriesEdits, undoAdded, validTaskDay, wouldCycle } from '../lib/productPlan.ts'
import { toggleDone } from '../lib/taskEngine.ts'
import { clock, duration, formatDate, labelDay, offset } from '../lib/dates.ts'
import {
  createSeries,
  followingTasks,
  repeatDates,
  repeatNames,
  maxOccurrences,
  type RepeatRule,
} from '../lib/repetition.ts'
import {
  categories,
  dailyTasks,
  makeTask,
  putTask,
  taskOrder,
  type Category,
  type Task,
  type TaskDraft,
} from '../lib/model.ts'

export function TaskRow({
  task,
  compact = false,
  last = false,
}: {
  task: Task
  compact?: boolean
  last?: boolean
}) {
  const { data, update, open, toast, today } = useApp()
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) setMenu(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false)
        ref.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', esc)
    }
  }, [menu])
  function edit() {
    setMenu(false)
    open({ kind: 'task', task })
  }
  function patch(changes: Partial<Task>, message = 'Task updated') {
    const edits = [{ before: task, after: { ...task, ...changes } }]
    update(d => applyTaskEdits(d, edits))
    setMenu(false)
    toast(message, () => update(d => applyTaskEdits(d, edits, true)))
  }
  function postpone() {
    const day = offset(task.day < today ? today : task.day, 1)
    if (!validTaskDay(day)) return toast('Choose a date through December 2099.')
    if (conflictsWithSeries(data.tasks, task, day)) return toast('There’s already a task in this series on that day.')
    patch({ day }, 'Moved to ' + labelDay(day, today))
  }
  function remove() {
    update(d => ({ ...d, tasks: d.tasks.filter(t => t !== task) }))
    toast('Task deleted', () => update(d => ({ ...d, tasks: restoreRemoved(d.tasks, data.tasks, [task]) })))
  }
  return (
    <div className={`task-row ${compact ? 'compact' : ''} ${task.done ? 'done' : ''}`}>
      <button
        className="tick"
        type="button"
        role="checkbox"
        aria-checked={task.done}
        aria-label={task.title}
        onClick={() => patch(toggleDone(task), task.done ? 'Task reopened' : 'Task completed')}
      >
        <span>{task.done && <Check size={14} strokeWidth={3.3} />}</span>
      </button>
      <button type="button" className="task-content" aria-label={'Edit ' + task.title} onClick={edit}>
        <span className="sr-only">Edit </span>
        <span className="task-copy">
          <span className="task-name">
            {!compact && task.important && <Flag size={14} fill="currentColor" aria-label="Important" />}
            <span>{task.title}</span>
          </span>
          {!compact && (
            <span className="task-sub">
              {duration(task.duration)}
              {task.series && ' · ' + repeatNames[task.series.rule]}
              {task.notes && ' · ' + task.notes}
            </span>
          )}
        </span>
        <span className={'tag tag-' + task.category.toLowerCase()}>{task.category}</span>
        <span className="task-time">
          {task.time && <Clock3 size={14} />}
          {task.time ? clock(task.time) : 'Anytime'}
        </span>
      </button>
      <div className="row-actions" ref={ref}>
        <IconButton aria-expanded={menu} label={'Options for ' + task.title} onClick={() => setMenu(!menu)}>
          <Ellipsis size={19} />
        </IconButton>
        {menu && (
          <div className={'popover task-popover ' + (last ? 'up' : '')}>
            <button onClick={edit}>
              <Pencil />
              Edit task
            </button>
            {!task.done && (
              <button
                onClick={() => {
                  setMenu(false)
                  open({ kind: 'focus', minutes: Math.min(120, task.duration), taskId: task.id })
                }}
              >
                <Play />
                Start focus
              </button>
            )}
            <button onClick={() => patch({ important: !task.important })}>
              <Flag />
              {task.important ? 'Remove flag' : 'Mark important'}
            </button>
            {!task.done && (
              <button onClick={postpone}>
                <CalendarDays />
                {task.day <= today ? 'Move to tomorrow' : 'Move one day later'}
              </button>
            )}
            <button className="danger-link" onClick={remove}>
              <Trash2 />
              Delete task
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
export function TaskCard() {
  const { data, today, open, navigate } = useApp()
  const tasks = dailyTasks(data, today).filter(t => !t.template).sort(planOrder)
  const done = tasks.filter((t) => t.done).length
  const shown =
    tasks.length > 5 ? [...tasks].sort((a, b) => Number(a.done) - Number(b.done)).slice(0, 5) : tasks
  return (
    <section className="card task-card db-today">
      <CardTitle
        title="Today’s tasks"
        icon={CircleCheckBig}
        tone="orange"
        aside={
          <Button tone="soft" className="add-task" onClick={() => open({ kind: 'task' })}>
            <Plus size={17} /> Add task
          </Button>
        }
      >
        <span className="task-count" aria-label={`${done} of ${tasks.length} completed`}>
          {done}/{tasks.length}
        </span>
      </CardTitle>
      <ProductToday key={today} />
      {tasks.length ? (
        <div className="task-list">
          {shown.map((t, i) => (
            <TaskRow compact key={t.id} task={t} last={i >= 3} />
          ))}
        </div>
      ) : (
        <Empty icon={ListChecks} title="What’s on your mind?" body="Add something small to start your day.">
          <Button tone="soft" onClick={() => open({ kind: 'task' })}>
            <Plus size={16} />
            Add your first task
          </Button>
        </Empty>
      )}
      {tasks.length > 0 && (
        <div className="task-footer">
          <LinkButton onClick={() => navigate('tasks')}>View all tasks</LinkButton>
        </div>
      )}
    </section>
  )
}
type Filter = 'today' | 'upcoming' | 'overdue' | 'done' | 'all'
export function TasksPage() {
  const { data, today, open, navigate } = useApp()
  const [filter, setFilter] = useState<Filter>('today')
  const [category, choose] = useState<Category | 'All'>('All')
  const [query, search] = useState('')
  const arr = dailyTasks(data, today)
  const [flagged, flag] = useState(false)
  const remaining = arr.filter((t) => !t.done)
  const shown = data.tasks
    .filter((t) => {
      if (category !== 'All' && t.category !== category) return false
      if (flagged && !t.important) return false
      if (query && !(t.title + ' ' + t.notes).toLowerCase().includes(query.toLowerCase().trim())) return false
      return (
        filter === 'all' ||
        (filter === 'today' && t.day === today) ||
        (filter === 'upcoming' && t.day > today && !t.done) ||
        (filter === 'done' && t.done) ||
        (filter === 'overdue' && t.day < today && !t.done)
      )
    })
    .sort(taskOrder)
  const groups = [...new Set(shown.map((t) => t.day))]
  if (filter === 'done' || filter === 'overdue') groups.reverse()
  const overdue = data.tasks.filter((t) => !t.done && t.day < today).length
  return (
    <div className="page tasks-page">
      <header className="page-head">
        <div>
          <h1>Tasks</h1>
          <p>
            {remaining.length
              ? `${remaining.length} left today · ${duration(remaining.reduce((n, t) => (t.durationEstimated ? n : n + t.duration), 0))} planned${remaining.some((t) => t.durationEstimated) ? ' (estimated lengths not counted)' : ''}`
              : arr.length
                ? 'All done for today'
                : 'No tasks planned for today'}
          </p>
        </div>
        <div className="actions">
          <IconButton className="outlined" label="Open calendar" onClick={() => navigate('calendar')}>
            <CalendarDays size={19} />
          </IconButton>
          <Button tone="pale" className="plan-button" onClick={() => navigate('bloom')}>
            <Sparkles size={17} />
            <span>Plan with Bloom</span>
          </Button>
          <Button
            onClick={() =>
              open({
                kind: 'task',
                task: {
                  day: filter === 'upcoming' ? offset(today, 1) : today,
                  ...(category !== 'All' ? { category } : {}),
                },
              })
            }
          >
            <Plus size={18} /> Add task
          </Button>
        </div>
      </header>
      <div className="task-filters">
        <Segments
          label="Task list"
          values={[
            ['today', 'Today'],
            ['upcoming', 'Upcoming'],
            ['overdue', 'Overdue' + (overdue ? ' (' + overdue + ')' : '')],
            ['done', 'Done'],
            ['all', 'All'],
          ]}
          value={filter}
          onChange={setFilter}
        />
        <div className="actions">
          <label className="search">
            <Search size={17} />
            <input
              type="text"
              aria-label="Find tasks"
              placeholder="Find a task"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {query && (
              <button aria-label="Clear search" onClick={() => search('')}>
                <X size={16} />
              </button>
            )}
          </label>
          <DropSelect
            label="Filter by category"
            value={category}
            change={choose}
            options={[['All', 'All categories'], ...categories.map((c) => [c, c] as const)]}
          />
          <IconButton
            label="Important tasks only"
            className="outlined"
            aria-pressed={flagged}
            onClick={() => flag(!flagged)}
          >
            <Flag size={17} fill={flagged ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
      </div>
      <div className="stack">
        {groups.map((day) => {
          const dayTasks = shown.filter((t) => t.day === day)
          return (
            <section className="card day-group" key={day}>
              <CardTitle
                icon={day === today ? CircleCheckBig : CalendarDays}
                title={labelDay(day, today)}
                tone="orange"
                aside={
                  <IconButton
                    label={'Add task for ' + labelDay(day, today)}
                    onClick={() => open({ kind: 'task', task: { day } })}
                  >
                    <Plus size={20} />
                  </IconButton>
                }
              >
                <span className="task-count">
                  {dayTasks.filter((t) => t.done).length}/{dayTasks.length}
                </span>
              </CardTitle>
              {dayTasks.map((t, i) => (
                <TaskRow key={t.id} task={t} last={i > 1 && i === dayTasks.length - 1} />
              ))}
            </section>
          )
        })}
        {!groups.length && (
          <section className="card">
            <Empty
              icon={CheckCheck}
              title={
                query || category !== 'All' || flagged
                  ? 'No matching tasks'
                  : filter === 'overdue'
                    ? 'You’re all caught up'
                    : filter === 'done'
                      ? 'No completed tasks yet'
                      : 'No tasks here yet'
              }
            >
              {query || category !== 'All' || flagged ? (
                <Button
                  tone="soft"
                  onClick={() => {
                    search('')
                    choose('All')
                    flag(false)
                  }}
                >
                  Clear filters
                </Button>
              ) : (
                <Button
                  tone="soft"
                  onClick={() =>
                    open({ kind: 'task', task: { day: filter === 'upcoming' ? offset(today, 1) : today } })
                  }
                >
                  <Plus size={16} />
                  Add task
                </Button>
              )}
            </Empty>
          </section>
        )}
      </div>
    </div>
  )
}
export function TaskSheet({ draft }: { draft?: TaskDraft }) {
  const { data, update, today, close, toast } = useApp()
  const existing = data.tasks.find((t) => t.id === draft?.id)
  const [task, setTask] = useState<Task>(() => makeTask(draft || {}, today))
  const [length, setLength] = useState(String(task.duration))
  const [error, setError] = useState('')
  const [rule, setRule] = useState<RepeatRule | ''>(draft?.repeat?.rule || '')
  const [times, setTimes] = useState(String(draft?.repeat?.count || 4))
  const [applyLater, includeLater] = useState(false)
  const later = existing?.series ? followingTasks(data.tasks, existing, today) : []
  const repeat = rule && !existing && !task.planStep ? { rule, count: Number(times) } : null
  const dates = repeat ? repeatDates(task.day, repeat) : []
  const prettyDay = (date: string) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' })
  function removeLater() {
    const discard = new Set(later.map((t) => t.id))
    update((d) => ({ ...d, tasks: d.tasks.filter((t) => !discard.has(t.id)) }))
    close()
    toast('Removed later tasks', () => update(d => ({ ...d, tasks: restoreRemoved(d.tasks, data.tasks, later) })))
  }
  function patch(changes: Partial<Task>) {
    setTask((t) => ({ ...t, ...changes }))
  }
  function save(e: FormEvent) {
    e.preventDefault()
    if (!task.title.trim()) return setError('Give your task a name.')
    if (!validTaskDay(task.day)) return setError('Choose a valid date through December 2099.')
    if (!Number.isInteger(+length) || +length < 1 || +length > 720) return setError('Enter 1 to 720 whole minutes.')
    if (task.subtasks?.some(s => !s.title.trim())) return setError('Give each checklist step a name.')
    if (task.title.trim().length > 160 || task.notes.length > 1500) return setError('Shorten the task name or notes.')
    if (!existing && data.tasks.length >= 50000) return setError('There is no more room for tasks.')
    if (task.dependsOn?.length && wouldCycle(data.tasks, task.id, task.dependsOn))
      return setError('These tasks would depend on each other. Remove one dependency.')
    if (existing && existing.day !== task.day && conflictsWithSeries(data.tasks, task, task.day))
      return setError('This series already has a task on that day.')
    // Setting a length is the user measuring it, so it stops being an estimate.
    const value = {
      ...task,
      duration: Number(length),
      durationEstimated: Number(length) === task.duration ? task.durationEstimated : false,
      title: task.title.trim(),
      notes: task.notes.trim(),
      section: task.section?.trim() || undefined,
      subtasks: task.subtasks?.map(s => ({ ...s, title: s.title.trim() })),
      status: task.done ? 'done' as const : task.status === 'done' ? 'todo' as const : task.status,
    }
    if (repeat) {
      const generated = createSeries(value, repeat)
      if (!generated.length)
        return setError('Choose 2 to ' + maxOccurrences + ' dates through December 2099.')
      if (data.tasks.length + generated.length > 50000)
        return setError('There is no room for this many tasks.')
      update((d) => ({ ...d, tasks: [...d.tasks, ...generated] }))
      close()
      toast('Added ' + generated.length + ' tasks', () =>
        update((d) => ({ ...d, tasks: undoAdded(d.tasks, generated) })),
      )
      return
    }
    if (existing) {
      const edits = seriesEdits(existing, value, applyLater ? later : [])
      update(d => applyTaskEdits(d, edits))
      close()
      toast(edits.length > 1 ? 'Updated ' + edits.length + ' tasks' : 'Task updated',
        () => update(d => applyTaskEdits(d, edits, true)))
      return
    }
    update(d => putTask(d, value))
    close()
    toast('Task added for ' + labelDay(task.day, today).replace(/^Today$|^Tomorrow$/, v => v.toLowerCase()),
      () => update(d => ({ ...d, tasks: undoAdded(d.tasks, [value]) })))
  }
  return (
    <Sheet className="db-task-sheet" title={existing ? 'Edit task' : 'Add task'}>
      <form className="form" onSubmit={save}>
        {task.planStep &&
          data.growth.plans.some(
            (p) => p.id === task.planStep?.goal && p.steps.some((s) => s.id === task.planStep?.step),
          ) && (
            <p className="fine-note">
              Completing this task also checks off the linked step in your yearly plan.
            </p>
          )}
        <label>
          Task name
          <input
            required
            maxLength={160}
            value={task.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="What do you want to do?"
          />
        </label>
        <div className="columns">
          <label>
            Date
            <input
              type="date"
              required
              min="2000-01-01"
              max="2099-12-31"
              value={task.day}
              onChange={(e) => patch({ day: e.target.value })}
            />
          </label>
          <label>
            Time <small className="hint">(optional)</small>
            <input type="time" value={task.time} onChange={(e) => patch({ time: e.target.value })} />
          </label>
        </div>
        <div className="columns">
          <label>
            Category
            <select value={task.category} onChange={(e) => patch({ category: e.target.value as Category })}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Minutes
            <input
              type="number"
              inputMode="numeric"
              min="1"
              max="720"
              required
              value={length}
              onChange={(e) => setLength(e.target.value)}
            />
          </label>
        </div>
        {!existing && !task.planStep && (
          <div className="repeat-settings">
            <div className={repeat ? 'columns' : ''}>
              <label>
                <span className="with-icon">
                  <Repeat2 size={15} aria-hidden="true" />
                  Repeat
                </span>
                <select
                  value={rule}
                  onChange={(e) => {
                    setRule(e.target.value as RepeatRule | '')
                    setError('')
                  }}
                >
                  <option value="">Does not repeat</option>
                  {Object.entries(repeatNames).map(([id, title]) => (
                    <option value={id} key={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              {repeat && (
                <label>
                  Number of dates
                  <input
                    value={times}
                    onChange={(e) => {
                      setTimes(e.target.value)
                      setError('')
                    }}
                    type="number"
                    inputMode="numeric"
                    min={2}
                    max={maxOccurrences}
                    step={1}
                    required
                  />
                </label>
              )}
            </div>
            {dates.length > 0 && (
              <details className="db-repeat">
                <summary>Review all dates</summary>
                <ol>{dates.map(d => <li key={d}>{formatDate(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</li>)}</ol>
              </details>
            )}
            {repeat && (
              <p className="hint" role="status">
                {dates.length
                  ? dates.length +
                    ' tasks from ' +
                    prettyDay(dates[0]) +
                    ' to ' +
                    prettyDay(dates[dates.length - 1]) +
                    '. Each can be completed separately.'
                  : 'Choose 2 to ' + maxOccurrences + ' dates through December 2099.'}
              </p>
            )}
          </div>
        )}
        {existing?.series && (
          <div className="repeat-settings group">
            <strong className="with-icon">
              <Repeat2 size={15} />
              {repeatNames[existing.series.rule]} series
            </strong>
            {later.length ? (
              <>
                <label className="notify-line">
                  <input
                    type="checkbox"
                    checked={applyLater}
                    onChange={(e) => includeLater(e.target.checked)}
                  />
                  Also edit {later.length} later {later.length === 1 ? 'task' : 'tasks'}
                </label>
                <p className="hint">Only changes to the name, time, category, length, importance, section and notes carry forward. Later dates and checklists stay separate.</p>
                <details className="db-repeat">
                  <summary>Review later dates</summary>
                  <ol>{later.slice().sort(taskOrder).map(t => <li key={t.id}>{prettyDay(t.day)}</li>)}</ol>
                </details>
                <DeleteControl
                  label={'Remove ' + later.length + ' later ' + (later.length === 1 ? 'task' : 'tasks')}
                  onDelete={removeLater}
                />
              </>
            ) : (
              <p className="hint">There are no later unfinished tasks in this series.</p>
            )}
          </div>
        )}
        <label>
          Notes <small className="hint">(optional)</small>
          <textarea
            maxLength={1500}
            rows={2}
            placeholder="Add details"
            value={task.notes}
            onChange={(e) => patch({ notes: e.target.value })}
          />
        </label>
        <TaskDetails task={task} patch={patch} />
        <div className="spread check-row">
          <label>
            <input
              type="checkbox"
              checked={task.important}
              onChange={(e) => patch({ important: e.target.checked })}
            />{' '}
            Important
          </label>
          {existing && (
            <label>
              <input
                type="checkbox"
                checked={task.done}
                onChange={(e) => patch({ done: e.target.checked })}
              />{' '}
              Completed
            </label>
          )}
        </div>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="form-footer">
          {existing ? (
            <IconButton
              label="Delete task"
              className="danger-link"
              onClick={() => {
                update((d) => ({ ...d, tasks: d.tasks.filter((t) => t.id !== task.id) }))
                close()
                toast('Task deleted', () => update(d => ({ ...d, tasks: restoreRemoved(d.tasks, data.tasks, [existing]) })))
              }}
            >
              <Trash2 size={19} />
            </IconButton>
          ) : (
            <Button tone="text" onClick={close}>
              Cancel
            </Button>
          )}
          <Button type="submit">
            {existing
              ? 'Save changes'
              : repeat && dates.length
                ? 'Add ' + dates.length + ' tasks'
                : 'Add task'}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
