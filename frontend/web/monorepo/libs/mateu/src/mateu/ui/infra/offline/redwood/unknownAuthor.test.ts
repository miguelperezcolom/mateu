import { test } from 'vitest'
import assert from 'node:assert/strict'
import { setAsideAnonymous } from './unknownAuthor.ts'
import type { OfflineDatabases } from '../databases.ts'

const fake = (log: { status: string, dataset: string }[]) => {
    const did: string[] = []
    const meta: Record<string, unknown> = { 'offline.manifest': { datasets: [{ name: 'rooms' }], routes: [{ route: '/rooms', dataset: 'rooms' }] } }
    const store = {
        transaction: (f: () => unknown) => f(), readLog: async () => log, writeLog: async () => { did.push('WROTE THE LOG') },
        getMeta: async (k: string) => meta[k], setMeta: async (k: string, v: unknown) => { meta[k] = v },
        clearDataset: async (n: string) => { did.push(`clear ${n}`) }, setCursor: async () => undefined,
    }
    const databases = (kept: boolean) => ({
        has: async () => kept, storeFor: async (_: string, owner: string) => { did.push(`open ${owner}`); return store }, close: async () => { did.push('close') },
    }) as unknown as OfflineDatabases
    return { did, databases }
}

test('what was kept as anonymous: the data goes, the changes stay and are counted', async () => {
    const { did, databases } = fake([{ status: 'pending', dataset: 'rooms' }, { status: 'conflict', dataset: 'old' }, { status: 'done', dataset: 'rooms' }])
    assert.equal(await setAsideAnonymous(databases(true), 'ui'), 2)
    assert.deepEqual(did, ['open anonymous', 'clear rooms', 'clear old', 'close'])
})

test('nothing was kept as anonymous: no database is made to find out', async () => {
    const { did, databases } = fake([])
    assert.equal(await setAsideAnonymous(databases(false), 'ui'), 0)
    assert.deepEqual(did, [])
})
