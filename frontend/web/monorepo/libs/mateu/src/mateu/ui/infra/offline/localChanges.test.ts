import { describe, expect, it } from 'vitest'
import { recordLocalChange, UnknownRecordError, wipeOnSignOut } from './localChanges'
import { InMemoryOfflineStore } from './offlineStore'
import type { OfflineDataset } from './types'
import { isUuidV7 } from './uuidv7'

const def: OfflineDataset = { name: 'wo', direction: 'both', key: 'id' }

describe('recordLocalChange', () => {
    it('create makes a v7 key when none is given and marks the record pending', async () => {
        const store = new InMemoryOfflineStore()
        const { key, entry } = await recordLocalChange({ store }, def, { op: 'create', record: { title: 'T' } })
        expect(isUuidV7(key)).toBe(true)
        expect(entry).toMatchObject({ op: 'create', key, record: { id: key, title: 'T' } })
        expect(await store.getRecord('wo', key)).toMatchObject({ base: null, localStatus: 'pending', record: { id: key } })
        const blankKey = await recordLocalChange({ store, newId: () => 'given', clock: { now: () => 5 } }, def, { op: 'create', record: { id: '' } })
        expect(blankKey.key).toBe('given')
        expect(blankKey.entry?.madeAt).toBe(5)
        expect((await recordLocalChange({ store }, def, { op: 'create', record: { id: 7 } })).key).toBe('7')
    })

    it('update computes changed fields against the base and carries the base version', async () => {
        const store = new InMemoryOfflineStore()
        await store.putRecord({ dataset: 'wo', key: 'a', record: { id: 'a', t: 1, u: 1 }, base: { id: 'a', t: 1, u: 1 }, version: 4, localStatus: 'clean' })
        const { entry } = await recordLocalChange({ store }, def, { op: 'update', key: 'a', record: { id: 'a', t: 2, u: 1 } })
        expect(entry).toMatchObject({ op: 'update', changedFields: { t: 2 }, baseVersion: 4 })
        const second = await recordLocalChange({ store }, def, { op: 'update', key: 'a', changedFields: { u: 3 } })
        expect(second.entry).toMatchObject({ changedFields: { t: 2, u: 3 }, baseVersion: 4, record: { id: 'a', t: 2, u: 3 } })
        expect((await store.readLog())).toHaveLength(1)
        expect((await store.getRecord('wo', 'a'))?.localStatus).toBe('pending')
    })

    it('delete hides a server record, and drops one never sent', async () => {
        const store = new InMemoryOfflineStore()
        await store.putRecord({ dataset: 'wo', key: 'a', record: { id: 'a' }, base: { id: 'a' }, version: 1, localStatus: 'clean' })
        const { entry } = await recordLocalChange({ store }, def, { op: 'delete', key: 'a' })
        expect(entry).toMatchObject({ op: 'delete', baseVersion: 1 })
        expect(await store.getRecord('wo', 'a')).toMatchObject({ deleted: true })
        const created = await recordLocalChange({ store }, def, { op: 'create', record: {} })
        const dropped = await recordLocalChange({ store }, def, { op: 'delete', key: created.key })
        expect(dropped.entry).toBeUndefined()
        expect(await store.getRecord('wo', created.key)).toBeNull()
        expect((await store.readLog()).map((e) => e.key)).toEqual(['a'])
    })

    it('an unknown record is an error', async () => {
        await expect(recordLocalChange({ store: new InMemoryOfflineStore() }, def, { op: 'update', key: 'x' })).rejects.toBeInstanceOf(UnknownRecordError)
        await expect(recordLocalChange({ store: new InMemoryOfflineStore() }, def, { op: 'delete' })).rejects.toBeInstanceOf(UnknownRecordError)
    })
})

describe('wipeOnSignOut', () => {
    it('wipes only the datasets that ask for it', async () => {
        const store = new InMemoryOfflineStore()
        await store.putRecord({ dataset: 'wo', key: 'a', record: {}, base: {}, localStatus: 'clean' })
        await store.putRecord({ dataset: 'p', key: 'a', record: {}, base: {}, localStatus: 'clean' })
        await store.setCursor('p', 'x')
        expect(await wipeOnSignOut(store, [def, { name: 'p', direction: 'down', key: 'id', wipeOnSignOut: true }])).toEqual(['p'])
        expect(await store.getRecords('p')).toEqual([])
        expect(await store.getCursor('p')).toBeNull()
        expect(await store.getRecords('wo')).toHaveLength(1)
    })
})
