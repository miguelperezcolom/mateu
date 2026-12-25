/**
 * An ASK conflict, shown to the user and decided (offline-sync.md §6): the change waits in "Needs
 * your decision" and opens as a RecordMerge — the user's value and the server's side by side, a pick
 * per field — built HERE, with no server, from what the log kept (`entry.conflict`). The decision is
 * pushed as a NEW change on the server's current version.
 */
import { replaceEntry, type LogIds } from './changeLog.ts'
import { changedFieldsBetween, merge3, sameValue } from './merge.ts'
import type { OfflineStore } from './offlineStore.ts'
import type { Row } from './offlineSearch.ts'
import type { LogEntry, StoredRecord } from './types.ts'
import { uuidv7 } from './uuidv7.ts'
import { chromeText } from '../ui/chromeTexts.ts'
import type RecordMerge from '../../../shared/apiClients/dtos/componentmetadata/RecordMerge.ts'
import type { MergeField } from '../../../shared/apiClients/dtos/componentmetadata/RecordMerge.ts'
import type { ComponentMetadataType } from '../../../shared/apiClients/dtos/ComponentMetadataType.ts'

/** The action the RecordMerge's button sends; the platform answers it with `resolveFromMerge`. */
export const OFFLINE_RESOLVE_ACTION = '_offline-resolve'
export const MINE = 'mine'
export const THEIRS = 'theirs'

export interface ConflictView {
    type: 'ClientSide'
    id: string
    metadata: RecordMerge
}

export interface ConflictViewOptions {
    /** field id → label (the pack's form labels); the field id otherwise */
    labels?: Record<string, string>
    /** fields never offered (the key, the version field) */
    ignore?: string[]
    lang?: string
}

/** The RecordMerge for a conflicted entry (null when the entry holds no conflict). */
export const conflictRecordMerge = (entry: LogEntry, local: StoredRecord | null, options: ConflictViewOptions = {}): ConflictView | null => {
    if (entry.status !== 'conflict' || !entry.conflict) return null
    const theirs = entry.conflict.current ?? {}
    const base = local?.base ?? null
    const mine = entry.record ?? { ...(base ?? {}), ...(entry.changedFields ?? {}) }
    const ignore = options.ignore ?? []
    const { conflicts, fromMine } = merge3(base, mine, theirs, ignore)
    const ids = [...new Set([...Object.keys(mine), ...Object.keys(theirs)])].filter((f) => !ignore.includes(f))
    const fields: MergeField[] = ids.map((fieldId) => ({
        fieldId,
        label: options.labels?.[fieldId] ?? fieldId,
        values: [mine[fieldId] ?? null, theirs[fieldId] ?? null],
        differs: !sameValue(mine[fieldId], theirs[fieldId]),
        // what the merge would do: the side that changed; mine where both did
        chosen: conflicts.includes(fieldId) || fromMine.includes(fieldId) ? MINE : THEIRS,
    }))
    return {
        type: 'ClientSide',
        id: `offline-conflict-${entry.changeId}`,
        metadata: {
            // the enum is type-only here (the module must load without the DTO modules)
            type: 'RecordMerge' as unknown as ComponentMetadataType,
            title: chromeText('offlineConflictTitle', options.lang),
            records: [
                { id: MINE, label: chromeText('offlineConflictMine', options.lang) },
                { id: THEIRS, label: chromeText('offlineConflictTheirs', options.lang) },
            ],
            fields,
            mergeActionId: OFFLINE_RESOLVE_ACTION,
            mergeLabel: chromeText('offlineConflictApply', options.lang),
            parameters: { dataset: entry.dataset, key: entry.key, changeId: entry.changeId },
            differencesOnly: true,
        },
    }
}

export interface ResolvePorts {
    store: OfflineStore
    newId?: () => string
    clock?: { now(): number }
}

/**
 * The user decided: `merged` (field → value, the fields the merge screen offered) laid over the
 * server's current value becomes a new pending change on the server's current version.
 */
export const resolveConflict = async (ports: ResolvePorts, changeId: string, merged: Row): Promise<LogEntry | undefined> => {
    const { store } = ports
    const ids: LogIds = { newId: ports.newId ?? uuidv7, now: () => (ports.clock ? ports.clock.now() : Date.now()) }
    return store.transaction(async () => {
        const log = await store.readLog()
        const entry = log.find((e) => e.changeId === changeId)
        if (!entry || entry.status !== 'conflict') return undefined
        const theirs = entry.conflict?.current ?? {}
        const currentVersion = entry.conflict?.currentVersion
        const record = { ...theirs, ...merged }
        // the decision is later than the changes that wait behind it: they keep what they change, on top of it
        const rebased = log.map((e) => (e.seq > entry.seq && e.kind === 'change' && e.op === 'update' && e.dataset === entry.dataset && e.key === entry.key
            ? { ...e, record: { ...record, ...(e.changedFields ?? {}) } } : e))
        const next = replaceEntry(rebased, changeId, {
            op: entry.op === 'create' ? 'update' : entry.op,
            record,
            changedFields: changedFieldsBetween(theirs, record),
            baseVersion: currentVersion,
            forced: false,
        }, ids)
        await store.writeLog(next)
        const local = await store.getRecord(entry.dataset, entry.key)
        await store.putRecord({
            ...(local ?? { dataset: entry.dataset, key: entry.key }),
            record,
            base: theirs,
            version: currentVersion,
            localStatus: 'pending',
            serverChanged: false,
            serverRecord: null,
        } as StoredRecord)
        return next.find((e) => e.seq === entry.seq)
    })
}

/** The RecordMerge's own parameters (`mergeParameters`: `_merged` + the component's `changeId`). */
export const resolveFromMerge = (ports: ResolvePorts, parameters: Record<string, unknown>): Promise<LogEntry | undefined> =>
    resolveConflict(ports, String(parameters['changeId'] ?? ''), (parameters['_merged'] ?? {}) as Row)
