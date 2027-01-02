import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boxesToPress } from './shiftChecks.ts'

const boxes = ['a', 'b', 'c', 'd', 'e']

test('Shift presses the rows in between that are not yet as the one pressed', () => {
  // a was checked, then e is pressed with Shift (it is checked now) and c already was
  const on = new Set(['a', 'c', 'e'])
  assert.deepEqual(boxesToPress(boxes, (b) => on.has(b), 'e', 'a'), ['b', 'd'])
})

test('and unchecks them when the one pressed is unchecked, in either direction', () => {
  const on = new Set(['b', 'c', 'e'])
  assert.deepEqual(boxesToPress(boxes, (x) => on.has(x), 'a', 'd'), ['b', 'c'])
})
