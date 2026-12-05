import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    configureSavedViewsServer,
    conditionsOf,
    layoutOf,
    layoutValuesOf,
    listSavedViews,
    loadSavedViews,
    reconcileView,
    renameView,
    saveView,
    setDefaultView,
} from './savedViewsStore.ts'

const backing = new Map<string, string>()
vi.stubGlobal('localStorage', {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => void backing.set(key, value),
    removeItem: (key: string) => void backing.delete(key),
    clear: () => backing.clear(),
})
afterEach(() => { configureSavedViewsServer(undefined); backing.clear() })

describe('a saved view keeps the listing’s layout', () => {
    it('sort, columns and page size travel as plain lists and numbers, only when not the default', () => {
        const values = layoutValuesOf({
            sort: [{ fieldId: 'total', direction: 'descending' }],
            columnOrder: ['total', 'customer'], hiddenColumns: ['notes'], pageSize: 50,
        }, 10)
        expect(values).toEqual({ _sort: ['total:descending'], _columnOrder: ['total', 'customer'], _hiddenColumns: ['notes'], _pageSize: 50 })
        expect(layoutValuesOf({ sort: [], pageSize: 10 }, 10)).toEqual({})
        expect(layoutOf(values)).toEqual({
            sort: [{ fieldId: 'total', direction: 'descending' }],
            columnOrder: ['total', 'customer'], hiddenColumns: ['notes'], pageSize: 50,
        })
        expect(conditionsOf({ status: 'OPEN', ...values })).toEqual({ status: 'OPEN' })
    })

    it('a sort or a column the listing no longer has is dropped and named', () => {
        const view = { name: 'v', values: { status: 'A', _sort: ['gone:ascending', 'total:descending'], _columnOrder: ['old', 'total'], _pageSize: 20 } }
        expect(reconcileView(view, ['searchText', 'status'], ['total', 'status'])).toEqual({
            values: { status: 'A', _sort: ['total:descending'], _columnOrder: ['total'], _pageSize: 20 },
            dropped: ['gone', 'old'],
        })
    })
})

describe('renaming a view', () => {
    it('in the browser: values and star stay; a taken name is ignored', () => {
        saveView('/o', { name: 'Big', values: { a: 1 } })
        saveView('/o', { name: 'Other', values: { b: 2 } })
        setDefaultView('/o', 'Big')
        renameView('/o', 'Big', ' Big orders ')
        expect(listSavedViews('/o')).toEqual([{ name: 'Big orders', values: { a: 1 }, isDefault: true }, { name: 'Other', values: { b: 2 }, isDefault: false }])
        renameView('/o', 'Other', 'Big orders')
        expect(listSavedViews('/o').map(v => v.name)).toEqual(['Big orders', 'Other'])
    })

    it('on the server: sent as _saved-views-rename', async () => {
        const calls: Array<[string, Record<string, unknown>]> = []
        configureSavedViewsServer(async (action, parameters) => {
            calls.push([action, parameters])
            return action === 'rename' ? [{ name: String(parameters.newName), values: { a: 1 } }] : [{ name: 'Big', values: { a: 1 } }]
        })
        await loadSavedViews('/o')
        renameView('/o', 'Big', 'Bigger')
        expect(listSavedViews('/o').map(v => v.name)).toEqual(['Bigger'])
        await new Promise(r => setTimeout(r, 0))
        expect(calls.at(-1)).toEqual(['rename', { scope: '/o', name: 'Big', newName: 'Bigger' }])
    })
})
