import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pageFrameOf } from './pageFrame.ts'

const listing = { width: 'fixed' as const, cap: '1280px' }
const column = { width: 'fixed' as const, cap: '900px' }

test('a record opened from a listing: the header as wide as the listing, the body keeps its column (3.0.22)', () => {
  const frame = pageFrameOf(column, { pageType: 'detail', viaMediator: true }, listing)
  assert.deepEqual(frame, { header: 'fixed', headerCap: '1280px', body: 'fixed', bodyCap: '900px' })
  // a full-width listing: a full-width header over the fixed column
  assert.deepEqual(pageFrameOf(column, { pageType: 'form', viaMediator: true }, { width: 'full', cap: '1280px' }),
    { header: 'full', headerCap: 'none', body: 'fixed', bodyCap: '900px' })
})

test('the body is never wider than its header: an edge body gets an edge header', () => {
  const frame = pageFrameOf({ width: 'edge', cap: '1280px' }, { pageType: 'detail', viaMediator: true }, { width: 'full', cap: '1280px' })
  assert.equal(frame.header, 'edge')
  assert.equal(frame.bodyCap, null)
})

test('a page not opened from a listing keeps one width', () => {
  assert.deepEqual(pageFrameOf(column, { pageType: 'detail', viaMediator: false }, listing),
    { header: 'fixed', headerCap: '900px', body: 'fixed', bodyCap: null })
  assert.deepEqual(pageFrameOf(listing, { pageType: 'collection', viaMediator: true }, listing),
    { header: 'fixed', headerCap: '1280px', body: 'fixed', bodyCap: null })
})
