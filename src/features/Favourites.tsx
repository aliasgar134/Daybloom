import { Heart, Plus } from 'lucide-react'
import { CardTitle } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { mealNow, precision, scale } from '../lib/food.ts'
import { newId } from '../lib/model.ts'

// Favourite foods are the foods the owner starred in the food sheet. They are
// stored by code on the diet record, so a favourite survives a reload and
// always resolves to the same library entry, including a custom or recipe food.
export function FavouritesCard({ day }: { day: string }) {
  const { data, update, toast, now, open, sample } = useApp()
  const { diet } = data
  const favourites = diet.favorites
    .map((code) => diet.foods.find((f) => f.code === code))
    .filter((f): f is NonNullable<typeof f> => !!f)

  function logOne(code: string) {
    const food = diet.foods.find((f) => f.code === code)
    if (!food) return
    const portion = food.portions[0]
    const grams = portion ? portion[1] : 100
    update((d) => ({
      ...d,
      diet: {
        ...d.diet,
        entries: [...d.diet.entries, { id: newId(), day, meal: mealNow(now), code, grams }],
      },
    }))
    toast(`Added ${food.name}`)
  }

  function unstar(code: string) {
    update((d) => ({ ...d, diet: { ...d.diet, favorites: d.diet.favorites.filter((c) => c !== code) } }))
    toast('Removed from favourites')
  }

  return (
    <section className="card favourites-card">
      <CardTitle
        icon={Heart}
        tone="purple"
        title="Favourite foods"
        aside={
          <button className="link small" onClick={() => open({ kind: 'food', day })}>
            <Plus size={14} /> Find more
          </button>
        }
      />
      {!favourites.length ? (
        <p className="subtle">
          Star a food in the food sheet and it appears here for one-tap logging. Starred foods are saved in your
          journal, not in a separate list.
        </p>
      ) : (
        <ul className="favourite-list">
          {favourites.map((f) => (
            <li key={f.code}>
              <span>
                <strong>{f.name}</strong>
                <small>
                  {f.portions[0] ? `${f.portions[0][0]} · ${precision(f.portions[0][1], 0)} g` : '100 g'} ·{' '}
                  {scale(f.nut, f.portions[0]?.[1] ?? 100).kcal
                    ? `${precision(scale(f.nut, f.portions[0]?.[1] ?? 100).kcal, 0)} kcal`
                    : 'energy unknown'}
                </small>
              </span>
              {!sample && (
                <span className="row">
                  <button className="link small" onClick={() => logOne(f.code)}>
                    Log it
                  </button>
                  <button aria-label={`Remove ${f.name} from favourites`} onClick={() => unstar(f.code)}>
                    −
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
