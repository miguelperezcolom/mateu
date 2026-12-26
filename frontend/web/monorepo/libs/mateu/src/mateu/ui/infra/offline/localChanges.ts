/**
 * What the user does offline, written down: the record changes in the store (so listings and forms
 * show it at once, marked "not synced") and the change appended to the log — in ONE transaction,
 * so the two never disagree. `baseVersion` is the server version the record was edited from.
 * Portable: relative imports only.
 */
import { appendChange, hasPendingFor, type LogIds } from './changeLog.ts'
import { changedFieldsBetween } from './merge.ts'
import type { OfflineStore } from './offlineStore.ts'
import type { Row } from './offlineSearch.ts'
import { versionFieldKey } from './syncEngine.ts'
import type { ChangeOp, LogEntry, OfflineDataset } from './types.ts'
import { uuidv7 } from './uuidv7.ts'

export interface LocalChange {
    op: ChangeOp
    /** create: optional (a v7 uuid is made); update/delete: the record's key */
    key?: string
    /** the whole record after the change (create/update) */
    record?: Row | null
    /** update: the changed fields (computed against the record's base when absent) */
    changedFields?: Row | null
}

export interface LocalChangePorts {
    store: OfflineStore
    newId?: () => string
    clock?: { now(): number }
}

export class UnknownRecordError extends Error {}

const idsOf = (ports: LocalChangePorts): LogIds => ({
    newId: ports.newId ?? uuidv7,
    now: () => (ports.clock ? ports.clock.now() : Date.now()),
})

/** Records a create / update / delete made on the device; answers the record's key and the log entry. */
export const recordLocalChange = async (ports: LocalChangePorts, dataset: OfflineDataset, change: LocalChange): Promise<{ key: string; entry: LogEntry | undefined }> => {
    const { store } = ports
    const ids = idsOf(ports)
    return store.transaction(async () => {
        const log = await store.readLog()
        if (change.op === 'create') {
            const given = change.key ?? change.record?.[dataset.key]
            const key = given === null || given === undefined || given === '' ? ids.newId() : String(given)
            const record = { ...(change.record ?? {}), [dataset.key]: key }
            await store.putRecord({ dataset: dataset.name, key, record, base: null, localStatus: 'pending' })
            const next = appendChange(log, { dataset: dataset.name, key, op: 'create', record }, ids)
            await store.writeLog(next)
            return { key, entry: next[next.length - 1] }
        }
        const key = String(change.key ?? '')
        const existing = await store.getRecord(dataset.name, key)
        if (!existing) throw new UnknownRecordError(key)
        if (change.op === 'delete') {
            const next = appendChange(log, { dataset: dataset.name, key, op: 'delete', record: existing.record, baseVersion: existing.version }, ids)
            if (existing.base === null) await store.deleteRecord(dataset.name, key) // never reached the server
            else await store.putRecord({ ...existing, deleted: true, localStatus: 'pending' })
            await store.writeLog(next)
            return { key, entry: next.find((e) => e.dataset === dataset.name && e.key === key && e.op === 'delete') }
        }
        const record = { ...(change.record ?? { ...existing.record, ...(change.changedFields ?? {}) }), [dataset.key]: existing.record[dataset.key] ?? key }
        const changedFields = change.changedFields ?? changedFieldsBetween(existing.base ?? existing.record, record, [dataset.key])
        const versionField = (await store.getMeta(versionFieldKey(dataset.name))) as string | null | undefined
        const ignore = versionField ? [dataset.key, versionField] : [dataset.key]
        const next = appendChange(log, { dataset: dataset.name, key, op: 'update', record, changedFields, baseVersion: existing.version, base: existing.base, ignore }, ids)
        await store.writeLog(next)
        if (existing.base === null || hasPendingFor(next, dataset.name, key)) {
            await store.putRecord({ ...existing, record, localStatus: 'pending' })
        } else if (existing.serverChanged && !existing.serverRecord) {
            await store.deleteRecord(dataset.name, key) // nothing of ours left, and the server deleted it
        } else {
            // everything is back as the server has it: its newer value, when one was pulled meanwhile
            const server = existing.serverChanged && existing.serverRecord ? existing.serverRecord : existing.base
            const version = existing.serverChanged && versionField ? server[versionField] : existing.version
            await store.putRecord({ ...existing, record: server, base: server, version, localStatus: 'clean', serverChanged: false, serverRecord: null })
        }
        return { key, entry: [...next].reverse().find((e) => e.dataset === dataset.name && e.key === key) }
    })
}

/** Sign-out: the datasets declared `wipeOnSignOut` lose their records and cursors. */
export const wipeOnSignOut = async (store: OfflineStore, datasets: OfflineDataset[]): Promise<string[]> => {
    const wiped = datasets.filter((d) => d.wipeOnSignOut).map((d) => d.name)
    await store.transaction(async () => {
        for (const name of wiped) {
            await store.clearDataset(name)
            await store.setCursor(name, null)
        }
    })
    return wiped
}
