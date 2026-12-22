import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  activeGridLayoutOf, declaredGridLayoutOf, gridLayoutChoicesOf, gridLayoutForView, gridLayoutOfView, gridLayoutScope, readGridLayout, writeGridLayout,
} from './gridLayout.ts'
import { GRID_LAYOUT_KEY, conditionsOf, layoutOf, layoutValuesOf } from '../../monorepo/libs/mateu/src/mateu/ui/infra/savedViewsStore.ts'

// a browser's localStorage, for the shared store
const memory = new Map<string, string>()
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => memory.get(k) ?? null,
    setItem: (k: string, v: string) => { memory.set(k, String(v)) },
    removeItem: (k: string) => { memory.delete(k) },
  },
})

test('the choices: the switchable layouts the listing offers, in its order, with its default', () => {
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'list', gridLayouts: ['table', 'list', 'cards'] }), { offered: ['table', 'list', 'cards'], wireDefault: 'list' })
  // tree / auto are not views of the same rows; duplicates once; `card` is cards
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'tree', 'auto', 'card', 'table'] }).offered, ['table', 'cards'])
  // fewer than two: no switcher, the declared layout stays
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'cards', gridLayouts: ['cards'] }), { offered: [], wireDefault: 'cards' })
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'masterDetail' }), { offered: [], wireDefault: 'masterDetail' })
  // a default that is not one of them (an older server): the table when offered, else the first
  assert.equal(gridLayoutChoicesOf({ gridLayout: 'auto', gridLayouts: ['cards', 'table'] }).wireDefault, 'table')
  assert.equal(gridLayoutChoicesOf({ gridLayouts: ['cards', 'list'] }).wireDefault, 'cards')
  // a renderer that draws fewer layouts narrows them
  assert.deepEqual(gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'masterDetail'] }, ['list', 'cards']).offered, [])
  assert.equal(declaredGridLayoutOf({ listingType: 'card' }), 'cards')
  assert.equal(declaredGridLayoutOf({}), 'auto')
})

test('the active layout: the remembered choice while it is offered, else the default', () => {
  const choices = gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] })
  assert.equal(activeGridLayoutOf(choices, undefined), 'table')
  assert.equal(activeGridLayoutOf(choices, 'cards'), 'cards')
  assert.equal(activeGridLayoutOf(choices, 'masterDetail'), 'table')
  // a listing that offers no choice draws its declared layout whatever was remembered
  assert.equal(activeGridLayoutOf(gridLayoutChoicesOf({ gridLayout: 'list' }), 'cards'), 'list')
})

test('the choice is remembered per listing under `${pathname}#${listingId}` in mateu-grid-layouts', () => {
  memory.clear()
  const scope = gridLayoutScope('products', '/catalogue')
  assert.equal(scope, '/catalogue#products')
  assert.equal(gridLayoutScope('', '/catalogue'), '/catalogue#crud')
  writeGridLayout(scope, 'cards', 'table')
  assert.equal(readGridLayout(scope), 'cards')
  assert.deepEqual(JSON.parse(memory.get('mateu-grid-layouts') ?? '{}'), { '/catalogue#products': 'cards' })
  assert.equal(readGridLayout(gridLayoutScope('other', '/catalogue')), undefined)
  // going back to the default forgets it
  writeGridLayout(scope, 'table', 'table')
  assert.equal(readGridLayout(scope), undefined)
})

test('a saved view keeps the result view when it is not the default, as `_gridLayout`, never as a condition', () => {
  const choices = gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] })
  const values = layoutValuesOf({ gridLayout: gridLayoutForView(choices, 'cards') }, undefined, choices.wireDefault)
  assert.deepEqual(values, { [GRID_LAYOUT_KEY]: 'cards' })
  assert.equal(GRID_LAYOUT_KEY, '_gridLayout')
  assert.deepEqual(layoutValuesOf({ gridLayout: gridLayoutForView(choices, 'table') }, undefined, choices.wireDefault), {})
  // a listing with no choice keeps none
  assert.equal(gridLayoutForView(gridLayoutChoicesOf({ gridLayout: 'list' }), 'list'), undefined)
  assert.deepEqual(conditionsOf({ searchText: 'desk', _gridLayout: 'cards' }), { searchText: 'desk' })
  assert.equal(layoutOf({ _gridLayout: 'cards' }).gridLayout, 'cards')
})

test('applying a view: its offered layout, the default when it carries none, an unknown one dropped', () => {
  const choices = gridLayoutChoicesOf({ gridLayout: 'table', gridLayouts: ['table', 'list', 'cards'] })
  assert.equal(gridLayoutOfView(choices, 'list'), 'list')
  assert.equal(gridLayoutOfView(choices, undefined), 'table')
  assert.equal(gridLayoutOfView(choices, 'masterDetail'), null)
  assert.equal(gridLayoutOfView(gridLayoutChoicesOf({ gridLayout: 'list' }), 'cards'), null)
})
