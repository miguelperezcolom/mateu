import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readOnlyColumnMinWidth } from './gridColumnWidth.ts'

test("a column is never narrower than its header's longest word", () => {
  assert.equal(readOnlyColumnMinWidth('Description', []), 'calc(13ch + 1rem)')
  assert.equal(readOnlyColumnMinWidth('Conf. Prov', []), 'calc(6ch + 1rem)')
})

test('nor than its longest short value (a date is not split at its hyphen), capped at 24ch', () => {
  assert.equal(readOnlyColumnMinWidth('End', ['2026-12-17']), 'calc(10ch + 1rem)')
  assert.equal(readOnlyColumnMinWidth('Note', ['x'.repeat(200)]), 'calc(24ch + 1rem)')
  assert.equal(readOnlyColumnMinWidth('Ok', [true, { a: 1 }, null]), 'calc(3ch + 1rem)')
})
