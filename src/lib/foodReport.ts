import type { Data } from './model.ts'
import { keys, nutrients, precision, scale, type Nutrient, type Nutrition } from './food.ts'

export type Reading = {
  value?: number
  known: number
  total: number
  state: 'missing' | 'partial' | 'complete'
}
export type NutritionSummary = {
  day: string
  entries: number
  nutrients: Record<Nutrient, Reading>
  waterMl?: number
}
type Input = Pick<Data, 'diet' | 'health'>
export function nutrientReadings(items: readonly Partial<Nutrition>[]) {
  const readings: Record<Nutrient, Reading> = Object.create(null)
  for (const k of keys) {
    let value = 0,
      known = 0
    for (const item of items) {
      const v = item[k]
      if (v === undefined || !Number.isFinite(v)) continue
      value += v
      known++
    }
    readings[k] = {
      ...(known ? { value } : {}),
      known,
      total: items.length,
      state: !known ? 'missing' : known === items.length ? 'complete' : 'partial',
    }
  }
  return readings
}

// No target, photo, diary text, wearer identifier or personal preference is
// included. Callers must ask before using these readings outside the diary.
// One pass over the journal handles a week or a whole year without repeated scans.
export function nutritionDays(data: Input, days: readonly string[]): NutritionSummary[] {
  const menu = new Map(data.diet.foods.map((f) => [f.code, f]))
  const buckets = new Map<string, Partial<Nutrition>[]>()
  for (const day of days) buckets.set(day, [])
  for (const entry of data.diet.entries) {
    const bucket = buckets.get(entry.day)
    if (!bucket) continue
    const food = menu.get(entry.code)
    bucket.push(food ? scale(food.nut, entry.grams) : {})
  }
  return Array.from(buckets, ([day, food]) => {
    const water = data.health[day]?.water
    return {
      day,
      entries: food.length,
      nutrients: nutrientReadings(food),
      ...(water === undefined ? {} : { waterMl: water }),
    }
  })
}
export function nutritionSummary(data: Input, day: string): NutritionSummary {
  return nutritionDays(data, [day])[0]
}
export function nutritionCoverage(data: Input, days: readonly string[]) {
  const series = nutritionDays(data, days)
  const water = series.flatMap((s) => (s.waterMl === undefined ? [] : [s.waterMl]))
  const entries = series.reduce((n, d) => n + d.entries, 0)
  const totals: Record<Nutrient, Reading> = Object.create(null)
  for (const key of keys) {
    const known = series.reduce((n, s) => n + s.nutrients[key].known, 0)
    const value = series.reduce((n, s) => n + (s.nutrients[key].value ?? 0), 0)
    totals[key] = {
      known,
      total: entries,
      state: known === 0 ? 'missing' : known === entries ? 'complete' : 'partial',
      ...(known ? { value } : {}),
    }
  }
  return {
    series,
    entries,
    totals,
    loggedDays: series.filter((s) => s.entries).length,
    waterDays: water.length,
    waterMl: water.length ? water.reduce((sum, v) => sum + v, 0) : undefined,
  }
}
export const kiloJoules = (kcal: number) => kcal * 4.184
export function detailedAmount(nut: Partial<Nutrition>, key: Nutrient) {
  const v = nut[key]
  if (v === undefined) return 'Unknown'
  if (key === 'kcal') return `${precision(v, 2)} kcal · ${precision(kiloJoules(v), 2)} kJ`
  const unit = nutrients[key][1]
  if (v > 0 && v < 0.1 && unit === 'mg') {
    const micro = precision(v * 1000, 3)
    return (micro === 0 ? '<0.001' : micro) + ' µg'
  }
  const shown = precision(v, 3)
  return (shown === 0 && v > 0 ? '<0.001' : shown) + ' ' + unit
}
export function adultBmi(age: number, heightCm: number, weightKg: number) {
  if (
    !Number.isInteger(age) ||
    age < 20 ||
    age > 120 ||
    !(heightCm >= 100 && heightCm <= 250) ||
    !(weightKg >= 25 && weightKg <= 350)
  )
    return undefined
  return precision(weightKg / (heightCm / 100) ** 2)
}
