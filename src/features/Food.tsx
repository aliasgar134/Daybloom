import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Coffee,
  Croissant,
  Heart,
  Moon,
  Plus,
  Search,
  Settings2,
  Sun,
  Utensils,
} from 'lucide-react'
import { useApp, type Panel } from '../lib/context.tsx'
import { freshKitchen } from '../lib/foodKitchen.ts'
import { WaterGoalCard } from './FoodWater.tsx'
import { FavouritesCard } from './Favourites.tsx'
import {
  Button,
  CardTitle,
  DateSwitch,
  DeleteControl,
  Empty,
  IconButton,
  LinkButton,
  Segments,
  Sheet,
  SymbolTile,
} from '../components/common.tsx'
import {
  diary,
  keys,
  labelNut,
  levels,
  validFood,
  mealNow,
  meals,
  nutrients,
  precision,
  references,
  rememberFood,
  scale,
  searchFoods,
  servingLabel,
  sumNutrition,
  validProfile,
  type Food,
  type Meal,
  type Nutrient,
  type Nutrition,
  type NutritionProfile,
} from '../lib/food.ts'
import { newId } from '../lib/model.ts'
import { composeFood } from '../lib/food.ts'
import { loadCatalogue } from '../lib/catalog.ts'
import { offset, clock } from '../lib/dates.ts'
import { intervalChange, mealInterval, allowedInterval } from '../lib/foodIntervals.ts'
import type { TimeBlock } from '../lib/life.ts'
import { FoodArt, FoodPlate, FoodTile } from './FoodArt.tsx'
import { FoodReport, Energy, MiniNutrients, NutrientList } from './FoodProgress.tsx'
import {
  filterFoods,
  foodGroups,
  foodSource,
  preparations,
  thumbPageSize,
  type FoodGroup,
  type Preparation,
} from '../lib/foodPresentation.ts'
import { adultBmi, detailedAmount, kiloJoules } from '../lib/foodReport.ts'
import {
  canSaveMeal,
  canStoreFood,
  putMeal,
  restoreMeal,
  undoMeal,
  validFoodDay,
} from '../lib/foodChanges.ts'
import './foodDiary.css'

const MealPlanner = lazy(() =>
  import('./MealPlanning.tsx').catch(() => ({
    default: () => (
      <p className="card" role="alert">
        The planner could not open. Your journal is unchanged. Close and reopen Daybloom to reload the local
        app files.
      </p>
    ),
  })),
)
const mealIcons = { Breakfast: Croissant, Lunch: Sun, Dinner: Moon, Snack: Coffee }
const tints = { Breakfast: 'orange', Lunch: 'green', Dinner: 'purple', Snack: 'coral' }
const views = [
  ['diary', 'Diary'],
  ['plan', 'Plan & shop'],
  ['report', 'History'],
] as const
type Result = ReturnType<typeof diary>
function Meals({ day, result }: { day: string; result: Result }) {
  const { data, open, today, update, toast } = useApp()
  const earlier = diary(data.diet, offset(day, -1))
  const intervals = new Map<string, TimeBlock>()
  for (const b of data.life?.blocks ?? [])
    if (b.kind === 'meal' && b.day === day && b.refId && !intervals.has(b.refId)) intervals.set(b.refId, b)
  function repeat(meal: Meal) {
    const copies = earlier.items
      .filter((i) => i.entry.meal === meal)
      .map(({ entry }) => ({ ...entry, day, id: newId() }))
    if (data.diet.entries.length + copies.length > 90000) {
      toast('There is no room for the whole meal. No changes made.')
      return
    }
    const ids = new Set(copies.map((c) => c.id))
    update((d) => ({ ...d, diet: { ...d.diet, entries: [...d.diet.entries, ...copies] } }))
    toast(meal + ' copied', () =>
      update((d) => ({
        ...d,
        diet: { ...d.diet, entries: d.diet.entries.filter((t) => !ids.has(t.id)) },
      })),
    )
  }
  return (
    <section className="card info-card daily-meals">
      <CardTitle icon={Utensils} tone="orange" title={day === today ? 'Today’s meals' : 'Meals'} />
      {meals.map((meal) => {
        const entries = result.items.filter((i) => i.entry.meal === meal)
        const { totals } = sumNutrition(entries.map((i) => i.nut))
        const add = () => open({ kind: 'food', day, meal })
        return (
          <div className="meal" key={meal}>
            <div className="meal-head">
              <SymbolTile icon={mealIcons[meal]} tone={tints[meal]} size={18} />
              <h3>{meal}</h3>
              <span>{labelNut(totals, 'kcal')}</span>
              <IconButton label={'Add to ' + meal} className="outlined" onClick={add}>
                <Plus size={17} />
              </IconButton>
            </div>
            {entries.map(({ entry, food, nut }) => (
              <button
                key={entry.id}
                className="list-line db-meal-line"
                onClick={() => open({ kind: 'food', entry })}
              >
                <FoodArt food={food} />
                <span>
                  <strong>{food.name}</strong>
                  <small>{servingLabel(entry, food)}</small>
                  {intervals.has(entry.id) && (
                    <small>
                      {clock(intervals.get(entry.id)!.start)} – {clock(intervals.get(entry.id)!.end)} ·
                      entered
                    </small>
                  )}
                </span>
                <strong>{labelNut(nut, 'kcal')}</strong>
                <ChevronRight size={15} />
              </button>
            ))}
            {!entries.length && (
              <div className="row-actions-inline">
                <LinkButton arrow={false} onClick={add}>
                  Add food
                </LinkButton>
                {earlier.items.some((i) => i.entry.meal === meal) && (
                  <LinkButton arrow={false} onClick={() => repeat(meal)}>
                    Repeat previous day
                  </LinkButton>
                )}
              </div>
            )}
            {entries.length > 1 && (
              <div className="row-actions-inline">
                <LinkButton arrow={false} onClick={() => open({ kind: 'recipe', day, meal })}>
                  <BookOpen size={14} />
                  Save as recipe
                </LinkButton>
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
export function FoodPage() {
  const { data, open, today, sample, navigate } = useApp()
  const [picked, setDay] = useState('')
  const day = picked || today
  const { diet } = data
  const result = diary(diet, day)
  const [sources, setSources] = useState(false)
  const [view, selectView] = useState<(typeof views)[number][0]>('diary')
  const [planDate, selectDate] = useState('')
  const [kitchen, setKitchen] = useState(freshKitchen)
  function pick(d: string) {
    setDay(d === today ? '' : d)
    selectView('diary')
  }
  return (
    <div className="page nutrition db-food-page">
      <header className="page-head">
        <div>
          <h1>Food diary</h1>
          <p>{sample ? 'Sample meals and nutrition profile' : 'Meals, portions and nutrients'}</p>
        </div>
        <Button onClick={() => open({ kind: 'food', day })}>
          <Plus size={17} />
          Add food
        </Button>
      </header>
      {view !== 'plan' && (
        <div className="toolbar spread">
          <DateSwitch
            value={day}
            onChange={(d) => {
              setDay(d === today ? '' : d)
              selectDate('')
            }}
          />
          <LinkButton onClick={() => navigate('health')}>Health</LinkButton>
        </div>
      )}
      <div className="db-diary-views">
        <Segments label="Food diary view" values={views} value={view} onChange={selectView} />
      </div>
      {view === 'plan' ? (
        <Suspense
          fallback={
            <p className="card" role="status">
              Opening your meal plan…
            </p>
          }
        >
          <MealPlanner day={planDate || day} choose={selectDate} kitchen={kitchen} setKitchen={setKitchen} />
        </Suspense>
      ) : view === 'report' ? (
        <FoodReport day={day} pick={pick} />
      ) : (
        <div className="page-grid">
          <div className="stack">
            <Energy day={day} result={result} profile={diet.profile} />
            <Meals day={day} result={result} />
            <FavouritesCard day={day} />
          </div>
          <div className="stack">
            <WaterGoalCard key={day} day={day} />
            <NutrientList result={result} profile={diet.profile} />
            <section className="card info-card">
              <CardTitle icon={BookOpen} tone="purple" title="About the numbers" />
              <p className="subtle">
                Use the weight and preparation that match your meal. Oils, salt and brands can change the
                values. You can also enter the numbers from your own label.
              </p>
              <button className="fine-toggle" aria-expanded={sources} onClick={() => setSources(!sources)}>
                How are these estimates made?
              </button>
              {sources && (
                <p className="fine-note">
                  The offline library uses USDA FoodData Central, SR Legacy, April 2018. Look up a food by its
                  FDC number or name. Values per 100 g are scaled to your portion before rounding. Our recipe
                  examples add up the listed ingredients only. Daily references use US and Canadian dietary
                  guidance, including the 2023 energy equations. Needs vary, especially with medical
                  conditions, pregnancy or breastfeeding.
                </p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  )
}

type FoodPanel = Extract<Panel, { kind: 'food' }>
const filters = [
  ['all', 'All'],
  ['recent', 'Recent'],
  ['favorites', 'Favourites'],
  ['custom', 'Mine'],
] as const
export function FoodSheet(props: FoodPanel) {
  const { data, update, close, now, today, toast } = useApp()
  const { entry } = props
  const { diet } = data
  const previousTime = mealInterval(data, entry)
  const [start, changeStart] = useState(previousTime?.start ?? '')
  const [end, changeEnd] = useState(previousTime?.end ?? '')
  const [day, setDay] = useState(entry?.day || props.day || today)
  const [meal, setMeal] = useState<Meal>(entry?.meal || props.meal || mealNow(now))
  const [query, setQuery] = useState(props.query || '')
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all')
  const [current, choose] = useState<Food | undefined>(() => diet.foods.find((f) => f.code === entry?.code))
  const [catalog, load] = useState<Food[]>([])
  const [fetchError, setError] = useState(false)
  const [custom, setCustom] = useState(false)
  const [group, changeGroup] = useState<FoodGroup | ''>('')
  const [state, changeState] = useState<Preparation | ''>('')
  const [page, setPage] = useState(0)
  const [expanded, expand] = useState(false)
  const results = useRef<HTMLDivElement>(null)
  const committed = useRef(false)
  const [error, warn] = useState('')
  const [init] = useState(() =>
    entry?.portion === undefined ? 1 : precision(entry.grams / current!.portions[entry.portion][1], 4),
  )
  const [amount, setAmount] = useState(String(entry?.portion === undefined ? entry?.grams || 1 : init))
  const [unit, setUnit] = useState<number>(entry?.portion ?? -1)
  const [more, showMore] = useState(false)
  const [draft, setDraft] = useState<Food>()
  const [request, retry] = useState(0)
  useEffect(() => {
    let alive = true
    loadCatalogue()
      .then((foods) => {
        if (alive) load(foods)
      })
      .catch(() => {
        if (alive) setError(true)
      })
    return () => {
      alive = false
    }
  }, [request])
  const collection = useMemo(() => searchFoods(query, diet, catalog, filter), [query, diet, catalog, filter])
  const matches = useMemo(() => filterFoods(collection, group, state), [collection, group, state])
  const pages = Math.ceil(matches.length / thumbPageSize)
  const visible = Math.max(0, Math.min(pages - 1, page))
  const from = visible * thumbPageSize
  function showPage(n = 0, focus = false) {
    setPage(n)
    if (results.current) {
      results.current.scrollTop = 0
      if (focus) results.current.focus()
    }
  }
  function resetFilters() {
    setFilter('all')
    changeGroup('')
    changeState('')
    showPage()
  }
  function select(food: Food) {
    const useGrams = props.grams || !food.portions.length
    warn('')
    choose(food)
    setAmount(String(props.qty || (useGrams ? 100 : 1)))
    setUnit(useGrams ? -1 : 0)
    showMore(false)
  }
  function toggle(food: Food) {
    if (!canStoreFood(diet, food)) {
      warn('There is no space for another saved food. Existing entries are unchanged.')
      return
    }
    update((d) => {
      const saved = rememberFood(d.diet, food)
      const favorites = saved.favorites.includes(food.code)
        ? saved.favorites.filter((c) => c !== food.code)
        : [...saved.favorites, food.code]
      return { ...d, diet: { ...saved, favorites } }
    })
  }
  if (custom)
    return (
      <CustomFood
        key="custom"
        name={query}
        draft={draft}
        back={() => setCustom(false)}
        select={(food) => {
          setCustom(false)
          setDraft(food)
          select(food)
        }}
      />
    )
  if (!current)
    return (
      <Sheet key="list" title={entry ? 'Replace food' : 'Add food'} className="food-sheet">
        <div className="form food-search">
          <div className="food-question">
            <Search size={18} />
            <input
              type="search"
              placeholder="Search rice, roti, eggs…"
              aria-label="Search foods"
              maxLength={90}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                showPage()
              }}
            />
          </div>
          <Segments
            label="Food collection"
            values={filters}
            value={filter}
            onChange={(f) => {
              setFilter(f)
              showPage()
            }}
          />
          <div className="db-food-filters" role="group" aria-label="Food type">
            {(
              [
                ['', 'All types'],
                ['recipes', 'Recipes'],
                ['fruit', 'Fruit'],
                ['beans', 'Pulses'],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={group === value && (!state || !!value)}
                onClick={() => {
                  changeGroup(value)
                  if (!value) changeState('')
                  showPage()
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="spread food-add">
            <button
              type="button"
              className="db-filter-toggle"
              onClick={() => expand(!expanded)}
              aria-expanded={expanded}
            >
              <Settings2 size={16} />
              Filters{group || state ? ' (' + (Number(!!group) + Number(!!state)) + ')' : ''}
            </button>
            <LinkButton
              arrow={false}
              onClick={() => {
                warn('')
                setDraft(undefined)
                setCustom(true)
              }}
            >
              <Plus size={15} /> Custom food
            </LinkButton>
          </div>
          {expanded && (
            <div className="columns db-food-refine">
              <label>
                Category
                <select
                  value={group}
                  onChange={(e) => {
                    changeGroup(e.target.value as FoodGroup | '')
                    showPage()
                  }}
                >
                  <option value="">All categories</option>
                  {Object.entries(foodGroups).map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Preparation
                <select
                  value={state}
                  onChange={(e) => {
                    changeState(e.target.value as Preparation | '')
                    showPage()
                  }}
                >
                  <option value="">Any preparation</option>
                  {preparations.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <div className="spread db-match-count">
            <span role="status">
              {query || group || state || filter !== 'all'
                ? matches.length + ' result' + (matches.length === 1 ? '' : 's')
                : 'Popular foods & recipes'}
              {state ? ' · ' + state : ''}
            </span>
            {(group || state || filter !== 'all') && (
              <button type="button" onClick={resetFilters}>
                Reset filters
              </button>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          {fetchError && (
            <p className="hint">
              Only saved and common foods are available.{' '}
              <button
                className="fine-toggle"
                onClick={() => {
                  setError(false)
                  retry(request + 1)
                }}
              >
                Retry loading the full list
              </button>
            </p>
          )}
          <div
            className="search-results db-search-results"
            tabIndex={0}
            role="region"
            aria-label="Food results"
            ref={results}
          >
            {matches.slice(from, from + thumbPageSize).map((food) => (
              <FoodTile
                key={food.code}
                food={food}
                favourite={diet.favorites.includes(food.code)}
                toggle={() => toggle(food)}
                select={() => select(food)}
              />
            ))}
            {!matches.length && (
              <Empty
                icon={Search}
                title={query ? 'No matching foods' : 'Nothing here yet'}
                body={
                  query
                    ? 'Try a shorter name, check All or enter your label.'
                    : filter === 'favorites'
                      ? 'Tap the heart next to a food to save it.'
                      : filter === 'custom'
                        ? 'Use Custom food to add a label.'
                        : 'Your last logged foods will appear here.'
                }
              />
            )}
            {pages > 1 && (
              <div className="db-food-pager">
                <Button tone="soft" disabled={!visible} onClick={() => showPage(visible - 1, true)}>
                  Previous
                </Button>
                <span>
                  {visible + 1} / {pages}
                </span>
                <Button
                  tone="soft"
                  disabled={visible + 1 >= pages}
                  onClick={() => showPage(visible + 1, true)}
                >
                  Next
                </Button>
              </div>
            )}
          </div>
          <p className="hint">
            USDA FoodData Central · SR Legacy ·{' '}
            {catalog.length
              ? '7,448 foods available offline'
              : fetchError
                ? 'Full list unavailable'
                : 'Loading full library…'}
            <br />
            {catalog.length ? 'Plus 20 example dishes. ' : ''}Pictures illustrate foods. Use the name and
            weight to check your portion.
          </p>
        </div>
      </Sheet>
    )
  const unchanged =
    entry &&
    entry.code === current.code &&
    unit === (entry.portion ?? -1) &&
    Number(amount) === (entry.portion === undefined ? entry.grams : init)
  const grams = unchanged
    ? entry.grams
    : precision(Number(amount) * (unit === -1 ? 1 : current.portions[unit][1]), 4)
  const valid = grams >= 0.001 && grams <= 10000 && Number(amount) > 0 && validFoodDay(day) && day <= today
  const nutrition = scale(current.nut, valid ? grams : 0)
  const fav = diet.favorites.includes(current.code)
  function save(food: Food) {
    if (!valid || committed.current) return
    const item = {
      id: entry?.id || newId(),
      day,
      meal,
      code: food.code,
      grams,
      portion: unit < 0 ? undefined : unit,
    }
    if (!canSaveMeal(diet, food, item, today, !!entry)) {
      warn('Check the date, portion and journal capacity. Your existing entries are unchanged.')
      return
    }
    const timed = !!(start || end)
    if (timed && !allowedInterval(start, end)) {
      warn('Enter both times, with the end later on the same day, or clear the interval.')
      return
    }
    const next: TimeBlock | undefined = timed
      ? { id: previousTime?.id ?? newId(), day, start, end, title: meal, kind: 'meal', refId: item.id }
      : undefined
    const windowChange = intervalChange(data, previousTime, next)
    if ((timed || previousTime) && !windowChange) {
      warn('The time block cannot be changed. Check your schedule before saving.')
      return
    }
    committed.current = true
    update((d) => {
      const nextDiet = putMeal(d.diet, food, item, today, entry)
      if (nextDiet === d.diet) return d
      const revised = windowChange?.apply(d) ?? d
      return windowChange && revised === d ? d : { ...revised, diet: nextDiet }
    })
    close()
    toast(entry ? 'Food updated' : meal + ' logged', () =>
      update((d) => {
        const diet = undoMeal(d.diet, item, entry)
        if (diet === d.diet) return d
        const revised = windowChange?.undo(d) ?? d
        return windowChange && revised === d ? d : { ...revised, diet }
      }),
    )
  }
  const erase = () => {
    if (!entry || committed.current) return
    const windowChange = intervalChange(data, previousTime, undefined)
    if (previousTime && !windowChange) {
      warn('This time block is locked. The diary entry was kept.')
      return
    }
    const position = diet.entries.findIndex((e) => e.id === entry.id)
    committed.current = true
    update((d) => {
      const diet = undoMeal(d.diet, entry)
      if (diet === d.diet) return d
      const revised = windowChange?.apply(d) ?? d
      return windowChange && revised === d ? d : { ...revised, diet }
    })
    close()
    toast('Food removed', () =>
      update((d) => {
        const diet = restoreMeal(d.diet, entry, position)
        if (diet === d.diet) return d
        const revised = windowChange?.undo(d) ?? d
        return windowChange && revised === d ? d : { ...revised, diet }
      }),
    )
  }
  return (
    <Sheet key="detail" title={entry ? 'Edit food' : 'Log food'} onBack={() => choose(undefined)}>
      <form
        className="form food-detail"
        onSubmit={(e) => {
          e.preventDefault()
          save(current)
        }}
      >
        <div className="db-food-heading">
          <FoodPlate foods={[current]} priority decorative />
          <div>
            <h3>{current.name}</h3>
            <p className="hint">{foodSource(current)}</p>
          </div>
          <IconButton
            label={fav ? 'Remove from favourites' : 'Add to favourites'}
            aria-pressed={fav}
            onClick={() => toggle(current)}
          >
            <Heart size={20} fill={fav ? 'currentColor' : 'none'} />
          </IconButton>
        </div>
        {current.recipe && (
          <p className="hint">
            {current.group === -1 ? 'Per portion' : 'Ingredients'} · {current.recipe}
          </p>
        )}
        <div className="columns">
          <label>
            Meal
            <select value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
              {meals.map((label) => (
                <option key={label}>{label}</option>
              ))}
            </select>
          </label>
          <label>
            Date
            <input
              type="date"
              required
              value={day}
              max={today}
              min="2000-01-01"
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
        </div>
        {data.life && (
          <details className="db-education db-interval">
            <summary>
              {previousTime
                ? 'Meal time · ' + clock(previousTime.start) + ' – ' + clock(previousTime.end)
                : 'Meal time (optional)'}
            </summary>
            <div className="columns">
              <label>
                Started
                <input type="time" value={start} onChange={(e) => changeStart(e.target.value)} />
              </label>
              <label>
                Finished
                <input type="time" value={end} onChange={(e) => changeEnd(e.target.value)} />
              </label>
            </div>
            <p className="hint">
              Both times are for the selected day. They save as a meal block linked to this entry.
            </p>
            {(start || end) && (
              <Button
                tone="text"
                onClick={() => {
                  changeStart('')
                  changeEnd('')
                  warn('')
                }}
              >
                Clear times
              </Button>
            )}
          </details>
        )}
        <div className="columns portions">
          <label>
            {unit === -1 ? 'Grams' : 'Servings'}
            <input
              value={amount}
              type="number"
              inputMode="decimal"
              step="any"
              required
              min={0.001}
              max={10000}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label>
            Portion
            <select
              value={unit}
              onChange={(e) => {
                const v = Number(e.target.value)
                setUnit(v)
                setAmount(String(v === -1 ? grams || 100 : 1))
              }}
            >
              {current.portions.map(([label, g], i) => (
                <option key={i} value={i}>
                  {label} ({g} g)
                </option>
              ))}
              <option value={-1}>Weight in grams</option>
            </select>
          </label>
        </div>
        <div className="db-quantity" role="group" aria-label={unit === -1 ? 'Quick grams' : 'Quick quantity'}>
          {(unit === -1 ? [25, 50, 100, 150, 200] : [0.25, 0.5, 1, 1.5, 2]).map((q) => (
            <button
              key={q}
              type="button"
              aria-pressed={Number(amount) === q}
              onClick={() => setAmount(String(q))}
            >
              {q}
              {unit === -1 ? ' g' : '×'}
            </button>
          ))}
        </div>
        {valid ? (
          <div className="nutrition-box">
            <div className="spread">
              <span>{precision(grams, 4)} g total</span>
              <strong>{labelNut(nutrition, 'kcal')}</strong>
            </div>
            <p className="hint">
              {precision(kiloJoules(nutrition.kcal), 1).toLocaleString('en-IN')} kJ · estimated from{' '}
              {labelNut(current.nut, 'kcal')} per 100 g
            </p>
            <MiniNutrients nut={nutrition} />
            <button
              type="button"
              className="fine-toggle"
              aria-expanded={more}
              onClick={() => showMore(!more)}
            >
              All nutrients
            </button>
            {more && (
              <div className="nutrition-list">
                {keys.map((k) => (
                  <div className="spread" key={k}>
                    <span>{nutrients[k][0]}</span>
                    <span>{detailedAmount(nutrition, k)}</span>
                  </div>
                ))}
                <span className="hint">
                  Unknown values were missing from the source. The illustration has no effect on these
                  estimates.
                </span>
              </div>
            )}
          </div>
        ) : (
          <p className="hint" role="alert">
            Choose a date through today and a portion up to 10,000 g.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        {draft === current && (
          <LinkButton arrow={false} onClick={() => setCustom(true)}>
            Edit label before saving
          </LinkButton>
        )}
        <div className="form-footer">
          {entry && <DeleteControl onDelete={erase} />}
          <Button type="submit" disabled={!valid}>
            <Check size={17} />
            {entry ? 'Save changes' : 'Log ' + meal.toLowerCase()}
          </Button>
        </div>
      </form>
    </Sheet>
  )
}

function CustomFood({
  back,
  name,
  draft,
  select,
}: {
  back: () => void
  name: string
  draft?: Food
  select: (food: Food) => void
}) {
  const [foodName, setName] = useState(draft?.name ?? name)
  const [weight, setWeight] = useState(String(draft?.portions[0][1] || 100))
  const [values, type] = useState<Partial<Record<Nutrient, string>>>(() =>
    draft
      ? Object.fromEntries(
          Object.entries(scale(draft.nut, draft.portions[0][1])).map(([k, v]) => [
            k,
            String(precision(v, 5)),
          ]),
        )
      : {},
  )
  const [error, show] = useState('')
  function save() {
    const grams = Number(weight)
    const perPortion: Nutrition = { kcal: Number(values.kcal) }
    for (const k of keys) if (values[k]) perPortion[k] = Number(values[k])
    const per = scale(perPortion, 10000 / grams)
    const food: Food = {
      name: foodName.trim(),
      nut: per,
      group: -2,
      code: 'mine-' + newId(),
      portions: [['1 serving', grams]],
    }
    if (!values.kcal?.trim() || !validFood(food)) {
      show('Check the name, serving weight and label numbers. Leave missing nutrients empty.')
      return
    }
    select(food)
  }
  return (
    <Sheet title="Custom food" onBack={back}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <p className="subtle">
          Enter the numbers for one serving. Leave any unknown nutrients blank. Logging this food adds it to
          Mine.
        </p>
        <label>
          Food name
          <input
            placeholder="e.g. Paneer bhurji"
            value={foodName}
            maxLength={85}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </label>
        <label>
          Serving weight (g)
          <input
            type="number"
            inputMode="decimal"
            value={weight}
            min=".1"
            max={5000}
            step="any"
            required
            onChange={(e) => setWeight(e.target.value)}
          />
        </label>
        <div className="columns">
          {keys.map((k) => (
            <label key={k}>
              {nutrients[k][0]} ({nutrients[k][1]})
              <input
                required={k === 'kcal'}
                type="number"
                step="any"
                inputMode="decimal"
                value={values[k] ?? ''}
                min={0}
                max={1000000}
                placeholder={k === 'kcal' ? 'Required' : 'Optional'}
                onChange={(e) => type({ ...values, [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="form-footer">
          <Button type="submit">
            Review serving
            <ChevronRight size={16} />
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
export function NutritionProfileSheet() {
  const { data, update, close, toast } = useApp()
  const profile = data.diet.profile
  const [age, setAge] = useState(String(profile?.age ?? ''))
  const [height, setHeight] = useState(String(profile?.height ?? ''))
  const [weight, setWeight] = useState(String(profile?.weight ?? ''))
  const [level, setLevel] = useState(String(profile?.level ?? ''))
  const [sex, setSex] = useState<string>(profile?.sex ?? '')
  const newProfile = {
    age: Number(age),
    height: Number(height),
    weight: Number(weight),
    sex,
    level: Number(level),
  } as NutritionProfile
  const value = validProfile(newProfile) && level !== '' ? references(newProfile)?.reference : undefined
  function setProfile(profile?: NutritionProfile) {
    update((d) => ({ ...d, diet: { ...d.diet, profile } }))
    close()
    const before = data.diet.profile
    toast(profile ? 'Nutrition profile saved' : 'Nutrition profile removed', () =>
      update((d) => ({ ...d, diet: { ...d.diet, profile: before } })),
    )
  }
  const child = !!age && Number(age) < 19
  return (
    <Sheet title="Daily nutrition estimates">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (value) setProfile(newProfile)
        }}
      >
        <p className="subtle">
          Optional estimates for healthy adults aged 19 and older maintaining their weight. Skip this if
          pregnant, breastfeeding or following a medical nutrition plan.
        </p>
        <label>
          Age in years
          <input
            required
            type="number"
            inputMode="numeric"
            value={age}
            min={1}
            max={120}
            step={1}
            onChange={(e) => setAge(e.target.value)}
            placeholder="Age"
          />
        </label>
        {child ? (
          <p className="fine-note">
            Your needs change as you grow. You can keep a food diary without a calorie target. Ask a
            paediatrician or registered dietitian for help with your own needs.
          </p>
        ) : (
          <>
            <div className="columns">
              <label>
                Height (cm)
                <input
                  type="number"
                  inputMode="decimal"
                  step=".1"
                  value={height}
                  min={100}
                  max={250}
                  required
                  onChange={(e) => setHeight(e.target.value)}
                />
              </label>
              <label>
                Weight (kg)
                <input
                  type="number"
                  inputMode="decimal"
                  step=".1"
                  value={weight}
                  min={25}
                  max={350}
                  required
                  onChange={(e) => setWeight(e.target.value)}
                />
              </label>
            </div>
            <label>
              Sex used by the equation
              <select value={sex} required onChange={(e) => setSex(e.target.value)}>
                <option value="">Choose an equation</option>
                <option value="F">Female</option>
                <option value="M">Male</option>
              </select>
            </label>
            <label>
              Usual activity level
              <select value={level} required onChange={(e) => setLevel(e.target.value)}>
                <option value="">Choose a level</option>
                {levels.map((l, i) => (
                  <option key={l} value={i}>
                    {l} ·{' '}
                    {['mostly sitting', 'some walking', 'often on your feet', 'very physically demanding'][i]}
                  </option>
                ))}
              </select>
            </label>
            {value && (
              <div className="nutrition-box">
                <div className="spread">
                  <strong>Estimated energy</strong>
                  <strong>{labelNut(value, 'kcal')}/day</strong>
                </div>
                <p className="hint">
                  Protein reference of {labelNut(value, 'protein')} per day. Individual needs vary.
                </p>
                {adultBmi(newProfile.age, newProfile.height, newProfile.weight) !== undefined && (
                  <details className="db-education">
                    <summary>About body mass index</summary>
                    <p>
                      Using your entries, BMI is{' '}
                      {adultBmi(newProfile.age, newProfile.height, newProfile.weight)} kg/m². This adult
                      screening measure cannot describe muscle, body composition or your overall health. No
                      targets depend on this value.
                    </p>
                  </details>
                )}
              </div>
            )}
          </>
        )}
        <p className="hint with-icon">
          <CircleHelp size={19} />
          The 2023 US and Canadian equations give a rough estimate. Your profile stays on your device and is
          included in readable backups.
        </p>
        <div className="form-footer">
          {profile && <DeleteControl label="Remove profile" onDelete={() => setProfile()} />}
          {child ? (
            <Button tone="soft" onClick={() => setProfile()}>
              Keep diary only
            </Button>
          ) : (
            <Button type="submit" disabled={!value}>
              Save profile
            </Button>
          )}
        </div>
      </form>
    </Sheet>
  )
}

export function RecipeSheet({ day, meal }: { day: string; meal: Meal }) {
  const { data, update, close, toast } = useApp()
  const entries = diary(data.diet, day).items.filter((i) => i.entry.meal === meal)
  const [chosen, set] = useState(() => entries.map((i) => i.entry.id))
  const [name, write] = useState('')
  const [servings, change] = useState('1')
  const [error, err] = useState('')
  const include = entries.filter((i) => chosen.includes(i.entry.id))
  const { totals, partial } = sumNutrition(include.map((i) => i.nut))
  function submit() {
    if (!name.trim()) return err('Give this recipe a name.')
    try {
      const recipe = composeFood(include, 'recipe-' + newId(), name, Number(servings))
      if (!canStoreFood(data.diet, recipe)) return err('Check ingredient totals and journal capacity.')
      update((d) => ({ ...d, diet: rememberFood(d.diet, recipe) }))
      close()
      toast('Recipe saved in Mine')
    } catch (e) {
      err(e instanceof Error ? e.message : 'Review your serving size.')
    }
  }
  return (
    <Sheet title="Save a recipe">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <p className="subtle">
          Select foods from {meal.toLowerCase()}. Save a reusable recipe in Mine without changing your diary
          totals.
        </p>
        <label>
          Recipe name
          <input
            required
            maxLength={85}
            value={name}
            onChange={(e) => write(e.target.value)}
            placeholder="My regular breakfast"
          />
        </label>
        <div className="db-food-heading">
          <FoodPlate foods={include.map((i) => i.food)} />
          <strong>
            {include.length} selected · {labelNut(totals, 'kcal')} in all
          </strong>
        </div>
        <fieldset className="recipe-options">
          <legend>Ingredients</legend>
          {entries.map(({ entry: e, food, nut }) => (
            <label className="notify-line" key={e.id}>
              <input
                type="checkbox"
                checked={chosen.includes(e.id)}
                onChange={(event) =>
                  set(event.target.checked ? [...chosen, e.id] : chosen.filter((c) => c !== e.id))
                }
              />
              <span>
                {food.name}
                <small>
                  {precision(e.grams, 2)} g · {labelNut(nut, 'kcal')}
                </small>
              </span>
            </label>
          ))}
        </fieldset>
        <label>
          Number of servings
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            required
            value={servings}
            onChange={(e) => change(e.target.value)}
          />
        </label>
        {Number(servings) > 0 && include.length > 0 && (
          <div className="nutrition-box">
            <div className="spread">
              <span>Per serving</span>
              <strong>{labelNut(scale(totals, 100 / Number(servings)), 'kcal')}</strong>
            </div>
            {partial.size > 0 && <p className="hint">Missing nutrients will stay unlisted in your recipe.</p>}
          </div>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="form-footer">
          <Button type="submit" disabled={!include.length}>
            Save recipe
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
