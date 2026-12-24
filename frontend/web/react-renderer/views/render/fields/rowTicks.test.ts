import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { tickOf, tickedRows, withTick } from './rowTicks.ts'

const rows = [{ _rowNumber: 0, a: 'pen' }, { _rowNumber: '5f1c', a: 'nut' }, { _rowNumber: 'new-x', a: 'bolt' }]

test('ticking an added row ticks that one alone', () => {
  const ticked = withTick(new Set(), rows[1], true)
  assert.deepEqual(rows.map((row) => ticked.has(tickOf(row))), [false, true, false])
  assert.deepEqual(tickedRows(rows, ticked), [rows[1]])
})

test('two added rows are ticked and unticked apart, next to a numbered one', () => {
  let ticked = withTick(withTick(withTick(new Set(), rows[2], true), rows[1], true), rows[0], true)
  assert.deepEqual(tickedRows(rows, ticked), rows)
  ticked = withTick(ticked, rows[2], false)
  assert.deepEqual(tickedRows(rows, ticked), [rows[0], rows[1]])
})

test('the row editor never reads a row number as a number', () => {
  const source = readFileSync(new URL('./rowEditor.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /Number\([^)]*_rowNumber/)
})
