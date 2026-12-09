/**
 * The storage port the platforms implement (React Native: SQLCipher via expo-sqlite; web:
 * IndexedDB; desktop: its own) — protocol.md §4. Everything is async so a real database fits.
 *
 * `getRecords` may PRE-filter with `equals` on the pack's index fields (a SQLite store uses its
 * index table); the engine always runs `offlineSearch` over what comes back, so a store that
 * ignores the hint is still correct, only slower.
 *
 * `InMemoryOfflineStore` is the reference implementation: the engine's tests use it, and so can a
 * platform with nothing to persist (a page that keeps data only while it is open). Its
 * `transaction` rolls back on a throw, the property the engine relies on for a pulled page.
 */
import type { Row } from './offlineSearch.ts'
import type { LogEntry, StoredRecord } from './types.ts'

export interface StoreQuery {
    /** field → value every returned record must have (a hint the store may apply) */
    equals?: Row
    /** include records deleted here and not yet accepted (default false) */
    includeDeleted?: boolean
}

export interface OfflineStore {
    getRecord(dataset: string, key: string): Promise<StoredRecord | null>
    getRecords(dataset: string, query?: StoreQuery): Promise<StoredRecord[]>
    putRecord(record: StoredRecord): Promise<void>
    deleteRecord(dataset: string, key: string): Promise<void>
    /** removes every record of a dataset (403 wipe, sign-out) */
    clearDataset(dataset: string): Promise<void>
    getCursor(dataset: string): Promise<string | null>
    setCursor(dataset: string, cursor: string | null): Promise<void>
    readLog(): Promise<LogEntry[]>
    writeLog(entries: LogEntry[]): Promise<void>
    getMeta(key: string): Promise<unknown>
    setMeta(key: string, value: unknown): Promise<void>
    /** runs `work` atomically: a throw leaves the store as it was */
    transaction<T>(work: () => Promise<T>): Promise<T>
}

const clone = <T>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)) as T)

interface Snapshot {
    records: [string, StoredRecord][]
    cursors: [string, string | null][]
    log: LogEntry[]
    meta: [string, unknown][]
}

export class InMemoryOfflineStore implements OfflineStore {
    private records = new Map<string, StoredRecord>()
    private cursors = new Map<string, string | null>()
    private log: LogEntry[] = []
    private meta = new Map<string, unknown>()
    private depth = 0

    private static id(dataset: string, key: string): string {
        return `${dataset}\u0000${key}`
    }

    async getRecord(dataset: string, key: string): Promise<StoredRecord | null> {
        return clone(this.records.get(InMemoryOfflineStore.id(dataset, key)) ?? null)
    }

    async getRecords(dataset: string, query: StoreQuery = {}): Promise<StoredRecord[]> {
        const out: StoredRecord[] = []
        for (const r of this.records.values()) {
            if (r.dataset !== dataset) continue
            if (r.deleted && !query.includeDeleted) continue
            if (query.equals && Object.entries(query.equals).some(([f, v]) => r.record[f] !== v)) continue
            out.push(clone(r))
        }
        return out
    }

    async putRecord(record: StoredRecord): Promise<void> {
        this.records.set(InMemoryOfflineStore.id(record.dataset, record.key), clone(record))
    }

    async deleteRecord(dataset: string, key: string): Promise<void> {
        this.records.delete(InMemoryOfflineStore.id(dataset, key))
    }

    async clearDataset(dataset: string): Promise<void> {
        for (const [id, r] of [...this.records]) if (r.dataset === dataset) this.records.delete(id)
    }

    async getCursor(dataset: string): Promise<string | null> {
        return this.cursors.get(dataset) ?? null
    }

    async setCursor(dataset: string, cursor: string | null): Promise<void> {
        this.cursors.set(dataset, cursor)
    }

    async readLog(): Promise<LogEntry[]> {
        return clone(this.log)
    }

    async writeLog(entries: LogEntry[]): Promise<void> {
        this.log = clone(entries)
    }

    async getMeta(key: string): Promise<unknown> {
        return clone(this.meta.get(key))
    }

    async setMeta(key: string, value: unknown): Promise<void> {
        this.meta.set(key, clone(value))
    }

    async transaction<T>(work: () => Promise<T>): Promise<T> {
        if (this.depth > 0) return work() // nested: the outer one decides
        const before: Snapshot = clone({
            records: [...this.records],
            cursors: [...this.cursors],
            log: this.log,
            meta: [...this.meta],
        })
        this.depth++
        try {
            return await work()
        } catch (e) {
            this.records = new Map(before.records)
            this.cursors = new Map(before.cursors)
            this.log = before.log
            this.meta = new Map(before.meta)
            throw e
        } finally {
            this.depth--
        }
    }
}
