import { describe, expect, it } from 'vitest'
import { InMemoryOfflineStore } from './offlineStore'
import {
    OfflineRestError, answerRestCall, answerRestList, createOfflineRestInterceptor, fieldTypesOfRecords, isConnectionFailure,
    restBindingsOf, restQueryOf, templateVariables, type RestCall,
} from './restSources'
import type { OfflineDataset, StoredRecord } from './types'

const PARTS_URL = "/api/parts?page=${state.page ?? 0}&size=${state.size ?? 20}&search=${encodeURIComponent(state.searchText ?? '')}"
    + "&category=${state.category ?? ''}&price_from=${state.price_from ?? ''}&price_to=${state.price_to ?? ''}&tags=${state?.tags ?? ''}"
const BODY = '{"id": "${state.id}", "name": "${state.name}", "category": "${state[\'category\']}"}'

const parts: OfflineDataset = {
    name: 'parts', direction: 'both', key: 'id',
    rest: { list: 'parts', record: 'part', create: 'part-create', update: 'part-update', delete: 'part-delete', searchable: [] },
}
const notes: OfflineDataset = { name: 'notes', direction: 'down', key: 'id', rest: { list: 'parts', create: 'note-create', searchable: ['name'] } }
const plain: OfflineDataset = { name: 'jobs', direction: 'both', key: 'id' }

const rec = (key: string, record: Record<string, unknown>, extra: Partial<StoredRecord> = {}): StoredRecord =>
    ({ dataset: 'parts', key, record: { id: key, ...record }, base: { id: key, ...record }, localStatus: 'clean', ...extra })

const seeded = async () => {
    const store = new InMemoryOfflineStore()
    await store.putRecord(rec('p1', { code: 'PU-1', name: 'Pump', category: 'hydraulics', price: 120, tags: 'a' }))
    await store.putRecord(rec('p2', { code: 'VA-2', name: 'Valve', category: 'hydraulics', price: 15.5, tags: 'b' }))
    await store.putRecord(rec('p3', { code: 'FU-3', name: 'Fuse', category: 'electrics', price: 2, tags: 'a' }))
    await store.putRecord(rec('p4', { code: 'XX-4', name: 'Gone', category: 'electrics', price: 1 }, { deleted: true, localStatus: 'pending' }))
    return store
}

const list = (state: Record<string, unknown>, extra: Partial<RestCall> = {}): RestCall =>
    ({ ref: 'parts', method: 'GET', state, itemsPath: 'content', totalPath: 'totalElements', proxied: false, template: { url: PARTS_URL }, ...extra })

const ids = (answer: unknown) => ((answer as { content: { id: string }[] }).content).map((r) => r.id)

describe('the REST bindings of the manifest', () => {
    it('names each source of a binding with its dataset and role, the first binding winning', () => {
        const bound = restBindingsOf([parts, notes, plain])
        expect([...bound.keys()]).toEqual(['parts', 'part', 'part-create', 'part-update', 'part-delete', 'note-create'])
        expect(bound.get('parts')?.dataset.name).toBe('parts')
        expect(bound.get('part-update')?.role).toBe('update')
    })

    it('reads the names a template interpolates, in every spelling', () => {
        expect(templateVariables(PARTS_URL, BODY)).toEqual(['page', 'size', 'searchText', 'category', 'price_from', 'price_to', 'tags', 'id', 'name'])
        expect(templateVariables(undefined, null, '')).toEqual([])
    })
})

describe('the query a list call makes', () => {
    it('is read off the state its templates name', () => {
        const query = restQueryOf({
            state: {
                searchText: 'pu', page: '1', size: 5, sort: [{ fieldId: 'price', direction: 'descending' }, 'x'],
                category: 'hydraulics', price_from: 10, price_to: '', tags: ['a', '', 'b'], notInTheUrl: 'ignored',
            },
            template: { url: PARTS_URL },
        })
        expect(query).toEqual({
            searchText: 'pu', page: 1, size: 5, sort: [{ field: 'price', direction: 'descending' }],
            filters: { category: 'hydraulics' },
            criteria: [{ field: 'tags', operator: 'in', values: ['a', 'b'] }, { field: 'price', operator: 'gte', values: [10] }],
        })
    })

    it('turns both bounds into between, the upper alone into lte, and ignores what is blank', () => {
        expect(restQueryOf({ state: { price_from: 1, price_to: 9 }, template: { url: PARTS_URL } }).criteria)
            .toEqual([{ field: 'price', operator: 'between', values: [1, 9] }])
        expect(restQueryOf({ state: { price_to: 9, tags: [], category: ' ' }, template: { url: PARTS_URL } }))
            .toMatchObject({ criteria: [{ field: 'price', operator: 'lte', values: [9] }], filters: {}, page: 0, size: 0, searchText: '' })
        expect(restQueryOf({ state: undefined as never })).toMatchObject({ filters: {}, criteria: [] })
    })

    it('types the fields by their values', () => {
        expect(fieldTypesOfRecords([{ a: 1, b: 'x', c: true, d: null, e: { x: 1 } }, { a: 1.5, b: 2 }]))
            .toEqual({ a: 'number', b: 'string', c: 'boolean', e: 'object' })
    })
})

describe('answering a list call from the copy', () => {
    it('searches, filters and pages like the server, in the endpoint\'s shape', async () => {
        const store = await seeded()
        const bound = restBindingsOf([parts]).get('parts')!
        const records = await store.getRecords('parts', { includeDeleted: true })
        expect(answerRestList(bound, list({ category: 'hydraulics' }), records)).toEqual({
            content: [expect.objectContaining({ id: 'p1' }), expect.objectContaining({ id: 'p2' })], totalElements: 2,
        })
        expect(ids(answerRestList(bound, list({ searchText: 'fu' }), records))).toEqual(['p3'])
        // a number field's text is Java's: 120 is an integer, 15.5 a number
        expect(ids(answerRestList(bound, list({ searchText: '15.5' }), records))).toEqual(['p2'])
        expect(ids(answerRestList(bound, list({ price_from: 10, sort: [{ fieldId: 'price', direction: 'ascending' }] }), records))).toEqual(['p2', 'p1'])
        expect(answerRestList(bound, list({ size: 2, page: 1 }), records)).toEqual({ content: [expect.objectContaining({ id: 'p3' })], totalElements: 3 })
    })

    it('answers the whole matching set when the endpoint names no total, and the bare array without itemsPath', async () => {
        const store = await seeded()
        const bound = restBindingsOf([parts]).get('parts')!
        const records = await store.getRecords('parts')
        expect(answerRestList(bound, list({ size: 1 }, { totalPath: null }), records)).toEqual({ content: expect.any(Array) })
        expect(ids(answerRestList(bound, list({ size: 1 }, { totalPath: null }), records))).toHaveLength(3)
        expect((answerRestList(bound, list({ category: 'electrics' }, { itemsPath: '', totalPath: 'meta.total' }), records) as unknown[])).toHaveLength(1)
        const nested = answerRestList(bound, list({}, { itemsPath: 'data.items', totalPath: 'meta.total' }), records)
        expect(nested).toMatchObject({ data: { items: expect.any(Array) }, meta: { total: 3 } })
    })

    it('searches the fields the binding names', async () => {
        const store = await seeded()
        const bound = restBindingsOf([notes]).get('parts')!
        const records = await store.getRecords('parts')
        // the code is not searchable for this binding: only the name is
        expect(answerRestList(bound, list({ searchText: 'VA-2' }), records)).toEqual({ content: [], totalElements: 0 })
        expect(ids(answerRestList(bound, list({ searchText: 'valve' }), records))).toEqual(['p2'])
    })
})

describe('answering records and writes from the copy', () => {
    const ports = (store: InMemoryOfflineStore) => {
        let n = 0
        return { store, newId: () => `new-${++n}`, clock: { now: () => 1000 } }
    }
    const call = (ref: string, state: Record<string, unknown>, template?: RestCall['template']): RestCall =>
        ({ ref, method: 'POST', state, proxied: false, template })

    it('opens a record by the key its url reads, and says 404 for one the copy does not hold', async () => {
        const store = await seeded()
        const bound = restBindingsOf([parts])
        expect(await answerRestCall(ports(store), bound.get('part')!, call('part', { id: 'p2' }))).toMatchObject({ name: 'Valve' })
        await expect(answerRestCall(ports(store), bound.get('part')!, call('part', { id: 'p4' }))).rejects.toBeInstanceOf(OfflineRestError)
        await expect(answerRestCall(ports(store), bound.get('part')!, call('part', {}))).rejects.toMatchObject({ status: 404 })
    })

    it('records a create with a new key and answers the record with it', async () => {
        const store = await seeded()
        const bound = restBindingsOf([parts]).get('part-create')!
        const answer = await answerRestCall(ports(store), bound, call('part-create', { id: '', name: 'Bolt', category: 'x', _route: '/parts/new', extra: 1 }, { body: BODY }))
        expect(answer).toEqual({ id: 'new-1', name: 'Bolt', category: 'x' })
        const log = await store.readLog()
        expect(log).toHaveLength(1)
        expect(log[0]).toMatchObject({ op: 'create', key: 'new-1', record: { id: 'new-1', name: 'Bolt', category: 'x' } })
        // without templates naming fields: every state key but the routing ones
        const plainCreate = await answerRestCall(ports(store), bound, call('part-create', { name: 'Nut', _x: 1, crud_selected_items: [], page: 1 }))
        expect(plainCreate).toEqual({ name: 'Nut', id: 'new-1' })
    })

    it('records an update laid over the stored record, and a delete', async () => {
        const store = await seeded()
        const bound = restBindingsOf([parts])
        const updated = await answerRestCall(ports(store), bound.get('part-update')!, call('part-update', { id: 'p1', name: 'Big pump', category: 'hydraulics', unrelated: 'x' }, { url: '/api/parts/${state.id}', body: BODY }))
        expect(updated).toMatchObject({ id: 'p1', code: 'PU-1', name: 'Big pump' })
        expect((await store.getRecord('parts', 'p1'))?.localStatus).toBe('pending')
        // no template fields: the state keys the record has
        await answerRestCall(ports(store), bound.get('part-update')!, call('part-update', { id: 'p2', name: 'Valve 2', other: 1 }))
        expect((await store.getRecord('parts', 'p2'))?.record).toMatchObject({ name: 'Valve 2' })
        expect((await store.getRecord('parts', 'p2'))?.record).not.toHaveProperty('other')
        await expect(answerRestCall(ports(store), bound.get('part-update')!, call('part-update', { id: 'nope' }))).rejects.toMatchObject({ status: 404 })
        expect(await answerRestCall(ports(store), bound.get('part-delete')!, call('part-delete', { id: 'p3' }))).toBeNull()
        expect((await store.getRecord('parts', 'p3'))?.deleted).toBe(true)
        // a delete of what is already gone holds
        expect(await answerRestCall(ports(store), bound.get('part-delete')!, call('part-delete', { id: 'p4' }))).toBeNull()
        expect((await store.readLog()).map((e) => [e.op, e.key])).toEqual([['update', 'p1'], ['update', 'p2'], ['delete', 'p3']])
    })
})

describe('the interceptor', () => {
    const make = async (offline: boolean) => {
        const store = await seeded()
        const interceptor = createOfflineRestInterceptor({ store, datasets: () => [parts, notes, plain], isOffline: () => offline, newId: () => 'k1' })
        return { store, interceptor }
    }
    const failing = (error: unknown) => () => Promise.reject(error)

    it('leaves a source no dataset binds to the network', async () => {
        const { interceptor } = await make(true)
        expect(await interceptor({ ...list({}), ref: 'weather' }, () => Promise.resolve('online'))).toBe('online')
    })

    it('answers at once while offline, and goes online otherwise', async () => {
        const offline = await make(true)
        expect(ids(await offline.interceptor(list({}), failing(new Error('never called'))))).toEqual(['p1', 'p2', 'p3'])
        const online = await make(false)
        expect(await online.interceptor(list({}), () => Promise.resolve({ content: [], totalElements: 0 }))).toEqual({ content: [], totalElements: 0 })
    })

    it('falls back to the copy on a connection failure, and rethrows a refusal', async () => {
        const { interceptor, store } = await make(false)
        expect(ids(await interceptor(list({}), failing(new TypeError('Failed to fetch'))))).toHaveLength(3)
        const refusal = { status: 422, name: 'ExternalRestError' }
        await expect(interceptor({ ref: 'part-create', method: 'POST', state: { name: 'x' }, proxied: true }, failing(refusal))).rejects.toBe(refusal)
        expect(await store.readLog()).toEqual([])
        // a write that could not reach the endpoint is a change of the log
        expect(await interceptor({ ref: 'part-create', method: 'POST', state: { name: 'x' }, proxied: true }, failing({ status: 0 }))).toEqual({ name: 'x', id: 'k1' })
        expect(await store.readLog()).toHaveLength(1)
    })

    it('opens a record with a change not yet synced from the copy, even online', async () => {
        const { interceptor, store } = await make(false)
        await store.putRecord(rec('p9', { name: 'Made offline' }, { base: null, localStatus: 'pending' }))
        expect(await interceptor({ ref: 'part', method: 'GET', state: { id: 'p9' }, proxied: false }, failing(new Error('404 online')))).toMatchObject({ name: 'Made offline' })
        expect(await interceptor({ ref: 'part', method: 'GET', state: { id: 'p1' }, proxied: false }, () => Promise.resolve('server'))).toBe('server')
        expect(await interceptor({ ref: 'part', method: 'GET', state: {}, proxied: false }, () => Promise.resolve('server'))).toBe('server')
    })

    it('never records a write of a DOWN dataset', async () => {
        const { interceptor } = await make(true)
        expect(await interceptor({ ref: 'note-create', method: 'POST', state: {}, proxied: false }, () => Promise.resolve('online'))).toBe('online')
    })

    it('tells a connection failure from a refusal', () => {
        expect(isConnectionFailure({ status: 0 })).toBe(true)
        expect(isConnectionFailure(new TypeError('x'))).toBe(true)
        expect(isConnectionFailure({ name: 'AbortError' })).toBe(true)
        expect(isConnectionFailure({ status: 404 })).toBe(false)
        expect(isConnectionFailure(null)).toBe(false)
        expect(isConnectionFailure('x')).toBe(false)
    })
})
