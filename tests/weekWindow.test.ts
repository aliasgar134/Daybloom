import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canGoBack, canGoForward, MAX_WEEKS_BACK, swipeStep, windowDays, SWIPE_MIN_PX } from '../src/lib/weekWindow.ts'

test('a window is seven days ending on the anchor, oldest first, and moves back by whole weeks', () => {
  assert.deepEqual(windowDays('2027-01-07', 0), ['2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07'])
  assert.equal(windowDays('2027-01-07', 1)[6], '2026-12-31')
  assert.equal(windowDays('2027-01-07', 1).length, 7)
})

test('windows cross month and year boundaries correctly', () => {
  assert.equal(windowDays('2027-01-03', 0)[0], '2026-12-28')
  assert.equal(windowDays('2028-03-01', 0)[6], '2028-03-01')
  assert.equal(windowDays('2028-03-01', 0)[0], '2028-02-24', 'the window crosses 29 February of a leap year')
  assert.equal(windowDays('2028-03-01', 0)[1], '2028-02-25')
})

test('going back stops when the window would no longer reach the earliest habit day', () => {
  // Habit starts 2027-01-05. The window ending 2027-01-07 already shows it; one week earlier does not.
  assert.equal(canGoBack('2027-01-07', 0, '2027-01-05'), true, 'current window has the start; back is allowed while it still reaches it')
  assert.equal(canGoBack('2027-01-07', 1, '2027-01-05'), false, 'a window ending 2026-12-31 is before the start')
  assert.equal(canGoBack('2027-01-07', 0, undefined), false, 'no habits, nowhere to go')
})

test('going back is capped at a year of windows, and forward only returns toward today', () => {
  assert.equal(canGoBack('2027-06-01', MAX_WEEKS_BACK, '2000-01-01'), false)
  assert.equal(canGoForward(0), false)
  assert.equal(canGoForward(2), true)
})

test('a swipe needs a clear horizontal move, and its direction gives older or newer', () => {
  assert.equal(swipeStep(SWIPE_MIN_PX + 10, 0), 'older', 'a rightward drag shows an earlier week')
  assert.equal(swipeStep(-(SWIPE_MIN_PX + 10), 4), 'newer', 'a leftward drag shows a later week')
  assert.equal(swipeStep(20, 0), null, 'a small movement is not a swipe')
  assert.equal(swipeStep(60, 50), null, 'a mostly vertical drag is scrolling, not a swipe')
})
