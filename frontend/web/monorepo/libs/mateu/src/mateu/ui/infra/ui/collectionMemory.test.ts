import { beforeEach, describe, expect, it } from 'vitest'
import type { SafeStorage } from '@infra/safeStorage.ts'
import {
    collectionKeyOf, collectionOfRecord, forgetCollections, hasRestore, linkRecord, registerPageLoader,
    rememberOpening, takeRestore, useCollectionStorage,
} from './collectionMemory'
import { automaticPeersOf, followSideways } from './sidewaysNavigation'
import { rememberedPageOf, rowOfRoute } from './collectionOpening'

const memoryStorage = (): SafeStorage => {
    const map = new Map<string, string>()
    const s: SafeStorage = {
        get: (k) => map.get(k) ?? null,
        set: (k, v) => { map.set(k, v); return true },
        remove: (k) => { map.delete(k) },
        getJson: <T,>(k: string, fallback: T): T => { const raw = map.get(k); return raw == null ? fallback : JSON.parse(raw) as T },
        setJson: (k, v) => { map.set(k, JSON.stringify(v)); return true },
    }
    return s
}

const orders = { ids: ['1001', '1002', '1003'], routes: ['/c/acme/orders/1001', '/c/acme/orders/1002', '/c/acme/orders/1003'], labels: null, page: 0, size: 3, total: 5 }

describe('collection memory (navigation in depth §5–§6)', () => {
    beforeEach(() => {
        useCollectionStorage(memoryStorage())
        forgetCollections()
    })

    it('a key is the listing URL with its query in one order, and the listing id', () => {
        expect(collectionKeyOf('orders', { pathname: '/c/acme/orders/', search: '?status=open&page=1' }))
            .toBe(collectionKeyOf('orders', { pathname: '/c/acme/orders', search: '?page=1&status=open' }))
        expect(collectionKeyOf('a', { pathname: '/x', search: '' })).not.toBe(collectionKeyOf('b', { pathname: '/x', search: '' }))
    })

    it('Back restores the scroll and the opened row once', () => {
        rememberOpening('k', orders, '1002', 420, '/c/acme/orders/1002')
        expect(hasRestore('k')).toBe(true)
        expect(takeRestore('k')).toEqual({ scrollTop: 420, openedId: '1002' })
        expect(takeRestore('k')).toBeUndefined()
        // Forward shows the record again: the next Back restores as the first did
        expect(collectionOfRecord('/c/acme/orders/1002')?.key).toBe('k')
        expect(takeRestore('k')).toEqual({ scrollTop: 420, openedId: '1002' })
    })

    it('a record opened by route is linked to its collection; a cold deep link is not', () => {
        rememberOpening('k', orders, '1002', 0, 'c/acme/orders/1002')
        expect(collectionOfRecord('/c/acme/orders/1002')?.key).toBe('k')
        expect(collectionOfRecord('/c/acme/orders/1003')).toBeUndefined()
        expect(collectionOfRecord('/c/other/orders/9')).toBeUndefined()
    })

    it('a record opened by action is claimed by the first route that holds its row', () => {
        const products = { ids: ['3', '4'], page: 0, size: 10, total: 2 }
        rememberOpening('p', products, '4', 0, undefined, 1000)
        expect(collectionOfRecord('/customers', 1001)).toBeUndefined()
        expect(collectionOfRecord('/products/4', 1002)?.key).toBe('p')
        // claimed once: it is now a link, no longer pending
        expect(collectionOfRecord('/products/4', 999_999)?.key).toBe('p')
    })

    it('a pending opening expires', () => {
        rememberOpening('p', { ids: ['3'], page: 0, size: 10 }, '3', 0, undefined, 0)
        expect(collectionOfRecord('/products/3', 60_000)).toBeUndefined()
    })

    it('automatic peers: route steps, and a page step only with a loader', async () => {
        rememberOpening('k', orders, '1003', 0, '/c/acme/orders/1003')
        let peers = automaticPeersOf('/c/acme/orders/1003')
        expect(peers?.prev).toEqual({ route: '/c/acme/orders/1002', label: null })
        expect(peers?.next).toBeNull()

        registerPageLoader('k', async (page) => ({ ids: ['1004', '1005'], routes: ['/c/acme/orders/1004', '/c/acme/orders/1005'], total: 5, ...(page === 1 ? {} : { ids: [] }) }))
        peers = automaticPeersOf('/c/acme/orders/1003')
        expect(peers?.next).toEqual({ page: 1, pick: 'first' })

        const went: string[] = []
        const route = await followSideways('/c/acme/orders/1003', peers!, peers!.next!, (to) => { went.push(to) })
        expect(route).toBe('/c/acme/orders/1004')
        expect(went).toEqual(['/c/acme/orders/1004'])
        // the record landed on is linked, and its siblings are the new page's
        const after = automaticPeersOf('/c/acme/orders/1004')
        expect(after?.next).toEqual({ route: '/c/acme/orders/1005', label: null })
        expect(after?.prev).toEqual({ page: 0, pick: 'last' })
    })

    it('a route step links the sibling before navigating; a refused navigation goes nowhere', async () => {
        rememberOpening('k', orders, '1001', 0, '/c/acme/orders/1001')
        const peers = automaticPeersOf('/c/acme/orders/1001')!
        expect(await followSideways('/c/acme/orders/1001', peers, peers.next!, () => false)).toBeUndefined()
        expect(collectionOfRecord('/c/acme/orders/1002')?.key).toBe('k')
        linkRecord('/nowhere', 'missing')
        expect(collectionOfRecord('/nowhere')).toBeUndefined()
    })
})

describe('collection opening (what a listing remembers)', () => {
    const snapshot = {
        rows: [{ id: 1, name: 'A' }, { __mateuGroup: true }, { id: 2, name: 'B' }] as Record<string, unknown>[],
        idField: 'id', labelField: 'name', rowRoute: './${row.id}', current: '/c/acme/orders',
        page: 2, size: 2, total: 9,
    }

    it('the page: ids, routes resolved under the listing route, labels, group markers left out', () => {
        expect(rememberedPageOf(snapshot)).toEqual({
            ids: ['1', '2'], routes: ['/c/acme/orders/1', '/c/acme/orders/2'], labels: ['A', 'B'], page: 2, size: 2, total: 9,
        })
    })

    it('rows without an id are not remembered', () => {
        expect(rememberedPageOf({ ...snapshot, rows: [{ name: 'x' }] })).toBeUndefined()
    })

    it('a route from inside the listing names the row it opens, or none', () => {
        expect(rowOfRoute(snapshot, '/c/acme/orders/2')?.name).toBe('B')
        expect(rowOfRoute(snapshot, '/c/acme/orders/new')).toBeUndefined()
    })
})
