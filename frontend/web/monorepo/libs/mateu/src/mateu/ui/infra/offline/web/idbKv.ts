/**
 * A tiny key-value store over IndexedDB (one object store, structured-clone values): where the web's
 * offline client keeps what localStorage cannot hold — the database's non-extractable CryptoKeys
 * (a CryptoKey survives a structured clone, never a string) and, when the browser has no OPFS worker,
 * the encrypted copy itself (offline-sync.md §10.1).
 */
export interface IdbKv {
    get<T>(key: string): Promise<T | undefined>
    set(key: string, value: unknown): Promise<void>
    delete(key: string): Promise<void>
}

const STORE = 'kv'

const done = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
})

/** The store `dbName` (created on first use), or null when the browser has no IndexedDB. */
export const idbKv = (dbName = 'mateu-offline', factory: IDBFactory | undefined = globalThis.indexedDB): IdbKv | null => {
    if (!factory) return null
    let opening: Promise<IDBDatabase> | null = null
    const db = (): Promise<IDBDatabase> => {
        if (!opening) {
            const request = factory.open(dbName, 1)
            request.onupgradeneeded = () => {
                if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
            }
            opening = done(request)
            opening.catch(() => { opening = null })
        }
        return opening
    }
    const run = async <T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
        const tx = (await db()).transaction(STORE, mode)
        const result = done(work(tx.objectStore(STORE)))
        await new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve()
            tx.onerror = () => reject(tx.error)
            tx.onabort = () => reject(tx.error)
        })
        return result
    }
    return {
        get: <T>(key: string) => run('readonly', (s) => s.get(key) as IDBRequest<T | undefined>),
        set: async (key, value) => { await run('readwrite', (s) => s.put(value, key)) },
        delete: async (key) => { await run('readwrite', (s) => s.delete(key)) },
    }
}
