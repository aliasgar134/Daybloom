// Focus guard state machine. Pure: every transition takes `now`, so the wait, expiry,
// clock-change and race cases are testable without a phone.
//
// Plain rules:
// - Default is GUARDED: the in-app limits and focus intent apply as set.
// - A break is asked for, then confirmed only after a wait and a solvable quiz. It is
//   bounded, has a fixed end, and returns to GUARDED by itself on expiry, reload or
//   a clock that moves backwards.
// - A break can be extended only a limited number of times, and it can be cancelled.
// - An OVERRIDE is the owner's own emergency or essential access. It is logged, timed,
//   and never counted as a break. Nothing here blocks Android settings or uninstall.
// - Loosening a limit is delayed (10 minutes to 12 hours) and can be undone. Tightening
//   is immediate.
// - Android usage limits are warnings only in this app. Nothing here changes them.
import type { AppLimit } from './limits.ts'
import { hasTimeLimit, limitDays, limitWindows } from './limits.ts'

export const breakMinuteOptions = [5, 10, 15, 20, 30, 45, 60] as const
export const maxBreaksPerDay = 4
export const maxExtensionsPerBreak = 2
export const extensionMinuteOptions = [5, 10] as const
export const confirmWaitSeconds = 20
export const askExpiryMinutes = 10
export const overrideMinutes = 10
export const weakenMinMinutes = 10
export const weakenMaxMinutes = 12 * 60
export const maxOverrideLog = 20
export const maxPending = 50
const minuteMs = 60_000

export type Quiz = { question: string; answer: number }
export type PendingChange = {
  id: string
  limitId: string
  // null removes the limit when the delay ends.
  next: AppLimit | null
  createdAt: number
  effectiveAt: number
}
export type FocusState = {
  mode: 'guarded' | 'asking' | 'break' | 'override'
  askedAt?: number
  confirmAt?: number
  askMinutes?: number
  quiz?: Quiz
  startedAt?: number
  endsAt?: number
  extensions?: number
  breakMinutes?: number
  overrideReason?: 'emergency' | 'essential'
  day?: string
  breaksToday: number
  pending: PendingChange[]
  overrides: number[]
}

export type Result = { ok: true; state: FocusState } | { ok: false; state: FocusState; reason: string }

export function initialFocus(): FocusState {
  return { mode: 'guarded', breaksToday: 0, pending: [], overrides: [] }
}

/** A deterministic quiz from the request time. Solvable, and the answer is stored with the ask. */
export function makeQuiz(seed: number): Quiz {
  const a = (seed % 7) + 3
  const b = (Math.floor(seed / 7) % 6) + 2
  const c = (Math.floor(seed / 42) % 5) + 1
  return { question: `What is ${a} × ${b} + ${c}?`, answer: a * b + c }
}

export function dayOf(now: number) {
  const d = new Date(now)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Brings the state back in line with the clock. A break that has expired, a break that
 * started in the future (clock moved back), or an old ask all return to GUARDED. */
export function resolveFocus(state: FocusState, now: number): FocusState {
  const base = { ...state, pending: state.pending ?? [], overrides: state.overrides ?? [] }
  if (base.day && base.day !== dayOf(now)) base.breaksToday = 0
  if (base.mode === 'break') {
    const valid = typeof base.startedAt === 'number' && typeof base.endsAt === 'number' && base.endsAt > base.startedAt
    if (!valid || now >= base.endsAt! || now < base.startedAt! - minuteMs) return guard(base)
  }
  if (base.mode === 'override') {
    const last = base.overrides[base.overrides.length - 1] ?? 0
    if (now >= last + overrideMinutes * minuteMs || now < last - minuteMs) return guard(base)
  }
  if (base.mode === 'asking' && (now >= (base.askedAt ?? 0) + askExpiryMinutes * minuteMs || now < (base.askedAt ?? 0) - minuteMs))
    return guard(base)
  return base
}

function guard(s: FocusState): FocusState {
  return {
    mode: 'guarded',
    breaksToday: s.breaksToday,
    day: s.day,
    pending: s.pending,
    overrides: s.overrides,
  }
}

/** Step 1: ask for a break. The user must wait, then answer the quiz. */
export function askBreak(state: FocusState, now: number, minutes: number): Result {
  const s = resolveFocus(state, now)
  if (s.mode !== 'guarded') return { ok: false, state: s, reason: 'A focus state is already in place.' }
  if (!(breakMinuteOptions as readonly number[]).includes(minutes))
    return { ok: false, state: s, reason: 'Choose a break of 5 to 60 minutes.' }
  const day = dayOf(now)
  const today = s.day === day ? s.breaksToday : 0
  if (today >= maxBreaksPerDay) return { ok: false, state: s, reason: 'You have used today’s breaks. Tomorrow resets.' }
  return {
    ok: true,
    state: {
      ...s,
      mode: 'asking',
      askedAt: now,
      confirmAt: now + confirmWaitSeconds * 1000,
      askMinutes: minutes,
      quiz: makeQuiz(Math.floor(now / 1000)),
      day,
      breaksToday: today,
    },
  }
}

/** Step 2: confirm after the wait, with the right answer. */
export function confirmBreak(state: FocusState, now: number, answer: number): Result {
  const s = resolveFocus(state, now)
  if (s.mode !== 'asking' || !s.quiz || !s.askMinutes) return { ok: false, state: s, reason: 'No break is waiting to start.' }
  if (now < (s.confirmAt ?? 0))
    return { ok: false, state: s, reason: `Wait ${Math.ceil(((s.confirmAt ?? 0) - now) / 1000)} more seconds.` }
  if (!Number.isInteger(answer) || answer !== s.quiz.answer) return { ok: false, state: s, reason: 'That answer is not right. Try again.' }
  const end = now + s.askMinutes * minuteMs
  return {
    ok: true,
    state: {
      ...s,
      mode: 'break',
      startedAt: now,
      endsAt: end,
      extensions: 0,
      breakMinutes: s.askMinutes,
      askedAt: undefined,
      confirmAt: undefined,
      askMinutes: undefined,
      quiz: undefined,
      breaksToday: (s.breaksToday ?? 0) + 1,
    },
  }
}

export function cancelAsk(state: FocusState, now: number): FocusState {
  const s = resolveFocus(state, now)
  return s.mode === 'asking' ? guard(s) : s
}

/** Extend a running break, limited per break. Never more than the cap. */
export function extendBreak(state: FocusState, now: number, minutes: number): Result {
  const s = resolveFocus(state, now)
  if (s.mode !== 'break') return { ok: false, state: s, reason: 'There is no break to extend.' }
  if (!(extensionMinuteOptions as readonly number[]).includes(minutes)) return { ok: false, state: s, reason: 'Extend by 5 or 10 minutes.' }
  if ((s.extensions ?? 0) >= maxExtensionsPerBreak) return { ok: false, state: s, reason: 'This break has no extensions left.' }
  return { ok: true, state: { ...s, endsAt: s.endsAt! + minutes * minuteMs, extensions: (s.extensions ?? 0) + 1 } }
}

export function endBreak(state: FocusState, now: number): FocusState {
  const s = resolveFocus(state, now)
  return s.mode === 'break' ? guard(s) : s
}

/** The owner’s own emergency or essential access. Timed, logged, and not a break. */
export function override(state: FocusState, now: number, reason: 'emergency' | 'essential'): FocusState {
  const s = resolveFocus(state, now)
  return {
    ...s,
    mode: 'override',
    overrideReason: reason,
    overrides: [...s.overrides, now].slice(-maxOverrideLog),
  }
}

// --------------------------------------------------------- rule changes ---
const ruleRank = { remind: 0, nudge: 1, block: 2 } as const

/** Whether changing a limit loosens it (delayed) or tightens it (immediate). */
export function classifyChange(before: AppLimit | undefined, after: AppLimit | undefined): 'stronger' | 'weaker' | 'same' {
  if (!before && !after) return 'same'
  if (!after) return 'weaker'
  if (!before) return 'stronger'
  const timeThreshold = (l: AppLimit) => (hasTimeLimit(l) ? l.minutes : Infinity)
  const opensThreshold = (l: AppLimit) => (l.opens && l.opens > 0 ? l.opens : Infinity)
  const hourThreshold = (l: AppLimit) => (l.hourMinutes && l.hourMinutes > 0 ? l.hourMinutes : Infinity)
  const rank = (l: AppLimit) => ruleRank[(l.rule === 'nudge' || l.rule === 'block' ? l.rule : 'remind') as keyof typeof ruleRank]
  // A translated window of the same size may still remove guarded time.
  // Compare the actual covered intervals, including touching/overlapping windows.
  function covers(a: AppLimit,b:AppLimit){
    const days=limitDays(a), windows=[...limitWindows(a)].sort((x,y)=>x.from-y.from)
    return limitDays(b).every(d=>days.includes(d)) && limitWindows(b).every(w=>{
      let end=w.from
      for(const candidate of windows){
        if(candidate.from>end)break
        end=Math.max(end,candidate.to)
        if(end>=w.to)return true
      }
      return false
    })
  }
  const dims: [number, number][] = [
    [timeThreshold(after), timeThreshold(before)],
    [opensThreshold(after), opensThreshold(before)],
    [hourThreshold(after), hourThreshold(before)],
  ]
  const weaker =
    dims.some(([a, b]) => a > b) ||
    rank(after) < rank(before) ||
    (!!after.essential && !before.essential) ||
    !covers(after,before) ||
    (after.cooldownMinutes ?? 0) < (before.cooldownMinutes ?? 0)
  if (weaker) return 'weaker'
  const stronger =
    dims.some(([a, b]) => a < b) ||
    rank(after) > rank(before) ||
    (!!before.essential && !after.essential) ||
    !covers(before,after) ||
    (after.cooldownMinutes ?? 0) > (before.cooldownMinutes ?? 0)
  return stronger ? 'stronger' : 'same'
}

export function queueWeaken(
  state: FocusState,
  now: number,
  change: { limitId: string; next: AppLimit | null },
  delayMinutes: number,
  id: string,
): Result {
  const s = resolveFocus(state, now)
  if (!Number.isInteger(delayMinutes) || delayMinutes < weakenMinMinutes || delayMinutes > weakenMaxMinutes)
    return { ok: false, state: s, reason: 'A loosening waits between 10 minutes and 12 hours.' }
  if (s.pending.length >= maxPending) return { ok: false, state: s, reason: 'Too many loosening changes are waiting.' }
  if (s.pending.some((p) => p.limitId === change.limitId)) return { ok: false, state: s, reason: 'A change for this limit is already waiting.' }
  return {
    ok: true,
    state: {
      ...s,
      pending: [...s.pending, { id, limitId: change.limitId, next: change.next, createdAt: now, effectiveAt: now + delayMinutes * minuteMs }],
    },
  }
}

export function undoPending(state: FocusState, id: string): FocusState {
  return { ...state, pending: state.pending.filter((p) => p.id !== id) }
}

/** Applies every loosening whose delay has ended. Returns the new limits and state. */
export function applyDue(state: FocusState, now: number, limits: AppLimit[]) {
  const s = resolveFocus(state, now)
  const due = s.pending.filter((p) => p.effectiveAt <= now)
  if (!due.length) return { state: s, limits }
  let next = [...limits]
  for (const p of due) {
    if (p.next === null) next = next.filter((l) => l.id !== p.limitId)
    else if (next.some((l) => l.id === p.limitId)) next = next.map((l) => (l.id === p.limitId ? p.next! : l))
    else next = [...next, p.next]
  }
  return { state: { ...s, pending: s.pending.filter((p) => p.effectiveAt > now) }, limits: next }
}
