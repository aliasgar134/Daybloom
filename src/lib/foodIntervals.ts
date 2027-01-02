import type { Data } from './model.ts'
import type { MealEntry } from './food.ts'
import { validBlock, type TimeBlock } from './life.ts'
import { validFoodDay } from './foodChanges.ts'

// Existing TimeBlock records represent an explicit interval. No inferred
// meal timestamp or duration and no schema extension for a single time.
export function mealInterval(data: Data, item?: MealEntry) {
  if (!item) return
  return data.life?.blocks.find((b) => b.kind === 'meal' && b.day === item.day && b.refId === item.id)
}
export function allowedInterval(start: string, end: string) {
  const valid = /^([01]\d|2[0-3]):[0-5]\d$/
  return valid.test(start) && valid.test(end) && end > start
}
export function intervalChange(data: Data, previous: TimeBlock | undefined, next: TimeBlock | undefined) {
  const blocks = data.life?.blocks
  if (!blocks || previous?.locked) return
  const index = previous ? blocks.indexOf(previous) : -1
  if (previous && (index < 0 || previous.kind !== 'meal')) return
  if (!previous && !next) return
  if (
    next &&
    (!validBlock(next) ||
      next.kind !== 'meal' ||
      !validFoodDay(next.day) ||
      !allowedInterval(next.start, next.end) ||
      (previous && previous.id !== next.id) ||
      (!previous && blocks.length >= 50000) ||
      blocks.some((b, i) => i !== index && b.id === next.id))
  )
    return
  function apply(d: Data, reverse = false) {
    const life = d.life
    if (!life) return d
    const source = reverse ? next : previous
    const replacement = reverse ? previous : next
    if (source && !life.blocks.includes(source)) return d
    if (
      !source &&
      replacement &&
      (life.blocks.length >= 50000 || life.blocks.some((b) => b.id === replacement.id))
    )
      return d
    const list = life.blocks.filter((b) => b !== source)
    if (replacement) list.splice(index < 0 ? list.length : index, 0, replacement)
    return { ...d, life: { ...life, blocks: list } }
  }
  return { apply: (d: Data) => apply(d), undo: (d: Data) => apply(d, true) }
}
