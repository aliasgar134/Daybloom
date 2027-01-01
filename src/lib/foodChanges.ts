import { meals, logFood, validFood, type Diet, type MealEntry, type Food } from './food.ts'
import { localDate, dateOf } from './dates.ts'

export function validFoodDay(day: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    day >= '2000-01-01' &&
    day <= '2099-12-31' &&
    localDate(dateOf(day)) === day
  )
}
export function canStoreFood(diet: Diet, food: Food) {
  return validFood(food) && (diet.foods.length < 15000 || diet.foods.some((f) => f.code === food.code))
}
export function canSaveMeal(diet: Diet, food: Food, item: MealEntry, today: string, edit = false) {
  return (
    validFoodDay(item.day) &&
    item.day <= today &&
    meals.includes(item.meal) &&
    item.code === food.code &&
    !!item.id.trim() &&
    item.id.length <= 100 &&
    item.grams >= 0.001 &&
    item.grams <= 10000 &&
    (item.portion === undefined || (Number.isInteger(item.portion) && !!food.portions[item.portion])) &&
    canStoreFood(diet, food) &&
    (edit || diet.entries.length < 90000) &&
    diet.entries.some((i) => i.id === item.id) === edit
  )
}
export function sameMeal(a: MealEntry, b: MealEntry) {
  return (
    a.id === b.id &&
    a.day === b.day &&
    a.meal === b.meal &&
    a.grams === b.grams &&
    a.code === b.code &&
    a.portion === b.portion
  )
}
export function putMeal(diet: Diet, food: Food, item: MealEntry, today: string, previous?: MealEntry) {
  if (!canSaveMeal(diet, food, item, today, !!previous)) return diet
  if (previous && !diet.entries.some((e) => sameMeal(e, previous))) return diet
  return logFood(diet, food, item)
}
// Reverse just this write. Keep saved labels and recipes because other
// entries, favourites, plans or batches can reference them by food code.
export function undoMeal(diet: Diet, item: MealEntry, previous?: MealEntry) {
  if (!diet.entries.some((e) => sameMeal(e, item))) return diet
  return {
    ...diet,
    entries: previous
      ? diet.entries.map((e) => (e.id === item.id ? previous : e))
      : diet.entries.filter((e) => e.id !== item.id),
  }
}
export function restoreMeal(diet: Diet, item: MealEntry, position: number) {
  if (
    diet.entries.some((e) => e.id === item.id) ||
    diet.entries.length >= 90000 ||
    !diet.foods.some((f) => f.code === item.code)
  )
    return diet
  const entries = [...diet.entries]
  entries.splice(Math.max(0, position), 0, item)
  return { ...diet, entries }
}
