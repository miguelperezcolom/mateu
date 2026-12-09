/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { createWebDatabases, localMeta, snapshotStore } from './webDatabases.ts'
import { idbKv } from './idbKv.ts'
import { WorkerSql } from './workerSql.ts'
import { fakeSqlWorker } from '../../../../../test/fakeSqlWorker.ts'
import { databaseNameOf } from '../databases.ts'

const memoryStorage = (): Storage => {
    const map = new Map<string, string>()
    return {
        get length() { return map.size },
        clear: () => map.clear(),
        getItem: (k: string) => map.get(k) ?? null,
        key: (i: number) => [...map.keys()][i] ?? null,
        removeItem: (k: string) => { map.delete(k) },
        setItem: (k: string, v: string) => { map.set(k, v) },
    }
}

const metaOnce = () => { const storage = memoryStorage(); return localMeta(() => storage) }

describe('the web\'s offline databases', () => {
    it('one SQLite database per UI and owner, in the worker; removing the UI deletes it and its keys', async () => {
        const idb = idbKv('wd1', new IDBFactory())!
        const worker = fakeSqlWorker()
        const sql = new WorkerSql(worker)
        const dbs = createWebDatabases({ idb, meta: metaOnce(), sql: async () => sql })
        const ana = await dbs.storeFor('ui', 'ana')
        await ana!.putRecord({ dataset: 'd', key: 'k', record: { v: 1 }, base: null, localStatus: 'clean' })
        const bob = await dbs.storeFor('ui', 'bob')
        expect(await bob!.getRecord('d', 'k')).toBeNull()
        expect(await (await dbs.storeFor('ui', 'ana'))!.getRecord('d', 'k')).toMatchObject({ record: { v: 1 } })
        expect(await idb.get(`keys:${databaseNameOf('ui', 'ana')}`)).toBeTruthy()
        await dbs.removeUi('ui')
        expect(worker.engine.events).toContain(`remove ${databaseNameOf('ui', 'ana')}`)
        expect(await idb.get(`keys:${databaseNameOf('ui', 'ana')}`)).toBeUndefined()
    })

    it('no worker: the fallback copy is sealed in IndexedDB and read back on the next open', async () => {
        const factory = new IDBFactory()
        const idb = idbKv('wd2', factory)!
        const meta = metaOnce()
        const dbs = createWebDatabases({ idb, meta, sql: async () => null, claimFallback: async () => true })
        const store = await dbs.storeFor('ui', 'ana')
        await store!.putRecord({ dataset: 'd', key: 'k', record: { title: 'Secret pump' }, base: null, localStatus: 'clean' })
        await new Promise((r) => setTimeout(r, 20))
        const sealed = await idb.get<string>(`copy:${databaseNameOf('ui', 'ana')}`)
        expect(sealed?.startsWith('e1:')).toBe(true)
        expect(sealed).not.toContain('Secret')
        const again = await snapshotStore(databaseNameOf('ui', 'ana'), { idb })
        expect(await again.getRecord('d', 'k')).toMatchObject({ record: { title: 'Secret pump' } })
        await dbs.removeUi('ui')
        expect(await idb.get(`copy:${databaseNameOf('ui', 'ana')}`)).toBeUndefined()
    })

    it('the fallback runs in ONE tab: another tab holding it means no copy here', async () => {
        const dbs = createWebDatabases({ idb: idbKv('wd3', new IDBFactory())!, meta: metaOnce(), sql: async () => null, claimFallback: async () => false })
        expect(await dbs.storeFor('ui', 'ana')).toBeNull()
    })

    it('a worker that cannot hold storage falls back; an unreadable copy is no copy', async () => {
        const worker = fakeSqlWorker()
        worker.engine.failActivation = true
        const idb = idbKv('wd4', new IDBFactory())!
        const dbs = createWebDatabases({ idb, meta: metaOnce(), sql: async () => new WorkerSql(worker) })
        const store = await dbs.storeFor('ui', 'ana')
        expect(store).toBeTruthy()
        await idb.set(`copy:other`, 'e1:not-really')
        const empty = await snapshotStore('other', { idb })
        expect(await empty.getRecords('d')).toEqual([])
    })

    it('localStorage as plain metadata, never throwing', async () => {
        const storage = memoryStorage()
        const meta = localMeta(() => storage)
        await meta.set('a', '1')
        expect(await meta.get('a')).toBe('1')
        await meta.remove('a')
        expect(await meta.get('a')).toBeNull()
        const broken = localMeta(() => { throw new Error('blocked') })
        await broken.set('a', '1')
        expect(await broken.get('a')).toBeNull()
        await broken.remove('a')
        expect(await localMeta(() => null).get('a')).toBeNull()
    })
})
