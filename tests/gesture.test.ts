import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPress, CANCEL_MOVE_PX, LONG_PRESS_MS } from '../src/lib/gesture.ts'

// A manual clock: schedule() queues a callback, advance() runs the due ones.
function clock() {
  let now = 0
  const queue: { at: number; fn: () => void; id: number; done: boolean }[] = []
  let next = 1
  return {
    schedule: (fn: () => void, ms: number) => {
      const t = { at: now + ms, fn, id: next++, done: false }
      queue.push(t)
      return t
    },
    clear: (h: unknown) => {
      ;(h as { done: boolean }).done = true
    },
    advance(ms: number) {
      now += ms
      for (const t of [...queue].sort((a, b) => a.at - b.at)) if (!t.done && t.at <= now) {
        t.done = true
        t.fn()
      }
    },
  }
}

function press(onLong: () => void) {
  const c = clock()
  const p = createPress({ onLong, schedule: c.schedule, clear: c.clear })
  return { p, advance: c.advance }
}

test('a quick tap is a tap and never a long press', () => {
  let long = 0
  const { p, advance } = press(() => long++)
  p.down(10, 10)
  advance(LONG_PRESS_MS - 50)
  assert.equal(p.up(), 'tap')
  advance(1000)
  assert.equal(long, 0)
})

test('holding past the threshold fires once and the release is not a tap', () => {
  let long = 0
  const { p, advance } = press(() => long++)
  p.down(10, 10)
  advance(LONG_PRESS_MS + 5)
  assert.equal(long, 1)
  assert.equal(p.up(), 'long', 'the click that follows a long press must be ignored')
  advance(5000)
  assert.equal(long, 1, 'a long press fires only once')
})

test('moving beyond the slop cancels the long press, so a scroll never opens the habit', () => {
  let long = 0
  const { p, advance } = press(() => long++)
  p.down(10, 10)
  p.move(10 + CANCEL_MOVE_PX + 2, 10)
  advance(LONG_PRESS_MS * 3)
  assert.equal(long, 0)
  assert.equal(p.up(), 'cancelled', 'a drag is not a tap either')
})

test('small jitter inside the slop still counts as a steady press', () => {
  let long = 0
  const { p, advance } = press(() => long++)
  p.down(10, 10)
  p.move(12, 11)
  advance(LONG_PRESS_MS + 5)
  assert.equal(long, 1)
})

test('a cancelled pointer (scroll takeover or leaving the card) stops the timer and reports nothing', () => {
  let long = 0
  const { p, advance } = press(() => long++)
  p.down(10, 10)
  p.cancel()
  advance(LONG_PRESS_MS * 2)
  assert.equal(long, 0)
  assert.equal(p.pending, false)
  assert.equal(p.up(), 'cancelled')
})

test('a second press restarts the timer cleanly and an old press cannot fire', () => {
  let long = 0
  const { p, advance } = press(() => long++)
  p.down(0, 0)
  advance(300)
  p.down(0, 0)
  advance(300)
  assert.equal(long, 0, 'the second press has only been held 300 ms')
  advance(LONG_PRESS_MS)
  assert.equal(long, 1)
})
