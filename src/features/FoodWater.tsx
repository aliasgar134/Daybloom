import { useState } from 'react'
import { Droplets, ArrowRight } from 'lucide-react'
import { Button, CardTitle, Progress } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { waterChange, type WaterAction } from '../lib/foodWater.ts'
import './foodWater.css'

export function WaterGoalCard({ day }: { day: string }) {
  const { data, today, toast, update } = useApp()
  const total = data.health[day]?.water
  const pending = data.life?.mealPlan.water[day] ?? 0
  const [amount, change] = useState('')
  const [goal, setGoal] = useState(String(data.goals.water))
  const [error, explain] = useState('')
  function save(action: WaterAction) {
    const effect = waterChange(data, day, today, action)
    if (!effect) {
      explain(
        action.kind === 'set' && total === action.ml
          ? 'That is already the recorded amount.'
          : 'Check the amount. The daily total must be a whole number up to 30,000 ml.',
      )
      return
    }
    explain('')
    change('')
    update(effect.apply)
    toast(
      action.kind === 'discard'
        ? 'Pending sips cleared'
        : action.kind === 'clear'
          ? 'Water entry cleared'
          : 'Water updated in Health',
      () => update(effect.undo),
    )
  }
  function saveGoal() {
    if (!Number.isInteger(+goal) || +goal < 1 || +goal > 30000) {
      explain('Enter a whole number from 1 to 30,000 ml.')
      return
    }
    const old = data.goals.water
    update((d) => ({ ...d, goals: { ...d.goals, water: +goal } }))
    toast('Water goal updated', () =>
      update((d) => (d.goals.water === +goal ? { ...d, goals: { ...d.goals, water: old } } : d)),
    )
    explain('')
  }
  return (
    <section className="card db-water">
      <CardTitle
        icon={Droplets}
        title="Water"
        tone="blue"
        aside={
          <span className="db-water-value">
            {total === undefined ? 'No entry' : total.toLocaleString('en-IN') + ' ml'}
          </span>
        }
      />
      <div className="db-water-buttons">
        {[150, 250, 500].map((ml) => (
          <Button tone="soft" key={ml} onClick={() => save({ kind: 'add', ml })}>
            +{ml} ml
          </Button>
        ))}
      </div>
      <p className="hint">These amounts update the same record as your Health check-in.</p>
      {pending > 0 && (
        <div className="db-water-pending">
          <strong>{pending.toLocaleString('en-IN')} ml pending</strong>
          <p>Older planner sips are separate. Transfer only if they aren’t in Health yet.</p>
          <Button tone="soft" onClick={() => save({ kind: 'move' })}>
            Move to Health
            <ArrowRight size={15} />
          </Button>
          <Button tone="text" onClick={() => save({ kind: 'discard' })}>
            Discard sips
          </Button>
        </div>
      )}
      <details>
        <summary>Custom amount or daily goal</summary>
        <div className="form">
          <label>
            Water amount (ml)
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={30000}
              value={amount}
              onChange={(e) => change(e.target.value)}
              placeholder="Enter ml"
            />
          </label>
          <div className="db-water-edit">
            <Button
              tone="soft"
              disabled={!amount || !(+amount > 0)}
              onClick={() => save({ kind: 'add', ml: +amount })}
            >
              Add to total
            </Button>
            <Button tone="outline" disabled={!amount} onClick={() => save({ kind: 'set', ml: +amount })}>
              Set total
            </Button>
            {total !== undefined && (
              <Button tone="text" onClick={() => save({ kind: 'clear' })}>
                Clear water
              </Button>
            )}
          </div>
          <strong>Daily goal · {data.goals.water.toLocaleString('en-IN')} ml</strong>
          {total !== undefined && <Progress value={total} total={data.goals.water} tone="blue" />}
          <p className="hint">
            This is the goal in Settings. The starting value is an app default. Your needs may vary.
          </p>
          <label>
            My water goal (ml)
            <input
              type="number"
              min={1}
              max={30000}
              inputMode="numeric"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
          </label>
          <Button tone="outline" disabled={+goal === data.goals.water} onClick={saveGoal}>
            Save water goal
          </Button>
        </div>
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
