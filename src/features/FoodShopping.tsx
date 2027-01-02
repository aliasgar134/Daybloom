import { useMemo, useState } from 'react'
import { ListChecks } from 'lucide-react'
import { Button, CardTitle, Segments } from '../components/common.tsx'
import { formatDate } from '../lib/dates.ts'
import type { Food } from '../lib/food.ts'
import { foodGroups, groupOf } from '../lib/foodPresentation.ts'
import { weekDays } from '../lib/maintenance.ts'
import { shopping, stillNeed, shoppingWeight } from '../lib/foodPlanning.ts'
import { setStock, type Pantry } from '../lib/foodKitchen.ts'
import type { MealPlan } from '../lib/mealPlan.ts'
import { FoodArt } from './FoodArt.tsx'

const ranges = [
  ['day', 'Selected day'],
  ['week', 'Whole week'],
] as const
const short = (day: string) => formatDate(day, { day: 'numeric', month: 'short' })
function InStock({
  pantry,
  code,
  name,
  change,
}: {
  pantry: Pantry
  code: string
  name: string
  change: (p: Pantry) => void
}) {
  const [edit, show] = useState(false)
  const [value, enter] = useState(String(pantry.get(code) ?? ''))
  const [error, warn] = useState('')
  function submit() {
    const next = setStock(pantry, code, +value)
    if (!next || !value.trim()) return warn('Enter between 0 and 50,000 g, with up to three decimal places.')
    change(next)
    show(false)
    warn('')
  }
  return edit ? (
    <form
      className="form db-pantry-editor"
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label>
        Already in the pantry (g)
        <input
          type="number"
          min="0"
          step=".001"
          max="50000"
          inputMode="decimal"
          required
          value={value}
          onChange={(e) => enter(e.target.value)}
        />
      </label>
      <div className="db-actions">
        <Button tone="text" onClick={() => show(false)}>
          Cancel
        </Button>
        <Button type="submit">Update pantry</Button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  ) : (
    <Button
      tone="text"
      aria-label={'Pantry for ' + name}
      onClick={() => {
        enter(String(pantry.get(code) ?? ''))
        show(true)
      }}
    >
      Pantry
    </Button>
  )
}
export function FoodShopping({
  plan,
  day,
  menu,
  commit,
  pantry,
  change,
}: {
  plan: MealPlan
  day: string
  menu: Map<string, Food>
  commit: (p: MealPlan, message: string) => boolean
  pantry: Pantry
  change: (p: Pantry) => void
}) {
  const [range, choose] = useState<(typeof ranges)[number][0]>('week')
  const [hide, setHide] = useState(false)
  const [page, move] = useState(0)
  const [error, warn] = useState('')
  const dates = useMemo(() => (range === 'week' ? weekDays(day) : [day]), [day, range])
  const { items, missing } = useMemo(() => shopping(plan, dates, menu), [plan, dates, menu])
  const checked = new Set(plan.checked)
  const checkedItems = items.filter((item) => checked.has(item.code))
  const visible = items.filter(
    (item) => !hide || (!checked.has(item.code) && stillNeed(item.grams, pantry.get(item.code) ?? 0) > 0),
  )
  const groups = new Map<string, typeof items>()
  for (const row of visible) {
    const food = menu.get(row.code)
    const label = food ? foodGroups[groupOf(food)] : 'Missing sources'
    const rows = groups.get(label) ?? []
    rows.push(row)
    groups.set(label, rows)
  }
  const pages = Math.ceil(visible.length / 12)
  const position = Math.max(0, Math.min(page, pages - 1))
  let i = 0
  function write(codes: string[], msg: string) {
    if (!commit({ ...plan, checked: codes }, msg))
      return warn('The list can hold 500 checked foods. Clear a few checks before adding another.')
    warn('')
  }
  return (
    <section className="card db-shopping">
      <CardTitle title="Grocery list" icon={ListChecks} tone="orange" />
      <Segments
        label="Shopping range"
        values={ranges}
        value={range}
        onChange={(r) => {
          choose(r)
          move(0)
        }}
      />
      <p className="hint">
        {short(dates[0])}
        {range === 'week' ? ' – ' + short(dates[dates.length - 1]) : ''} · {checkedItems.length} of{' '}
        {items.length} checked
      </p>
      {missing.length > 0 && (
        <p role="alert">
          Incomplete list. Review {missing.length} planned item{missing.length === 1 ? '' : 's'} with missing
          or invalid sources.
        </p>
      )}
      {items.length ? (
        <>
          <label className="db-check-line">
            <input
              type="checkbox"
              checked={hide}
              onChange={(e) => {
                setHide(e.target.checked)
                move(0)
              }}
            />
            Only items still needed
          </label>
          <p className="hint">
            Checks stay with a food across dates. Pantry amounts reduce this list until you leave Food.
          </p>
          {[...groups].map(([name, rows]) => {
            const segment = rows.filter(() => Math.floor(i++ / 12) === position)
            if (!segment.length) return null
            return (
              <div key={name} className="db-shopping-group">
                <h3>{name}</h3>
                {segment.map((row) => {
                  const food = menu.get(row.code)
                  const stock = pantry.get(row.code) ?? 0
                  const needed = stillNeed(row.grams, stock)
                  const done = checked.has(row.code)
                  return (
                    <div className="db-grocery-line" key={row.code}>
                      <label className="db-check-line">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() =>
                            write(
                              done ? plan.checked.filter((c) => c !== row.code) : [...plan.checked, row.code],
                              done ? 'Item unchecked' : 'Item checked',
                            )
                          }
                        />
                        {food && <FoodArt food={food} />}
                        <span>
                          <strong>{row.name}</strong>
                          <small>
                            {shoppingWeight(row.grams)} planned{stock ? ' · ' + stock + ' g on hand' : ''}
                          </small>
                          <b>{needed ? shoppingWeight(needed) + ' needed' : 'Covered by pantry'}</b>
                        </span>
                      </label>
                      <InStock pantry={pantry} code={row.code} name={row.name} change={change} />
                    </div>
                  )
                })}
              </div>
            )
          })}
          {!visible.length && (
            <p className="subtle">Everything in this range is checked or covered by the pantry.</p>
          )}
          {pages > 1 && (
            <div className="db-food-pager">
              <Button tone="text" disabled={!position} onClick={() => move(position - 1)}>
                Back
              </Button>
              <span>
                {position + 1} / {pages}
              </span>
              <Button tone="text" disabled={position + 1 >= pages} onClick={() => move(position + 1)}>
                More
              </Button>
            </div>
          )}
          <div className="db-actions">
            {!!checkedItems.length && (
              <Button
                tone="soft"
                onClick={() => {
                  const codes = new Set(items.map((item) => item.code))
                  write(
                    plan.checked.filter((c) => !codes.has(c)),
                    'Checks cleared for this list',
                  )
                }}
              >
                Clear these checks
              </Button>
            )}
            {!!pantry.size && (
              <Button tone="text" onClick={() => change(new Map())}>
                Reset pantry
              </Button>
            )}
          </div>
          <p className="hint">
            Weights use the ingredients as entered. A prepared food listed as one item stays a single grocery.
          </p>
        </>
      ) : (
        <p className="subtle">
          Plan a meal to build this list. Portions of a saved dish are split into ingredient weights.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
