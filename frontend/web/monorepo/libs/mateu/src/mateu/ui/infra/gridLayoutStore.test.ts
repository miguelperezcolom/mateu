// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { chosenGridLayout, gridLayoutScope, offeredGridLayouts, readGridLayout, writeGridLayout } from './gridLayoutStore'
import { GRID_LAYOUT_KEY, conditionsOf, layoutOf, layoutValuesOf, reconcileView } from './savedViewsStore'

afterEach(() => localStorage.clear())

describe('gridLayoutStore', () => {
    it('offers only the switchable layouts, once each, and nothing below two', () => {
        expect(offeredGridLayouts(['table', 'tree', 'cards', 'table', 'auto'])).toEqual(['table', 'cards'])
        expect(offeredGridLayouts(['cards', 'tree'])).toEqual([])
        expect(offeredGridLayouts(undefined)).toEqual([])
    })

    it('scopes a choice by route and listing id', () => {
        expect(gridLayoutScope('products', '/shop')).toBe('/shop#products')
        expect(gridLayoutScope(undefined, '/shop')).toBe('/shop#crud')
    })

    it('remembers a choice and forgets the default', () => {
        writeGridLayout('/a#x', 'cards', 'table')
        expect(readGridLayout('/a#x')).toBe('cards')
        writeGridLayout('/a#x', 'table', 'table')
        expect(readGridLayout('/a#x')).toBeUndefined()
    })

    it('draws the remembered choice only while it is offered', () => {
        expect(chosenGridLayout(['table', 'cards'], 'table', 'cards')).toBe('cards')
        expect(chosenGridLayout(['table', 'cards'], 'table', 'list')).toBe('table')
    })
})

describe('the result view in a saved view', () => {
    it('is a layout key: saved when it differs from the default, never a condition', () => {
        expect(layoutValuesOf({ gridLayout: 'cards' }, 10, 'table')).toEqual({ [GRID_LAYOUT_KEY]: 'cards' })
        expect(layoutValuesOf({ gridLayout: 'table' }, 10, 'table')).toEqual({})
        expect(layoutOf({ [GRID_LAYOUT_KEY]: 'cards' }).gridLayout).toBe('cards')
        expect(conditionsOf({ searchText: 'x', [GRID_LAYOUT_KEY]: 'cards' })).toEqual({ searchText: 'x' })
    })

    it('survives reconciling a view against the listing columns', () => {
        const { values, dropped } = reconcileView({ name: 'v', values: { [GRID_LAYOUT_KEY]: 'cards' } }, [], ['name'])
        expect(values).toEqual({ [GRID_LAYOUT_KEY]: 'cards' })
        expect(dropped).toEqual([])
    })
})
