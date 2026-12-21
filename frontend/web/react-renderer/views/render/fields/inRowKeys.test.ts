import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enterFrom, withoutRow } from './inRowKeys.ts'

// A grid edited in its rows: Enter goes down the column, and after the last row adds one — unless the
// last row is one just added and still empty (a second Enter would pile up empty rows).
test('Enter goes to the same column of the next row', () => {
  assert.deepEqual(enterFrom([{ a: 1 }, { a: 2 }], 0), { focus: 1 })
})

test('Enter on the last row adds a row', () => {
  assert.deepEqual(enterFrom([{ a: 1 }, { a: 2 }], 1), { add: true })
})

test('Enter on a last row just added and still empty does nothing', () => {
  assert.equal(enterFrom([{ a: 1 }, { a: null, _initial: {} }], 1), null)
})

// removing a row renumbers rows the server numbered (0, 1, 2…), and leaves alone the ids a row added
// on the client took
test('removing a row renumbers the numbered rows only', () => {
  assert.deepEqual(withoutRow([{ _rowNumber: 0 }, { _rowNumber: 1 }, { _rowNumber: 2 }], 0), [{ _rowNumber: 0 }, { _rowNumber: 1 }])
  assert.deepEqual(withoutRow([{ _rowNumber: 0 }, { _rowNumber: 'new-x' }], 0), [{ _rowNumber: 'new-x' }])
})
