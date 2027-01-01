// Press handling for habit controls: a tap runs the normal action, a long press
// opens the detail route, and movement or a cancelled pointer (a scroll that
// takes over) never runs either. Kept free of React so the timing is testable.
export const LONG_PRESS_MS = 480
export const CANCEL_MOVE_PX = 10

export type PressOutcome = 'tap' | 'long' | 'cancelled'

export type PressDeps = {
  onLong: () => void
  schedule: (fn: () => void, ms: number) => unknown
  clear: (handle: unknown) => void
  ms?: number
}

export function createPress(deps: PressDeps) {
  const ms = deps.ms ?? LONG_PRESS_MS
  let timer: unknown = null
  let active = false
  let moved = false
  let fired = false
  let x0 = 0
  let y0 = 0
  const stopTimer = () => {
    if (timer !== null) deps.clear(timer)
    timer = null
  }
  return {
    down(x: number, y: number) {
      stopTimer()
      active = true
      moved = false
      fired = false
      x0 = x
      y0 = y
      timer = deps.schedule(() => {
        timer = null
        if (active && !moved) {
          fired = true
          deps.onLong()
        }
      }, ms)
    },
    move(x: number, y: number) {
      if (!active || moved) return
      if (Math.hypot(x - x0, y - y0) > CANCEL_MOVE_PX) {
        moved = true
        stopTimer()
      }
    },
    // Called on pointerup. Returns what the press was, so the click that follows
    // can be ignored when it was not a tap.
    up(): PressOutcome {
      stopTimer()
      if (!active) return 'cancelled'
      active = false
      if (fired) return 'long'
      return moved ? 'cancelled' : 'tap'
    },
    // pointercancel, pointerleave or unmount.
    cancel() {
      stopTimer()
      active = false
    },
    get pending() {
      return active
    },
  }
}
