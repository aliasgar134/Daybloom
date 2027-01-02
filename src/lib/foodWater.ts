import type { Data } from './model.ts'
import { validFoodDay } from './foodChanges.ts'

export type WaterAction = { kind: 'add' | 'set'; ml: number } | { kind: 'clear' | 'move' | 'discard' }
const validMl = (ml: number) => Number.isInteger(ml) && ml >= 0 && ml <= 30000

// The previous planner kept pending water separately. Only explicit transfers
// touch both records, in one journal update. An absent total differs from zero.
function withWater(data: Data, day: string, value: number | undefined) {
  const health = { ...data.health }
  const log = { ...health[day] }
  if (value === undefined) delete log.water
  else log.water = value
  if (Object.values(log).some((v) => v !== undefined)) health[day] = log
  else delete health[day]
  return { ...data, health }
}
function withPending(data: Data, day: string, value: number | undefined) {
  const life = data.life
  if (!life) return data
  const plan = life.mealPlan
  const water = { ...plan.water }
  if (value === undefined) delete water[day]
  else water[day] = value
  return { ...data, life: { ...life, mealPlan: { ...plan, water } } }
}
export function waterChange(initial: Data, day: string, today: string, action: WaterAction) {
  if (!validFoodDay(day) || day > today) return
  const before = initial.health[day]?.water
  const pending = initial.life?.mealPlan.water[day]
  const affected = action.kind === 'move' || action.kind === 'discard'
  if (affected && !pending) return
  if (action.kind === 'add' && (!validMl(action.ml) || action.ml === 0)) return
  const amount =
    action.kind === 'clear'
      ? undefined
      : action.kind === 'discard'
        ? before
        : action.kind === 'add'
          ? (before ?? 0) + action.ml
          : action.kind === 'move'
            ? (before ?? 0) + (pending ?? 0)
            : action.kind === 'set'
              ? action.ml
              : undefined
  if (amount !== undefined && !validMl(amount)) return
  if (!affected && before === amount) return
  const healthChanged = action.kind !== 'discard'
  function apply(data: Data, reverse = false) {
    if (healthChanged && data.health[day]?.water !== (reverse ? amount : before)) return data
    if (affected && data.life?.mealPlan.water[day] !== (reverse ? undefined : pending)) return data
    const next = healthChanged ? withWater(data, day, reverse ? before : amount) : data
    return affected ? withPending(next, day, reverse ? pending : undefined) : next
  }
  return { amount, apply: (d: Data) => apply(d), undo: (d: Data) => apply(d, true) }
}
