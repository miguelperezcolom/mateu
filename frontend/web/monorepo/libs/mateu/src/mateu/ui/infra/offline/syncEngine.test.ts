import { describe, expect, it } from 'vitest'
import { classifyRequestFailure } from '../http/requestPolicy'
import { appendAction } from './changeLog'
import { recordLocalChange } from './localChanges'
import { InMemoryOfflineStore } from './offlineStore'
import type { Row } from './offlineSearch'
import {
    RETRY_ATTEMPT_META, createSyncEngine, lastSyncedAtKey, policyOf, preloadSkip, requestDataset, retryDelay, runSync,
    type SyncPorts, type SyncTransport,
} from './syncEngine'
import type { OfflineDataset, PullPage, PushResult, WireChange } from './types'

const classify = (e: unknown) => classifyRequestFailure(e, { online: true })
const status = (s: number) => Object.assign(new Error(`status ${s}`), { response: { status: s } })
const networkDown = () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })

/** A server holding versioned records, speaking the push/pull contract. */
class FakeServer implements SyncTransport {
    records = new Map<string, Row>()
    pushes: { dataset: string; change: WireChange; key: string }[] = []
    seenKeys = new Map<string, PushResult>()
    failNext: (() => unknown)[] = []
    pullFail: (() => unknown) | null = null
    reject: ((c: WireChange) => PushResult | null) | null = null
    pageSize = 2
    pulls = 0

    put(r: Row) {
        this.records.set(String(r.id), r)
    }

    async push(dataset: string, change: WireChange, key: string): Promise<PushResult> {
        const fail = this.failNext.shift()
        if (fail) throw fail()
        this.pushes.push({ dataset, change, key })
        const seen = this.seenKeys.get(key)
        if (seen) return seen
        const refused = this.reject?.(change)
        if (refused) return refused
        const current = this.records.get(change.key)
        let out: PushResult
        if (change.op === 'create' && !current) {
            const stored = { ...change.record, version: 1 }
            this.put(stored)
            out = { result: 'accepted', newVersion: 1, stored }
        } else if (!current) {
            out = { result: 'conflict', current: null, currentVersion: null }
        } else if (change.op !== 'create' && current.version === change.baseVersion) {
            if (change.op === 'delete') {
                this.records.delete(change.key)
                out = { result: 'accepted' }
            } else {
                const stored = { ...current, ...(change.changedFields ?? change.record ?? {}), version: (current.version as number) + 1 }
                this.put(stored)
                out = { result: 'accepted', newVersion: stored.version, stored }
            }
        } else {
            out = { result: 'conflict', current, currentVersion: current.version }
        }
        this.seenKeys.set(key, out)
        return out
    }

    async pull(_dataset: string, cursor: string | null, limit: number): Promise<PullPage> {
        this.pulls++
        if (this.pullFail) throw this.pullFail()
        const all = [...this.records.values()]
        const from = cursor ? Number(cursor) : 0
        const size = Math.min(limit, this.pageSize)
        const upserts = all.slice(from, from + size)
        const more = from + size < all.length
        return { upserts, deletedKeys: [], nextCursor: more ? String(from + size) : null, more, resetRequired: from === 0, versionField: 'version' }
    }
}

const wo: OfflineDataset = { name: 'wo', direction: 'both', key: 'id', conflicts: 'ask' }

const setup = (dataset: Partial<OfflineDataset> = {}, extra: Partial<SyncPorts> = {}) => {
    const store = new InMemoryOfflineStore()
    const server = new FakeServer()
    let n = 0
    let t = 1_000_000
    const def = { ...wo, ...dataset }
    const ports: SyncPorts = {
        store, transport: server, datasets: [def], classify,
        clock: { now: () => t++ }, newId: () => `c${++n}`, ...extra,
    }
    const local = { store, newId: () => `c${++n}`, clock: { now: () => t++ } }
    return { store, server, ports, def, local }
}

describe('syncEngine — push', () => {
    it('pushes in order, then pulls; the log empties and the record adopts the server value', async () => {
        const { store, server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { title: 'A' } })
        await recordLocalChange(local, def, { op: 'create', key: 'b', record: { title: 'B' } })
        const progress: string[] = []
        const result = await runSync({ ...ports, onProgress: (p) => progress.push(p.phase) })
        expect(result.outcome).toBe('synced')
        expect(result.pushed).toBe(2)
        expect(server.pushes.map((p) => [p.change.key, p.key])).toEqual([['a', 'c1'], ['b', 'c2']])
        expect(await store.readLog()).toEqual([])
        expect(await store.getRecord('wo', 'a')).toMatchObject({ record: { id: 'a', title: 'A', version: 1 }, version: 1, localStatus: 'clean' })
        expect(result.pulled).toEqual({ wo: 2 })
        expect(progress).toContain('pull')
        expect(progress[progress.length - 1]).toBe('done')
        expect(await store.getMeta(lastSyncedAtKey('wo'))).toBeTypeOf('number')
    })

    it('a change of a record that is no longer sent keeps its text and its reason; the other records arrive', async () => {
        const { store, server, ports, def, local } = setup()
        for (const id of ['a', 'b', 'c']) server.put({ id, title: id, version: 1 })
        await runSync(ports)
        await recordLocalChange(local, def, { op: 'update', key: 'a', record: { id: 'a', title: 'Mine', version: 1 }, changedFields: { title: 'Mine' } })
        // its address was closed to the user: the change is refused, and the copy is sent again without the record
        server.reject = (c) => (c.key === 'a' ? { result: 'rejected', message: 'You are not allowed to do this.' } : null)
        server.records.delete('a')
        for (let sync = 0; sync < 2; sync++) {
            await runSync(ports)
            expect(await store.readLog()).toMatchObject([{ key: 'a', status: 'rejected', changedFields: { title: 'Mine' }, error: { message: 'You are not allowed to do this.' } }])
            expect(await store.getRecord('wo', 'a')).toMatchObject({ record: { title: 'Mine' }, localStatus: 'rejected' })
            expect((await store.getRecords('wo')).map((r) => r.key).sort()).toEqual(['a', 'b', 'c'])
        }
    })

    it('an empty page with more after it is not the end: the records of the next one arrive', async () => {
        const { store, server, ports } = setup()
        for (const id of ['a', 'b', 'c', 'd', 'e']) server.put({ id, title: id, version: 1 })
        // the server leaves records out of a page of the source's: the first and the third come empty
        const pull = server.pull.bind(server)
        server.pull = async (dataset, cursor, limit) => {
            const page = await pull(dataset, cursor, limit)
            return { ...page, upserts: page.upserts.filter((r) => ['c', 'd'].includes(String(r.id))) }
        }
        const result = await runSync(ports)
        expect(server.pulls).toBe(3)
        expect(result.pulled).toEqual({ wo: 2 })
        expect((await store.getRecords('wo')).map((r) => r.key).sort()).toEqual(['c', 'd'])
    })

    it('a rejected change stops the log there; the rest waits', async () => {
        const { store, server, ports, def, local } = setup()
        server.reject = (c) => (c.key === 'a' ? { result: 'rejected', message: 'Title required', fieldErrors: { title: 'Required' } } : null)
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: {} })
        await recordLocalChange(local, def, { op: 'create', key: 'b', record: {} })
        const result = await runSync(ports)
        expect(result.outcome).toBe('stopped')
        expect(result.stoppedAt).toMatchObject({ key: 'a', status: 'rejected', error: { message: 'Title required', fieldErrors: { title: 'Required' } } })
        expect(server.pushes.map((p) => p.change.key)).toEqual(['a'])
        expect((await store.readLog()).map((e) => e.status)).toEqual(['rejected', 'pending'])
        expect((await store.getRecord('wo', 'a'))?.localStatus).toBe('rejected')
        // a second run does not send anything past the refusal
        await runSync(ports)
        expect(server.pushes).toHaveLength(1)
    })

    it('a failed send is retried with the SAME changeId; backoff 30 s doubling', async () => {
        const { store, server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: {} })
        server.failNext = [() => status(503), () => status(504)]
        let r = await runSync(ports)
        expect(r).toMatchObject({ outcome: 'waiting', waitingFor: 'server', retryAfterMs: 30_000 })
        expect((await store.readLog())[0]).toMatchObject({ status: 'pending', attempts: 1, changeId: 'c1' })
        r = await runSync(ports)
        expect(r.retryAfterMs).toBe(60_000)
        r = await runSync(ports)
        expect(r.outcome).toBe('synced')
        expect(server.pushes.map((p) => p.key)).toEqual(['c1'])
        expect(await store.getMeta(RETRY_ATTEMPT_META)).toBe(0)
    })

    it('a lost answer replayed: the server remembers the changeId (idempotent)', async () => {
        const { store, server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: { t: 1 } })
        const realPush = server.push.bind(server)
        let first = true
        server.push = async (d, c, k) => {
            const out = await realPush(d, c, k)
            if (first) {
                first = false
                throw Object.assign(new Error('timeout of 60000ms exceeded'), { code: 'ECONNABORTED' })
            }
            return out
        }
        expect((await runSync(ports)).outcome).toBe('waiting')
        expect((await runSync(ports)).outcome).toBe('synced')
        expect(server.pushes.map((p) => p.key)).toEqual(['c1', 'c1'])
        expect(server.records.size).toBe(1)
        expect(await store.readLog()).toEqual([])
    })

    it('offline waits for the connection (no timer); 401 waits for a sign-in', async () => {
        const { server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: {} })
        server.failNext = [networkDown, () => status(401)]
        expect(await runSync(ports)).toMatchObject({ outcome: 'waiting', waitingFor: 'offline', retryAfterMs: null })
        expect(await runSync(ports)).toMatchObject({ outcome: 'signInNeeded', retryAfterMs: null })
    })

    it('a 400 is a refusal with the request policy text', async () => {
        const { server, ports, def, local } = setup()
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: {} })
        server.failNext = [() => status(400)]
        const r = await runSync(ports)
        expect(r.stoppedAt?.status).toBe('rejected')
        expect(r.stoppedAt?.error?.message).toBeTruthy()
    })

    it('403 on push wipes the dataset and keeps its entries blocked; other datasets go on', async () => {
        const { store, server, ports, def, local } = setup()
        const other: OfflineDataset = { name: 'notes', direction: 'up', key: 'id', keepAfterPush: true }
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: {} })
        await recordLocalChange(local, other, { op: 'create', key: 'n', record: {} })
        const realPush = server.push.bind(server)
        server.push = async (d, c, k) => (d === 'wo' ? Promise.reject(status(403)) : realPush(d, c, k))
        server.pullFail = () => status(403) // the caller may no longer read it either
        const r = await runSync({ ...ports, datasets: [def, other] })
        expect(r.notices).toContainEqual({ kind: 'blocked', dataset: 'wo' })
        expect((await store.readLog()).map((e) => [e.dataset, e.status])).toEqual([['wo', 'blocked']])
        expect(await store.getRecords('wo')).toEqual([])
        expect(await store.getRecord('notes', 'n')).toMatchObject({ localStatus: 'clean' }) // keepAfterPush
    })

    it('an UP dataset forgets a pushed record unless keepAfterPush', async () => {
        const { store, ports, local } = setup()
        const up: OfflineDataset = { name: 'insp', direction: 'up', key: 'id' }
        await recordLocalChange(local, up, { op: 'create', key: 'i', record: { photo: 'x' } })
        const r = await runSync({ ...ports, datasets: [up] })
        expect(r.pushed).toBe(1)
        expect(r.pulled).toEqual({})
        expect(await store.getRecord('insp', 'i')).toBeNull()
    })

    it('a later change of the same record is rebased on the accepted version', async () => {
        const { store, server, ports, def, local } = setup()
        server.put({ id: 'a', title: 'A', n: 0, version: 1 })
        await runSync(ports)
        await recordLocalChange(local, def, { op: 'update', key: 'a', changedFields: { title: 'A2' } })
        // the first change was sent once and timed out: the second cannot coalesce into it
        server.failNext = [() => status(503)]
        await runSync(ports)
        await recordLocalChange(local, def, { op: 'update', key: 'a', changedFields: { n: 5 } })
        const r = await runSync(ports)
        expect(r.outcome).toBe('synced')
        expect(server.records.get('a')).toEqual({ id: 'a', title: 'A2', n: 5, version: 3 })
        expect(await store.getRecord('wo', 'a')).toMatchObject({ version: 3, localStatus: 'clean' })
    })

    it('a delete is pushed and the record removed', async () => {
        const { store, server, ports, def, local } = setup()
        server.put({ id: 'a', version: 1 })
        await runSync(ports)
        await recordLocalChange(local, def, { op: 'delete', key: 'a' })
        expect(await store.getRecords('wo')).toEqual([]) // hidden while pending
        expect(await store.getRecords('wo', { includeDeleted: true })).toHaveLength(1)
        await runSync(ports)
        expect(server.records.size).toBe(0)
        expect(await store.getRecord('wo', 'a')).toBeNull()
    })

    it('queued actions share the order; a refused one stops the log', async () => {
        const { store, ports, def, local } = setup()
        const sent: string[] = []
        const transport = Object.assign(Object.create(Object.getPrototypeOf(ports.transport)), ports.transport, {
            action: async (a: { actionId: string }, key: string) => {
                sent.push(`${a.actionId}:${key}`)
                return a.actionId === 'bad' ? { kind: 'rejected' as const, message: 'No' } : { kind: 'done' as const }
            },
        })
        await recordLocalChange(local, def, { op: 'create', key: 'a', record: {} })
        await store.writeLog(appendAction(await store.readLog(), { route: '/x', actionId: 'ok' }, { newId: () => 'act1', now: () => 1 }))
        await store.writeLog(appendAction(await store.readLog(), { route: '/x', actionId: 'bad' }, { newId: () => 'act2', now: () => 2 }))
        const r = await runSync({ ...ports, transport })
        expect(sent).toEqual(['ok:act1', 'bad:act2'])
        expect(r.pushed).toBe(2)
        expect(r.stoppedAt).toMatchObject({ changeId: 'act2', status: 'rejected', error: { message: 'No' } })
    })

    it('an action with no action transport, or a failing one', async () => {
        const { store, ports } = setup()
        await store.writeLog(appendAction([], { route: '/x', actionId: 'a' }, { newId: () => 'k', now: () => 1 }))
        expect((await runSync(ports)).stoppedAt?.status).toBe('rejected')
        await store.writeLog(appendAction([], { route: '/x', actionId: 'a' }, { newId: () => 'k2', now: () => 1 }))
        const failing = { ...ports.transport, pull: ports.transport.pull.bind(ports.transport), push: ports.transport.push.bind(ports.transport), action: async () => { throw status(404) } }
        const r = await runSync({ ...ports, transport: failing })
        expect(r.stoppedAt?.status).toBe('rejected')
        const busy = { ...failing, action: async () => { throw status(503) } }
        await store.writeLog(appendAction([], { route: '/x', actionId: 'a' }, { newId: () => 'k3', now: () => 1 }))
        expect((await runSync({ ...ports, transport: busy })).outcome).toBe('waiting')
        expect((await store.readLog())[0].status).toBe('pending')
    })
})

describe('syncEngine — conflicts', () => {
    const conflicted = async (policy: string) => {
        const s = setup({ conflicts: policy })
        s.server.put({ id: 'a', title: 'A', notes: 'n', version: 1 })
        await runSync(s.ports)
        await recordLocalChange(s.local, s.def, { op: 'update', key: 'a', changedFields: { title: 'Mine' } })
        return s
    }

    it('ASK stops the log with the conflict kept', async () => {
        const { store, server, ports } = await conflicted('ask')
        server.put({ id: 'a', title: 'Theirs', notes: 'n', version: 2 })
        const r = await runSync(ports)
        expect(r.outcome).toBe('stopped')
        expect(r.stoppedAt).toMatchObject({ status: 'conflict', conflict: { currentVersion: 2, current: { title: 'Theirs' } } })
        expect(await store.getRecord('wo', 'a')).toMatchObject({ localStatus: 'conflict', record: { title: 'Mine' }, serverRecord: { title: 'Theirs' } })
    })

    it('SERVER_WINS drops the local change and says so', async () => {
        const { store, server, ports } = await conflicted('SERVER_WINS')
        server.put({ id: 'a', title: 'Theirs', notes: 'n', version: 2 })
        const r = await runSync(ports)
        expect(r.outcome).toBe('synced')
        expect(r.notices).toContainEqual({ kind: 'discarded', dataset: 'wo', key: 'a' })
        expect(await store.readLog()).toEqual([])
        expect((await store.getRecord('wo', 'a'))?.record.title).toBe('Theirs')
    })

    it('SERVER_WINS on a record the server deleted removes it here', async () => {
        const { store, server, ports } = await conflicted('server_wins')
        server.records.clear()
        await runSync(ports)
        expect(await store.getRecord('wo', 'a')).toBeNull()
    })

    it('CLIENT_WINS re-sends once on the current version, with a new changeId', async () => {
        const { server, ports } = await conflicted('client-wins')
        server.put({ id: 'a', title: 'Theirs', notes: 'x', version: 2 })
        const r = await runSync(ports)
        expect(r.notices).toContainEqual({ kind: 'forced', dataset: 'wo', key: 'a' })
        expect(server.records.get('a')).toMatchObject({ title: 'Mine', notes: 'x', version: 3 })
        const keys = server.pushes.map((p) => p.key)
        expect(new Set(keys).size).toBe(keys.length)
    })

    it('CLIENT_WINS conflicting again falls back to ASK', async () => {
        const { server, ports } = await conflicted('client_wins')
        server.put({ id: 'a', title: 'Theirs', notes: 'x', version: 2 })
        server.reject = (c) => (c.baseVersion === 2 ? { result: 'conflict', current: { id: 'a', version: 9 }, currentVersion: 9 } : null)
        const r = await runSync(ports)
        expect(r.stoppedAt?.status).toBe('conflict')
    })

    it('MERGE_FIELDS merges when the fields do not collide', async () => {
        const { store, server, ports } = await conflicted('merge_fields')
        server.put({ id: 'a', title: 'A', notes: 'theirs', version: 2 })
        const r = await runSync(ports)
        expect(r.notices).toContainEqual({ kind: 'merged', dataset: 'wo', key: 'a' })
        expect(server.records.get('a')).toEqual({ id: 'a', title: 'Mine', notes: 'theirs', version: 3 })
        expect(await store.getRecord('wo', 'a')).toMatchObject({ localStatus: 'clean', version: 3 })
    })

    it('MERGE_FIELDS falls back to ASK when one field collides', async () => {
        const { server, ports } = await conflicted('merge_fields')
        server.put({ id: 'a', title: 'Theirs', notes: 'n', version: 2 })
        expect((await runSync(ports)).stoppedAt?.status).toBe('conflict')
    })

    it('policyOf normalises the wire spellings', () => {
        expect(policyOf(undefined)).toBe('ask')
        expect(policyOf({ ...wo, conflicts: 'MERGE-FIELDS' })).toBe('merge_fields')
        expect(policyOf({ ...wo, conflicts: 'whatever' })).toBe('ask')
        // the wire's lower camel case (protocol.md §2)
        expect(policyOf({ ...wo, conflicts: 'serverWins' })).toBe('server_wins')
        expect(policyOf({ ...wo, conflicts: 'clientWins' })).toBe('client_wins')
        expect(policyOf({ ...wo, conflicts: 'mergeFields' })).toBe('merge_fields')
        expect(retryDelay(0)).toBe(30_000)
        expect(retryDelay(10)).toBe(600_000)
    })
})

describe('syncEngine — pull', () => {
    it('pulls page by page; reset replaces the copy, keeping records with pending changes', async () => {
        const { store, server, ports, def, local } = setup()
        for (const id of ['a', 'b', 'c']) server.put({ id, version: 1 })
        await runSync(ports)
        expect((await store.getRecords('wo')).map((r) => r.key).sort()).toEqual(['a', 'b', 'c'])
        expect(server.pulls).toBe(2)
        // the server forgets b and c; a local change of c survives the reset
        server.records.delete('b')
        server.records.delete('c')
        server.put({ id: 'a', version: 2 })
        await recordLocalChange(local, def, { op: 'update', key: 'c', changedFields: { x: 1 } })
        const sync2 = await runSync({ ...ports, transport: { pull: server.pull.bind(server), push: async () => ({ result: 'rejected' as const, message: 'x' }) } })
        expect(sync2.outcome).toBe('stopped')
        expect((await store.getRecords('wo')).map((r) => r.key).sort()).toEqual(['a', 'c'])
        expect((await store.getRecord('wo', 'a'))?.version).toBe(2)
    })

    it('a pending record whose server version moved is flagged serverChanged', async () => {
        const { store, server, ports, def, local } = setup()
        server.put({ id: 'a', t: 1, version: 1 })
        await runSync(ports)
        await recordLocalChange(local, def, { op: 'update', key: 'a', changedFields: { t: 2 } })
        server.put({ id: 'a', t: 9, version: 2 })
        await runSync({ ...ports, transport: { pull: server.pull.bind(server), push: async () => { throw status(400) } } })
        expect(await store.getRecord('wo', 'a')).toMatchObject({ record: { t: 2 }, serverChanged: true, serverRecord: { t: 9 } })
    })

    it('deletedKeys remove records, but flag pending ones; a page without versionField compares values', async () => {
        const { store, ports, def, local } = setup()
        const pages: PullPage[] = [
            { upserts: [{ id: 'a', t: 1 }, { id: 'b', t: 1 }, { t: 'no key' }], deletedKeys: [], nextCursor: 'k1', more: false },
            { upserts: [{ id: 'b', t: 5 }], deletedKeys: ['a', 'b'], nextCursor: 'k2', more: false },
        ]
        const transport: SyncTransport = { pull: async () => pages.shift() as PullPage, push: async () => ({ result: 'rejected' }) }
        await runSync({ ...ports, transport })
        await recordLocalChange(local, def, { op: 'update', key: 'b', changedFields: { t: 2 } })
        await runSync({ ...ports, transport })
        expect(await store.getRecord('wo', 'a')).toBeNull()
        expect(await store.getRecord('wo', 'b')).toMatchObject({ serverChanged: true, serverRecord: null })
        expect(await store.getCursor('wo')).toBe('k2')
    })

    it('a page that does not move the cursor ends the pull (no endless loop)', async () => {
        const { ports } = setup()
        let calls = 0
        const transport: SyncTransport = {
            pull: async () => { calls++; return { upserts: [], deletedKeys: [], nextCursor: null, more: true } },
            push: async () => ({ result: 'rejected' }),
        }
        await runSync({ ...ports, transport })
        expect(calls).toBe(1)
    })

    it('403 on pull wipes the dataset; another failure is a notice; offline stops', async () => {
        const { store, server, ports } = setup()
        server.put({ id: 'a', version: 1 })
        await runSync(ports)
        server.pullFail = () => status(403)
        let r = await runSync(ports)
        expect(r.notices).toContainEqual({ kind: 'blocked', dataset: 'wo' })
        expect(await store.getRecords('wo')).toEqual([])
        server.pullFail = () => status(404)
        r = await runSync(ports)
        expect(r.notices[0]).toMatchObject({ kind: 'pullFailed', dataset: 'wo' })
        server.pullFail = networkDown
        r = await runSync(ports)
        expect(r.outcome).toBe('waiting')
    })

    it('preload: wifiOnly waits for an unmetered network, onDemand until requested', async () => {
        const { store, server, ports } = setup()
        server.put({ id: 'a', version: 1 })
        const wifi: OfflineDataset = { ...wo, name: 'wifi', preload: 'wifiOnly' }
        const lazy: OfflineDataset = { ...wo, name: 'lazy', preload: 'ON_DEMAND' }
        let r = await runSync({ ...ports, datasets: [wifi, lazy] })
        expect(r.skipped).toEqual({ wifi: 'wifiOnly', lazy: 'onDemand' })
        expect(server.pulls).toBe(0)
        r = await runSync({ ...ports, datasets: [wifi, lazy], unmetered: async () => true })
        expect(r.skipped).toEqual({ lazy: 'onDemand' })
        expect(r.pulled).toEqual({ wifi: 1 })
        const engine = createSyncEngine({ ...ports, datasets: [wifi, lazy], unmetered: () => false })
        r = await engine.requestDataset('lazy')
        expect(r.pulled).toEqual({ lazy: 1 })
        expect(r.skipped).toEqual({ wifi: 'wifiOnly' })
        expect(await preloadSkip(store, lazy, false)).toBeNull()
        await requestDataset(store, 'other')
        expect(await preloadSkip(store, { ...wo, preload: 'always' }, false)).toBeNull()
    })
})

describe('createSyncEngine', () => {
    it('runs one sync at a time', async () => {
        const { ports } = setup()
        const engine = createSyncEngine(ports)
        const a = engine.sync()
        const b = engine.sync()
        expect(a).toBe(b)
        expect(engine.running()).toBe(true)
        await a
        expect(engine.running()).toBe(false)
        const c = engine.sync()
        const d = engine.requestDataset('wo')
        await Promise.all([c, d])
    })

    it('an unexpected error escapes (a bug is not a sync outcome)', async () => {
        const { ports } = setup()
        const broken = { ...ports, store: Object.assign(new InMemoryOfflineStore(), { readLog: async () => { throw new TypeError('boom') } }) }
        await expect(runSync(broken)).rejects.toThrow('boom')
    })
})
