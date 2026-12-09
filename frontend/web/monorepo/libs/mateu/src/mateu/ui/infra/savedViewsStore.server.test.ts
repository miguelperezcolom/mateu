import { afterEach, describe, expect, it, vi } from 'vitest'
import {
    configureSavedViewsServer,
    defaultView,
    deleteView,
    listSavedViews,
    loadSavedViews,
    onSavedViewsChange,
    reconcileView,
    saveView,
    savedViewsLoaded,
    setDefaultView,
    type SavedView,
} from './savedViewsStore.ts'
import { savedViewsOf } from './savedViewsServer.ts'

vi.mock('@infra/http/AxiosMateuApiClient.ts', () => ({ mateuApiClient: { runAction: vi.fn() } }))
vi.mock('@application/Notifier.ts', () => ({ notify: vi.fn() }))

const backing = new Map<string, string>()
vi.stubGlobal('localStorage', {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => void backing.set(key, value),
    removeItem: (key: string) => void backing.delete(key),
    clear: () => backing.clear(),
})

/** A server keeping the views by scope, answering like `_saved-views-*`. */
const fakeServer = () => {
    const kept = new Map<string, SavedView[]>()
    const calls: { action: string, parameters: Record<string, unknown> }[] = []
    const server = vi.fn(async (action: string, parameters: Record<string, unknown>) => {
        calls.push({ action, parameters })
        const scope = parameters.scope as string
        let views = kept.get(scope) ?? []
        if (action === 'save') views = [...views.filter(v => v.name !== parameters.name), { name: parameters.name as string, values: parameters.values as Record<string, unknown>, isDefault: false }]
        if (action === 'delete') views = views.filter(v => v.name !== parameters.name)
        if (action === 'default') views = views.map(v => ({ ...v, isDefault: v.name === parameters.name }))
        kept.set(scope, views)
        return views
    })
    return { server, calls, kept }
}

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

afterEach(() => {
    configureSavedViewsServer(undefined)
    backing.clear()
})

describe('saved views kept on the server', () => {
    it('fetches a listing once, answers from memory and never touches localStorage', async () => {
        const { server, kept } = fakeServer()
        kept.set('/orders', [{ name: 'Open', values: { status: 'OPEN' }, isDefault: true }])
        configureSavedViewsServer(server)
        const seen: string[] = []
        const stop = onSavedViewsChange(scope => seen.push(scope))
        expect(savedViewsLoaded('/orders')).toBe(false)
        expect(listSavedViews('/orders')).toEqual([])
        await flush()
        expect(listSavedViews('/orders').map(v => v.name)).toEqual(['Open'])
        expect(defaultView('/orders')?.name).toBe('Open')
        expect(seen).toEqual(['/orders'])
        expect(server.mock.calls.filter(c => c[0] === 'list')).toHaveLength(1)
        stop()
        expect(backing.size).toBe(0)
    })

    it('sends every change and keeps what the server answered', async () => {
        const { server, calls } = fakeServer()
        configureSavedViewsServer(server)
        await loadSavedViews('/orders')
        saveView('/orders', { name: '  Big  ', values: { total_from: 1000 } })
        expect(listSavedViews('/orders').map(v => v.name)).toEqual(['Big'])
        await flush()
        setDefaultView('/orders', 'Big')
        await flush()
        expect(calls.at(-1)).toEqual({ action: 'default', parameters: { scope: '/orders', name: 'Big' } })
        expect(defaultView('/orders')?.name).toBe('Big')
        setDefaultView('/orders', 'Big')
        await flush()
        expect(calls.at(-1)).toEqual({ action: 'default', parameters: { scope: '/orders', name: null } })
        deleteView('/orders', 'Big')
        await flush()
        expect(listSavedViews('/orders')).toEqual([])
        expect(calls.map(c => c.action)).toEqual(['list', 'save', 'default', 'default', 'delete'])
        expect(backing.size).toBe(0)
    })

    it('a refused change goes back to the server’s list', async () => {
        const { server, kept } = fakeServer()
        kept.set('/orders', [{ name: 'Kept', values: { a: 1 } }])
        configureSavedViewsServer(server)
        await loadSavedViews('/orders')
        server.mockImplementationOnce(async () => { throw new Error('This listing has too many saved views.') })
        saveView('/orders', { name: 'Refused', values: { b: 2 } })
        expect(listSavedViews('/orders').map(v => v.name)).toEqual(['Kept', 'Refused'])
        await flush(); await flush()
        expect(listSavedViews('/orders').map(v => v.name)).toEqual(['Kept'])
    })

    it('back in the browser, the browser’s views again', () => {
        saveView('/orders', { name: 'Local', values: { x: 1 } })
        configureSavedViewsServer(fakeServer().server)
        expect(listSavedViews('/orders')).toEqual([])
        configureSavedViewsServer(undefined)
        expect(listSavedViews('/orders').map(v => v.name)).toEqual(['Local'])
    })
})

describe('reconcileView', () => {
    it('keeps the conditions the listing still has and names the ones it lost', () => {
        const view = { name: 'Old', values: { searchText: 'acme', region: 'EU', total_from: 10, total_to: 20, status: ['A'] } }
        expect(reconcileView(view, ['searchText', 'status', 'amount_from', 'amount_to'])).toEqual({
            values: { searchText: 'acme', status: ['A'] },
            dropped: ['region', 'total'],
        })
    })
})

describe('savedViewsOf', () => {
    it('reads the views off the answer, or throws the server’s refusal', () => {
        expect(savedViewsOf({ fragments: [{ data: { _savedViews: [{ name: 'A', values: {} }] } }] })).toEqual([{ name: 'A', values: {} }])
        expect(() => savedViewsOf({ fragments: [], messages: [{ variant: 'error', text: 'Give the view a name.' }] }))
            .toThrow('Give the view a name.')
    })
})
