import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isPicked, togglePick } from './picks.ts'

const rows = [{ id: '1', name: 'a', __mateuRowKey: '1#0' }, { id: '2', name: 'b', __mateuRowKey: '2#1' }]

test('a row box adds and removes its row, whatever copy of it the selection keeps', () => {
  assert.equal(isPicked([{ id: '1', name: 'a' }], rows[0]), true)
  assert.deepEqual(togglePick([], rows, rows[1]), [rows[1]])
  assert.deepEqual(togglePick([{ id: '1', name: 'a' }], rows, rows[1]), rows)
  assert.deepEqual(togglePick([{ id: '1', name: 'a' }], rows, rows[0]), [])
})

test('rows without an id are told apart by what they say', () => {
  const plain = [{ name: 'a', __mateuRowKey: 'row-0' }, { name: 'b', __mateuRowKey: 'row-1' }]
  assert.deepEqual(togglePick([{ name: 'b' }], plain, plain[1]), [])
  assert.equal(isPicked([{ name: 'b' }], plain[0]), false)
})
