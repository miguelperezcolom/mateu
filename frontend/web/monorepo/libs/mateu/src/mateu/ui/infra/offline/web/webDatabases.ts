/**
 * The web's offline databases (offline-sync.md §10.1): the phone's `OfflineDatabases` rules — one
 * database per UI and OWNER (iss + sub + tenant, `anonymous` without sign-in), opened only for its
 * owner, locked after a sign-out, deleted with the UI — over the browser's storage:
 *
 *  - FIRST CHOICE: SQLite in WebAssembly in a dedicated worker, on OPFS (workerSql.ts / sqlServer.ts):
 *    the phone's own store, schema and queries (SqliteOfflineStore), every value sealed by the
 *    database's WebCrypto keys (webCrypto.ts);
 *  - FALLBACK (no Worker / OPFS / WebAssembly — an old browser, a private window that refuses OPFS, a
 *    page whose CSP forbids `wasm-unsafe-eval`): the engine's in-memory store, written whole to
 *    IndexedDB after every change, sealed with the same keys (persistedMemoryStore.ts). Fine for the
 *    few thousand records offline datasets are for; and, because each tab would hold its own copy,
 *    only ONE tab of the browser runs offline for a UI at a time (a Web Lock; the others work online).
 *
 * Database names carry the origin implicitly (OPFS, IndexedDB and localStorage are per origin).
 */
import { OfflineDatabases, type OpenOfflineStore } from '../databases.ts'
import type { KeyValueStore } from '../digest.ts'
import { persistedMemoryStore } from '../persistedMemoryStore.ts'
import { SqliteOfflineStore } from '../sqliteOfflineStore.ts'
import type { IdbKv } from './idbKv.ts'
import { forgetKeys, keysFor, secureRandom, webCodec } from './webCrypto.ts'
import type { WorkerSql } from './workerSql.ts'

export interface WebDatabasePorts {
    /** IndexedDB: the keys, and the fallback copy */
    idb: IdbKv
    /** plain metadata (which databases a UI has, activation, counts) — never a record value */
    meta: KeyValueStore
    /** the SQL worker, or null when this browser cannot run one */
    sql: () => Promise<WorkerSql | null>
    /** the fallback's single-tab lock: resolves true once held (never resolves while another tab holds it… so it is asked with ifAvailable) */
    claimFallback?: (name: string) => Promise<boolean>
    subtle?: SubtleCrypto
    random?: (bytes: Uint8Array) => Uint8Array
}

const snapshotKey = (name: string): string => `copy:${name}`

/** The fallback store of `name`: the in-memory store over one sealed IndexedDB entry. */
export const snapshotStore = async (name: string, ports: Pick<WebDatabasePorts, 'idb' | 'subtle' | 'random'>): Promise<OpenOfflineStore> => {
    const codec = webCodec(await keysFor(name, ports.idb, ports.subtle), ports.subtle, ports.random)
    const sealed = await ports.idb.get<string>(snapshotKey(name))
    let text: string | null = null
    try {
        text = sealed ? await codec.open(sealed) : null
    } catch {
        text = null // unreadable (keys gone): treated as no copy, never written over until something changes
    }
    let writing: Promise<unknown> = Promise.resolve()
    return persistedMemoryStore(() => text, (value) => {
        // writes in order, each one sealed; the last one wins
        writing = writing.then(async () => ports.idb.set(snapshotKey(name), await codec.seal(value))).catch(() => undefined)
    })
}

export const createWebDatabases = (ports: WebDatabasePorts): OfflineDatabases => new OfflineDatabases({
    // the random hex key OfflineDatabases makes names nothing here: the real keys are the
    // non-extractable CryptoKeys of webCrypto.ts, kept in IndexedDB
    keys: {
        get: async (k) => (await ports.idb.get<string>(`hex:${k}`)) ?? null,
        set: (k, v) => ports.idb.set(`hex:${k}`, v),
        remove: (k) => ports.idb.delete(`hex:${k}`),
    },
    meta: ports.meta,
    openStore: async (name) => {
        const sql = await ports.sql()
        if (sql) {
            const codec = webCodec(await keysFor(name, ports.idb, ports.subtle), ports.subtle, ports.random)
            try {
                const store = await SqliteOfflineStore.open(sql.db(name), codec)
                return store
            } catch (e) {
                if (!(e as { unavailable?: boolean })?.unavailable) throw e
                // the worker started but this browser gives it no storage: the fallback
            }
        }
        if (ports.claimFallback && !(await ports.claimFallback(name))) return null
        return snapshotStore(name, ports)
    },
    deleteStore: async (name) => {
        const sql = await ports.sql().catch(() => null)
        await sql?.remove(name).catch(() => undefined)
        await ports.idb.delete(snapshotKey(name)).catch(() => undefined)
        await forgetKeys(name, ports.idb).catch(() => undefined)
    },
    random: ports.random ?? secureRandom,
})

/** localStorage as the plain-metadata port (never throws: blocked storage = nothing remembered). */
export const localMeta = (storage: () => Storage | null = () => {
    try { return globalThis.localStorage ?? null } catch { return null }
}): KeyValueStore => ({
    get: async (k) => {
        try { return storage()?.getItem(k) ?? null } catch { return null }
    },
    set: async (k, v) => {
        try { storage()?.setItem(k, v) } catch { /* full or blocked */ }
    },
    remove: async (k) => {
        try { storage()?.removeItem(k) } catch { /* blocked */ }
    },
})
