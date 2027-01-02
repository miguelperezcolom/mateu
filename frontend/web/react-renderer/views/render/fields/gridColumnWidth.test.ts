import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixedColumnWidth, readOnlyColumnMinWidth } from './gridColumnWidth.ts'

test("a column is never narrower than its header's longest word", () => {
  assert.equal(readOnlyColumnMinWidth('Description', []), 'calc(13ch + 1rem)')
  assert.equal(readOnlyColumnMinWidth('Conf. Prov', []), 'calc(6ch + 1rem)')
})

test('nor than its longest short value (a date is not split at its hyphen), capped at 24ch', () => {
  assert.equal(readOnlyColumnMinWidth('End', ['2026-12-17']), 'calc(10ch + 1rem)')
  assert.equal(readOnlyColumnMinWidth('Note', ['x'.repeat(200)]), 'calc(24ch + 1rem)')
  assert.equal(readOnlyColumnMinWidth('Ok', [true, { a: 1 }, null]), 'calc(3ch + 1rem)')
})

test('a read-only list keeps a fixed width while another column takes what is left', () => {
  const line = { width: '70px', flexGrow: '0' }
  assert.equal(fixedColumnWidth(line, [line, {}]), '70px')
  assert.equal(fixedColumnWidth(line, [line, { width: '9rem', flexGrow: '0' }]), undefined)
  assert.equal(fixedColumnWidth({ width: '70px' }, [{ width: '70px' }, {}]), undefined)
  assert.equal(fixedColumnWidth({}, [line, {}]), undefined)
})
