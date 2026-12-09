/**
 * The page's side of the web's offline database: the `SqlDb` port (the one the phone's expo-sqlite
 * fills) over messages to the SQL worker (sqlServer.ts), so the SAME store, schema and queries as on
 * the phone run on SQLite-in-WebAssembly (offline-sync.md §10.1).
 */
import type { SqlDb, SqlValue } from '../sqlDb.ts'
import type { SqlRequest, SqlResponse } from './sqlServer.ts'

/** What the client needs of a Worker (a MessagePort in tests). */
export interface WorkerLike {
    postMessage(message: unknown): void
    addEventListener(type: 'message', listener: (event: { data: unknown }) => void): void
    terminate?(): void
}

type Request = SqlRequest extends infer R ? R extends { id: number } ? Omit<R, 'id'> : never : never

export class WorkerSql {
    private readonly worker: WorkerLike
    private next = 1
    private readonly waiting = new Map<number, { resolve: (v: unknown) => void, reject: (e: unknown) => void }>()

    constructor(worker: WorkerLike) {
        this.worker = worker
        worker.addEventListener('message', (event) => {
            const answer = event.data as SqlResponse | null
            const waiter = answer && typeof answer.id === 'number' ? this.waiting.get(answer.id) : undefined
            if (!answer || !waiter) return
            this.waiting.delete(answer.id)
            if (answer.ok) waiter.resolve(answer.result)
            else waiter.reject(Object.assign(new Error(answer.error), answer.unavailable ? { unavailable: true } : {}))
        })
    }

    private call<T>(request: Request): Promise<T> {
        const id = this.next++
        return new Promise<T>((resolve, reject) => {
            this.waiting.set(id, { resolve: resolve as (v: unknown) => void, reject })
            this.worker.postMessage({ ...request, id })
        })
    }

    /** Whether the worker can hold a database here (OPFS + the SQLite module): one round trip. */
    async available(timeoutMs = 10_000): Promise<boolean> {
        const probe = this.call<boolean>({ op: 'ping' }).then(() => true, () => false)
        const late = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), timeoutMs))
        return Promise.race([probe, late])
    }

    /** The database `name` as the store's port. */
    db(name: string): SqlDb {
        return {
            execAsync: async (sql: string) => { await this.call({ op: 'exec', db: name, sql }) },
            runAsync: (sql: string, ...params: SqlValue[]) => this.call({ op: 'run', db: name, sql, params }),
            getAllAsync: <T>(sql: string, ...params: SqlValue[]) => this.call<T[]>({ op: 'all', db: name, sql, params }),
            getFirstAsync: <T>(sql: string, ...params: SqlValue[]) => this.call<T | null>({ op: 'first', db: name, sql, params }),
            closeAsync: async () => { await this.call({ op: 'close', db: name }) },
        }
    }

    /** Deletes the database file `name`. */
    async remove(name: string): Promise<void> {
        await this.call({ op: 'delete', db: name })
    }
}
