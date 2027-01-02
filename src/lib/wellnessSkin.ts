import type { Data } from './model.ts'
import { validSkin, type SkinState, type SkinEntry, type SkinProduct, type SkinRoutine } from './life.ts'
import { validFoodDay as validDay } from './foodChanges.ts'
import { lastDays } from './dates.ts'

// Guard both the object being edited and its ID. An older journal can contain
// several entries on a date, and the user may need to change only one of them.
function revise<T extends { id: string }>(list: T[], next?: T, previous?: T) {
  if (!next && !previous) return
  const pos = previous ? list.indexOf(previous) : -1
  if (
    (previous && pos < 0) ||
    (next && previous && next.id !== previous.id) ||
    (next && !previous && list.some((item) => item.id === next.id))
  )
    return
  const updated = [...list]
  if (previous) updated.splice(pos, 1, ...(next ? [next] : []))
  else if (next) updated.push(next)
  return updated
}
export function writeSkin(before: SkinState, after?: SkinState) {
  if (!after || !validSkin(after) || before === after) return
  function write(d: Data, from: SkinState, to: SkinState) {
    if (!d.life || d.life.skin !== from) return d
    return { ...d, life: { ...d.life, skin: to } }
  }
  return { apply: (d: Data) => write(d, before, after), undo: (d: Data) => write(d, after, before) }
}
export function recordSkin(s: SkinState, today: string, next?: SkinEntry, previous?: SkinEntry) {
  if (next) {
    if (!validDay(next.day) || next.day > today || (previous && previous.day !== next.day)) return
    if (
      next.mood === undefined &&
      next.routineDone === undefined &&
      !next.concern?.trim() &&
      !next.note?.trim() &&
      !next.products.length
    )
      return
    const available = new Set([...s.products.map((p) => p.id), ...(previous?.products ?? [])])
    if (next.products.some((id) => !available.has(id))) return
  }
  const entries = revise(s.entries, next, previous)
  if (entries) return { ...s, entries }
}
export function saveProduct(s: SkinState, next: SkinProduct, previous?: SkinProduct) {
  if (!next.name.trim() || !next.kind.trim()) return
  const products = revise(s.products, next, previous)
  if (products) return { ...s, products }
}
export function removeProduct(s: SkinState, previous: SkinProduct) {
  const products = revise(s.products, undefined, previous)
  if (!products || products.some((p) => p.id === previous.id)) return
  // The confirmation explicitly covers unlinking. Keep all check-ins, dates
  // and notes. Undo restores the exact previous snapshot in a single step.
  return {
    ...s,
    products,
    routines: s.routines.filter((r) => r.productId !== previous.id),
    entries: s.entries.map((e) =>
      e.products.includes(previous.id)
        ? { ...e, products: e.products.filter((id) => id !== previous.id) }
        : e,
    ),
  }
}
export function setStep(s: SkinState, next?: SkinRoutine, previous?: SkinRoutine) {
  if (next) {
    if (
      !s.products.some((p) => p.id === next.productId) ||
      s.routines.some((r) => r !== previous && r.slot === next.slot && r.productId === next.productId)
    )
      return
  }
  const routines = revise(s.routines, next, previous)
  if (routines) return { ...s, routines }
}
export function moveStep(s: SkinState, step: SkinRoutine, dir: 1 | -1) {
  const at = s.routines.indexOf(step)
  if (at < 0) return
  let to = at + dir
  while (s.routines[to] && s.routines[to].slot !== step.slot) to += dir
  if (!s.routines[to]) return
  const routines = s.routines.slice()
  routines[at] = routines[to]
  routines[to] = step
  return { ...s, routines }
}
export function skinReview(s: SkinState, until: string) {
  const days = lastDays(until, 14)
  const rows = s.entries.filter((e) => e.day >= days[0] && e.day <= until)
  const dates = new Set(rows.map((e) => e.day))
  const moods = rows.flatMap((e) => (e.mood === undefined ? [] : [e.mood]))
  const completed = rows.filter((e) => e.routineDone === true)
  return {
    days: dates.size,
    entries: rows.length,
    ratings: moods.length,
    mean: moods.length ? moods.reduce((n, m) => n + m, 0) / moods.length : undefined,
    completed: new Set(completed.map((e) => e.day)).size,
    recent: rows.slice().sort((a, b) => b.day.localeCompare(a.day)),
  }
}
