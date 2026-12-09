/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { createSqlServer, webLocks, type Locks } from './sqlServer.ts'
import { nodeSqlEngine } from '../../../../../test/nodeSqlEngine.ts'

/** Locks of one process: a FIFO per name. */
const fifoLocks = (): Locks & { held: () => boolean } => {
    let holder: Promise<void> = Promise.resolve()
    let held = false
    return {
        held: () => held,
        acquire: () => {
            let release!: () => void
            const mine = new Promise<void>((r) => { release = r })
            const before = holder
            holder = before.then(() => mine)
            return before.then(() => {
                held = true
                return () => { held = false; release() }
            })
        },
    }
}

/** A clock the test moves: scheduled work runs only when asked. */
const manualTimers = () => {
    const due: (() => void)[] = []
    return {
        schedule: (work: () => void) => { due.push(work); return work },
        cancel: (h: unknown) => { const i = due.indexOf(h as () => void); if (i >= 0) due.splice(i, 1) },
        runAll: () => { while (due.length) due.shift()!() },
        pending: () => due.length,
    }
}

describe('the SQL worker server', () => {
    it('answers statements in order, holding the storage while it works and letting it go when idle', async () => {
        const engine = nodeSqlEngine()
        const locks = fifoLocks()
        const timers = manualTimers()
        const server = createSqlServer({ engine, locks, schedule: timers.schedule, cancel: timers.cancel })
        expect((await server.handle({ id: 1, op: 'exec', db: 'a', sql: 'CREATE TABLE t (k TEXT, v INTEGER)' })).ok).toBe(true)
        await server.handle({ id: 2, op: 'run', db: 'a', sql: 'INSERT INTO t VALUES (?, ?)', params: ['x', 1] })
        await server.handle({ id: 3, op: 'run', db: 'a', sql: 'INSERT INTO t VALUES (?, ?)', params: ['y', 2] })
        expect(await server.handle({ id: 4, op: 'all', db: 'a', sql: 'SELECT k FROM t ORDER BY v' })).toEqual({ id: 4, ok: true, result: [{ k: 'x' }, { k: 'y' }] })
        expect(await server.handle({ id: 5, op: 'first', db: 'a', sql: 'SELECT v FROM t WHERE k = ?', params: ['y'] })).toEqual({ id: 5, ok: true, result: { v: 2 } })
        expect(await server.handle({ id: 6, op: 'first', db: 'a', sql: 'SELECT v FROM t WHERE k = ?', params: ['z'] })).toEqual({ id: 6, ok: true, result: null })
        expect(server.held).toBe(true)
        expect(timers.pending()).toBe(1)
        timers.runAll()
        expect(server.held).toBe(false)
        expect(locks.held()).toBe(false)
        expect(engine.events).toEqual(['activate', 'open a', 'close a', 'deactivate'])
        // the data stays (a file): the next statement opens it again
        expect((await server.handle({ id: 7, op: 'all', db: 'a', sql: 'SELECT count(*) AS n FROM t' })).ok).toBe(true)
        expect(engine.events.slice(-2)).toEqual(['activate', 'open a'])
    })

    it('a transaction keeps the storage across separate calls until its COMMIT', async () => {
        const engine = nodeSqlEngine()
        const timers = manualTimers()
        const server = createSqlServer({ engine, locks: fifoLocks(), schedule: timers.schedule, cancel: timers.cancel })
        await server.handle({ id: 1, op: 'exec', db: 'a', sql: 'CREATE TABLE t (k TEXT)' })
        await server.handle({ id: 2, op: 'exec', db: 'a', sql: 'BEGIN IMMEDIATE' })
        timers.runAll()
        expect(server.held).toBe(true) // idle, but in a transaction
        await server.handle({ id: 3, op: 'run', db: 'a', sql: 'INSERT INTO t VALUES (?)', params: ['x'] })
        await server.handle({ id: 4, op: 'exec', db: 'a', sql: 'COMMIT' })
        timers.runAll()
        expect(server.held).toBe(false)
    })

    it('a statement arriving before the idle release keeps the storage (no release in between)', async () => {
        const engine = nodeSqlEngine()
        const timers = manualTimers()
        const server = createSqlServer({ engine, locks: fifoLocks(), schedule: timers.schedule, cancel: timers.cancel })
        await server.handle({ id: 1, op: 'ping' })
        expect(timers.pending()).toBe(1)
        await server.handle({ id: 2, op: 'ping' })
        expect(timers.pending()).toBe(1)
        expect(engine.events.filter((e) => e === 'activate')).toHaveLength(1)
    })

    it('errors are answered, not thrown; a browser with no storage says so (unavailable) and holds nothing', async () => {
        const engine = nodeSqlEngine()
        const locks = fifoLocks()
        const server = createSqlServer({ engine, locks, idleMs: 0 })
        const bad = await server.handle({ id: 1, op: 'exec', db: 'a', sql: 'NOT SQL' })
        expect(bad.ok).toBe(false)
        engine.failActivation = true
        await new Promise((r) => setTimeout(r, 5))
        const none = await server.handle({ id: 2, op: 'ping' })
        expect(none).toEqual({ id: 2, ok: false, error: 'no OPFS here', unavailable: true })
        expect(locks.held()).toBe(false)
    })

    it('close and delete let a database go', async () => {
        const engine = nodeSqlEngine()
        const server = createSqlServer({ engine, locks: fifoLocks(), idleMs: 60_000 })
        await server.handle({ id: 1, op: 'exec', db: 'a', sql: 'CREATE TABLE t (k TEXT)' })
        await server.handle({ id: 2, op: 'close', db: 'a' })
        await server.handle({ id: 3, op: 'delete', db: 'a' })
        expect(engine.events).toContain('remove a')
        const fresh = await server.handle({ id: 4, op: 'all', db: 'a', sql: 'SELECT * FROM t' })
        expect(fresh.ok).toBe(false) // a new, empty database
    })

    it('two tabs (two servers) never hold the storage at the same time', async () => {
        const locks = fifoLocks()
        const a = createSqlServer({ engine: nodeSqlEngine(), locks, idleMs: 10 })
        const b = createSqlServer({ engine: nodeSqlEngine(), locks, idleMs: 10 })
        await a.handle({ id: 1, op: 'ping' })
        const second = b.handle({ id: 1, op: 'ping' })
        expect(b.held).toBe(false)
        await second
        expect(a.held).toBe(false)
        expect(b.held).toBe(true)
    })

    it('Web Locks: held until released', async () => {
        const order: string[] = []
        const manager = {
            request: (_name: string, work: () => Promise<void>) => { order.push('requested'); return work().then(() => { order.push('released') }) },
        } as unknown as LockManager
        const release = await webLocks(manager).acquire('x')
        expect(order).toEqual(['requested'])
        release()
        await new Promise((r) => setTimeout(r, 0))
        expect(order).toEqual(['requested', 'released'])
    })
})
