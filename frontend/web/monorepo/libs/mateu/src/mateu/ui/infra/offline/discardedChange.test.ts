import { describe, expect, it } from 'vitest'
import { recordLocalChange } from './localChanges'
import { OfflineSession } from './offlineSession'
import { InMemoryOfflineStore } from './offlineStore'
import { runSync, versionFieldKey } from './syncEngine'

/**
 * After a conflict the user discards their change and the record shows the server's one. What they type next is a change
 * of THAT record: compared with its values and sent with its version.
 */
describe('a change made after discarding one in conflict', () => {
    const setUp = async () => {
        const store = new InMemoryOfflineStore()
        const def = { name: 'orders', direction: 'both', key: 'id', conflicts: 'ask' } as any
        let ids = 0
        const newId = () => `c${++ids}`
        const world = { server: { id: 'a', title: 'A', version: 1 } as any }
        const transport = {
            push: async (_: unknown, change: any) => {
                if (change.baseVersion !== world.server.version) {
                    return { result: 'conflict', current: world.server, currentVersion: world.server.version }
                }
                world.server = { ...world.server, ...change.changedFields, version: world.server.version + 1 }
                return { result: 'accepted', newVersion: world.server.version, stored: world.server }
            },
            pull: async () => ({ upserts: [], deletedKeys: [], nextCursor: null, versionField: 'version' }),
        }
        const sync = () => runSync({ store, transport, datasets: [def], classify: () => ({ kind: 'offline' }), newId } as any)
        await store.putRecord({ dataset: 'orders', key: 'a', record: { ...world.server }, base: { ...world.server }, version: 1, localStatus: 'clean' } as any)
        await store.setMeta(versionFieldKey('orders'), 'version')
        const save = async (title: string) => recordLocalChange({ store, newId } as any, def, {
            op: 'update', key: 'a', record: { ...(await store.getRecord('orders', 'a'))!.record, title },
        } as any)
        // somebody else saves S while the change to B waits
        await save('B')
        world.server = { id: 'a', title: 'S', version: 2 }
        await sync()
        const [conflicted] = await store.readLog()
        expect(conflicted.status).toBe('conflict')
        await OfflineSession.prototype.discard.call({ store, refreshStatus: async () => {} } as any, conflicted.changeId)
        return { store, def, world, save, sync }
    }

    it('the record is the one the server has, with its version', async () => {
        const { store } = await setUp()
        const record = (await store.getRecord('orders', 'a'))!
        expect(record.record.title).toBe('S')
        expect(record.base!.title).toBe('S')
        expect(record.version).toBe(2)
    })

    for (const policy of ['ask', 'server_wins']) {
        for (const title of ['A', 'C']) {
            it(`saving ${title} reaches the server (${policy})`, async () => {
                const { store, def, world, save, sync } = await setUp()
                def.conflicts = policy
                await save(title)
                const run = await sync()
                expect(world.server.title).toBe(title)
                expect(run.notices ?? []).toEqual([])
                expect((await store.readLog()).filter((e) => e.status !== 'done')).toEqual([])
            })
        }
    }
})
