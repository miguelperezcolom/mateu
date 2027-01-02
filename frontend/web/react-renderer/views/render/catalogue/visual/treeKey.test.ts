import { test } from 'node:test'
import assert from 'node:assert/strict'
import { treeKey } from './treeKey.ts'

const closed = { hasChildren: true, open: false, offers: false }

test('Right opens, Left closes, mirrored right to left', () => {
  assert.equal(treeKey('ArrowRight', closed), 'open')
  assert.equal(treeKey('ArrowLeft', closed), undefined)
  assert.equal(treeKey('ArrowLeft', { ...closed, open: true }), 'close')
  assert.equal(treeKey('ArrowLeft', { ...closed, rtl: true }), 'open')
})

test('Enter runs what the cell offers, else opens or closes the row', () => {
  assert.equal(treeKey('Enter', closed), 'open')
  assert.equal(treeKey('Enter', { ...closed, offers: true }), 'run')
  assert.equal(treeKey('Enter', { ...closed, hasChildren: false }), undefined)
})
