import test from 'node:test'
import assert from 'node:assert/strict'
import { styleOf } from './styleOf.ts'

test('a layout keeps the distance to what is above it, and no value that loads or evaluates', () => {
  assert.deepEqual(styleOf({ style: 'margin-top: 1rem; color: red; width: 100%;' }), { marginTop: '1rem', width: '100%' })
  assert.deepEqual(styleOf({ style: 'width: url(x); position: fixed;' }), {})
})
