import test from 'node:test'
import assert from 'node:assert/strict'
import { formColumnsOf } from './formColumns.ts'

test('a form never draws more columns than it declares', () => {
  assert.equal(formColumnsOf(1), '1fr')
  assert.equal(formColumnsOf(2), 'repeat(auto-fit, minmax(max(min(16rem, 100%), calc((100% - 1 * var(--stack-gap-normal, 1rem)) / 2)), 1fr))')
})
