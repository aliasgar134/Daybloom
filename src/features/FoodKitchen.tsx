import { useState } from 'react'
import { PackageOpen, Pill, Trash2 } from 'lucide-react'
import { Button, CardTitle, DeleteControl, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate, clock } from '../lib/dates.ts'
import { meals, mealNow, type Food, type Meal } from '../lib/food.ts'
import { undoMeal, putMeal } from '../lib/foodChanges.ts'
import { cookedGrams, type Recipe } from '../lib/mealPlan.ts'
import { newId } from '../lib/model.ts'
import {
  available,
  remaining,
  newSupply,
  prepareBatch,
  reverseSupply,
  takeBatch,
  useSupply,
  type Prepared,
  type Supply,
} from '../lib/foodKitchen.ts'
import { FoodPlate } from './FoodArt.tsx'

const short = (d: string) => formatDate(d, { month: 'short', day: 'numeric' })
const tabNote = 'This visit only. Leaving Food clears this list.'
function Leftover({
  batch,
  onUse,
  remove,
}: {
  batch: Prepared
  onUse: (b: Prepared) => void
  remove: () => void
}) {
  const { data, update, today, toast, now } = useApp()
  const [meal, slot] = useState<Meal>(mealNow(now))
  const [date, when] = useState(today)
  const [grams, weigh] = useState('')
  const [error, warn] = useState('')
  const left = remaining(batch, data.diet)
  function consume() {
    const take = takeBatch(batch, data.diet, date, today, meal, +grams, newId())
    if (!take)
      return warn('Enter an available weight up to 10,000 g and a day from preparation through today.')
    onUse(take.batch)
    update((d) => ({ ...d, diet: putMeal(d.diet, take.food, take.entry, today) }))
    weigh('')
    warn('')
    toast('Serving saved to ' + meal, () => update((d) => ({ ...d, diet: undoMeal(d.diet, take.entry) })))
  }
  return (
    <div className="db-shelf-row">
      <div className="db-food-heading">
        <FoodPlate foods={batch.ingredients} />
        <div>
          <h3>{batch.food.name}</h3>
          <p className="hint">
            {short(batch.day)} · {batch.weight} g at start
          </p>
          <strong>{left < 0 ? 'Check diary amounts' : left + ' g left'}</strong>
        </div>
      </div>
      {left < 0 && (
        <p role="alert">
          Diary edits exceed the original stock by {-left} g. Review the linked meal before logging more.
        </p>
      )}
      {left > 0 && (
        <details>
          <summary>Log a serving</summary>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              consume()
            }}
          >
            <div className="columns">
              <label>
                Serving date
                <input
                  type="date"
                  value={date}
                  min={batch.day}
                  max={today}
                  required
                  onChange={(e) => when(e.target.value)}
                />
              </label>
              <label>
                Log to meal
                <select value={meal} onChange={(e) => slot(e.target.value as Meal)}>
                  {meals.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
            </div>
            <label>
              Serving taken (g)
              <input
                type="number"
                inputMode="decimal"
                step=".001"
                min=".001"
                max={Math.min(left, 10000)}
                required
                value={grams}
                onChange={(e) => weigh(e.target.value)}
              />
            </label>
            <Button type="submit">Log from batch</Button>
            {error && <p role="alert">{error}</p>}
          </form>
        </details>
      )}
      <DeleteControl label="Remove batch" onDelete={remove} />
    </div>
  )
}
export function Batches({
  batches,
  change,
  recipes,
  menu,
}: {
  batches: Prepared[]
  change: (b: Prepared[]) => void
  recipes: Recipe[]
  menu: Map<string, Food>
}) {
  const { today } = useApp()
  const [recipeId, pick] = useState('')
  const [weight, weigh] = useState('')
  const [day, when] = useState(today)
  const [error, warn] = useState('')
  const recipe = recipes.find((r) => r.id === recipeId)
  function submit() {
    const draft = recipe && prepareBatch(recipe, menu, day, today, +weight, newId())
    if (!draft || batches.length >= 20)
      return warn('Choose a recipe and an available weight within its yield. Keep up to 20 open batches.')
    change([draft, ...batches])
    warn('')
    pick('')
    weigh('')
  }
  return (
    <section className="card db-kitchen">
      <CardTitle icon={PackageOpen} tone="green" title="Prep & leftovers" />
      <p className="hint">{tabNote} Logged servings stay in the diary.</p>
      {recipes.length > 0 ? (
        <details>
          <summary>Start a batch</summary>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            <label>
              Batch recipe
              <select
                value={recipe?.id ?? ''}
                onChange={(e) => {
                  pick(e.target.value)
                  weigh('')
                }}
                required
              >
                <option value="">Select a dish</option>
                {recipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} · {cookedGrams(r)} g
                  </option>
                ))}
              </select>
            </label>
            <div className="columns">
              <label>
                Prepared on
                <input
                  type="date"
                  value={day}
                  min="2000-01-01"
                  max={today}
                  required
                  onChange={(e) => when(e.target.value)}
                />
              </label>
              <label>
                On hand (g)
                <input
                  type="number"
                  inputMode="decimal"
                  required
                  min=".001"
                  step=".001"
                  max={recipe ? cookedGrams(recipe) : 50000}
                  value={weight}
                  onChange={(e) => weigh(e.target.value)}
                />
              </label>
            </div>
            {recipe && (
              <Button tone="text" onClick={() => weigh(String(cookedGrams(recipe)))}>
                Use full yield · {cookedGrams(recipe)} g
              </Button>
            )}
            <Button type="submit">Track batch</Button>
            {error && <p role="alert">{error}</p>}
          </form>
        </details>
      ) : (
        <p className="subtle">Create a dish in Recipes to track how much is left after each serving.</p>
      )}
      {batches.map((b) => (
        <Leftover
          key={b.id}
          batch={b}
          onUse={(item) => change(batches.map((old) => (old.id === item.id ? item : old)))}
          remove={() => change(batches.filter((old) => old.id !== b.id))}
        />
      ))}
    </section>
  )
}

function LabelStock({
  item,
  change,
  remove,
}: {
  item: Supply
  change: (s: Supply) => void
  remove: () => void
}) {
  const { today } = useApp()
  const [quantity, enter] = useState('')
  const [date, when] = useState(today)
  const [time, setTime] = useState('')
  const [error, warn] = useState('')
  const left = available(item)
  function record() {
    const updated = useSupply(item, newId(), date, today, +quantity, time)
    if (!updated)
      return warn('Check the amount, remaining stock and date. Each label holds up to 120 entries here.')
    change(updated)
    enter('')
    setTime('')
    warn('')
  }
  return (
    <div className="db-shelf-row">
      <h3>{item.name}</h3>
      {item.label && <p className="hint">Your label · {item.label}</p>}
      <strong>
        {left} {item.unit} left
      </strong>
      {left > 0 && (
        <details>
          <summary>Record use</summary>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault()
              record()
            }}
          >
            <label>
              Amount used ({item.unit})
              <input
                type="number"
                min=".001"
                max={left}
                step=".001"
                required
                inputMode="decimal"
                value={quantity}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
            <div className="columns">
              <label>
                Date used
                <input
                  type="date"
                  value={date}
                  required
                  min="2000-01-01"
                  max={today}
                  onChange={(e) => when(e.target.value)}
                />
              </label>
              <label>
                Time (optional)
                <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </label>
            </div>
            <Button type="submit">Record amount</Button>
            {error && <p role="alert">{error}</p>}
          </form>
        </details>
      )}
      {item.uses.map((u, i) => (
        <div key={u.id} className="spread db-use">
          <span>
            {short(u.day)}
            {u.time ? ' · ' + clock(u.time) : ''} · {u.amount} {item.unit}
          </span>
          <IconButton
            label={'Undo use ' + (i + 1) + ' of ' + item.name}
            onClick={() => change(reverseSupply(item, u.id))}
          >
            <Trash2 size={16} />
          </IconButton>
        </div>
      ))}
      <DeleteControl label="Remove label and uses" onDelete={remove} />
    </div>
  )
}
export function Supplements({ supplies, change }: { supplies: Supply[]; change: (s: Supply[]) => void }) {
  const [name, title] = useState('')
  const [label, describe] = useState('')
  const [unit, measure] = useState('')
  const [stock, enter] = useState('')
  const [error, warn] = useState('')
  function save() {
    const item = newSupply(newId(), name, unit, label, +stock)
    if (!item || !stock.trim() || supplies.length >= 40)
      return warn('Check the label and stock. Keep up to 40 labels here.')
    change([item, ...supplies])
    title('')
    describe('')
    enter('')
    measure('')
    warn('')
  }
  return (
    <section className="card db-kitchen">
      <CardTitle title="Supplement labels" tone="purple" icon={Pill} />
      <p className="hint">
        {tabNote} Copy the package information if useful. This log cannot tell you what or how much to take.
      </p>
      <details>
        <summary>Add a label</summary>
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label>
            Supplement name
            <input value={name} required maxLength={80} onChange={(e) => title(e.target.value)} />
          </label>
          <label>
            Label text (optional)
            <input value={label} maxLength={140} onChange={(e) => describe(e.target.value)} />
          </label>
          <div className="columns">
            <label>
              Unit on package
              <input
                value={unit}
                maxLength={24}
                required
                placeholder="e.g. tablets"
                onChange={(e) => measure(e.target.value)}
              />
            </label>
            <label>
              Stock on hand
              <input
                type="number"
                min="0"
                step=".001"
                max="50000"
                required
                inputMode="decimal"
                value={stock}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
          </div>
          <Button type="submit">Track label</Button>
          {error && <p role="alert">{error}</p>}
        </form>
      </details>
      {supplies.map((item) => (
        <LabelStock
          key={item.id}
          item={item}
          change={(s) => change(supplies.map((old) => (old.id === s.id ? s : old)))}
          remove={() => change(supplies.filter((old) => old.id !== item.id))}
        />
      ))}
    </section>
  )
}
