import { useState } from 'react'
import {
  BadgeCheck,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  Coins,
  Lightbulb,
  Milestone,
  Moon,
  Pencil,
  Plus,
  Salad,
  Smartphone,
  Sprout,
  Target,
  Trash2,
} from 'lucide-react'
import {
  Button,
  CardTitle,
  DeleteControl,
  DropSelect,
  Empty,
  IconButton,
  LinkButton,
  Progress,
  Sheet,
  SymbolTile,
} from '../components/common.tsx'
import { complete, putPlan, suggestions, type Habit, type Resolution, type Review } from '../lib/growth.ts'
import { useApp, type Panel } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { formatDate } from '../lib/dates.ts'

const ideas = [Coins, Moon, Smartphone, BookOpen, ClipboardList, Salad]
const prompts = [
  ['keep', 'What do you want to keep doing?'],
  ['release', 'What would you like to leave behind?'],
  ['try', 'What will you try next?'],
] as const
function Goal({ plan: p }: { plan: Resolution }) {
  const { open, today, update, data } = useApp()
  const done = complete(p)
  const count = p.steps.filter((s) => s.done).length
  const step = p.steps.find((s) => !s.done)
  const linked = step && data.tasks.find((t) => t.planStep?.goal === p.id && t.planStep.step === step.id)
  const preset = suggestions.find((s) => s.title === p.title)
  const template: Partial<Habit> = {
    name: preset?.habit || step?.title.slice(0, 100) || p.title,
    reason: p.reason.slice(0, 500),
    kind: preset?.kind || 'build',
    ...(preset?.kind === 'count' ? { unit: preset.unit, target: preset.target } : {}),
    start: p.year > today.slice(0, 4) ? p.year + '-01-01' : today,
  }
  function toggle(id: string) {
    const done = !p.steps.find((s) => s.id === id)?.done
    update((d) => ({
      ...d,
      tasks: d.tasks.map((t) => (t.planStep?.goal === p.id && t.planStep.step === id ? { ...t, done } : t)),
      growth: putPlan(d.growth, { ...p, steps: p.steps.map((s) => (s.id === id ? { ...s, done } : s)) }),
    }))
  }
  return (
    <section className="card yearly-goal">
      <div className="habit-heading">
        <SymbolTile icon={done ? BadgeCheck : Target} tone={done ? 'green' : 'orange'} />
        <div>
          <h2>{p.title}</h2>
          <p className="hint">
            {done ? 'Completed' : count + ' of ' + p.steps.length + ' steps'}
            {p.date
              ? ' · ' +
                (p.date < today && !done ? 'Was due ' : 'By ') +
                formatDate(p.date, { month: 'short', day: 'numeric', year: 'numeric' })
              : ''}
          </p>
        </div>
        <IconButton
          label={'Edit goal ' + p.title}
          onClick={() => open({ kind: 'plan', plan: p, year: p.year })}
        >
          <Pencil size={17} />
        </IconButton>
      </div>
      {p.reason && <p className="subtle">{p.reason}</p>}
      <Progress total={p.steps.length} value={count} />
      <div className="plan-steps">
        {p.steps.map((s) => (
          <button type="button" key={s.id} role="checkbox" aria-checked={s.done} onClick={() => toggle(s.id)}>
            <span>{s.done && <Check size={14} />}</span>
            <span>{s.title}</span>
          </button>
        ))}
      </div>
      <div className="row-actions-inline">
        {step && (
          <LinkButton
            arrow={false}
            onClick={() =>
              open({
                kind: 'task',
                task: linked || {
                  title: step.title,
                  notes: p.title + (p.reason ? '\n' + p.reason : ''),
                  day: template.start,
                  duration: 10,
                  planStep: { goal: p.id, step: step.id },
                },
              })
            }
          >
            <CalendarDays size={15} />
            {linked ? 'View linked task' : 'Plan next step'}
          </LinkButton>
        )}
        <LinkButton arrow={false} onClick={() => open({ kind: 'habit', template })}>
          <Sprout size={16} />
          Make a habit
        </LinkButton>
        {preset === suggestions[0] && (
          <LinkButton arrow={false} onClick={() => open({ kind: 'budget' })}>
            Set budget
          </LinkButton>
        )}
      </div>
    </section>
  )
}
export function YearPage() {
  const {
    open,
    today,
    data: { growth },
    navigate,
  } = useApp()
  const current = today.slice(0, 4)
  const [year, choose] = useState(current)
  const years = [
    ...new Set([
      current,
      String(+current + 1),
      String(+current - 1),
      ...growth.plans.map((p) => p.year),
      ...Object.keys(growth.reviews),
    ]),
  ]
    .filter((y) => /^20\d\d$/.test(y))
    .sort()
  const plans = growth.plans.filter((p) => p.year === year)
  const review = growth.reviews[year]
  const create = () => open({ kind: 'plan', year })
  return (
    <div className="page year-page">
      <header className="page-head">
        <div>
          <h1>My {year} plan</h1>
          <p>
            {plans.length
              ? plans.filter(complete).length + ' of ' + plans.length + ' goals complete'
              : 'Start with one small change.'}
          </p>
        </div>
        <Button onClick={create}>
          <Plus size={18} />
          New goal
        </Button>
      </header>
      <div className="toolbar spread">
        <DropSelect
          label="Plan year"
          value={year}
          change={choose}
          options={years.map((y) => [y, y + (y === current ? ' · This year' : '')])}
        />
        <LinkButton onClick={() => navigate('habits')}>Daily habits</LinkButton>
      </div>
      <div className="page-grid">
        <div className="stack">
          <section className="card year-banner">
            <div>
              <h2>What do you want to change in {year}?</h2>
              <button onClick={() => open({ kind: 'review', year })}>
                {review ? 'Review my answers' : 'Reflect on the year'}
                <ChevronRight size={16} />
              </button>
            </div>
          </section>
          {plans.map((p) => (
            <Goal key={p.id} plan={p} />
          ))}
          {!plans.length && (
            <section className="card">
              <Empty
                icon={Milestone}
                title="Your first goal"
                body="Describe one change and the first step you can take. Choose an idea or write your own."
              >
                <Button tone="soft" onClick={create}>
                  Write a goal
                </Button>
              </Empty>
            </section>
          )}
        </div>
        <div className="stack">
          <section className="card info-card year-ideas">
            <CardTitle icon={Lightbulb} tone="yellow" title="New Year ideas" />
            {suggestions.map((idea, i) => (
              <button
                className="list-line"
                key={idea.title}
                onClick={() => open({ kind: 'plan', year, idea: i })}
              >
                <SymbolTile
                  size={18}
                  icon={ideas[i]}
                  tone={['green', 'purple', 'orange', 'blue', 'coral', 'green'][i]}
                />
                <span>
                  <strong>{idea.title}</strong>
                  <small>{idea.steps[0]}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </section>
          <section className="card info-card">
            <CardTitle
              icon={BookOpen}
              tone="green"
              title="Yearly reflection"
              aside={
                <IconButton label="Edit reflection" onClick={() => open({ kind: 'review', year })}>
                  <Pencil size={17} />
                </IconButton>
              }
            />
            {review ? (
              prompts.map(([key, prompt]) =>
                review[key] ? (
                  <div className="reflection" key={key}>
                    <strong>{prompt}</strong>
                    <p className="subtle">{review[key]}</p>
                  </div>
                ) : null,
              )
            ) : (
              <p className="subtle">
                Think about what to keep, what to let go of and what to try. Come back to your answers any
                time.
              </p>
            )}
            <div className="row-actions-inline">
              <LinkButton onClick={() => open({ kind: 'review', year })}>
                {review ? 'Edit answers' : 'Start reflection'}
              </LinkButton>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

export function PlanSheet({ plan, year, idea }: Extract<Panel, { kind: 'plan' }>) {
  const preset = idea !== undefined ? suggestions[idea] : null
  const { update, toast, close } = useApp()
  const [title, setTitle] = useState(plan?.title || preset?.title || '')
  const [reason, describe] = useState(plan?.reason || preset?.reason || '')
  const [date, when] = useState(plan?.date || '')
  const [steps, setSteps] = useState(
    () =>
      plan?.steps ||
      (preset?.steps || ['']).map((title) => ({ id: newId(), done: false, title: String(title) })),
  )
  const [error, show] = useState('')
  function save() {
    const list = steps.filter((s) => s.title.trim()).map((s) => ({ ...s, title: s.title.trim() }))
    if (!list.length || !title.trim()) return show('Add a goal and at least one step.')
    const next: Resolution = {
      id: plan?.id || newId(),
      title: title.trim(),
      reason: reason.trim(),
      year,
      date,
      steps: list,
    }
    update((d) => ({ ...d, growth: putPlan(d.growth, next) }))
    close()
    toast(plan ? 'Plan updated' : year + ' goal added')
  }
  function erase(p: Resolution) {
    update((d) => ({ ...d, growth: { ...d.growth, plans: d.growth.plans.filter((i) => i.id !== p.id) } }))
    close()
    toast('Goal removed', () => update((d) => ({ ...d, growth: putPlan(d.growth, p) })))
  }
  return (
    <Sheet title={(plan ? 'Edit' : 'New') + ' goal for ' + year}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label>
          What will you change?
          <input
            maxLength={100}
            required
            value={title}
            placeholder="Spend less on games"
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Why is it important to you?
          <textarea
            rows={2}
            maxLength={600}
            value={reason}
            onChange={(e) => describe(e.target.value)}
            placeholder="What difference will it make?"
          />
        </label>
        <fieldset>
          <legend>Small steps</legend>
          {steps.map((step, i) => (
            <div className="step-edit" key={step.id}>
              <span>{i + 1}</span>
              <input
                aria-label={'Step ' + (i + 1)}
                maxLength={140}
                value={step.title}
                placeholder={i === 0 ? 'One thing you can do next' : 'Next step'}
                onChange={(e) =>
                  setSteps(steps.map((s) => (s.id === step.id ? { ...s, title: e.target.value } : s)))
                }
              />
              {steps.length > 1 && (
                <IconButton
                  label={'Remove step ' + (i + 1)}
                  onClick={() => setSteps(steps.filter((s) => s.id !== step.id))}
                >
                  <Trash2 size={16} />
                </IconButton>
              )}
            </div>
          ))}
          {steps.length < 20 && (
            <LinkButton
              arrow={false}
              onClick={() => setSteps([...steps, { id: newId(), title: '', done: false }])}
            >
              <Plus size={15} />
              Add another step
            </LinkButton>
          )}
        </fieldset>
        <label>
          Target date <small className="hint">(optional)</small>
          <input
            type="date"
            min={year + '-01-01'}
            max={year + '-12-31'}
            value={date}
            onChange={(e) => when(e.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-footer">
          {plan && <DeleteControl onDelete={() => erase(plan)} />}
          <Button type="submit">Save goal</Button>
        </div>
      </form>
    </Sheet>
  )
}

export function ReviewSheet({ year }: { year: string }) {
  const { data, update, close, toast } = useApp()
  const [answers, set] = useState<Review>(data.growth.reviews[year] || { keep: '', release: '', try: '' })
  function save() {
    const reviews = { ...data.growth.reviews }
    if (Object.values(answers).some((s) => s.trim())) reviews[year] = answers
    else delete reviews[year]
    update((d) => ({ ...d, growth: { ...d.growth, reviews } }))
    close()
    toast('Reflection saved')
  }
  return (
    <Sheet title={year + ' reflection'}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <p className="subtle">
          Answer any prompts that help. Clear your answers and save to remove the reflection.
        </p>
        {prompts.map(([key, q]) => (
          <label key={key}>
            {q}
            <textarea
              rows={3}
              maxLength={700}
              value={answers[key]}
              onChange={(e) => set({ ...answers, [key]: e.target.value })}
            />
          </label>
        ))}
        <div className="form-footer">
          <Button type="submit">Save reflection</Button>
        </div>
      </form>
    </Sheet>
  )
}
