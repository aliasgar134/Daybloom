// Rules for the habit week strip: which seven days a window shows, how far back
// it can move, and how a horizontal swipe is read. Kept pure so the bounds can be
// tested without a browser.
import { offset } from './dates.ts'

export const WEEK_DAYS = 7
/** A year of windows at most, so the strip cannot wander off into history. */
export const MAX_WEEKS_BACK = 52
/** Swipes shorter than this, or mostly vertical, are treated as scrolling. */
export const SWIPE_MIN_PX = 48

/** The seven days ending `anchor`, shifted `back` windows into the past. Oldest first. */
export function windowDays(anchor: string, back: number): string[] {
  const end = offset(anchor, -WEEK_DAYS * Math.max(0, back))
  return Array.from({ length: WEEK_DAYS }, (_, i) => offset(end, i - WEEK_DAYS + 1))
}

/**
 * Whether one more window into the past still shows a day on or after the
 * earliest habit start. Without habits there is nothing to go back to.
 */
export function canGoBack(anchor: string, back: number, earliest: string | undefined): boolean {
  if (!earliest || back >= MAX_WEEKS_BACK) return false
  const nextEnd = offset(anchor, -WEEK_DAYS * (back + 1))
  return nextEnd >= offset(earliest, -WEEK_DAYS + 1)
}

export function canGoForward(back: number): boolean {
  return back > 0
}

/** Reads a drag as a step. A leftward drag moves to a later week, a rightward one to an earlier week. */
export function swipeStep(dx: number, dy: number): 'older' | 'newer' | null {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return null
  return dx > 0 ? 'older' : 'newer'
}
