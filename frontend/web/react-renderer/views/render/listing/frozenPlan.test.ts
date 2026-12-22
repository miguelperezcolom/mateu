import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frozenSpecOf, stickyPlan } from './frozenPlan.ts'

const metas: Record<string, Record<string, unknown>> = {
  customer: { frozen: true },
  ref: {},
  city: {},
  total: { frozenToEnd: true },
}
const metaOf = (id: string) => metas[id] ?? {}

test('the leading run of frozen columns and the trailing run of frozenToEnd ones', () => {
  assert.deepEqual(frozenSpecOf(['customer', 'ref', 'city', 'total'], metaOf), { start: 1, end: 1 })
  assert.deepEqual(frozenSpecOf(['ref', 'customer', 'city'], metaOf), { start: 0, end: 0 }, 'a frozen column moved away from its edge scrolls')
  assert.deepEqual(frozenSpecOf(['ref', 'city'], metaOf), { start: 0, end: 0 })
  assert.deepEqual(frozenSpecOf(['customer'], metaOf), { start: 1, end: 0 })
})

test('the row-actions column is pinned with the end run, or alone when the wire froze the actions', () => {
  assert.deepEqual(frozenSpecOf(['customer', 'ref', 'total'], metaOf, [{ id: 'run' }]), { start: 1, end: 2 })
  assert.deepEqual(frozenSpecOf(['customer', 'ref'], metaOf, [{ id: 'run', frozenToEnd: true }]), { start: 1, end: 1 })
  assert.deepEqual(frozenSpecOf(['customer', 'ref'], metaOf, [{ id: 'run' }]), { start: 1, end: 0 })
})

test('each sticky column is offset by the widths before it (start) or after it (end)', () => {
  const plan = stickyPlan([40, 100, 80, 60, 50], 2, 2)
  assert.deepEqual(plan[0], { side: 'start', offset: 0, edge: false })
  assert.deepEqual(plan[1], { side: 'start', offset: 40, edge: true })
  assert.equal(plan[2], undefined)
  assert.deepEqual(plan[3], { side: 'end', offset: 50, edge: true })
  assert.deepEqual(plan[4], { side: 'end', offset: 0, edge: false })
  assert.ok(stickyPlan([10, 10], 0, 0).every((p) => p === undefined))
  assert.equal(stickyPlan([10, 10], 2, 2).filter((p) => p?.side === 'end').length, 0, 'never more than the columns there are')
})
