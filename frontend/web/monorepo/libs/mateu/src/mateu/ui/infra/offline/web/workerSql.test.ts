/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { WorkerSql } from './workerSql.ts'
import { SqliteOfflineStore } from '../sqliteOfflineStore.ts'
import { keysFor, webCodec } from './webCrypto.ts'
import { fakeSqlWorker } from '../../../../../test/fakeSqlWorker.ts'
import type { IdbKv } from './idbKv.ts'

const memoryKv = (): IdbKv => {
    const map = new Map<string, unknown>()
    return { get: async <T>(k: string) => map.get(k) as T | undefined, set: async (k, v) => { map.set(k, v) }, delete: async (k) => { map.delete(k) } }
}

describe('the page side of the SQL worker', () => {
    it('is the SqlDb port: the phone\'s SQLite store runs on it unchanged — sealed by the web codec', async () => {
        const worker = fakeSqlWorker()
        const sql = new WorkerSql(worker)
        expect(await sql.available()).toBe(true)
        const store = await SqliteOfflineStore.open(sql.db('ui-owner.db'), webCodec(await keysFor('ui-owner.db', memoryKv())))
        await store.setIndexFields('wo', ['status'])
        await store.putRecord({ dataset: 'wo', key: 'a', record: { id: 'a', title: 'Fix pump', status: 'OPEN' }, base: null, localStatus: 'pending', version: 3 })
        await store.putRecord({ dataset: 'wo', key: 'b', record: { id: 'b', title: 'Boiler', status: 'DONE' }, base: { id: 'b' }, localStatus: 'clean' })
        await store.setMeta('cursor.wo', 'cursorvalue')
        await store.writeLog([{ seq: 1, changeId: 'x', kind: 'change', dataset: 'wo', key: 'a', op: 'create', record: { title: 'Fix pump' }, status: 'pending', attempts: 0, madeAt: 1 } as never])
        expect((await store.getRecord('wo', 'a'))?.record.title).toBe('Fix pump')
        expect((await store.getRecords('wo', { equals: { status: 'DONE' } })).map((r) => r.key)).toEqual(['b'])
        expect(await store.getMeta('cursor.wo')).toBe('cursorvalue')
        expect((await store.readLog())[0].changeId).toBe('x')
        // what the file holds: no value in clear
        const raw = await sql.db('ui-owner.db').getAllAsync<Record<string, string>>('SELECT json, base_json FROM records UNION ALL SELECT value, NULL FROM idx UNION ALL SELECT json, NULL FROM log UNION ALL SELECT v, NULL FROM meta')
        const text = JSON.stringify(raw)
        expect(text).not.toMatch(/Fix pump|Boiler|OPEN|DONE|cursorvalue/)
        await store.close()
    })

    it('a refused statement rejects with the server\'s message; remove deletes the file', async () => {
        const worker = fakeSqlWorker()
        const sql = new WorkerSql(worker)
        await expect(sql.db('x').execAsync('NOT SQL')).rejects.toThrow()
        await sql.db('x').execAsync('CREATE TABLE t (k TEXT)')
        await sql.remove('x')
        expect(worker.engine.events).toContain('remove x')
    })

    it('not available when the worker cannot hold storage, or never answers', async () => {
        const worker = fakeSqlWorker()
        worker.engine.failActivation = true
        expect(await new WorkerSql(worker).available()).toBe(false)
        const silent = { postMessage: () => undefined, addEventListener: () => undefined }
        expect(await new WorkerSql(silent).available(5)).toBe(false)
    })

    it('answers it did not ask for are ignored', async () => {
        const listeners: ((e: { data: unknown }) => void)[] = []
        const sql = new WorkerSql({ postMessage: () => undefined, addEventListener: (_t, l) => { listeners.push(l) } })
        listeners[0]({ data: { id: 99, ok: true } })
        listeners[0]({ data: null })
        expect(sql).toBeTruthy()
    })
})
