import { test } from 'node:test'
import assert from 'node:assert/strict'
import { moreToTheRight } from './moreToTheRight.ts'

test('there is more on the right until the end of the scroll, in either direction of writing', () => {
  assert.equal(moreToTheRight(0, 358, 476), true)
  assert.equal(moreToTheRight(118, 358, 476), false)
  assert.equal(moreToTheRight(-118, 358, 476), false)
  assert.equal(moreToTheRight(0, 358, 358), false)
})
