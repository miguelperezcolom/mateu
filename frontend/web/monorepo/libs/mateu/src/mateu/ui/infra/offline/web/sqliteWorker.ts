/**
 * The dedicated worker that holds the web's offline databases: official SQLite compiled to
 * WebAssembly (`@sqlite.org/sqlite-wasm`, Apache-2.0 / public domain) on the Origin Private File
 * System through its `opfs-sahpool` VFS — no COOP/COEP headers needed. The request handling, the
 * cross-tab Web Lock and the idle release are sqlServer.ts; this file only plugs SQLite in.
 *
 * Runs only in a browser worker: covered end to end by e2e/web-offline-probe.mjs, not by unit tests.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm'
import { createSqlServer, webLocks, type SqlConnection, type SqlEngine, type SqlRequest } from './sqlServer.ts'
import type { SqlValue } from '../sqlDb.ts'

type Sqlite3 = Awaited<ReturnType<typeof sqlite3InitModule>>
type Pool = Awaited<ReturnType<Sqlite3['installOpfsSAHPoolVfs']>>

let sqlite3: Sqlite3 | null = null
let pool: Pool | null = null

const connectionOf = (db: InstanceType<Pool['OpfsSAHPoolDb']>): SqlConnection => ({
    exec: (sql) => { db.exec(sql) },
    run: (sql, params) => { db.exec({ sql, bind: params as SqlValue[] }) },
    all: (sql, params) => db.exec({ sql, bind: params as SqlValue[], rowMode: 'object', returnValue: 'resultRows' }) as Record<string, SqlValue>[],
    inTransaction: () => !!sqlite3 && sqlite3.capi.sqlite3_get_autocommit(db.pointer!) === 0,
    close: () => { db.close() },
})

const engine: SqlEngine = {
    async activate() {
        if (!sqlite3) {
            sqlite3 = await sqlite3InitModule()
            // the files this worker fetched (the wasm): the page hands them to the service worker,
            // so the next visit opens offline with them (webOffline.ts)
            self.postMessage({ type: 'mateu-resources', urls: performance.getEntriesByType('resource').map((e) => e.name) })
        }
        if (!pool) {
            // one pool for every offline database of the origin: two files each (db + journal), and room
            pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'mateu-offline', directory: '.mateu-offline', initialCapacity: 12 })
        } else if (pool.isPaused()) {
            await pool.unpauseVfs()
        }
        // always room for one more database (its file and its journal) than there are now
        await pool.reserveMinimumCapacity(pool.getFileCount() + 4)
    },
    deactivate() {
        if (pool && !pool.isPaused()) pool.pauseVfs()
    },
    open(name) {
        if (!pool) throw new Error('the offline storage is not open')
        return connectionOf(new pool.OpfsSAHPoolDb(`/${name}`))
    },
    remove(name) {
        pool?.unlink(`/${name}`)
        pool?.unlink(`/${name}-journal`)
    },
}

const server = createSqlServer({ engine, locks: webLocks(navigator.locks) })

self.addEventListener('message', (event: MessageEvent) => {
    // a dedicated worker only hears its own page; anything from another origin is not ours
    if (event.origin && event.origin !== self.location.origin) return
    void server.handle(event.data as SqlRequest).then((answer) => (self as unknown as Worker).postMessage(answer))
})
