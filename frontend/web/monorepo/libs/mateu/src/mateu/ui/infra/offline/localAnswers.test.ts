import { describe, expect, it } from 'vitest'
import {
    answerLoad, answerLookupSearch, answerSearch, answersOffline, bindTemplate, changeForCreate, changeForSave, changesForDelete,
    crudIdOf, lookupFieldOfAction, lookupKeysOf, lookupLabelOf, lookupOf, offlineRouteOf, recordTitleOf, withLookupData, searchQueryOf, searchSpecOf, validateLocally,
} from './localAnswers'
import type { OfflinePack, StoredRecord } from './types'

const T = '__mateu_offline_record__'
const formField = (fieldId: string, extra: Record<string, unknown> = {}) => ({ type: 'ClientSide', metadata: { type: 'FormField', fieldId, label: fieldId, ...extra } })

const pack: OfflinePack = {
    route: '/work-orders',
    dataset: 'wo',
    templateId: T,
    list: { fragments: [{ component: { type: 'ServerSide', children: [{ type: 'ClientSide', id: 'orders', metadata: { type: 'Crud' } }] } }] },
    view: {
        commands: [{ type: 'SetWindowTitle', data: T }],
        fragments: [{ state: { _route: `/work-orders/${T}`, id: T, title: null }, component: { type: 'ServerSide', route: `/work-orders/${T}`, children: [formField('title')] } }],
    },
    edit: {
        fragments: [{
            state: { id: T, title: null },
            component: {
                type: 'ServerSide',
                validations: [{ condition: "state['title'] != null && state['title'] !== ''", fieldId: 'title', message: 'Cannot be empty' }],
                children: [formField('title'), formField('priority'), formField('status')],
            },
        }],
    },
    create: { fragments: [{ component: { type: 'ServerSide', children: [formField('title', { required: true }), formField('priority')] } }] },
    searchable: ['title', 'customer'],
    filters: [
        { fieldId: 'status', dataType: 'string', options: [{ value: 'OPEN', label: 'Open' }, { value: 'DONE', label: 'Done' }] },
        { fieldId: 'due', dataType: 'date', stereotype: 'dateRange' },
        { fieldId: 'priority', dataType: 'integer', stereotype: 'numberRange' },
        { fieldId: 'customer', dataType: 'string' },
        { fieldId: 'urgent', dataType: 'bool' },
        { fieldId: 'cost', dataType: 'money' },
        { fieldId: 'at', dataType: 'dateTime' },
        { fieldId: 'hour', dataType: 'time' },
    ],
    offlineActions: ['search', 'save', 'create'],
    lookups: { customerId: 'customers', siteId: { dataset: 'sites', labelField: 'code', searchable: ['code'] } },
}

const stored = (record: Record<string, unknown>, extra: Partial<StoredRecord> = {}): StoredRecord =>
    ({ dataset: 'wo', key: String(record.id), record, base: record, version: 1, localStatus: 'clean', ...extra })

const records = [
    stored({ id: 'a', title: 'Fix pump', customer: 'Acme', status: 'OPEN', due: '2026-01-10', priority: 2 }),
    stored({ id: 'b', title: 'Replace valve', customer: 'Globex', status: 'DONE', due: '2026-02-10', priority: 5 }),
    stored({ id: 'c', title: 'Pump room', customer: 'Acme', status: 'OPEN', due: '2026-03-01', priority: 9 }),
    stored({ id: 'd', title: 'Gone', status: 'OPEN' }, { deleted: true }),
]

describe('offlineRouteOf', () => {
    it('tells list / create / view / edit', () => {
        expect(offlineRouteOf(pack, '/work-orders')).toEqual({ kind: 'list' })
        expect(offlineRouteOf(pack, 'work-orders/?page=2')).toEqual({ kind: 'list' })
        expect(offlineRouteOf(pack, '/work-orders/new')).toEqual({ kind: 'create' })
        expect(offlineRouteOf(pack, '/work-orders/a%20b')).toEqual({ kind: 'view', key: 'a b' })
        expect(offlineRouteOf(pack, '/work-orders/a/edit')).toEqual({ kind: 'edit', key: 'a' })
        expect(offlineRouteOf(pack, '/work-orders/a/history')).toBeNull()
        expect(offlineRouteOf(pack, '/other')).toBeNull()
        expect(offlineRouteOf(pack, '/work-ordersX')).toBeNull()
        expect(offlineRouteOf({ route: '/' }, '/a/edit')).toEqual({ kind: 'edit', key: 'a' })
    })
})

describe('answerLoad', () => {
    it('list = the pack list as it is; create = the blank template', () => {
        expect(answerLoad(pack, '/work-orders', null)).toEqual(pack.list)
        expect(answerLoad(pack, '/work-orders/new', null)).toEqual(pack.create)
        expect(answerLoad(pack, '/nope', null)).toBeNull()
    })

    it('view binds the record: the template id becomes the key and the values fill the state', () => {
        const answer = answerLoad(pack, '/work-orders/a', records[0])!
        expect(answer.commands).toEqual([{ type: 'SetWindowTitle', data: 'a' }])
        const f = answer.fragments![0]
        expect(f.state).toMatchObject({ _route: '/work-orders/a', id: 'a', title: 'Fix pump', customer: 'Acme' })
        expect((f.component as unknown as { route: string }).route).toBe('/work-orders/a')
        expect(JSON.stringify(answer)).not.toContain(T)
        expect(JSON.stringify(pack.view)).toContain(T) // the pack is untouched
    })

    it('no record, or a deleted one, answers nothing', () => {
        expect(answerLoad(pack, '/work-orders/zz/edit', null)).toBeNull()
        expect(answerLoad(pack, '/work-orders/d', records[3])).toBeNull()
    })

    it('bindTemplate puts the values on the first component fragment when no fragment has state', () => {
        const bound = bindTemplate({ fragments: [{ data: {} }, { component: { id: T } }] }, T, 'k', { a: 1 })!
        expect(bound.fragments![1]).toEqual({ component: { id: 'k' }, state: { a: 1 } })
        expect(bindTemplate(null, T, 'k', null)).toBeNull()
        expect(bindTemplate({ fragments: [] }, T, 'k', null)).toEqual({ fragments: [] })
    })
})

describe('search', () => {
    it('finds the crud id', () => {
        expect(crudIdOf(pack)).toBe('orders')
        expect(crudIdOf({ list: {} })).toBe('crud')
    })

    it('reads the listing state like FilterCriteriaBuilder', () => {
        const q = searchQueryOf(pack, {
            searchText: 'pump', status: ['OPEN'], due_from: '2026-01-01', due_to: '2026-02-01', priority_from: '', priority_to: 5,
            customer: 'ac', sort: [{ fieldId: 'priority', direction: 'descending' }, { field: 'title' }], page: 1, size: 2, unrelated: 'x',
        })
        expect(q).toEqual({
            searchText: 'pump',
            filters: { customer: 'ac' },
            criteria: [
                { field: 'status', operator: 'in', values: ['OPEN'] },
                { field: 'due', operator: 'between', values: ['2026-01-01', '2026-02-01'] },
                { field: 'priority', operator: 'lte', values: [5] },
            ],
            sort: [{ field: 'priority', direction: 'descending' }, { field: 'title', direction: 'ascending' }],
            page: 1,
            size: 2,
        })
        expect(searchQueryOf(pack, { status: 'OPEN,DONE', due_from: '2026-01-01' }).criteria).toEqual([
            { field: 'status', operator: 'in', values: ['OPEN', 'DONE'] },
            { field: 'due', operator: 'gte', values: ['2026-01-01'] },
        ])
        // a single bare enum value stays an equality filter; an empty list is no condition
        expect(searchQueryOf(pack, { status: 'OPEN' }).filters).toEqual({ status: 'OPEN' })
        expect(searchQueryOf(pack, { status: [] }).criteria).toEqual([])
        expect(searchQueryOf(pack)).toMatchObject({ searchText: '', page: 0, size: 0, sort: [] })
        expect(searchQueryOf({ ...pack, filters: undefined }, { sort: 'x' })).toMatchObject({ filters: {}, sort: [] })
    })

    it('types the pack filters for the search', () => {
        expect(searchSpecOf(pack)).toEqual({
            fields: { status: 'enum', due: 'date', priority: 'integer', customer: 'string', urgent: 'boolean', cost: 'number', at: 'datetime', hour: 'time' },
            enums: { status: ['OPEN', 'DONE'] },
            searchable: ['title', 'customer'],
        })
        expect(searchSpecOf({ ...pack, filters: [{ fieldId: 'k', options: ['X'] }], searchable: undefined })).toEqual({ fields: { k: 'enum' }, enums: { k: ['X'] }, searchable: [] })
        // Java primitives: from the filter's dataType, or the pack's fieldTypes (wins)
        const prim = { ...pack, filters: [{ fieldId: 'done', dataType: 'booleanPrimitive' }, { fieldId: 'visits', dataType: 'integer' }], fieldTypes: { visits: 'integerPrimitive' } }
        expect(searchSpecOf(prim).fields).toEqual({ done: 'booleanPrimitive', visits: 'integerPrimitive' })
        const rows = [stored({ id: 'a', done: true, visits: 0 }), stored({ id: 'b', done: false, visits: 3 })]
        const total = (state: Record<string, unknown>) => ((answerSearch(prim, rows, state).fragments![0].data as Record<string, { page: { totalElements: number } }>).orders.page.totalElements)
        expect(total({ done: false, visits: 0 })).toBe(2)
        expect(total({ done: true })).toBe(1)
    })

    it('answers the rows the server would, with _rowNumber and the total, deleted records left out', () => {
        const answer = answerSearch(pack, records, { status: ['OPEN'], sort: [{ fieldId: 'priority', direction: 'descending' }], page: 0, size: 1 }, 'orders')
        const f = answer.fragments![0]
        expect(f.targetComponentId).toBe('orders')
        expect(f.data).toEqual({
            orders: { page: { content: [{ ...records[2].record, _rowNumber: 0 }], pageNumber: 0, pageSize: 1, totalElements: 2 } },
        })
        const page2 = answerSearch(pack, records, { searchText: 'acme', page: 1, size: 1 }).fragments![0].data as Record<string, { page: { content: { _rowNumber: number }[] } }>
        expect(page2.orders.page.content.map((r) => r._rowNumber)).toEqual([1])
    })
})

describe('lookups', () => {
    const customers = [
        stored({ id: 'c1', name: 'Acme Corp', city: 'Madrid' }),
        stored({ id: 'c2', name: 'Globex', city: 'Paris' }),
        stored({ id: 'c3', title: 'Initech', city: 'Madrid', n: 3 }),
        stored({ id: 'c4', city: 'Rome' }),
        stored({ id: 'c5', name: 'Old' }, { deleted: true }),
    ]

    it('the pack names the dataset per field', () => {
        expect(lookupOf(pack, 'customerId')).toEqual({ dataset: 'customers' })
        expect(lookupOf(pack, 'siteId')).toEqual({ dataset: 'sites', labelField: 'code', searchable: ['code'] })
        expect(lookupOf(pack, 'other')).toBeNull()
        expect(lookupFieldOfAction('search-customerId')).toBe('customerId')
        expect(lookupFieldOfAction('save')).toBeNull()
    })

    it('answers a page of options from the local dataset, same word search', () => {
        const answer = answerLookupSearch('customerId', { dataset: 'customers' }, 'id', customers, { searchText: 'madrid' }, 'form')
        expect(answer.fragments![0]).toMatchObject({ targetComponentId: 'form' })
        expect(answer.fragments![0].data).toEqual({
            customerId: { content: [{ value: 'c1', label: 'Acme Corp' }, { value: 'c3', label: 'Initech' }], pageNumber: 0, pageSize: 2, totalElements: 2 },
        })
        const all = answerLookupSearch('customerId', { dataset: 'customers' }, 'id', customers, { page: 1, size: 2 }).fragments![0].data as Record<string, { content: unknown[]; totalElements: number }>
        expect(all.customerId).toMatchObject({ content: [{ value: 'c3', label: 'Initech' }, { value: 'c4', label: 'c4' }], totalElements: 4 })
        const sites = answerLookupSearch('siteId', { dataset: 'sites', labelField: 'code', searchable: ['code'] }, 'id', [stored({ id: 's', code: 'MAD-1', name: 'x' }), stored({ id: 't', name: 'MAD' })], { searchText: 'mad' })
        expect((sites.fragments![0].data as Record<string, { content: unknown[] }>).siteId.content).toEqual([{ value: 's', label: 'MAD-1' }])
        expect(answerLookupSearch('x', { dataset: 'd', labelField: 'nope' }, 'id', [stored({ id: 'z' })]).fragments![0].data)
            .toMatchObject({ x: { content: [{ value: 'z', label: 'z' }] } })
        expect(answerLookupSearch('x', { dataset: 'd' }, 'missing', [stored({ id: 'z' })]).fragments![0].data).toMatchObject({ x: { content: [{ value: '' }] } })
    })

    it('answersOffline covers the pack actions and its lookups', () => {
        expect(answersOffline(pack, '')).toBe(true)
        expect(answersOffline(pack, '__load__')).toBe(true)
        expect(answersOffline(pack, 'search')).toBe(true)
        expect(answersOffline(pack, 'search-customerId')).toBe(true)
        expect(answersOffline(pack, 'search-unknown')).toBe(false)
        expect(answersOffline(pack, 'approve')).toBe(false)
        expect(answersOffline({ ...pack, offlineActions: undefined }, 'search')).toBe(false)
    })
})

describe('writes', () => {
    it('validates with the template validations', () => {
        expect(validateLocally(pack.edit, { title: '' })).toEqual({ title: 'Cannot be empty' })
        expect(validateLocally(pack.edit, { title: 'x' })).toEqual({})
    })

    it('falls back to the required fields; messages in the page language', () => {
        expect(validateLocally(pack.create, {}, 'es')).toEqual({ title: 'No puede estar vacío' })
        expect(validateLocally(pack.create, { title: 'x' })).toEqual({})
    })

    it('skips conditions it cannot evaluate; templated messages fall back to the built-in text', () => {
        const template = { validations: [
            { condition: '${state.x}', fieldId: 'x' },
            { condition: 'state.(', fieldId: 'y' },
            { condition: 'state.a > 1', fieldId: 'a,b', message: 'Too small: ${state.a}' },
            { condition: 'false' },
            { fieldId: 'no-condition' },
        ] }
        expect(validateLocally(template, { a: 0 })).toEqual({ a: 'Cannot be empty', b: 'Cannot be empty', _component: 'Cannot be empty' })
        expect(validateLocally({ type: 'FormField', fieldId: 'f', validations: [{ condition: 'state.f > 0' }] }, { f: 0 })).toEqual({ f: 'Cannot be empty' })
    })

    it('save answers an update with the fields changed against the base', () => {
        const s = stored({ id: 'a', title: 'Fix pump', priority: 2, notes: 'n' })
        const answer = changeForSave(pack, s, { id: 'a', title: 'Fixed', priority: 2, status: 'DONE', _route: '/x', extra: 'not a field' })
        expect(answer).toEqual({ ok: true, change: { op: 'update', key: 'a', record: { id: 'a', title: 'Fixed', priority: 2, notes: 'n', status: 'DONE' }, changedFields: { title: 'Fixed', status: 'DONE' } } })
        expect(changeForSave(pack, s, { title: '' })).toEqual({ ok: false, fieldErrors: { title: 'Cannot be empty' } })
        expect(changeForSave(pack, { ...s, base: null }, { title: 'x' })).toMatchObject({ ok: true, change: { changedFields: { title: 'x' } } })
    })

    it('create answers the form fields; delete one change per key', () => {
        expect(changeForCreate(pack, { title: 'New', priority: 1, other: 'x', _route: 'r' })).toEqual({ ok: true, change: { op: 'create', record: { title: 'New', priority: 1 } } })
        expect(changeForCreate(pack, {})).toMatchObject({ ok: false })
        expect(changeForCreate({ ...pack, create: { fragments: [] } }, { a: 1, _b: 2 })).toEqual({ ok: true, change: { op: 'create', record: { a: 1 } } })
        expect(changesForDelete(['a', 'b'])).toEqual([{ op: 'delete', key: 'a' }, { op: 'delete', key: 'b' }])
    })
})

describe('a record view as online', () => {
    const lookups = { workOrderId: { dataset: 'wo', labelField: 'title' }, tags: 'tags' }
    it('lookupKeysOf: the keys each lookup field holds, a list included; empty fields left out', () => {
        expect(lookupKeysOf({ lookups }, { workOrderId: 'a', tags: ['t1', 't2'] })).toEqual([
            { field: 'workOrderId', lookup: { dataset: 'wo', labelField: 'title' }, keys: ['a'] },
            { field: 'tags', lookup: { dataset: 'tags' }, keys: ['t1', 't2'] },
        ])
        expect(lookupKeysOf({ lookups }, { workOrderId: '', tags: null })).toEqual([])
        expect(lookupKeysOf({}, { workOrderId: 'a' })).toEqual([])
    })
    it('lookupLabelOf: the label field, else a name-like field, else the key', () => {
        expect(lookupLabelOf({ dataset: 'wo', labelField: 'title' }, 'a', { id: 'a', title: 'Fix pump' })).toBe('Fix pump')
        expect(lookupLabelOf({ dataset: 'wo' }, 'a', { id: 'a', name: 'Pump' })).toBe('Pump')
        expect(lookupLabelOf({ dataset: 'wo' }, 'a', null)).toBe('a')
    })
    it('withLookupData lays <field>-label and the selected options next to the state, like LookupFieldDataWriter', () => {
        const answer = { fragments: [{ state: { workOrderId: 'a' }, data: {}, component: {} }] } as never
        const out = withLookupData(answer, [{ field: 'workOrderId', options: [{ value: 'a', label: 'Fix pump' }] }]) as unknown as { fragments: { data: Record<string, unknown> }[] }
        expect(out.fragments[0].data['workOrderId-label']).toBe('Fix pump')
        expect(out.fragments[0].data['workOrderId']).toMatchObject({ content: [{ value: 'a', label: 'Fix pump' }], totalElements: 1 })
    })
    it('recordTitleOf: the pack\'s titleField first, then title / name / label / description, then the key', () => {
        expect(recordTitleOf({ titleField: 'readings' }, { readings: 'Pressure 1.5 bar', title: 'x' }, 'k')).toBe('Pressure 1.5 bar')
        expect(recordTitleOf({ titleField: 'readings' }, { readings: '', name: 'n' }, 'k')).toBe('n')
        expect(recordTitleOf({}, { title: 'Fix pump' }, 'k')).toBe('Fix pump')
        expect(recordTitleOf({}, { workOrderId: 'a' }, 'k')).toBe('k')
    })
})
