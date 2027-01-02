import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  CalendarDays,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  Pencil,
  Plus,
  X,
} from 'lucide-react'
import { Button, CardTitle, DeleteControl, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { formatDate, offset } from '../lib/dates.ts'
import { weekDays } from '../lib/maintenance.ts'
import { newId } from '../lib/model.ts'
import { loadCatalogue } from '../lib/catalog.ts'
import { labelNut, popular, precision, scale, type Food } from '../lib/food.ts'
import { undoMeal, validFoodDay } from '../lib/foodChanges.ts'
import {
  addToPlan,
  describeSlot,
  menuFor,
  plannedOn,
  planWrite,
  putRecipe,
  recipeInUse,
  reviseSlot,
  shopping,
} from '../lib/foodPlanning.ts'
import {
  cookedGrams,
  freshMealPlan,
  logPlanned,
  portionGrams,
  recipeAsFood,
  type MealPlan,
  type PlanSlot,
  type Recipe,
} from '../lib/mealPlan.ts'
import { type Kitchen } from '../lib/foodKitchen.ts'
import { FoodPlate } from './FoodArt.tsx'
import { RecipeEditor, SlotEditor } from './FoodPlanEditor.tsx'
import { Batches, Supplements } from './FoodKitchen.tsx'
import { FoodShopping } from './FoodShopping.tsx'
import './foodPlanning.css'

const short = (date: string) => formatDate(date, { day: 'numeric', month: 'short' })
function useCatalogue() {
  const [catalogue, load] = useState<Food[]>(popular)
  const [failed, error] = useState(false)
  const [request, requestAgain] = useState(0)
  useEffect(() => {
    let live = true
    loadCatalogue()
      .then((foods) => {
        if (live) load(foods)
      })
      .catch(() => {
        if (live) error(true)
      })
    return () => {
      live = false
    }
  }, [request])
  return {
    catalogue,
    failed,
    retry: () => {
      error(false)
      requestAgain((n) => n + 1)
    },
  }
}
export function useGrocerySummary(days: string[]) {
  const { data } = useApp()
  const { catalogue } = useCatalogue()
  const menu = useMemo(() => menuFor(catalogue, data.diet), [catalogue, data.diet.foods])
  return shopping(data.life?.mealPlan ?? freshMealPlan(), days, menu)
}
type Commit = (next: MealPlan | undefined, message: string) => boolean
type PlanningProps = { menu: Map<string, Food>; catalogue: Food[]; plan: MealPlan; commit: Commit }

function PlanCalendar({ day, choose, plan }: { day: string; choose: (d: string) => void; plan: MealPlan }) {
  const { today } = useApp()
  const week = weekDays(day)
  const counts = new Map<string, number>()
  for (const date of plan.plan) counts.set(date.day, (counts.get(date.day) ?? 0) + date.slots.length)
  return (
    <div className="db-plan-calendar">
      <div className="db-calendar-title">
        <IconButton
          label="Previous plan week"
          className="outlined"
          disabled={!validFoodDay(offset(day, -7))}
          onClick={() => choose(offset(day, -7))}
        >
          <ChevronLeft size={17} />
        </IconButton>
        <h2>
          {short(week[0])} – {short(week[6])}, {week[6].slice(0, 4)}
        </h2>
        <IconButton
          label="Next plan week"
          className="outlined"
          disabled={!validFoodDay(offset(day, 7))}
          onClick={() => choose(offset(day, 7))}
        >
          <ChevronRight size={17} />
        </IconButton>
        <Button tone="text" onClick={() => choose(today)}>
          Today
        </Button>
        <label className="db-date-jump">
          <CalendarDays size={17} aria-hidden />
          Pick date
          <input
            type="date"
            value={day}
            aria-label="Planning date"
            min="2000-01-01"
            max="2099-12-31"
            onChange={(e) => {
              if (validFoodDay(e.target.value)) choose(e.target.value)
            }}
          />
        </label>
      </div>
      <div className="db-week-strip" role="group" aria-label="Plan days">
        {week.map((d) => (
          <button
            key={d}
            type="button"
            disabled={!validFoodDay(d)}
            aria-pressed={d === day}
            onClick={() => choose(d)}
          >
            <span>{formatDate(d, { weekday: 'short' })}</span>
            <strong>{Number(d.slice(-2))}</strong>
            <span className="db-week-description">
              {formatDate(d, { month: 'long', year: 'numeric' })}, {counts.get(d) ?? 0} planned
            </span>
            <span className={'db-plan-count' + (counts.has(d) ? ' filled' : '')} aria-hidden>
              {counts.get(d) ?? '–'}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}
function PlannedMeals({ plan, menu, catalogue, day, commit }: PlanningProps & { day: string }) {
  const { today, data, toast, update } = useApp()
  const slots = plannedOn(plan, day)
  const [edit, select] = useState<ReturnType<typeof plannedOn>[number] | 'new'>()
  const [error, warn] = useState('')
  const [copyTo, choose] = useState(offset(day, 1))
  function save(slot: PlanSlot) {
    const revised =
      edit && edit !== 'new'
        ? reviseSlot(plan, edit.row, edit.index, edit.slot, slot)
        : addToPlan(plan, day, [slot])
    return commit(revised, 'Meal plan updated')
  }
  function copy() {
    const next = addToPlan(
      plan,
      copyTo,
      slots.map((c) => c.slot),
    )
    if (copyTo === day || !commit(next, 'Added plan to ' + short(copyTo)))
      return warn('Choose a different day with room for all items. Nothing was copied.')
    warn('')
  }
  function log(slot: PlanSlot) {
    const recipe = plan.recipes.find((r) => r.id === slot.recipeId)
    const id = newId()
    const result = logPlanned(data.diet, day, slot, recipe, menu, id)
    if (day > today || !result) return warn('Check the date, ingredients and portion before logging.')
    update((d) => {
      const next = logPlanned(d.diet, day, slot, recipe, menu, id)
      return next ? { ...d, diet: next.diet } : d
    })
    toast('Saved to ' + slot.meal, () => update((d) => ({ ...d, diet: undoMeal(d.diet, result.entry) })))
    warn('')
  }
  return (
    <section className="card db-planned">
      <CardTitle
        icon={ClipboardList}
        tone="green"
        title={'Meal plan · ' + short(day)}
        aside={<small>{slots.length} / 12</small>}
      />
      {!slots.length && (
        <div className="db-plan-empty">
          <FoodPlate
            foods={popular.filter((f) => ['171844', 'tadka', '171284'].includes(f.code))}
            decorative
          />
          <div>
            <h3>What sounds good?</h3>
            <p>Choose a food or combine ingredients in Recipes. Add it to the diary when you eat.</p>
          </div>
        </div>
      )}
      {day > today && <p className="hint">You can plan ahead. Logging opens on {short(day)}.</p>}
      {slots.map(({ slot, row, index }) => {
        const result = describeSlot(plan, day, slot, menu)
        const editing = edit && edit !== 'new' && edit.slot === slot
        return (
          <div className="db-planned-item" key={row + '-' + index}>
            <div className="db-food-heading">
              {result && <FoodPlate foods={result.ingredients} />}
              <div>
                <small>{slot.meal}</small>
                <h3>{result?.food.name ?? 'Unavailable source'}</h3>
                {result ? (
                  <p className="hint">
                    {slot.recipeId ? (slot.portions ?? 1) + ' × portion · ' : ''}
                    {precision(result.entry.grams, 4)} g ·{' '}
                    {labelNut(scale(result.food.nut, result.entry.grams), 'kcal')}
                  </p>
                ) : (
                  <p className="hint">Review the ingredients or choose a replacement.</p>
                )}
              </div>
            </div>
            <div className="db-actions">
              {day <= today && (
                <Button tone="soft" disabled={!result} onClick={() => log(slot)}>
                  Log it
                </Button>
              )}
              <Button
                tone="text"
                aria-pressed={!!editing}
                onClick={() => select(editing ? undefined : { slot, row, index })}
              >
                <Pencil size={15} />
                Edit
              </Button>
              <Button
                tone="text"
                onClick={() => {
                  if (commit(reviseSlot(plan, row, index, slot), 'Planned item removed')) select(undefined)
                }}
              >
                <X size={15} />
                Remove
              </Button>
            </div>
            {editing && (
              <SlotEditor
                catalogue={catalogue}
                menu={menu}
                recipes={plan.recipes}
                initial={slot}
                cancel={() => select(undefined)}
                save={save}
              />
            )}
          </div>
        )
      })}
      {edit === 'new' ? (
        <SlotEditor
          menu={menu}
          catalogue={catalogue}
          recipes={plan.recipes}
          cancel={() => select(undefined)}
          save={save}
        />
      ) : (
        <div className="db-actions">
          <Button disabled={slots.length >= 12} onClick={() => select('new')}>
            <Plus size={16} />
            Plan a meal
          </Button>
        </div>
      )}
      {!!slots.length && (
        <details>
          <summary>Repeat this plan</summary>
          <div className="form">
            <label>
              Copy to date
              <input
                type="date"
                min="2000-01-01"
                max="2099-12-31"
                value={copyTo}
                onChange={(e) => choose(e.target.value)}
              />
            </label>
            <p className="hint">
              Adds {slots.length} planned {slots.length === 1 ? 'item' : 'items'} alongside existing plans. No
              diary entries are copied.
            </p>
            <Button tone="outline" onClick={copy} disabled={!validFoodDay(copyTo) || copyTo === day}>
              <Copy size={16} />
              Copy plan
            </Button>
          </div>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}

function Recipes({ plan, day, menu, catalogue, commit }: PlanningProps & { day: string }) {
  const [draft, edit] = useState<Recipe | 'new'>()
  const [search, look] = useState('')
  const [page, move] = useState(0)
  const [planId, planDish] = useState('')
  const [issue, warn] = useState('')
  const list = plan.recipes
    .filter((r) => r.name.toLowerCase().includes(search.trim().toLowerCase()))
    .reverse()
  const index = Math.max(0, Math.min(page, Math.ceil(list.length / 5) - 1))
  const prior = draft && draft !== 'new' ? draft : undefined
  function save(recipe: Recipe) {
    const result = commit(putRecipe(plan, recipe, menu, prior), prior ? 'Dish updated' : 'Saved to Recipes')
    if (result) {
      look('')
      move(0)
      planDish('')
      warn('')
    }
    return result
  }
  return (
    <section className="card db-recipes">
      <CardTitle
        icon={ChefHat}
        tone="orange"
        title="Recipes"
        aside={
          <small>
            {plan.recipes.length} {plan.recipes.length === 1 ? 'dish' : 'dishes'}
          </small>
        }
      />
      {!draft && (
        <div className="db-actions">
          <Button
            tone="soft"
            onClick={() => {
              edit('new')
              planDish('')
            }}
          >
            <Plus size={16} />
            New recipe
          </Button>
        </div>
      )}
      {draft ? (
        <RecipeEditor
          catalogue={catalogue}
          menu={menu}
          current={prior}
          save={save}
          cancel={() => edit(undefined)}
        />
      ) : !plan.recipes.length ? (
        <p className="hint">
          Save the ingredient weights and cooked yield here to plan by portion. Recipes saved from a meal are
          also available under Mine in the diary.
        </p>
      ) : (
        <>
          {plan.recipes.length > 5 && (
            <label className="form">
              Filter recipes
              <input
                type="search"
                maxLength={120}
                value={search}
                onChange={(e) => {
                  look(e.target.value)
                  move(0)
                }}
              />
            </label>
          )}
          {!list.length && <p className="hint">No saved recipes match this name.</p>}
          {list.slice(index * 5, index * 5 + 5).map((r) => {
            const food = recipeAsFood(r, menu)
            const used = recipeInUse(plan, r.id)
            return (
              <div className="db-planned-item" key={r.id}>
                <div className="db-food-heading">
                  <FoodPlate foods={r.parts.flatMap((p) => menu.get(p.code) ?? [])} />
                  <div>
                    <h3>{r.name}</h3>
                    <p className="hint">
                      {cookedGrams(r)} g total · {r.portions} portion{r.portions === 1 ? '' : 's'}
                    </p>
                    <strong>
                      {food
                        ? precision(portionGrams(r), 3) +
                          ' g · ' +
                          labelNut(scale(food.nut, portionGrams(r)), 'kcal') +
                          ' each'
                        : 'Check missing ingredients or yield'}
                    </strong>
                  </div>
                </div>
                <div className="db-actions">
                  <Button
                    tone="soft"
                    aria-pressed={r.id === planId}
                    disabled={!food}
                    onClick={() => planDish(r.id === planId ? '' : r.id)}
                  >
                    Plan this dish
                  </Button>
                  <Button tone="text" onClick={() => edit(r)}>
                    Edit recipe
                  </Button>
                  {!used && (
                    <DeleteControl
                      label="Remove dish"
                      onDelete={() => {
                        commit(
                          { ...plan, recipes: plan.recipes.filter((item) => item.id !== r.id) },
                          'Recipe removed',
                        )
                        planDish('')
                      }}
                    />
                  )}
                </div>
                {used && (
                  <p className="hint">Remove this dish from planned meals before deleting the recipe.</p>
                )}
                {r.id === planId && (
                  <div>
                    <p className="hint">Adding to {short(day)}</p>
                    <SlotEditor
                      key={day}
                      menu={menu}
                      catalogue={catalogue}
                      recipes={plan.recipes}
                      preset={r.id}
                      cancel={() => planDish('')}
                      save={(slot) => {
                        const done = commit(addToPlan(plan, day, [slot]), 'Planned for ' + short(day))
                        warn(done ? '' : 'The selected date is full. Choose another day.')
                        return done
                      }}
                    />
                  </div>
                )}
              </div>
            )
          })}
          {list.length > 5 && (
            <div className="db-food-pager">
              <Button tone="text" disabled={index === 0} onClick={() => move(index - 1)}>
                Back
              </Button>
              <span>
                {index + 1} / {Math.ceil(list.length / 5)}
              </span>
              <Button tone="text" disabled={(index + 1) * 5 >= list.length} onClick={() => move(index + 1)}>
                More
              </Button>
            </div>
          )}
        </>
      )}
      {issue && <p role="alert">{issue}</p>}
    </section>
  )
}
export default function MealPlanner({
  day,
  choose,
  kitchen,
  setKitchen,
}: {
  day: string
  choose: (day: string) => void
  kitchen: Kitchen
  setKitchen: (kitchen: Kitchen) => void
}) {
  const { data, update, toast } = useApp()
  const { catalogue, failed, retry } = useCatalogue()
  const menu = useMemo(() => menuFor(catalogue, data.diet), [catalogue, data.diet.foods])
  const plan = data.life?.mealPlan
  if (!plan)
    return <p role="alert">Your planner could not load. Open a current journal to edit your meals.</p>
  const commit: Commit = (next, message) => {
    const change = planWrite(plan, next)
    if (!change) {
      toast('No change saved. Check the day and quantities.')
      return false
    }
    update(change.apply)
    toast(message, () => update(change.undo))
    return true
  }
  const info = { plan, menu, catalogue, commit, day }
  return (
    <div className="db-planning">
      <PlanCalendar day={day} choose={choose} plan={plan} />
      {failed ? (
        <p className="hint" role="alert">
          Only recent, saved and common foods are available.{' '}
          <Button tone="text" onClick={retry}>
            Retry offline library
          </Button>
        </p>
      ) : (
        catalogue === popular && (
          <p className="hint" role="status">
            Opening the local food library…
          </p>
        )
      )}
      <div className="page-grid">
        <div className="stack">
          <PlannedMeals {...info} key={day} />
          <Recipes {...info} />
          <Batches
            recipes={plan.recipes}
            menu={menu}
            batches={kitchen.batches}
            change={(batches) => setKitchen({ ...kitchen, batches })}
          />
        </div>
        <div className="stack">
          <FoodShopping
            day={day}
            plan={plan}
            commit={commit}
            menu={menu}
            pantry={kitchen.pantry}
            change={(pantry) => setKitchen({ ...kitchen, pantry })}
          />
          <Supplements
            supplies={kitchen.supplies}
            change={(supplies) => setKitchen({ ...kitchen, supplies })}
          />
          <section className="card db-planning-note">
            <CardTitle icon={BookOpen} title="What stays saved" tone="green" />
            <p className="hint">
              Plans, recipes, shopping checks and logged servings stay in this journal. Pantry amounts, batch
              balances and supplement labels clear when you leave Food or reload the app.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
