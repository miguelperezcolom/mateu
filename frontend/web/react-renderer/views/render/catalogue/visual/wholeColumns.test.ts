import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cutColumns, wholeColumnWidth } from './wholeColumns.ts'

test('columns are widened until a whole number of them fits', () => {
  assert.equal(wholeColumnWidth(246, 58), 61) // four of them
  assert.equal(wholeColumnWidth(100, 58), 100)
  assert.equal(wholeColumnWidth(40, 58), undefined) // not even one: as they are
})

test('a column under either edge is cut, one that only touches it is not', () => {
  const columns = [0, 50, 100, 150].map((left) => ({ left, right: left + 50 }))
  assert.deepEqual(cutColumns(columns, 50, 150), [])
  assert.deepEqual(cutColumns(columns, 70, 170), [1, 3])
})
