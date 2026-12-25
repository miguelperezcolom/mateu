import { describe, expect, it } from 'vitest'
import { appendAction, retryEntry } from './changeLog'
import { resolveConflict } from './conflicts'
import { changeForSave } from './localAnswers'
import { recordLocalChange } from './localChanges'
import type { OfflineFiles } from './offlineFiles'
import type { Row } from './offlineSearch'
import { OfflineSession } from './offlineSession'
import { InMemoryOfflineStore } from './offlineStore'
import { runSync, versionFieldKey, type SyncPorts, type SyncTransport } from './syncEngine'
import type { OfflineDataset, OfflinePack, PushResult, WireChange } from './types'

const BASE: Row = { id: 'a', title: 'A', notes: 'n', version: 1 }

/** A device holding record `a` of a versioned dataset, and the server it came from. */
const device = async (policy = 'ask', over: Partial<OfflineDataset> = {}) => {
    const store = new InMemoryOfflineStore()
    const def: OfflineDataset = { name: 'wo', direction: 'both', key: 'id', conflicts: policy, ...over }
    let n = 0
    const ids = { newId: () => `c${++n}`, now: () => n }
    const server = {
        record: { ...BASE } as Row | null,
        pushes: [] as WireChange[],
        /** runs before / instead of answering */
        onPush: null as ((c: WireChange) => Promise<PushResult | void>) | null,
        answersStored: true,
        actions: [] as (Row | null)[],
        seen: new Map<string, PushResult>(),
    }
    const accept = (c: WireChange): PushResult => {
        const known = server.seen.get(c.changeId)
        if (known) return known
        const current = server.record
        let out: PushResult
        if (c.op === 'create') {
            server.record = { ...c.record, version: 1 }
            out = { result: 'accepted', newVersion: 1, stored: server.record }
        } else if (!current || current['version'] !== c.baseVersion) {
            out = { result: 'conflict', current, currentVersion: current?.['version'] }
        } else if (c.op === 'delete') {
            server.record = null
            out = { result: 'accepted' }
        } else {
            server.record = { ...current, ...c.changedFields, version: (current['version'] as number) + 1 }
            out = { result: 'accepted', newVersion: server.record['version'], stored: server.answersStored ? server.record : null }
        }
        server.seen.set(c.changeId, out)
        return out
    }
    const transport: SyncTransport = {
        push: async (_d, c) => {
            server.pushes.push(c)
            return (await server.onPush?.(c)) ?? accept(c)
        },
        action: async () => { server.actions.push(server.record && { ...server.record }); return { kind: 'done' } },
        pull: async () => ({ upserts: server.record ? [server.record] : [], deletedKeys: [], nextCursor: null, versionField: 'version' }),
        uploadTicket: async () => ({}) as never,
    }
    const ports: SyncPorts = { store, transport, datasets: [def], classify: () => ({ kind: 'offline' }), newId: ids.newId, clock: { now: ids.now } }
    await store.putRecord({ dataset: 'wo', key: 'a', record: { ...BASE }, base: { ...BASE }, version: 1, localStatus: 'clean' })
    await store.setMeta(versionFieldKey('wo'), 'version')
    const local = { store, newId: ids.newId, clock: { now: ids.now } }
    const known = async () => (await store.getRecord('wo', 'a'))!
    /** the edit form saved with these values */
    const save = async (values: Row) =>
        recordLocalChange(local, def, { op: 'update', key: 'a', record: { ...(await known()).record, ...values } })
    const queueAction = async () => store.writeLog(appendAction(await store.readLog(), { route: '/x', actionId: 'go' }, ids))
    return { store, def, server, accept, ports, local, save, known, queueAction, sync: () => runSync(ports) }
}

describe('a value set back to the original before a sync', () => {
    it('leaves nothing to send, and the record is no longer pending', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        expect((await d.save({ title: 'A' })).entry).toBeUndefined()
        expect(await d.store.readLog()).toEqual([])
        expect(await d.known()).toMatchObject({ record: BASE, version: 1, localStatus: 'clean' })
        expect((await d.sync()).pushed).toBe(0)
        expect(d.server.record).toEqual(BASE)
    })

    it('the same through the edit form of a pack', async () => {
        const d = await device()
        const pack = { route: 'wo', dataset: 'wo', list: {}, edit: {} } as unknown as OfflinePack
        for (const title of ['Temp', 'A']) {
            const write = changeForSave(pack, await d.known(), { ...(await d.known()).record, title })
            if (write.ok) await recordLocalChange(d.local, d.def, write.change)
        }
        expect(await d.store.readLog()).toEqual([])
    })

    it('the other changed fields still travel', async () => {
        const d = await device()
        await d.save({ title: 'Temp', notes: 'Mine' })
        const { entry } = await d.save({ title: 'A' })
        expect(entry).toMatchObject({ changedFields: { notes: 'Mine' }, baseVersion: 1, record: { title: 'A', notes: 'Mine' } })
        await d.sync()
        expect(d.server.record).toEqual({ ...BASE, notes: 'Mine', version: 2 })
    })

    it('callers that pass only the changed fields, or a record without some of them', async () => {
        const d = await device()
        await recordLocalChange(d.local, d.def, { op: 'update', key: 'a', changedFields: { title: 'Temp', notes: 'Mine' } })
        await recordLocalChange(d.local, d.def, { op: 'update', key: 'a', changedFields: { title: 'A' } })
        expect((await d.store.readLog())[0].changedFields).toEqual({ notes: 'Mine' })
        // a record that does not carry `notes` says nothing about it
        await recordLocalChange(d.local, d.def, { op: 'update', key: 'a', record: { id: 'a', title: 'Other' } })
        expect((await d.store.readLog())[0].changedFields).toEqual({ notes: 'Mine', title: 'Other' })
    })

    it('a form field the record never had is sent, and is no change once empty again', async () => {
        const d = await device()
        await d.save({ extra: 'x' })
        expect((await d.store.readLog())[0].changedFields).toEqual({ extra: 'x' })
        await d.save({ extra: null })
        expect(await d.store.readLog()).toEqual([])
    })

    it('takes the newer value the server sent meanwhile, or the deletion', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        const theirs = { ...BASE, title: 'Theirs', version: 5 }
        await d.store.putRecord({ ...(await d.known()), serverChanged: true, serverRecord: theirs })
        await d.save({ title: 'A' })
        expect(await d.known()).toMatchObject({ record: theirs, base: theirs, version: 5, localStatus: 'clean', serverChanged: false })
        await d.save({ title: 'Temp' })
        await d.store.putRecord({ ...(await d.known()), serverChanged: true, serverRecord: null })
        await d.save({ title: 'Theirs' })
        expect(await d.store.getRecord('wo', 'a')).toBeNull()
        expect(await d.store.readLog()).toEqual([])
    })

    it('a record created here keeps its create, with the last value', async () => {
        const d = await device()
        d.server.record = null
        await recordLocalChange(d.local, d.def, { op: 'create', key: 'n', record: { title: 'A' } })
        for (const title of ['Temp', 'A']) await recordLocalChange(d.local, d.def, { op: 'update', key: 'n', record: { id: 'n', title } })
        expect(await d.store.readLog()).toMatchObject([{ op: 'create', record: { id: 'n', title: 'A' } }])
        expect(await d.store.getRecord('wo', 'n')).toMatchObject({ localStatus: 'pending' })
    })

    it('a create whose answer was lost, edited and set back, ends with the last value', async () => {
        const d = await device()
        d.server.record = null
        await recordLocalChange(d.local, d.def, { op: 'create', key: 'n', record: { title: 'A' } })
        d.server.onPush = async (c) => { d.accept(c); throw new Error('lost') }
        await d.sync()
        for (const title of ['Temp', 'A']) await recordLocalChange(d.local, d.def, { op: 'update', key: 'n', record: { id: 'n', title } })
        d.server.onPush = null
        expect((await d.sync()).outcome).toBe('synced')
        expect(d.server.record).toMatchObject({ title: 'A' })
    })

    it('a delete afterwards goes on the version the record has', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        await d.save({ title: 'A' })
        await recordLocalChange(d.local, d.def, { op: 'delete', key: 'a' })
        expect(await d.store.readLog()).toMatchObject([{ op: 'delete', baseVersion: 1 }])
        await d.sync()
        expect(d.server.record).toBeNull()
    })
})

describe('a value set back when the edit may be on the server', () => {
    it('the answer was lost: the original is sent after the retry', async () => {
        const d = await device()
        await d.save({ title: 'Temp', notes: 'Mine' })
        d.server.onPush = async (c) => { d.accept(c); throw new Error('lost') }
        expect((await d.sync()).outcome).toBe('waiting')
        await d.save({ title: 'A' })
        d.server.onPush = null
        expect((await d.sync()).outcome).toBe('synced')
        expect(d.server.record).toMatchObject({ title: 'A', notes: 'Mine' })
        expect(await d.known()).toMatchObject({ record: { title: 'A', notes: 'Mine' }, localStatus: 'clean' })
        expect(d.server.pushes[0].changeId).toBe(d.server.pushes[1].changeId)
        expect(d.server.pushes[1].changedFields).toEqual({ title: 'Temp', notes: 'Mine' })
    })

    it.each([true, false])('undone while it is being sent (the server answers the stored record: %s)', async (answersStored) => {
        const d = await device()
        d.server.answersStored = answersStored
        await d.save({ title: 'Temp' })
        d.server.onPush = async (c) => { if (c.changedFields?.['title'] === 'Temp') await d.save({ title: 'A' }) }
        expect((await d.sync()).outcome).toBe('synced')
        expect(d.server.record).toMatchObject({ title: 'A' })
        expect((await d.known()).record).toMatchObject({ title: 'A' })
        expect(await d.store.readLog()).toEqual([])
    })

    it('after a partial sync the comparison is with what the server has now', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        await d.queueAction()
        await d.save({ notes: 'Mine' })
        // the first change and the action arrive; then the connection goes
        d.server.onPush = async (c) => { if (c.changedFields?.['notes']) throw new Error('down') }
        await d.sync()
        expect(await d.known()).toMatchObject({ base: { title: 'Temp', version: 2 }, record: { title: 'Temp', notes: 'Mine', version: 2 } })
        await d.save({ title: 'A', notes: 'n' })
        d.server.onPush = null
        await d.sync()
        expect(d.server.record).toMatchObject({ title: 'A', notes: 'n' })
    })

    it('an action in between runs on the value it was queued with, then the original goes', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        await d.queueAction()
        await d.save({ title: 'A' })
        expect(await d.store.readLog()).toHaveLength(3)
        expect((await d.known()).localStatus).toBe('pending')
        await d.sync()
        expect(d.server.actions).toMatchObject([{ title: 'Temp' }])
        expect(d.server.record).toMatchObject({ title: 'A' })
    })

    it('several later changes: each undone field goes back', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        await d.queueAction()
        await d.save({ notes: 'Mine' })
        await d.queueAction()
        await d.save({ title: 'A' })
        await d.sync()
        expect(d.server.record).toMatchObject({ title: 'A', notes: 'Mine' })
        expect(await d.known()).toMatchObject({ record: { title: 'A', notes: 'Mine' }, localStatus: 'clean' })
    })

    it('undone while its files go up: the edit that was undone is not sent', async () => {
        const photo = 'mateu-local-file:p1?name=p.png&type=image%2Fpng&size=1'
        const d = await device('ask', { fileFields: ['photo'] })
        await d.save({ title: 'Temp', photo })
        d.ports.files = { upload: async () => { await d.save({ title: 'A' }); return 'mateu-file:1' }, release: async () => undefined } as unknown as OfflineFiles
        await d.sync()
        expect(d.server.pushes).toHaveLength(1)
        expect(d.server.record).toMatchObject({ title: 'A', photo: 'mateu-file:1' })
    })
})

describe('a value set back when the edit was refused or conflicts', () => {
    const session = (d: Awaited<ReturnType<typeof device>>) => {
        const s = Object.create(OfflineSession.prototype) as OfflineSession
        Object.assign(s, { store: d.store, refreshStatus: async () => undefined })
        return s
    }

    it('discarding the refused edit takes the undo with it', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        d.server.onPush = async () => ({ result: 'rejected', message: 'no' })
        await d.sync()
        await d.save({ title: 'A' })
        const [refused] = await d.store.readLog()
        await session(d).discard(refused.changeId)
        expect(await d.store.readLog()).toEqual([])
        expect(await d.known()).toMatchObject({ record: BASE, localStatus: 'clean' })
    })

    it('trying the refused edit again still ends in the original', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        d.server.onPush = async () => ({ result: 'rejected', message: 'no' })
        await d.sync()
        await d.save({ title: 'A' })
        const log = await d.store.readLog()
        await d.store.writeLog(retryEntry(log, log[0].changeId))
        d.server.onPush = null
        await d.sync()
        expect(d.server.record).toMatchObject({ title: 'A' })
    })

    it('discarding an edit nobody answered keeps the undo: it may be on the server', async () => {
        const d = await device()
        await d.save({ title: 'Temp' })
        d.server.onPush = async (c) => { d.accept(c); throw new Error('lost') }
        await d.sync()
        await d.save({ title: 'A' })
        await session(d).discard((await d.store.readLog())[0].changeId)
        expect(await d.store.readLog()).toMatchObject([{ changedFields: { title: 'A' }, baseVersion: 1 }])
    })

    it.each(['client_wins', 'merge_fields'])('%s: the undo is sent, the other person\'s field stays', async (policy) => {
        const d = await device(policy)
        await d.save({ title: 'Temp' })
        await d.queueAction()
        await d.save({ title: 'A' })
        d.server.record = { ...BASE, notes: 'Theirs', version: 2 }
        expect((await d.sync()).outcome).toBe('synced')
        expect(d.server.record).toMatchObject({ title: 'A', notes: 'Theirs' })
    })

    it('server_wins: theirs stays', async () => {
        const d = await device('server_wins')
        await d.save({ title: 'Temp' })
        await d.queueAction()
        await d.save({ title: 'A' })
        d.server.record = { ...BASE, title: 'Theirs', version: 2 }
        await d.sync()
        expect(d.server.record).toMatchObject({ title: 'Theirs' })
    })

    it.each([['Theirs', 'Theirs'], ['Temp', 'Temp']])('ask: what the user decides (%s) is not overwritten by the earlier undo', async (pick, expected) => {
        const d = await device()
        await d.save({ title: 'Temp' })
        d.server.record = { ...BASE, title: 'Theirs', version: 2 }
        expect((await d.sync()).outcome).toBe('stopped')
        await d.save({ title: 'A' })
        await resolveConflict(d.local, (await d.store.readLog())[0].changeId, { title: pick })
        expect((await d.sync()).outcome).toBe('synced')
        expect(d.server.record).toMatchObject({ title: expected })
        expect(await d.known()).toMatchObject({ record: { title: expected }, localStatus: 'clean' })
    })
})
