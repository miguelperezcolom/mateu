/**
 * The SQL side of the web's offline database (offline-sync.md §10.1): runs in a dedicated worker
 * (sqliteWorker.ts plugs SQLite-in-WebAssembly into it) and answers the `SqlDb` calls of the page
 * (workerSql.ts) one at a time.
 *
 * The storage is SQLite's `opfs-sahpool` VFS on the Origin Private File System: it needs no
 * cross-origin isolation (no COOP/COEP headers), but its files can be open in ONE tab at a time.
 * So the storage is held only while there is work: a Web Lock (`mateu-offline-db`) is taken before
 * the first statement, kept while statements keep coming or a transaction is open (BEGIN … COMMIT
 * arrive as separate calls), and given back — connections closed, VFS paused — once the tab has
 * been idle for `idleMs`. Another tab of the same origin then takes it; every tab sees the same data.
 *
 * Pure over ports (`SqlEngine`, `Locks`), so it is tested with node's own SQLite.
 */
import type { SqlValue } from '../sqlDb.ts'

export interface SqlConnection {
    exec(sql: string): void
    run(sql: string, params: SqlValue[]): void
    all(sql: string, params: SqlValue[]): Record<string, SqlValue>[]
    /** a transaction is open (BEGIN without its COMMIT / ROLLBACK yet) */
    inTransaction(): boolean
    close(): void
}

export interface SqlEngine {
    /** takes the storage (the first time: installs it); throws when this browser has none */
    activate(): Promise<void>
    /** lets the storage go, so another tab can take it (connections are closed first) */
    deactivate(): void
    open(name: string): SqlConnection
    /** deletes the database file `name` (closed first) */
    remove(name: string): void
}

export interface Locks {
    /** resolves once the lock is held, with the function that gives it back */
    acquire(name: string): Promise<() => void>
}

export type SqlRequest =
    | { id: number, op: 'ping' }
    | { id: number, op: 'exec', db: string, sql: string }
    | { id: number, op: 'run' | 'all' | 'first', db: string, sql: string, params?: SqlValue[] }
    | { id: number, op: 'close' | 'delete', db: string }

export type SqlResponse =
    | { id: number, ok: true, result?: unknown }
    | { id: number, ok: false, error: string, unavailable?: boolean }

export interface SqlServerOptions {
    engine: SqlEngine
    locks: Locks
    lockName?: string
    idleMs?: number
    schedule?: (work: () => void, ms: number) => unknown
    cancel?: (handle: unknown) => void
}

/** The lock every tab of the origin takes before touching the storage. */
export const DB_LOCK = 'mateu-offline-db'

export interface SqlServer {
    handle(request: SqlRequest): Promise<SqlResponse>
    /** whether the storage is held now (tests) */
    readonly held: boolean
}

export const createSqlServer = (options: SqlServerOptions): SqlServer => {
    const { engine, locks } = options
    const lockName = options.lockName ?? DB_LOCK
    const idleMs = options.idleMs ?? 150
    const schedule = options.schedule ?? ((work, ms) => setTimeout(work, ms))
    const cancel = options.cancel ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
    const connections = new Map<string, SqlConnection>()
    let release: (() => void) | null = null
    let idle: unknown = null
    let queue: Promise<unknown> = Promise.resolve()
    let pending = 0

    const connection = (name: string): SqlConnection => {
        let c = connections.get(name)
        if (!c) {
            c = engine.open(name)
            connections.set(name, c)
        }
        return c
    }

    const closeAll = () => {
        for (const c of connections.values()) {
            try { c.close() } catch { /* already gone */ }
        }
        connections.clear()
    }

    const letGo = () => {
        idle = null
        if (!release || pending > 0 || [...connections.values()].some((c) => c.inTransaction())) return
        closeAll()
        try { engine.deactivate() } catch { /* nothing held */ }
        const r = release
        release = null
        r()
    }

    const hold = async () => {
        if (idle !== null) {
            cancel(idle)
            idle = null
        }
        if (release) return
        const r = await locks.acquire(lockName)
        try {
            await engine.activate()
        } catch (e) {
            r()
            throw Object.assign(e instanceof Error ? e : new Error(String(e)), { unavailable: true })
        }
        release = r
    }

    const perform = (request: SqlRequest): unknown => {
        switch (request.op) {
            case 'ping': return true
            case 'exec': connection(request.db).exec(request.sql); return null
            case 'run': connection(request.db).run(request.sql, request.params ?? []); return null
            case 'all': return connection(request.db).all(request.sql, request.params ?? [])
            case 'first': return connection(request.db).all(request.sql, request.params ?? [])[0] ?? null
            case 'close': {
                connections.get(request.db)?.close()
                connections.delete(request.db)
                return null
            }
            case 'delete': {
                connections.get(request.db)?.close()
                connections.delete(request.db)
                engine.remove(request.db)
                return null
            }
        }
    }

    const run = async (request: SqlRequest): Promise<SqlResponse> => {
        try {
            await hold()
            return { id: request.id, ok: true, result: perform(request) }
        } catch (e) {
            const error = e as { message?: string, unavailable?: boolean }
            return { id: request.id, ok: false, error: String(error?.message ?? e), ...(error?.unavailable ? { unavailable: true } : {}) }
        }
    }

    return {
        get held() { return release !== null },
        handle(request) {
            pending++
            const answer = queue.then(() => run(request))
            queue = answer.then(() => {
                pending--
                if (pending === 0 && release && idle === null) idle = schedule(letGo, idleMs)
            })
            return answer
        },
    }
}

/** Web Locks (`navigator.locks`): the lock is held until the returned function is called. */
export const webLocks = (manager: LockManager): Locks => ({
    acquire: (name) => new Promise((acquired) => {
        void manager.request(name, () => new Promise<void>((released) => acquired(() => released())))
    }),
})
