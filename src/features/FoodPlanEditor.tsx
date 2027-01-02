import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronRight, Search, Trash2 } from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { labelNut, meals, precision, scale, searchFoods, type Food, type Meal } from '../lib/food.ts'
import { foodSource } from '../lib/foodPresentation.ts'
import { newId } from '../lib/model.ts'
import { cookedGrams, portionGrams, recipeAsFood, type PlanSlot, type Recipe } from '../lib/mealPlan.ts'
import { validQuantity } from '../lib/foodKitchen.ts'
import { FoodArt, FoodPlate } from './FoodArt.tsx'

// Open directly on the editor for keyboard and screen reader users.
// Focusing a form leaves the phone keyboard closed until a field is chosen.
function useEditor() {
  const ref = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const form = ref.current
    if (!form) return
    const section = form.closest('section')
    form.focus({ preventScroll: true })
    form.scrollIntoView({ block: 'start' })
    return () => {
      if (!section) return
      requestAnimationFrame(() => {
        if (!section.isConnected || document.activeElement !== document.body) return
        section.querySelector<HTMLElement>('button:not([disabled])')?.focus({ preventScroll: true })
      })
    }
  }, [])
  return ref
}
type Menu = { catalogue: Food[]; menu: Map<string, Food> }
export function FindIngredient({
  catalogue,
  pick,
  label,
}: {
  catalogue: Food[]
  pick: (food: Food) => void
  label: string
}) {
  const { data } = useApp()
  const [query, search] = useState('')
  const [shown, show] = useState(0)
  const list = useMemo(() => searchFoods(query, data.diet, catalogue), [query, catalogue, data.diet])
  const start = Math.max(0, Math.min(shown, list.length - 1))
  return (
    <div className="db-food-chooser">
      <label className="food-question">
        <Search size={17} aria-hidden />
        <input
          type="search"
          aria-label={label}
          placeholder="Food name or FDC number"
          maxLength={90}
          value={query}
          onChange={(e) => {
            search(e.target.value)
            show(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault()
          }}
        />
      </label>
      {list.length > 0 ? (
        <>
          <div className="db-choices">
            {list.slice(start, start + 4).map((f) => (
              <button type="button" key={f.code} onClick={() => pick(f)}>
                <FoodArt food={f} />
                <span>
                  <strong>{f.name}</strong>
                  <small>
                    {foodSource(f)} · {labelNut(f.nut, 'kcal')}/100 g
                  </small>
                </span>
                <ChevronRight aria-hidden size={15} />
              </button>
            ))}
          </div>
          {list.length > 4 && (
            <div className="db-food-pager">
              <Button tone="text" disabled={!start} onClick={() => show(Math.max(0, start - 4))}>
                Back
              </Button>
              <span>
                {start + 1}–{Math.min(list.length, start + 4)} / {list.length}
              </span>
              <Button tone="text" disabled={start + 4 >= list.length} onClick={() => show(start + 4)}>
                More
              </Button>
            </div>
          )}
        </>
      ) : (
        <p role="status">No matching food. You can add the package label through Custom food in the diary.</p>
      )}
    </div>
  )
}

export function RecipeEditor({
  current,
  catalogue,
  menu,
  save,
  cancel,
}: Menu & {
  current?: Recipe
  save: (recipe: Recipe) => boolean
  cancel: () => void
}) {
  const { today } = useApp()
  const editor = useEditor()
  const [id] = useState(() => current?.id ?? newId())
  const [name, title] = useState(current?.name ?? '')
  const [parts, setParts] = useState(
    () => current?.parts.map((p) => ({ code: p.code, grams: String(p.grams), id: newId() })) ?? [],
  )
  const [cooked, weigh] = useState(current?.cookedGrams === undefined ? '' : String(current.cookedGrams))
  const [count, divide] = useState(String(current?.portions ?? 1))
  const [adding, add] = useState(!current)
  const [error, warn] = useState('')
  const raw = precision(
    parts.reduce((n, p) => n + Number(p.grams), 0),
    4,
  )
  const recipe: Recipe = {
    id,
    name: name.trim(),
    parts: parts.map((p) => ({ code: p.code, grams: Number(p.grams) })),
    rawGrams: raw,
    ...(cooked ? { cookedGrams: Number(cooked) } : {}),
    portions: Number(count),
    created: current?.created ?? today,
  }
  const correct =
    recipe.parts.every((p) => validQuantity(p.grams, 5000)) &&
    (!cooked || validQuantity(+cooked)) &&
    Number.isInteger(+count) &&
    +count >= 1 &&
    +count <= 40
  const preview = correct ? recipeAsFood({ ...recipe, name: recipe.name || 'Recipe' }, menu) : undefined
  const selected = parts.flatMap((p) => menu.get(p.code) ?? [])
  function submit() {
    if (!recipe.name || !preview)
      return warn(
        'Enter a name, at least one measured ingredient and 1 to 40 portions. Check that all weights are valid and every source is available.',
      )
    if (!save(recipe))
      return warn(
        'Check the yield and planned portions. Each serving must fit in the diary and the recipe book has room for 500 dishes.',
      )
    cancel()
  }
  return (
    <form
      className="form db-plan-editor"
      aria-label="Cooked recipe"
      ref={editor}
      tabIndex={-1}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <div className="db-food-heading">
        <FoodPlate foods={selected} />
        <div>
          <h3>{current ? 'Edit recipe' : 'New recipe'}</h3>
          <p className="hint">
            Choose the preparation that matches each weight. Include any oil or sauce you want to count.
          </p>
        </div>
      </div>
      <label>
        Recipe name
        <input
          value={name}
          maxLength={120}
          required
          placeholder="e.g. Family dal"
          onChange={(e) => title(e.target.value)}
        />
      </label>
      {parts.map((p, i) => {
        const food = menu.get(p.code)
        return (
          <div key={p.id} className="db-part-line">
            <div>
              {food && <FoodArt food={food} />}
              <span>
                <strong>{food?.name ?? 'Unavailable ingredient'}</strong>
                <small>{food ? foodSource(food) : 'Remove or replace this ingredient before saving.'}</small>
              </span>
              <IconButton
                label={'Remove ingredient ' + (i + 1)}
                onClick={() => setParts(parts.filter((row) => row.id !== p.id))}
              >
                <Trash2 size={16} />
              </IconButton>
            </div>
            <label>
              Ingredient {i + 1} weight (g)
              <input
                aria-label={'Ingredient ' + (i + 1) + ' weight (g)'}
                required
                type="number"
                min=".001"
                step=".001"
                max="5000"
                inputMode="decimal"
                placeholder="Grams"
                value={p.grams}
                onChange={(e) =>
                  setParts(parts.map((row) => (row.id === p.id ? { ...row, grams: e.target.value } : row)))
                }
              />
            </label>
            {food && food.portions[0] && (
              <Button
                tone="text"
                onClick={() =>
                  setParts(
                    parts.map((row) =>
                      row.id === p.id ? { ...row, grams: String(food.portions[0][1]) } : row,
                    ),
                  )
                }
              >
                Use {food.portions[0][0]} · {food.portions[0][1]} g
              </Button>
            )}
          </div>
        )
      })}
      {adding && parts.length < 40 ? (
        <FindIngredient
          catalogue={catalogue}
          label="Find an ingredient"
          pick={(f) => {
            setParts([...parts, { id: newId(), code: f.code, grams: '' }])
            add(false)
            warn('')
          }}
        />
      ) : (
        <Button tone="soft" disabled={parts.length >= 40} onClick={() => add(true)}>
          Add ingredient
        </Button>
      )}
      <div className="columns">
        <label>
          Cooked weight (g)
          <input
            type="number"
            inputMode="decimal"
            step=".001"
            min=".001"
            max="50000"
            placeholder="Optional"
            value={cooked}
            onChange={(e) => weigh(e.target.value)}
          />
        </label>
        <label>
          Portions made
          <input
            type="number"
            inputMode="numeric"
            step="1"
            min="1"
            max="40"
            required
            value={count}
            onChange={(e) => divide(e.target.value)}
          />
        </label>
      </div>
      <p className="hint">
        Ingredients weigh {raw} g in all. Leave cooked weight blank to use that weight. Changing yield affects
        concentration, while the ingredient totals stay the same.
      </p>
      {preview && (
        <div className="db-plan-estimate" role="status">
          <strong>One portion · {precision(portionGrams(recipe), 3)} g</strong>
          <span>
            {labelNut(scale(preview.nut, portionGrams(recipe)), 'kcal')} ·{' '}
            {labelNut(scale(preview.nut, portionGrams(recipe)), 'protein')} protein
          </span>
          <small>
            Batch · {cookedGrams(recipe)} g · {labelNut(scale(preview.nut, cookedGrams(recipe)), 'kcal')}. A
            dash means one or more ingredients lack that value.
          </small>
        </div>
      )}
      {current && (
        <p className="hint">
          Changes apply to planned portions. Foods already logged keep their original nutrition.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="db-actions">
        <Button tone="text" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit">
          <Check size={16} />
          Save dish
        </Button>
      </div>
    </form>
  )
}

export function SlotEditor({
  recipes,
  initial,
  preset,
  menu,
  catalogue,
  cancel,
  save,
}: Menu & {
  recipes: Recipe[]
  initial?: PlanSlot
  preset?: string
  cancel: () => void
  save: (slot: PlanSlot) => boolean
}) {
  const editor = useEditor()
  const [meal, pickMeal] = useState<Meal>(initial?.meal ?? 'Breakfast')
  const [code, setCode] = useState(initial?.code ?? '')
  const [recipeId, pickRecipe] = useState(initial?.recipeId ?? preset ?? '')
  const [amount, change] = useState(
    initial ? String(initial.recipeId ? (initial.portions ?? 1) : initial.grams) : preset ? '1' : '',
  )
  const [error, warn] = useState('')
  const recipe = recipes.find((r) => r.id === recipeId)
  const source = recipe ? recipeAsFood(recipe, menu) : menu.get(code)
  const grams = recipe ? portionGrams(recipe) * Number(amount) : Number(amount)
  const valid = !!source && validQuantity(+amount, 10000) && grams >= 0.001 && grams <= 10000
  const pick = (f: Food) => {
    setCode(f.code)
    pickRecipe('')
    change('')
    warn('')
  }
  function submit() {
    if (!valid || !source) return warn('Choose a food and a positive amount up to 10,000 g in total.')
    const slot = recipe ? { meal, recipeId, portions: Number(amount) } : { meal, code, grams: Number(amount) }
    if (!save(slot))
      return warn('This plan cannot fit another item. Check the quantities and the 12-item daily limit.')
    cancel()
  }
  return (
    <form
      className="form db-plan-editor"
      aria-label="Planned meal"
      ref={editor}
      tabIndex={-1}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label>
        Meal slot
        <select value={meal} onChange={(e) => pickMeal(e.target.value as Meal)}>
          {meals.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      {!!recipes.length && (
        <label>
          Saved dish
          <select
            value={recipeId}
            onChange={(e) => {
              pickRecipe(e.target.value)
              setCode('')
              change(e.target.value ? '1' : '')
              warn('')
            }}
          >
            <option value="">Choose a food instead</option>
            {recipes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} · {precision(portionGrams(r), 3)} g per portion
              </option>
            ))}
          </select>
        </label>
      )}
      {!source && recipe ? (
        <p role="alert">Ingredients unavailable. Review this recipe before planning it.</p>
      ) : !source ? (
        <FindIngredient catalogue={catalogue} pick={pick} label="Find a food to plan" />
      ) : (
        <>
          <div className="db-food-heading">
            <FoodPlate foods={recipe ? recipe.parts.flatMap((p) => menu.get(p.code) ?? []) : [source]} />
            <div>
              <strong>{source.name}</strong>
              <p className="hint">{foodSource(source)}</p>
              <Button
                tone="text"
                onClick={() => {
                  setCode('')
                  pickRecipe('')
                  change('')
                }}
              >
                Change food
              </Button>
            </div>
          </div>
          <label>
            {recipe ? 'Planned portions' : 'Planned weight (g)'}
            <input
              type="number"
              inputMode="decimal"
              step=".001"
              min=".001"
              max="10000"
              required
              value={amount}
              onChange={(e) => change(e.target.value)}
              placeholder={recipe ? 'Portions' : 'Grams'}
            />
          </label>
          {!recipe && source.portions.length > 0 && (
            <label>
              Use a listed measure
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) change(e.target.value)
                }}
              >
                <option value="">Select a serving</option>
                {source.portions.map(([name, g], i) => (
                  <option key={i} value={g}>
                    {name} · {g} g
                  </option>
                ))}
              </select>
            </label>
          )}
          {valid && (
            <p className="db-plan-estimate">
              {precision(grams, 4)} g · {labelNut(scale(source.nut, grams), 'kcal')} estimated. Scheduling
              this does not add it to your diary.
            </p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="db-actions">
        <Button tone="text" onClick={cancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!valid}>
          {initial ? 'Save planned meal' : 'Add to plan'}
        </Button>
      </div>
    </form>
  )
}
