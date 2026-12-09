import { test } from 'node:test'
import assert from 'node:assert/strict'
import { busyBarShown, holdOwnIndicator, ownIndicatorShown, resetOwnIndicators, subscribeOwnIndicators } from './waitIndicators.ts'

/**
 * One progress indicator per request: the busy bar is the last resort, standing down while a
 * skeleton, the boot loader or the pressed control shows the wait (3.0.19: a first load drew the
 * boot spinner AND the bar, a navigation the skeleton AND the bar, an action the button's spinner AND
 * the bar).
 */
test('the bar shows only while the session is busy and nothing else shows the wait', () => {
  assert.equal(busyBarShown(false, false), false)
  assert.equal(busyBarShown(true, false), true)
  assert.equal(busyBarShown(true, true), false)
})

test('holds are counted: the bar comes back only when the last own indicator goes', () => {
  resetOwnIndicators()
  const heard: boolean[] = []
  const off = subscribeOwnIndicators((held) => heard.push(held))
  const skeleton = holdOwnIndicator()
  const pressed = holdOwnIndicator()
  assert.equal(ownIndicatorShown(), true)
  skeleton()
  assert.equal(ownIndicatorShown(), true)
  pressed()
  pressed() // releasing twice is harmless
  assert.equal(ownIndicatorShown(), false)
  assert.deepEqual(heard, [true, false])
  off()
})
