import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  Apple,
  Bean,
  Beef,
  BookOpen,
  Carrot,
  ChefHat,
  Coffee,
  Cookie,
  CookingPot,
  Heart,
  Info,
  Milk,
  Nut,
  Salad,
  Soup,
  Wheat,
  type LucideIcon,
} from 'lucide-react'
import { IconButton } from '../components/common.tsx'
import { labelNut, precision, scale, type Food } from '../lib/food.ts'
import {
  examplePlate,
  foodArtPath,
  foodGroups,
  foodSource,
  groupOf,
  type FoodGroup,
} from '../lib/foodPresentation.ts'
import './foodArt.css'

const icons: Record<FoodGroup, LucideIcon> = {
  dairy: Milk,
  grains: Wheat,
  beans: Bean,
  fruit: Apple,
  vegetables: Carrot,
  nuts: Nut,
  protein: Beef,
  drinks: Coffee,
  flavour: CookingPot,
  dishes: Soup,
  snacks: Cookie,
  recipes: ChefHat,
  personal: BookOpen,
  other: Salad,
}

// Native WebView and the browser cache the same small, packaged files. We
// never preload the catalogue or copy thumbnails to data URLs/IndexedDB.
export function FoodArt({
  food,
  priority = false,
  standalone = false,
}: {
  food: Food
  priority?: boolean
  standalone?: boolean
}) {
  const path = foodArtPath(food)
  const [failed, setFailed] = useState<string>()
  const group = groupOf(food)
  const Icon = icons[group]
  const ok = path && path !== failed
  const label = ok ? 'Illustration of ' + food.name : foodGroups[group] + ' category'
  return (
    <span
      className={'db-food-art db-art-' + group + (ok ? ' db-pictured' : '')}
      role={standalone ? 'img' : undefined}
      aria-label={standalone ? label : undefined}
      aria-hidden={!standalone}
    >
      {ok ? (
        <img
          src={path}
          key={path}
          alt=""
          width="184"
          height="184"
          decoding="async"
          loading={priority ? 'eager' : 'lazy'}
          onError={() => setFailed(path)}
        />
      ) : (
        <Icon strokeWidth={1.8} aria-hidden />
      )}
    </span>
  )
}

export function FoodPlate({
  foods,
  priority = false,
  decorative = false,
}: {
  foods: readonly Food[]
  priority?: boolean
  decorative?: boolean
}) {
  const plate: Food[] = []
  for (const f of foods) {
    if (!plate.some((p) => p.code === f.code)) plate.push(f)
    if (plate.length === 3) break
  }
  const items = plate.length === 1 ? examplePlate(plate[0]) : plate
  const names = items.map((f) => (foodArtPath(f) ? f.name : foodGroups[groupOf(f)] + ' symbol'))
  return (
    <span
      className={'db-food-plate db-plate-' + items.length}
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative}
      aria-label={
        decorative ? undefined : names.length ? 'Illustrated plate with ' + names.join(', ') : 'Empty plate'
      }
    >
      {items.length ? (
        items.map((food) => <FoodArt key={food.code} food={food} priority={priority} />)
      ) : (
        <Salad strokeWidth={1.5} aria-hidden />
      )}
    </span>
  )
}

export function FoodTile({
  food,
  favourite,
  toggle,
  select,
}: {
  food: Food
  favourite: boolean
  toggle: () => void
  select: () => void
}) {
  const [label, grams] = food.portions[0] ?? ['', 100]
  const estimate = scale(food.nut, grams)
  const [preview, detail] = useState(false)
  const hold = useRef<number | undefined>(undefined)
  const start = useRef({ x: 0, y: 0 })
  const shown = useRef(false)
  function cancel() {
    window.clearTimeout(hold.current)
    hold.current = undefined
  }
  useEffect(() => cancel, [])
  function touch(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0) return
    cancel()
    shown.current = false
    start.current = { x: e.clientX, y: e.clientY }
    hold.current = window.setTimeout(() => {
      shown.current = true
      detail(true)
    }, 540)
  }
  function move(e: PointerEvent<HTMLButtonElement>) {
    if (
      hold.current !== undefined &&
      Math.hypot(start.current.x - e.clientX, start.current.y - e.clientY) > 9
    )
      cancel()
  }
  return (
    <div className="food-hit db-food-tile">
      <button
        type="button"
        className="list-line"
        onPointerDown={touch}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onPointerCancel={cancel}
        onPointerMove={move}
        onClick={(e) => {
          if (shown.current && e.detail !== 0) {
            shown.current = false
            return
          }
          select()
        }}
      >
        <FoodArt food={food} />
        <span className="db-hit-text">
          <strong>{food.name}</strong>
          <small>
            {label ? label + ' · ' : ''}
            {precision(grams, 3)} g
          </small>
          <b>{labelNut(estimate, 'kcal')}</b>
        </span>
      </button>
      <IconButton
        label={'Nutrition details for ' + food.name}
        aria-expanded={preview}
        onClick={() => detail(!preview)}
      >
        <Info size={18} />
      </IconButton>
      <IconButton
        label={(favourite ? 'Remove from favourites, ' : 'Favourite ') + food.name}
        aria-pressed={favourite}
        onClick={toggle}
      >
        <Heart size={18} fill={favourite ? 'currentColor' : 'none'} />
      </IconButton>
      {preview && (
        <div className="db-hit-preview">
          <strong>{foodSource(food)}</strong>
          <span>
            Protein {labelNut(estimate, 'protein')} · Carbs {labelNut(estimate, 'carb')} · Fat{' '}
            {labelNut(estimate, 'fat')} · Fibre {labelNut(estimate, 'fiber')}
          </span>
          <button type="button" className="fine-toggle" onClick={select}>
            Choose quantity
          </button>
        </div>
      )}
    </div>
  )
}
