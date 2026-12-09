import { describe, expect, it } from 'vitest'
import { InMemoryOfflineStore } from './offlineStore'

describe('InMemoryOfflineStore', () => {
    it('keeps records per dataset, copies on the way in and out', async () => {
        const s = new InMemoryOfflineStore()
        const rec = { dataset: 'd', key: 'a', record: { id: 'a', s: 'x' }, base: null, localStatus: 'clean' as const }
        await s.putRecord(rec)
        rec.record.s = 'changed'
        expect((await s.getRecord('d', 'a'))?.record.s).toBe('x')
        await s.putRecord({ dataset: 'd', key: 'b', record: { s: 'y' }, base: null, localStatus: 'clean', deleted: true })
        await s.putRecord({ dataset: 'e', key: 'a', record: { s: 'x' }, base: null, localStatus: 'clean' })
        expect((await s.getRecords('d')).map((r) => r.key)).toEqual(['a'])
        expect((await s.getRecords('d', { includeDeleted: true })).map((r) => r.key)).toEqual(['a', 'b'])
        expect((await s.getRecords('d', { includeDeleted: true, equals: { s: 'y' } })).map((r) => r.key)).toEqual(['b'])
        await s.deleteRecord('d', 'a')
        expect(await s.getRecord('d', 'a')).toBeNull()
        await s.clearDataset('d')
        expect(await s.getRecords('d', { includeDeleted: true })).toEqual([])
        expect(await s.getRecords('e')).toHaveLength(1)
    })

    it('cursors, log and meta', async () => {
        const s = new InMemoryOfflineStore()
        expect(await s.getCursor('d')).toBeNull()
        await s.setCursor('d', 'c1')
        expect(await s.getCursor('d')).toBe('c1')
        await s.writeLog([{ seq: 1, changeId: 'x', kind: 'change', dataset: 'd', key: 'k', madeAt: 0, status: 'pending' }])
        expect(await s.readLog()).toHaveLength(1)
        expect(await s.getMeta('m')).toBeUndefined()
        await s.setMeta('m', { a: 1 })
        expect(await s.getMeta('m')).toEqual({ a: 1 })
    })

    it('a transaction rolls back everything on a throw; nested ones join the outer', async () => {
        const s = new InMemoryOfflineStore()
        await s.setCursor('d', 'before')
        await expect(s.transaction(async () => {
            await s.setCursor('d', 'after')
            await s.putRecord({ dataset: 'd', key: 'a', record: {}, base: null, localStatus: 'clean' })
            await s.writeLog([{ seq: 1, changeId: 'x', kind: 'change', dataset: 'd', key: 'k', madeAt: 0, status: 'pending' }])
            await s.setMeta('m', 1)
            await s.transaction(async () => s.setMeta('n', 2))
            throw new Error('fail')
        })).rejects.toThrow('fail')
        expect(await s.getCursor('d')).toBe('before')
        expect(await s.getRecord('d', 'a')).toBeNull()
        expect(await s.readLog()).toEqual([])
        expect(await s.getMeta('n')).toBeUndefined()
        expect(await s.transaction(async () => 42)).toBe(42)
    })
})
