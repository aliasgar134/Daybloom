import { useState } from 'react'
import { ChevronDown, Heart, Plus } from 'lucide-react'
import { Button, IconButton, LinkButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { mealNow, meals, labelNut, precision, scale, type Meal, type Food } from '../lib/food.ts'
import { canSaveMeal, putMeal, undoMeal } from '../lib/foodChanges.ts'
import { newId } from '../lib/model.ts'
import { FoodArt } from './FoodArt.tsx'

export function FavouritesCard({ day }: { day: string }) {
  const { data, update, toast, now, open, today } = useApp()
  const { diet } = data
  const [meal, pick] = useState<Meal>(mealNow(now))
  const [page, setPage] = useState(0)
  const [qty, change] = useState(1)
  const count = diet.favorites.length
  const index = Math.min(page, Math.max(0, Math.ceil(count / 6) - 1))
  const available = new Map(diet.foods.map((f) => [f.code, f]))
  function logOne(food: Food) {
    const portion = food.portions[0]
    const grams = precision((portion?.[1] ?? 100) * qty, 4)
    const item = { id: newId(), day, meal, grams, code: food.code, portion: portion ? 0 : undefined }
    if (!canSaveMeal(diet, food, item, today)) {
      toast('Check the amount and available space. Nothing logged.')
      return
    }
    update((d) => ({ ...d, diet: putMeal(d.diet, food, item, today) }))
    toast(meal + ' logged', () => update((d) => ({ ...d, diet: undoMeal(d.diet, item) })))
  }
  function unstar(code: string) {
    const position = diet.favorites.indexOf(code)
    update((d) => ({ ...d, diet: { ...d.diet, favorites: d.diet.favorites.filter((c) => c !== code) } }))
    toast('Removed from favourites', () =>
      update((d) => {
        if (!d.diet.foods.some((f) => f.code === code) || d.diet.favorites.includes(code)) return d
        const favorites = [...d.diet.favorites]
        favorites.splice(position, 0, code)
        return { ...d, diet: { ...d.diet, favorites } }
      }),
    )
  }
  return (
    <details className="card db-favourites">
      <summary>
        <Heart aria-hidden size={18} />
        Favourite foods <small>{count}</small>
        <ChevronDown aria-hidden size={18} />
      </summary>
      <div className="form">
        {count > 0 ? (
          <>
            <div className="columns">
              <label>
                Log to
                <select value={meal} onChange={(e) => pick(e.target.value as Meal)}>
                  {meals.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </label>
              <label>
                Portions
                <select value={qty} onChange={(e) => change(+e.target.value)}>
                  {[0.5, 1, 1.5, 2].map((n) => (
                    <option key={n} value={n}>
                      {n} ×
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <ul>
              {diet.favorites.slice(index * 6, index * 6 + 6).map((code) => {
                const f = available.get(code)
                if (!f) return null
                const grams = precision((f.portions[0]?.[1] ?? 100) * qty, 4)
                return (
                  <li key={code}>
                    <FoodArt food={f} />
                    <span>
                      <strong>{f.name}</strong>
                      <small>
                        {grams} g · {labelNut(scale(f.nut, grams), 'kcal')}
                      </small>
                    </span>
                    <Button
                      tone="soft"
                      aria-label={'Log ' + f.name + ' to ' + meal}
                      onClick={() => logOne(f)}
                    >
                      Log
                    </Button>
                    <IconButton label={'Remove ' + f.name + ' from favourites'} onClick={() => unstar(code)}>
                      <Heart size={17} fill="currentColor" />
                    </IconButton>
                  </li>
                )
              })}
            </ul>
            {count > 6 && (
              <div className="db-food-pager">
                <Button tone="soft" disabled={!index} onClick={() => setPage(index - 1)}>
                  Previous
                </Button>
                <span>
                  {index + 1} / {Math.ceil(count / 6)}
                </span>
                <Button tone="soft" disabled={(index + 1) * 6 >= count} onClick={() => setPage(index + 1)}>
                  Next
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="subtle">Tap the heart next to a food to keep it here for quick logging.</p>
        )}
        <LinkButton arrow={false} onClick={() => open({ kind: 'food', day, meal })}>
          <Plus size={16} />
          Find foods
        </LinkButton>
      </div>
    </details>
  )
}
