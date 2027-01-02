import { useMemo, useState } from 'react'
import { CalendarPlus, ChevronDown, CornerDownRight, Plus, Repeat2, Trash2 } from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate, labelDay, offset } from '../lib/dates.ts'
import { makeTask, newId, type Task } from '../lib/model.ts'
import { createSeries, repeatDates, repeatNames, type RepeatRule } from '../lib/repetition.ts'
import { applyTemplate, quickParse, templates } from '../lib/taskEngine.ts'
import { applyTaskEdits, carryForward, conflictsWithSeries, undoAdded, validTaskDay } from '../lib/productPlan.ts'
import './productPlan.css'

export function PlanQuickAdd({ reveal }: { reveal: (day: string) => void }) {
  const { update, data, today, toast, sample, open } = useApp()
  const [text, setText] = useState('')
  const parsed = quickParse(text, today)
  const tooLong = data.tasks.length >= 50000
  function add() {
    if (!parsed || tooLong) return
    if (sample) return toast('Sample space is read-only.')
    const task = makeTask(parsed, parsed.day)
    update(d => ({ ...d, tasks: [...d.tasks, task] }))
    reveal(task.day)
    setText('')
    toast('Added for ' + labelDay(task.day, today), () => update(d => ({ ...d, tasks: undoAdded(d.tasks, [task]) })))
  }
  return (
    <div className="db-quick">
      <div className="db-quick-line">
        <input value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); add() } }}
          aria-label="Quick add task" aria-describedby="db-quick-help"
          aria-invalid={!!text.trim() && !parsed} placeholder="Add a task…" maxLength={320} />
        <Button onClick={add} disabled={!parsed || tooLong}><Plus size={17} aria-hidden="true" /> Add</Button>
      </div>
      <div id="db-quick-help" aria-live="polite">
        {tooLong ? <p role="alert">There’s no more room for tasks in this journal.</p> : parsed ? (
          <div className="db-quick-review">
            <span>{parsed.title} · {labelDay(parsed.day, today)}{parsed.time && ' at ' + parsed.time} · {parsed.duration} min
              {' · '}{parsed.category}{parsed.important && ' · Important'}{parsed.tags.map(t => ' #' + t)}</span>
            <button type="button" onClick={() => open({ kind: 'task', task: parsed })}>Edit details</button>
          </div>
        ) : text.trim() ? (
          <p className="db-problem">Check the name (1–160 characters), date, time, tags and duration (1–720 min). Use one of each scheduling token.</p>
        ) : <p className="db-fine">Try “Read @6pm ~20m #Study *tomorrow”</p>}
      </div>
    </div>
  )
}

export function ReviewRollover({ overdue, reveal }: { overdue: Task[]; reveal: (day: string) => void }) {
  const { today, data, update, sample, toast } = useApp()
  const [expanded, setExpanded] = useState(false)
  const [destination, setDestination] = useState(today)
  const [ids, setIds] = useState<string[]>([])
  const valid = validTaskDay(destination) && destination >= today
  const chosen = useMemo(() => new Set(ids), [ids])
  const edits = useMemo(() => expanded ? carryForward(data.tasks, chosen, today, destination) : [],
    [data.tasks, chosen, today, destination, expanded])
  if (!overdue.length) return null
  function move() {
    if (sample || !edits.length) return
    update(d => applyTaskEdits(d, edits))
    setExpanded(false)
    setIds([])
    reveal(destination)
    toast('Moved ' + edits.length + ' to ' + labelDay(destination, today), () => update(d => applyTaskEdits(d, edits, true)))
  }
  return (
    <section className="db-rollover">
      <button type="button" className="db-disclosure" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <CalendarPlus size={18} aria-hidden="true" /> Review {overdue.length} overdue <ChevronDown size={16} aria-hidden="true" />
      </button>
      {expanded && (
        <div className="db-rollover-body">
          <label>Move selected tasks to
            <input type="date" min={today} max="2099-12-31" value={destination}
              onChange={e => { setDestination(e.target.value); setIds([]) }} />
          </label>
          {!valid && <p role="alert">Choose today or a later date through December 2099.</p>}
          <p className="db-fine">Times stay the same. Waiting tasks and duplicate dates in a series stay in place.</p>
          <fieldset>
            <legend className="sr-only">Overdue tasks</legend>
            {overdue.map(t => {
              const duplicate = t.series && (conflictsWithSeries(data.tasks, t, destination) ||
                edits.some(e => e.before.series?.id === t.series?.id && e.before.id !== t.id))
              return (
                <label key={t.id} className="db-choice">
                  <input type="checkbox" disabled={!valid || t.status === 'waiting' || !!duplicate} checked={chosen.has(t.id)}
                    onChange={e => setIds(e.target.checked ? [...ids, t.id] : ids.filter(id => id !== t.id))} />
                  <span>{t.title}<small>{formatDate(t.day)}{t.time && ' · ' + t.time}
                    {t.status === 'waiting' ? ' · Waiting' : duplicate ? ' · Date already in series' : ''}</small></span>
                </label>
              )
            })}
          </fieldset>
          <button className="db-commit" type="button" disabled={!edits.length || sample} onClick={move}>
            {sample ? 'Sample is read-only' : 'Move ' + edits.length + (edits.length === 1 ? ' task' : ' tasks')}
          </button>
        </div>
      )}
    </section>
  )
}

export function Routine({ template, reveal }: { template: (typeof templates)[number]; reveal: (day: string) => void }) {
  const { data, today, update, sample, toast } = useApp()
  const [day, setDay] = useState(today)
  const [rule, setRule] = useState<RepeatRule | ''>('')
  const [count, setCount] = useState('4')
  const dates = rule ? repeatDates(day, { rule, count: +count }) : validTaskDay(day) ? [day] : []
  const total = template.tasks.length * dates.length
  const overflow = total + data.tasks.length > 50000
  function add() {
    if (sample || !total || overflow) return
    const rows = applyTemplate(template.id, day).flatMap(t => rule ? createSeries(t, { rule, count: +count }) : [t])
    update(d => ({ ...d, tasks: [...d.tasks, ...rows] }))
    reveal(dates[0])
    toast('Routine added', () => update(d => ({ ...d, tasks: undoAdded(d.tasks, rows) })))
  }
  return (
    <section className="card db-routine">
      <h3>{template.name}</h3>
      <p className="db-fine">{template.hint}</p>
      <ul>{template.tasks.map(t => <li key={t.title}><CornerDownRight size={16} aria-hidden="true" />
        <span>{t.title}</span><small>{t.duration ?? 15} min</small></li>)}</ul>
      <details>
        <summary><Repeat2 size={16} aria-hidden="true" /> Schedule routine</summary>
        <label>Start date<input type="date" min="2000-01-01" max="2099-12-31" value={day} onChange={e => setDay(e.target.value)} /></label>
        <label>Repeat routine<select value={rule} onChange={e => setRule(e.target.value as RepeatRule | '')}>
          <option value="">Once</option>
          {Object.entries(repeatNames).map(([id, title]) => <option key={id} value={id}>{title}</option>)}
        </select></label>
        {rule && <label>Number of dates<input min={2} max={52} type="number" value={count} onChange={e => setCount(e.target.value)} /></label>}
        {overflow || !dates.length ? <p role="alert">{overflow ? 'Too many tasks for this journal.' : 'Choose valid dates and 2–52 repeats through December 2099.'}</p> :
          <p className="db-fine">{dates.map(d => formatDate(d, { month: 'short', day: 'numeric' })).join(' · ')}</p>}
        <button type="button" className="db-commit" onClick={add} disabled={sample || !total || overflow}>
          {sample ? 'Sample is read-only' : 'Add ' + total + ' tasks'}
        </button>
      </details>
    </section>
  )
}

export function TaskDetails({ task, patch }: { task: Task; patch: (changes: Partial<Task>) => void }) {
  const { data } = useApp()
  const [filter, setFilter] = useState('')
  const [draft, setDraft] = useState('')
  const steps = task.subtasks ?? []
  const selected = task.dependsOn ?? []
  const options = data.tasks.filter(t => t.id !== task.id && !t.template && !t.done &&
    !selected.includes(t.id) && t.title.toLowerCase().includes(filter.trim().toLowerCase()))
  function addStep() {
    if (!draft.trim() || steps.length >= 60) return
    patch({ subtasks: [...steps, { id: newId(), title: draft.trim(), done: false }] })
    setDraft('')
  }
  return (
    <details className="db-task-details">
      <summary>Section, checklist &amp; dependencies <ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="db-task-fields">
        <label>Section<input value={task.section || ''} maxLength={60} placeholder="e.g. Errands"
          onChange={e => patch({ section: e.target.value })} /></label>
        <label className="db-choice"><input type="checkbox" checked={!!task.pinned} onChange={e => patch({ pinned: e.target.checked })} />Pin in this section</label>
        <fieldset>
          <legend>Checklist</legend>
          {steps.map((s, i) => (
            <div className="db-step" key={s.id}>
              <input value={s.title} maxLength={160} required aria-label={'Subtask ' + (i + 1)}
                onChange={e => patch({ subtasks: steps.map(step => step.id === s.id ? { ...s, title: e.target.value } : step) })} />
              <IconButton label={'Remove ' + s.title} onClick={() => patch({ subtasks: steps.filter(step => step.id !== s.id) })}>
                <Trash2 size={16} />
              </IconButton>
            </div>
          ))}
          {steps.length < 60 && (
            <div className="db-step">
              <input value={draft} onChange={e => setDraft(e.target.value)} maxLength={160} placeholder="Add a step" aria-label="New subtask"
                onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addStep() } }} />
              <IconButton label="Add subtask" disabled={!draft.trim()} onClick={addStep}><Plus size={18} /></IconButton>
            </div>
          )}
          {draft.trim() && <p className="db-fine">Choose + or press Enter to include this step.</p>}
        </fieldset>
        <fieldset>
          <legend>Depends on</legend>
          {selected.map(id => {
            const t = data.tasks.find(row => row.id === id)
            return <label key={id} className="db-choice">
              <input type="checkbox" checked onChange={() => patch({ dependsOn: selected.filter(x => x !== id) })} />
              {t ? t.title + (t.done ? ' · Done' : '') : 'Task no longer available'}
            </label>
          })}
          <input type="search" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Find a dependency"
            placeholder="Find an unfinished task" onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }} />
          <div className="db-dependencies">
            {options.slice(0, 20).map(t => <label key={t.id} className="db-choice">
              <input type="checkbox" checked={false} disabled={selected.length >= 40}
                onChange={() => patch({ dependsOn: [...selected, t.id] })} />
              <span>{t.title} · {formatDate(t.day, { day: 'numeric', month: 'short' })}</span>
            </label>)}
          </div>
          {!options.length && <p className="db-fine">No other unfinished tasks match.</p>}
          {options.length > 20 && <p className="db-fine">Showing 20 matches. Type more to narrow the list.</p>}
        </fieldset>
      </div>
    </details>
  )
}
