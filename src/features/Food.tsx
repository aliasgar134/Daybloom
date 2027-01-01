import { useEffect, useMemo, useState } from 'react'
import {
  Apple,
  BookOpen,
  Check,
  ChevronRight,
  CircleHelp,
  Coffee,
  Croissant,
  Heart,
  Leaf,
  Moon,
  Plus,
  Search,
  Settings2,
  Sun,
  Utensils,
} from 'lucide-react'
import { useApp, type Panel } from '../lib/context.tsx'
import { GroceryListCard, MealPlanCard, RecipesCard, WaterGoalCard } from './MealPlanning.tsx'
import { FavouritesCard } from './Favourites.tsx'
import { weekDays } from '../lib/maintenance.ts'
import {
  Button,
  CardTitle,
  DateSwitch,
  DeleteControl,
  Empty,
  IconButton,
  LinkButton,
  Progress,
  Segments,
  Sheet,
  SymbolTile,
} from '../components/common.tsx'
import {
  diary,
  keys,
  labelNut,
  levels,
  logFood,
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
import { offset } from '../lib/dates.ts'

const mealIcons = { Breakfast: Croissant, Lunch: Sun, Dinner: Moon, Snack: Coffee }
const tints = { Breakfast: 'orange', Lunch: 'green', Dinner: 'purple', Snack: 'coral' }
const macro = ['protein', 'carb', 'fat'] as const
type Result = ReturnType<typeof diary>
function MiniNutrients({ nut, partial }: { nut: Nutrition; partial?: Set<Nutrient> }) {
  return (
    <div className="macro-grid">
      {macro.map((key) => (
        <div key={key}>
          <span>{nutrients[key][0]}</span>
          <strong>
            {labelNut(nut, key)}
            {partial?.has(key) && nut[key] !== undefined ? ' *' : ''}
          </strong>
        </div>
      ))}
    </div>
  )
}
function Energy({ result, profile }: { result: Result; profile?: NutritionProfile }) {
  const { totals, items, partial } = result
  const ref = references(profile)?.reference
  const { open } = useApp()
  const calories = Math.round(totals.kcal)
  const meals = new Set(items.map((x) => x.entry.meal)).size
  return (
    <section className="card energy-card">
      <div className="energy-lead">
        <svg viewBox="0 0 100 100" className="energy-ring" aria-hidden="true">
          <circle cx="50" cy="50" r="42" fill="none" stroke="#d5e7d0" strokeWidth="9" />
          {ref && (
            <circle
              cx="50"
              cy="50"
              r="42"
              pathLength="100"
              fill="none"
              stroke="#438154"
              strokeWidth="9"
              strokeDasharray={Math.min(100, (100 * calories) / ref.kcal) + ' 100'}
              strokeLinecap={calories ? 'round' : 'butt'}
              transform="rotate(-90 50 50)"
            />
          )}
          <Apple x={32} y={31} width="36" height="36" strokeWidth={1.7} color="#30684a" />
        </svg>
        <div>
          <span>Energy logged</span>
          <strong>
            {calories.toLocaleString('en-IN')} <small>kcal</small>
          </strong>
          <p>
            {ref
              ? 'Estimated need around ' + ref.kcal.toLocaleString('en-IN') + ' kcal/day'
              : meals
                ? meals + (meals === 1 ? ' meal logged' : ' meals logged')
                : 'Start with your first meal'}
          </p>
        </div>
      </div>
      <MiniNutrients nut={totals} partial={partial} />
      <LinkButton onClick={() => open({ kind: 'profileFood' })}>
        {profile ? 'Review my nutrition profile' : 'Estimate my daily needs'}
      </LinkButton>
    </section>
  )
}
function NutrientList({ result, profile }: { result: Result; profile?: NutritionProfile }) {
  const { open } = useApp()
  const { totals, partial } = result
  const ref = references(profile)
  return (
    <section className="card info-card">
      <CardTitle
        icon={Leaf}
        tone="green"
        title="Nutrients"
        aside={
          <IconButton
            label="Nutrition profile"
            className="outlined"
            onClick={() => open({ kind: 'profileFood' })}
          >
            <Settings2 size={18} />
          </IconButton>
        }
      />
      <div className="nutrition-list">
        {keys.slice(1).map((key) => {
          const max = key === 'carb' || key === 'fat' ? ref?.high[key] : undefined
          const amount = totals[key]
          const upper = ref && (max ?? ref.reference[key])
          const range =
            ref &&
            (max
              ? ref.reference[key] + '–' + max
              : (key === 'sodium' ? 'under ' : '') + ref.reference[key].toLocaleString('en-IN'))
          return (
            <div key={key}>
              <div className="spread">
                <strong>{nutrients[key][0]}</strong>
                <span>
                  {labelNut(totals, key)}
                  {partial.has(key) && amount != null ? ' *' : ''}
                  {range && (
                    <small>
                      {' '}
                      / {range} {nutrients[key][1]}
                    </small>
                  )}
                </span>
              </div>
              {upper && (
                <Progress value={amount || 0} total={upper} tone={key === 'sodium' ? 'orange' : 'green'} />
              )}
            </div>
          )
        })}
      </div>
      <p className="hint nutrition-hint">
        A dash means no data.
        {partial.size > 0 ? ' * Some items have missing estimates, so this total is partial.' : ''}{' '}
        {ref
          ? 'The bars compare your log with daily references or the upper end of each range. Sodium is a level to stay below. One day cannot tell you if you have a deficiency.'
          : 'You can compare these totals with adult reference values in your nutrition profile.'}
      </p>
    </section>
  )
}
function Meals({ day, result }: { day: string; result: Result }) {
  const { data, open, today, update, toast } = useApp()
  const earlier = diary(data.diet, offset(day, -1))
  function repeat(meal: Meal) {
    const copies = earlier.items
      .filter((i) => i.entry.meal === meal)
      .map(({ entry }) => ({ ...entry, day, id: newId() }))
    update((d) => ({ ...d, diet: { ...d.diet, entries: [...d.diet.entries, ...copies] } }))
    toast(meal + ' copied', () =>
      update((d) => ({
        ...d,
        diet: { ...d.diet, entries: d.diet.entries.filter((t) => !copies.some((c) => c.id === t.id)) },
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
              <button key={entry.id} className="list-line" onClick={() => open({ kind: 'food', entry })}>
                <span>
                  <strong>{food.name}</strong>
                  <small>{servingLabel(entry, food)}</small>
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
  return (
    <div className="page nutrition">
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
      <div className="toolbar spread">
        <DateSwitch value={day} onChange={(d) => setDay(d === today ? '' : d)} />
        <LinkButton onClick={() => navigate('health')}>Health</LinkButton>
      </div>
      <div className="page-grid">
        <div className="stack">
          <Energy result={result} profile={diet.profile} />
          <MealPlanCard day={day} />
          <Meals day={day} result={result} />
          <RecipesCard />
        </div>
        <div className="stack">
          <NutrientList result={result} profile={diet.profile} />
          <WaterGoalCard day={day} />
          <GroceryListCard days={weekDays(day)} />
          <FavouritesCard day={day} />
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
                guidance, including the 2023 energy equations. Needs vary, especially with medical conditions,
                pregnancy or breastfeeding.
              </p>
            )}
          </section>
        </div>
      </div>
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
  const {
    data: { diet },
    update,
    close,
    now,
    today,
    toast,
  } = useApp()
  const { entry } = props
  const [day, setDay] = useState(entry?.day || props.day || today)
  const [meal, setMeal] = useState<Meal>(entry?.meal || props.meal || mealNow(now))
  const [query, setQuery] = useState(props.query || '')
  const [filter, setFilter] = useState<(typeof filters)[number][0]>('all')
  const [current, choose] = useState<Food | undefined>(() => diet.foods.find((f) => f.code === entry?.code))
  const [catalog, load] = useState<Food[]>([])
  const [fetchError, setError] = useState(false)
  const [custom, setCustom] = useState(false)
  const [count, setCount] = useState(22)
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
  const matches = useMemo(() => searchFoods(query, diet, catalog, filter), [query, diet, catalog, filter])
  function select(food: Food) {
    const useGrams = props.grams || !food.portions.length
    choose(food)
    setAmount(String(props.qty || (useGrams ? 100 : 1)))
    setUnit(useGrams ? -1 : 0)
    showMore(false)
  }
  function toggle(food: Food) {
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
                setCount(22)
              }}
            />
          </div>
          <Segments
            label="Food collection"
            values={filters}
            value={filter}
            onChange={(f) => {
              setFilter(f)
              setCount(22)
            }}
          />
          <div className="spread food-add">
            <p className="hint">
              {query || filter !== 'all'
                ? matches.length + ' result' + (matches.length === 1 ? '' : 's')
                : 'Popular foods & recipes'}
            </p>
            <LinkButton arrow={false} onClick={() => setCustom(true)}>
              <Plus size={15} />
              Custom food
            </LinkButton>
          </div>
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
          <div className="search-results">
            {matches.slice(0, count).map((food) => {
              const fav = diet.favorites.includes(food.code)
              const [unit, grams] = food.portions[0] || ['', 100]
              return (
                <div className="food-hit" key={food.code}>
                  <button className="list-line" onClick={() => select(food)}>
                    <span>
                      <strong>{food.name}</strong>
                      <small>
                        {unit ? unit + ' · ' : ''}
                        {grams} g{food.recipe ? ' · Recipe' : ''}
                      </small>
                    </span>
                    <strong>{labelNut(scale(food.nut, grams), 'kcal')}</strong>
                  </button>
                  <IconButton
                    label={(fav ? 'Remove from favourites, ' : 'Favourite ') + food.name}
                    aria-pressed={fav}
                    onClick={() => toggle(food)}
                  >
                    <Heart size={18} fill={fav ? 'currentColor' : 'none'} />
                  </IconButton>
                </div>
              )
            })}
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
            {matches.length > count && (
              <Button tone="soft" onClick={() => setCount(count + 30)}>
                Show more foods
              </Button>
            )}
          </div>
          <p className="hint">
            USDA FoodData Central · SR Legacy ·{' '}
            {catalog.length ? '7,448 foods available offline' : 'Loading full library…'}
          </p>
        </div>
      </Sheet>
    )
  const grams = precision(Number(amount) * (unit === -1 ? 1 : current.portions[unit][1]), 4)
  const valid = grams >= 0.001 && grams <= 10000 && !!day && day <= today
  const nutrition = scale(current.nut, valid ? grams : 0)
  const fav = diet.favorites.includes(current.code)
  function save(food: Food) {
    if (!valid) return
    const item = {
      id: entry?.id || newId(),
      day,
      meal,
      code: food.code,
      grams,
      portion: unit < 0 ? undefined : unit,
    }
    update((d) => ({ ...d, diet: logFood(d.diet, food, item) }))
    close()
    toast(entry ? 'Food updated' : meal + ' logged')
  }
  const erase = () => {
    if (!entry) return
    update((d) => ({ ...d, diet: { ...d.diet, entries: d.diet.entries.filter((e) => e.id !== entry.id) } }))
    close()
    toast('Food removed', () =>
      update((d) => ({ ...d, diet: { ...d.diet, entries: [...d.diet.entries, entry] } })),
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
        <div className="spread">
          <div>
            <h3>{current.name}</h3>
            <p className="hint">
              {current.group === -2
                ? current.recipe
                  ? 'Your recipe'
                  : 'From your label'
                : current.recipe
                  ? 'Example recipe'
                  : 'USDA · FDC ' + current.code}
            </p>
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
            {current.group === -2 ? 'Ingredients' : 'Per portion'} · {current.recipe}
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
                setAmount(String(v === -1 ? precision(grams || 100, 2) : 1))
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
        {valid ? (
          <div className="nutrition-box">
            <div className="spread">
              <span>{precision(grams, 2)} g total</span>
              <strong>{labelNut(nutrition, 'kcal')}</strong>
            </div>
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
                {keys.slice(4).map((k) => (
                  <div className="spread" key={k}>
                    <span>{nutrients[k][0]}</span>
                    <span>{labelNut(nutrition, k)}</span>
                  </div>
                ))}
                <span className="hint">A dash means no data for this item.</span>
              </div>
            )}
          </div>
        ) : (
          <p className="hint" role="alert">
            Choose a date through today and a portion up to 10,000 g.
          </p>
        )}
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
    if (per.kcal > 10000 || Object.values(per).some((v) => v > 1000000) || !foodName.trim()) {
      show('Check the name, serving size and label values.')
      return
    }
    select({
      name: foodName.trim(),
      nut: per,
      group: -2,
      code: 'mine-' + newId(),
      portions: [['1 serving', grams]],
    })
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
    toast(profile ? 'Nutrition profile saved' : 'Nutrition profile removed')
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
