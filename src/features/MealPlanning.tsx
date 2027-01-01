import { useEffect, useMemo, useState } from 'react'
import { BookOpen, ChefHat, Droplets, ListChecks, Plus, Trash2 } from 'lucide-react'
import { Button, CardTitle, Progress, Sheet } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { meals, precision, scale, type Food, type Meal } from '../lib/food.ts'
import { loadCatalogue } from '../lib/catalog.ts'
import {
  addWater,
  freshMealPlan,
  groceryList,
  portionGrams,
  recipeAsFood,
  recipeNutrients,
  waterFor,
  type MealPlanDay,
  type PlanSlot,
  type Recipe,
} from '../lib/mealPlan.ts'
import { newId } from '../lib/model.ts'
import { formatDate } from '../lib/dates.ts'

// The catalogue is needed to price a recipe and to build the grocery list.
function useCatalogue() {
  const [foods, setFoods] = useState<Food[]>([])
  useEffect(() => {
    let alive = true
    loadCatalogue()
      .then((list) => {
        if (alive) setFoods(list)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  return foods
}

function byCodeMap(diet: Food[], catalogue: Food[]) {
  const map = new Map<string, Food>()
  for (const f of catalogue) map.set(f.code, f)
  for (const f of diet) map.set(f.code, f)
  return map
}

function useMealPlan() {
  const { data, update, sample, toast } = useApp()
  const plan = data.life?.mealPlan ?? freshMealPlan()
  const mutate = (fn: (p: typeof plan) => typeof plan) => {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life ? { ...d, life: { ...d.life, mealPlan: fn(d.life.mealPlan ?? freshMealPlan()) } } : d))
  }
  return { plan, mutate }
}

// -------------------------------------------------------------- recipes ---
export function RecipesCard() {
  const { plan, mutate } = useMealPlan()
  const { data, toast, sample } = useApp()
  const catalogue = useCatalogue()
  const byCode = useMemo(() => byCodeMap(data.diet.foods, catalogue), [data.diet.foods, catalogue])
  const [open, setOpen] = useState<string>('')

  function remove(r: Recipe) {
    mutate((p) => ({ ...p, recipes: p.recipes.filter((x) => x.id !== r.id), plan: p.plan.map((d) => ({ ...d, slots: d.slots.filter((s) => s.recipeId !== r.id) })) }))
    toast('Recipe removed')
  }

  return (
    <section className="card recipes-card">
      <CardTitle
        icon={ChefHat}
        tone="orange"
        title="Recipes"
        aside={
          <Button tone="pale" className="small" onClick={() => setOpen('new')}>
            <Plus size={15} /> New recipe
          </Button>
        }
      />
      {!plan.recipes.length ? (
        <p className="subtle">
          A recipe stores its ingredients, its cooked weight and how many portions it makes, so one portion is a real
          amount of food rather than a guess.
        </p>
      ) : (
        <ul className="recipe-list">
          {plan.recipes.map((r) => {
            const { nut, partial } = recipeNutrients(r, byCode)
            const portion = portionGrams(r)
            return (
              <li key={r.id}>
                <button className="recipe-open" onClick={() => setOpen(r.id)}>
                  <strong>{r.name}</strong>
                  <small>
                    {r.portions} portion{r.portions === 1 ? '' : 's'} · {precision(portion, 0)} g each
                    {r.cookedGrams ? ` · cooked from ${precision(r.rawGrams, 0)} g raw` : ''} ·{' '}
                    {nut.kcal ? `${precision(scale(nut, portion).kcal, 0)} kcal a portion` : 'energy unknown'}
                  </small>
                  {partial.size > 0 && <small className="hint">Some nutrients are not in the source data and stay unlisted.</small>}
                </button>
                {!sample && (
                  <button aria-label={`Remove ${r.name}`} onClick={() => remove(r)}>
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {open && (
        <RecipeSheet
          recipeId={open === 'new' ? undefined : open}
          recipes={plan.recipes}
          byCode={byCode}
          onClose={() => setOpen('')}
          onSave={(recipe) => {
            mutate((p) => ({
              ...p,
              recipes: p.recipes.some((r) => r.id === recipe.id)
                ? p.recipes.map((r) => (r.id === recipe.id ? recipe : r))
                : [...p.recipes, recipe],
            }))
            setOpen('')
            toast('Recipe saved')
          }}
        />
      )}
    </section>
  )
}

function RecipeSheet({
  recipeId,
  recipes,
  byCode,
  onClose,
  onSave,
}: {
  recipeId?: string
  recipes: Recipe[]
  byCode: Map<string, Food>
  onClose: () => void
  onSave: (r: Recipe) => void
}) {
  const { today } = useApp()
  const existing = recipes.find((r) => r.id === recipeId)
  const [name, setName] = useState(existing?.name ?? '')
  const [parts, setParts] = useState(existing?.parts ?? [])
  const [cooked, setCooked] = useState(existing?.cookedGrams ? String(existing.cookedGrams) : '')
  const [portions, setPortions] = useState(String(existing?.portions ?? 2))
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const rawGrams = parts.reduce((n, p) => n + p.grams, 0)
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return [] as Food[]
    return [...byCode.values()].filter((f) => f.group >= 0 && f.name.toLowerCase().includes(q)).slice(0, 6)
  }, [query, byCode])
  const draft: Recipe | undefined =
    parts.length > 0 && name.trim()
      ? {
          id: existing?.id ?? 'tmp',
          name: name.trim().slice(0, 120),
          parts,
          rawGrams,
          ...(Number(cooked) > 0 ? { cookedGrams: Number(cooked) } : {}),
          portions: Math.max(1, Math.min(40, Math.round(Number(portions) || 1))),
          created: existing?.created ?? today,
        }
      : undefined
  const preview = draft ? recipeNutrients({ ...draft, id: draft.id }, byCode) : undefined

  function save() {
    if (!draft) return setError('Add a name and at least one ingredient.')
    if (parts.some((p) => !(p.grams > 0 && p.grams <= 5000))) return setError('Each ingredient needs a weight in grams.')
    onSave({ ...draft, id: existing?.id ?? newId(), created: existing?.created ?? today })
  }

  return (
    <Sheet title={existing ? 'Edit recipe' : 'New recipe'} className="recipe-sheet">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <label>
          Recipe name
          <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Dal tadka" required />
        </label>
        <label>
          Add an ingredient
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the offline library, e.g. lentils"
            aria-label="Search ingredients"
          />
        </label>
        {candidates.length > 0 && (
          <ul className="ingredient-options">
            {candidates.map((f) => (
              <li key={f.code}>
                <button
                  type="button"
                  onClick={() => {
                    setParts([...parts, { code: f.code, grams: 100 }])
                    setQuery('')
                  }}
                >
                  {f.name}
                </button>
              </li>
            ))}
          </ul>
        )}
        {parts.length > 0 && (
          <fieldset className="recipe-parts">
            <legend>Ingredients and grams</legend>
            {parts.map((p, i) => (
              <div className="row" key={i}>
                <span>{byCode.get(p.code)?.name ?? p.code}</span>
                <input
                  type="number"
                  min={1}
                  max={5000}
                  aria-label={`${byCode.get(p.code)?.name ?? p.code} grams`}
                  value={p.grams}
                  onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, grams: Number(e.target.value) } : x)))}
                />
                <button
                  type="button"
                  aria-label={`Remove ${byCode.get(p.code)?.name ?? p.code}`}
                  onClick={() => setParts(parts.filter((_, j) => j !== i))}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
            <p className="fine-note">Raw total: {precision(rawGrams, 0)} g</p>
          </fieldset>
        )}
        <label>
          Cooked weight in grams (optional)
          <input
            type="number"
            min={1}
            max={50000}
            inputMode="numeric"
            value={cooked}
            placeholder={rawGrams ? String(precision(rawGrams, 0)) : 'e.g. 900'}
            onChange={(e) => setCooked(e.target.value)}
          />
        </label>
        <p className="hint">
          Water boils off and rice swells, so the cooked dish rarely weighs what the raw ingredients did. Leaving this
          blank means the cooked weight is the raw weight, and the screen says so.
        </p>
        <label>
          Portions the cooked dish makes
          <input
            type="number"
            min={1}
            max={40}
            inputMode="numeric"
            value={portions}
            onChange={(e) => setPortions(e.target.value)}
          />
        </label>
        {draft && preview && (
          <div className="nutrition-box">
            <div className="spread">
              <span>One portion</span>
              <strong>
                {precision(portionGrams(draft), 0)} g · {precision(scale(preview.nut, portionGrams(draft)).kcal, 0)} kcal
              </strong>
            </div>
            <small>
              Cooked yield {draft.cookedGrams ? `${precision(draft.cookedGrams, 0)} g from ${precision(draft.rawGrams, 0)} g raw` : 'same as raw (no cooked weight entered)'}
            </small>
            {preview.partial.size > 0 && <p className="hint">Nutrients missing from the source data stay unlisted.</p>}
          </div>
        )}
        {!byCode.size && <p className="hint">The offline food library is still loading.</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-footer">
          <Button tone="text" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save recipe</Button>
        </div>
      </form>
    </Sheet>
  )
}

// ----------------------------------------------------------------- plan ---
export function MealPlanCard({ day }: { day: string }) {
  const { plan, mutate } = useMealPlan()
  const { data, update, open, toast, sample } = useApp()
  const catalogue = useCatalogue()
  const byCode = useMemo(() => byCodeMap(data.diet.foods, catalogue), [data.diet.foods, catalogue])
  const dayPlan = plan.plan.find((d) => d.day === day)
  const [slotMeal, setSlotMeal] = useState<Meal>('Breakfast')
  const [pickRecipe, setPickRecipe] = useState('')

  function addSlot() {
    if (!pickRecipe) return
    const slot: PlanSlot = { meal: slotMeal, recipeId: pickRecipe, portions: 1 }
    mutate((p) => {
      const others = p.plan.filter((d) => d.day !== day)
      const current = p.plan.find((d) => d.day === day) ?? { day, slots: [] }
      return { ...p, plan: [...others, { day, slots: [...current.slots, slot] }] }
    })
  }

  function logSlot(slot: PlanSlot) {
    const recipe = slot.recipeId ? plan.recipes.find((r) => r.id === slot.recipeId) : undefined
    if (slot.recipeId) {
      if (!recipe) return
      const food = recipeAsFood(recipe, byCode)
      if (!food) return
      const portions = Math.max(1, slot.portions ?? 1)
      update((d) => {
        const existing = d.diet.foods.some((f) => f.code === food.code)
        const entry = { id: newId(), day, meal: slot.meal, code: food.code, grams: precision(food.portions[0][1] * portions, 2), portion: 0 }
        return {
          ...d,
          diet: {
            ...d.diet,
            foods: existing ? d.diet.foods.map((f) => (f.code === food.code ? food : f)) : [...d.diet.foods, food],
            entries: [...d.diet.entries, entry],
          },
        }
      })
      toast(`Logged ${portions} portion${portions === 1 ? '' : 's'} of ${recipe.name}`)
    } else if (slot.code && slot.grams) {
      const food = byCode.get(slot.code)
      if (!food) return
      update((d) => ({
        ...d,
        diet: {
          ...d.diet,
          foods: d.diet.foods.some((f) => f.code === food.code) ? d.diet.foods : [...d.diet.foods, food],
          entries: [...d.diet.entries, { id: newId(), day, meal: slot.meal, code: slot.code!, grams: slot.grams! }],
        },
      }))
      toast(`Logged ${food.name}`)
    }
  }

  return (
    <section className="card meal-plan-card">
      <CardTitle icon={BookOpen} tone="green" title={`Meal plan · ${formatDate(day, { month: 'short', day: 'numeric' })}`} />
      {dayPlan?.slots.length ? (
        <ul className="plan-slots">
          {dayPlan.slots.map((s, i) => {
            const recipe = s.recipeId ? plan.recipes.find((r) => r.id === s.recipeId) : undefined
            const portions = Math.max(1, s.portions ?? 1)
            return (
              <li key={i}>
                <span>
                  <strong>{s.meal}</strong> · {recipe ? `${recipe.name}${portions > 1 ? ` × ${portions}` : ''}` : byCode.get(s.code ?? '')?.name ?? 'Food'}
                </span>
                {!sample && (
                  <span className="row">
                    <button className="link small" onClick={() => logSlot(s)}>
                      Log it
                    </button>
                    <button
                      aria-label="Remove planned meal"
                      onClick={() =>
                        mutate((p) => ({
                          ...p,
                          plan: p.plan
                            .map((d) => (d.day === day ? { ...d, slots: d.slots.filter((_, j) => j !== i) } : d))
                            .filter((d) => d.slots.length),
                        }))
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="subtle">Nothing planned for this day yet. Pick a recipe and a meal to plan it.</p>
      )}
      {!sample && (
        <div className="row plan-add">
          <select aria-label="Meal for the planned dish" value={slotMeal} onChange={(e) => setSlotMeal(e.target.value as Meal)}>
            {meals.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <select aria-label="Recipe to plan" value={pickRecipe} onChange={(e) => setPickRecipe(e.target.value)}>
            <option value="">Choose a recipe…</option>
            {plan.recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <Button tone="pale" className="small" onClick={addSlot} disabled={!pickRecipe}>
            <Plus size={15} /> Plan it
          </Button>
          <button className="link small" onClick={() => open({ kind: 'food', day })}>
            Or add food
          </button>
        </div>
      )}
    </section>
  )
}

export function useGrocerySummary(days: string[]) {
  const { data } = useApp()
  const catalogue = useCatalogue()
  const byCode = useMemo(() => byCodeMap(data.diet.foods, catalogue), [data.diet.foods, catalogue])
  const plan = data.life?.mealPlan ?? freshMealPlan()
  const dayset = new Set(days)
  const planned = plan.plan.filter((d) => dayset.has(d.day))
  return { items: groceryList(planned as MealPlanDay[], plan.recipes, byCode), plan }
}

export function GroceryListCard({ days }: { days: string[] }) {
  const { items } = useGrocerySummary(days)
  return (
    <section className="card grocery-card">
      <CardTitle icon={ListChecks} tone="orange" title="Grocery list" />
      {!items.length ? (
        <p className="subtle">Plan a meal to build a grocery list from its ingredients.</p>
      ) : (
        <>
          <ul className="grocery-list">
            {items.map((i) => (
              <li key={i.code}>
                <label>
                  <input type="checkbox" />
                  <span>{i.name}</span>
                </label>
                <small>
                  {precision(i.grams, 0)} g{i.from.includes('recipe') ? ' · from recipes' : ''}
                </small>
              </li>
            ))}
          </ul>
          <p className="hint small">
            Quantities come from the ingredients of the planned recipes between{' '}
            {formatDate(days[0], { month: 'short', day: 'numeric' })} and{' '}
            {formatDate(days[days.length - 1], { month: 'short', day: 'numeric' })}. Yields are estimates; buy to the
            nearest packet.
          </p>
        </>
      )}
    </section>
  )
}

export function WaterGoalCard({ day }: { day: string }) {
  const { plan, mutate } = useMealPlan()
  const { data, update, toast, sample } = useApp()
  const goal = data.goals.water || 2000
  // The diary's own water figure and the plan's sips are separate: the plan
  // records what was added here, and the health log keeps anything imported.
  const planned = waterFor(plan, day)
  return (
    <section className="card water-goal-card">
      <CardTitle icon={Droplets} tone="blue" title="Water goal" />
      <div className="spread">
        <strong>{planned} ml</strong>
        <span className="subtle">of {goal} ml planned</span>
      </div>
      <Progress total={goal} value={planned} tone="blue" />
      {!sample && (
        <div className="chips">
          {[250, 500].map((ml) => (
            <Button
              key={ml}
              tone="pale"
              className="small"
              onClick={() => {
                mutate((p) => addWater(p, day, ml))
                toast(`Added ${ml} ml`)
              }}
            >
              +{ml} ml
            </Button>
          ))}
          <Button
            tone="text"
            className="small"
            onClick={() => {
              mutate((p) => addWater(p, day, -250))
              toast('Removed 250 ml')
            }}
          >
            −250 ml
          </Button>
          <Button
            tone="text"
            className="small"
            onClick={() => {
              const now = waterFor(plan, day)
              update((d) => {
                const current = d.health[day]?.water || 0
                return { ...d, health: { ...d.health, [day]: { ...d.health[day], water: current + Math.max(0, now) } } }
              })
              mutate((p) => ({ ...p, water: { ...p.water, [day]: 0 } }))
              toast('Moved today’s water into the health log')
            }}
            disabled={planned <= 0}
          >
            Move to health log
          </Button>
        </div>
      )}
      <p className="hint small">
        The target is the same daily water goal set in Settings. Nothing here changes the water already in your health
        log unless you press “Move to health log”.
      </p>
    </section>
  )
}
