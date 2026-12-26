/**
 * The sync cycle (offline-sync.md §5.3, protocol.md §4): PUSH the change log in order, then PULL
 * every Down/Both dataset page by page.
 *
 *  - Push, one entry at a time, its changeId as `Idempotency-Key`:
 *    accepted → the entry leaves the log, the record adopts the server's value/version (later
 *    changes of the record are rebased on it); rejected → the log STOPS there; conflict → the
 *    dataset's policy: SERVER_WINS drops the local change (a `discarded` notice), CLIENT_WINS sends
 *    it again on the current version (once), MERGE_FIELDS merges per field when no field conflicts
 *    (else ASK), ASK stops the log with the conflict kept for the user.
 *    A transport failure the request policy calls offline / timeout / server waits: the entry keeps
 *    its changeId and body, and `retryAfterMs` says when to try again on its own (30 s doubling to
 *    10 min, like the React Native outbox; offline = wait for the connection). 401 waits for a
 *    sign-in. 403 on a dataset = the caller may no longer hold it: its records are wiped and its
 *    log entries kept `blocked` (shown, never sent).
 *    A change holding local file references uploads them first (protocol.md §6): a ticket per
 *    dataset+field per run, the platform's `files.upload`, the stored value written into the entry
 *    before the push; released after `accepted`.
 *  - Pull, from each dataset's cursor: upserts/deletes of a page applied in ONE transaction; a
 *    record with a pending local change is kept, flagged `serverChanged` when the server's version
 *    moved; `resetRequired` replaces the dataset (pending records survive).
 *
 * Pure orchestration over ports — storage, transport, the failure classifier, a clock — so it runs
 * unchanged on React Native, the web and in tests. The classifier is a port because the web's
 * (`requestPolicy.classifyRequestFailure`) imports the page's notifier; React Native passes its own.
 */
import {
    applyAccepted, backToPending, blockDataset, discardRecord, hasPendingFor, markConflict, markRejected,
    markSending, nextToSend, replaceEntry, toWireChange,
} from './changeLog.ts'
import { changedFieldsBetween, merge3, sameValue } from './merge.ts'
import {
    FILE_NOT_ACCEPTED, FILE_NOT_UPLOADED, FILE_TOO_LARGE, FILES_NOT_SUPPORTED, entryWithUploads, localRefsOf, pendingFileCount,
    withStoredFiles, type OfflineFiles, type UploadTicket,
} from './offlineFiles.ts'
import type { OfflineStore } from './offlineStore.ts'
import type { Row } from './offlineSearch.ts'
import type { ConflictPolicy, LogEntry, OfflineDataset, PullPage, PushResult, QueuedAction, StoredRecord, WireChange } from './types.ts'
import { uuidv7 } from './uuidv7.ts'

/** What a queued request came back with. */
export type ActionOutcome = { kind: 'done' } | { kind: 'rejected'; message?: string }

/** Speaks protocol.md §2. Throws (an axios-like error) when the request fails as a request. */
export interface SyncTransport {
    pull(dataset: string, cursor: string | null, limit: number): Promise<PullPage>
    push(dataset: string, change: WireChange, idempotencyKey: string): Promise<PushResult>
    action?(action: QueuedAction, idempotencyKey: string): Promise<ActionOutcome>
    /** `_offline-upload-ticket` (protocol.md §6): asked at sync time, never kept across runs */
    uploadTicket?(dataset: string, field: string, count: number): Promise<UploadTicket>
}

/** The kinds of `requestPolicy.RequestFailureKind`. */
export interface ClassifiedFailure {
    kind: string
    message?: string
}

export interface SyncProgress {
    phase: 'push' | 'pull' | 'done'
    dataset?: string
    /** entries sent / records pulled so far in this phase */
    done: number
    /** entries left when pushing */
    remaining?: number
}

export type SyncNotice =
    | { kind: 'discarded'; dataset: string; key: string }
    | { kind: 'merged'; dataset: string; key: string }
    | { kind: 'forced'; dataset: string; key: string }
    | { kind: 'blocked'; dataset: string }
    | { kind: 'pullFailed'; dataset: string; message?: string }

export interface SyncPorts {
    store: OfflineStore
    transport: SyncTransport
    datasets: OfflineDataset[]
    classify: (error: unknown) => ClassifiedFailure
    clock?: { now(): number }
    newId?: () => string
    onProgress?: (progress: SyncProgress) => void
    /** pull page size (the server caps it) */
    pageSize?: number
    /** whether the network is unmetered now (Wi-Fi / ethernet): `wifiOnly` datasets wait for it.
     *  Absent = unknown = metered (a phone on cellular must not download a big catalogue). */
    unmetered?: () => boolean | Promise<boolean>
    /** uploads the files a change holds as local references (protocol.md §6); absent = a change
     *  carrying one is rejected */
    files?: OfflineFiles
}

export interface SyncResult {
    /** synced: nothing left · stopped: the log waits for the user · waiting: the server could not be
     *  reached (try again later) · signInNeeded: credentials expired */
    outcome: 'synced' | 'stopped' | 'waiting' | 'signInNeeded'
    pushed: number
    pulled: Record<string, number>
    stoppedAt?: LogEntry
    waitingFor?: string
    notices: SyncNotice[]
    /** datasets not pulled this time and why (`wifiOnly` on a metered network, `onDemand` never asked for) */
    skipped: Record<string, 'wifiOnly' | 'onDemand'>
    /** when to run again on its own; null = only on an event (connection back, foreground, the user) */
    retryAfterMs: number | null
}

export const RETRY_ATTEMPT_META = 'offline.retryAttempt'
export const lastSyncedAtKey = (dataset: string): string => `offline.lastSyncedAt.${dataset}`
export const versionFieldKey = (dataset: string): string => `offline.versionField.${dataset}`
export const requestedKey = (dataset: string): string => `offline.requested.${dataset}`

/** `wifiOnly` / `wifi-only` / `WIFI_ONLY` → `wifionly`; absent → `always`. */
const preloadOf = (dataset: OfflineDataset): string => String(dataset.preload ?? 'always').toLowerCase().replace(/[-_]/g, '')

/**
 * Asks for an `onDemand` dataset (one of its screens was opened online): from now on every sync
 * pulls it, like an `always` one. Remembered in the store, so it survives restarts.
 */
export const requestDataset = async (store: OfflineStore, dataset: string): Promise<void> => {
    await store.setMeta(requestedKey(dataset), true)
}

/** Why a dataset is not pulled now, or null when it is. */
export const preloadSkip = async (store: OfflineStore, dataset: OfflineDataset, unmetered: boolean): Promise<'wifiOnly' | 'onDemand' | null> => {
    const preload = preloadOf(dataset)
    if (preload === 'wifionly') return unmetered ? null : 'wifiOnly'
    if (preload === 'ondemand') return (await store.getMeta(requestedKey(dataset.name))) === true ? null : 'onDemand'
    return null
}

const WAITING = new Set(['offline', 'timeout', 'server'])
const MAX_STEPS = 100_000

/** 30 s doubling to 10 min (React Native `retryDelayAfter`). */
export const retryDelay = (attempt: number): number => Math.min(30_000 * 2 ** Math.max(0, attempt), 10 * 60_000)

/** `serverWins` (the wire's spelling), `SERVER_WINS`, `server-wins`, `server_wins` → `server_wins`. */
export const policyOf = (dataset: OfflineDataset | undefined): ConflictPolicy => {
    const p = String(dataset?.conflicts ?? 'ask').replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().replace(/-/g, '_')
    return (['server_wins', 'client_wins', 'merge_fields'].includes(p) ? p : 'ask') as ConflictPolicy
}

export const pulls = (dataset: OfflineDataset): boolean => {
    const d = String(dataset.direction).toLowerCase()
    return d === 'down' || d === 'both'
}

const keyOf = (record: Row | null | undefined, field: string): string | undefined => {
    const v = record?.[field]
    return v === null || v === undefined ? undefined : String(v)
}

/** Ends the run early (no parameter properties: the file must load under type stripping). */
class Stop extends Error {
    outcome: SyncResult['outcome']
    waitingFor?: string
    constructor(outcome: SyncResult['outcome'], waitingFor?: string) {
        super(outcome)
        this.outcome = outcome
        this.waitingFor = waitingFor
    }
}

export const runSync = async (ports: SyncPorts): Promise<SyncResult> => {
    const { store, transport } = ports
    const now = () => (ports.clock ? ports.clock.now() : Date.now())
    const ids = { newId: ports.newId ?? uuidv7, now }
    const defs = new Map(ports.datasets.map((d) => [d.name, d]))
    const result: SyncResult = { outcome: 'synced', pushed: 0, pulled: {}, notices: [], skipped: {}, retryAfterMs: null }
    const progress = (p: SyncProgress) => ports.onProgress?.(p)

    const versionField = async (dataset: string): Promise<string | undefined> =>
        ((await store.getMeta(versionFieldKey(dataset))) as string | null | undefined) ?? undefined

    const wipe = async (dataset: string) => {
        await store.transaction(async () => {
            await store.clearDataset(dataset)
            await store.setCursor(dataset, null)
            await store.writeLog(blockDataset(await store.readLog(), dataset))
        })
        result.notices.push({ kind: 'blocked', dataset })
    }

    /** What a failed request means for the run (throws Stop when the run cannot go on). */
    const failure = (error: unknown): ClassifiedFailure => {
        const f = ports.classify(error)
        if (WAITING.has(f.kind)) throw new Stop('waiting', f.kind)
        if (f.kind === 'unauthorized') throw new Stop('signInNeeded')
        return f
    }

    const setRecord = async (entry: LogEntry, patch: Partial<StoredRecord>) => {
        const existing = await store.getRecord(entry.dataset, entry.key)
        if (existing) await store.putRecord({ ...existing, ...patch })
    }

    const onAccepted = async (entry: LogEntry, res: Extract<PushResult, { result: 'accepted' }>) => {
        const def = defs.get(entry.dataset)
        const stored = res.stored ?? null
        const newKey = keyOf(stored, def?.key ?? 'id') ?? entry.key
        await store.transaction(async () => {
            const log = applyAccepted(await store.readLog(), entry.changeId, res.newVersion, newKey)
            await store.writeLog(log)
            const local = await store.getRecord(entry.dataset, entry.key)
            if (newKey !== entry.key) await store.deleteRecord(entry.dataset, entry.key)
            if (entry.op === 'delete') {
                await store.deleteRecord(entry.dataset, newKey)
                return
            }
            const stillPending = hasPendingFor(log, entry.dataset, newKey)
            const direction = String(def?.direction ?? 'both').toLowerCase()
            if (!stillPending && direction === 'up' && !def?.keepAfterPush) {
                await store.deleteRecord(entry.dataset, newKey)
                return
            }
            // with later changes waiting, the local record already holds them: it is not what the server has
            const sent = stillPending ? { ...(local?.base ?? {}), ...(entry.record ?? {}), ...(entry.changedFields ?? {}) } : local?.record
            const base = stored ?? sent ?? entry.record ?? {}
            const later = log.filter((e) => e.kind === 'change' && e.dataset === entry.dataset && e.key === newKey && e.status !== 'done')
            const record = later.some((e) => e.op !== 'update') ? (local?.record ?? base)
                : later.reduce<Row>((r, e) => ({ ...r, ...(e.changedFields ?? e.record ?? {}) }), base)
            await store.putRecord({
                dataset: entry.dataset,
                key: newKey,
                record,
                base,
                version: res.newVersion,
                localStatus: stillPending ? 'pending' : 'clean',
                serverChanged: false,
                serverRecord: null,
            })
        })
    }

    /** The references the entry uploaded may go now, unless the dataset keeps its records. */
    const release = async (entry: LogEntry) => {
        const def = defs.get(entry.dataset)
        if (!ports.files || !entry.uploaded || def?.keepAfterPush) return
        for (const ref of Object.keys(entry.uploaded)) {
            try {
                await ports.files.release(ref)
            } catch {
                // the bytes stay: the platform may clean them later
            }
        }
    }

    const tickets = new Map<string, Promise<UploadTicket>>()

    /** The field error of a failed ticket/upload; throws Stop when the run must wait. */
    const fileFailure = (error: unknown): string => {
        const status = (error as { response?: { status?: number } } | null)?.response?.status
        if (status === 413) return FILE_TOO_LARGE
        if (status === 415) return FILE_NOT_ACCEPTED
        const f = failure(error)
        const own = (error as { fileRefusal?: string } | null)?.fileRefusal
        return own ?? f.message ?? FILE_NOT_UPLOADED
    }

    /**
     * Uploads the local files of `entry` (protocol.md §6) and writes the entry back carrying the
     * stored values, one file at a time; answers the entry to send, or the field errors that
     * reject it.
     */
    const uploadFiles = async (entry: LogEntry): Promise<{ entry: LogEntry } | { fieldErrors: Record<string, string> }> => {
        const fileFields = defs.get(entry.dataset)?.fileFields ?? []
        const refs = localRefsOf(entry, fileFields)
        if (refs.length === 0) return { entry }
        const files = ports.files
        let current = entry
        const pendingUploads = refs.filter((r) => !(current.uploaded && r.ref in current.uploaded))
        if (pendingUploads.length > 0 && (!files || !transport.uploadTicket)) {
            return { fieldErrors: Object.fromEntries(pendingUploads.map((r) => [r.field, FILES_NOT_SUPPORTED])) }
        }
        for (const { field, ref } of refs) {
            let value = current.uploaded?.[ref]
            if (value === undefined) {
                const cacheKey = `${entry.dataset}\u0000${field}`
                try {
                    let ticket = tickets.get(cacheKey)
                    if (!ticket) {
                        const count = Math.max(1, pendingFileCount(await store.readLog(), entry.dataset, field))
                        ticket = (transport.uploadTicket as NonNullable<SyncTransport['uploadTicket']>)(entry.dataset, field, count)
                        tickets.set(cacheKey, ticket)
                        // a refused ticket is asked again by the next run, not reused
                        ticket.catch(() => tickets.delete(cacheKey))
                    }
                    value = await (files as OfflineFiles).upload(ref, await ticket)
                } catch (e) {
                    return { fieldErrors: { [field]: fileFailure(e) } }
                }
            }
            const uploaded = { [ref]: value }
            const next = entryWithUploads(current, fileFields, uploaded)
            await store.transaction(async () => {
                await store.writeLog((await store.readLog()).map((e) => (e.changeId === entry.changeId ? entryWithUploads(e, fileFields, uploaded) : e)))
                const local = await store.getRecord(entry.dataset, entry.key)
                if (local) await store.putRecord({ ...local, record: withStoredFiles(local.record, fileFields, next.uploaded ?? {}) ?? local.record })
            })
            current = next
        }
        return { entry: current }
    }

    const onConflict = async (entry: LogEntry, res: Extract<PushResult, { result: 'conflict' }>): Promise<boolean> => {
        const def = defs.get(entry.dataset)
        const policy = policyOf(def)
        const current = res.current ?? null
        const log = await store.readLog()
        if (policy === 'server_wins') {
            await store.transaction(async () => {
                await store.writeLog(discardRecord(log, entry.dataset, entry.key))
                if (current) {
                    await store.putRecord({ dataset: entry.dataset, key: entry.key, record: current, base: current, version: res.currentVersion, localStatus: 'clean' })
                } else {
                    await store.deleteRecord(entry.dataset, entry.key)
                }
            })
            result.notices.push({ kind: 'discarded', dataset: entry.dataset, key: entry.key })
            return true
        }
        if (policy === 'client_wins' && !entry.forced) {
            await store.writeLog(replaceEntry(log, entry.changeId, { baseVersion: res.currentVersion, forced: true }, ids))
            result.notices.push({ kind: 'forced', dataset: entry.dataset, key: entry.key })
            return true
        }
        if (policy === 'merge_fields' && !entry.forced && entry.op !== 'delete' && current) {
            const local = await store.getRecord(entry.dataset, entry.key)
            const vf = await versionField(entry.dataset)
            const ignore = vf ? [vf] : []
            const mine = entry.record ?? { ...(local?.base ?? {}), ...(entry.changedFields ?? {}) }
            const outcome = merge3(local?.base ?? null, mine, current, ignore)
            if (outcome.conflicts.length === 0) {
                await store.transaction(async () => {
                    await store.writeLog(replaceEntry(log, entry.changeId, {
                        record: outcome.merged,
                        changedFields: entry.op === 'update' ? changedFieldsBetween(current, outcome.merged, ignore) : null,
                        baseVersion: res.currentVersion,
                        forced: true,
                    }, ids))
                    // what the user changed after this entry stays on screen
                    const newest = log.filter((e) => e.kind === 'change' && e.op === 'update' && e.dataset === entry.dataset && e.key === entry.key && e.seq > entry.seq).pop()?.record
                    const record = newest ? { ...outcome.merged, ...changedFieldsBetween(mine, newest, ignore) } : outcome.merged
                    await setRecord(entry, { record, base: current, version: res.currentVersion })
                })
                result.notices.push({ kind: 'merged', dataset: entry.dataset, key: entry.key })
                return true
            }
        }
        await store.transaction(async () => {
            await store.writeLog(markConflict(log, entry.changeId, { current, currentVersion: res.currentVersion }))
            await setRecord(entry, { localStatus: 'conflict', serverRecord: current })
        })
        result.stoppedAt = (await store.readLog()).find((e) => e.changeId === entry.changeId)
        return false
    }

    const push = async () => {
        for (let step = 0; step < MAX_STEPS; step++) {
            const log = await store.readLog()
            const next = nextToSend(log)
            if (next.kind === 'empty') return
            if (next.kind === 'blocked') {
                result.stoppedAt = next.entry
                return
            }
            let entry = next.entry
            if (entry.kind === 'change') {
                const prepared = await uploadFiles(entry)
                if ('fieldErrors' in prepared) {
                    const errors = prepared.fieldErrors
                    await store.transaction(async () => {
                        await store.writeLog(markRejected(await store.readLog(), entry.changeId, { message: Object.values(errors)[0], fieldErrors: errors }))
                        await setRecord(entry, { localStatus: 'rejected' })
                    })
                    result.stoppedAt = (await store.readLog()).find((e) => e.changeId === entry.changeId)
                    return
                }
                entry = prepared.entry
            }
            progress({ phase: 'push', dataset: entry.dataset, done: result.pushed, remaining: log.filter((e) => e.status === 'pending' || e.status === 'sending').length })
            // edited or undone while its files went up: what is sent is what the log says now
            const live = await store.readLog()
            const latest = live.find((e) => e.changeId === entry.changeId)
            if (!latest || latest.op !== entry.op || !sameValue(latest.record, entry.record) || !sameValue(latest.changedFields, entry.changedFields)) continue
            await store.writeLog(markSending(live, entry.changeId))
            if (entry.kind === 'action') {
                let outcome: ActionOutcome
                try {
                    outcome = transport.action ? await transport.action(entry.action as QueuedAction, entry.changeId) : { kind: 'rejected' }
                } catch (e) {
                    await store.writeLog(backToPending(await store.readLog(), entry.changeId))
                    const f = failure(e)
                    outcome = { kind: 'rejected', message: f.message }
                }
                const after = await store.readLog()
                if (outcome.kind === 'done') {
                    await store.writeLog(applyAccepted(after, entry.changeId))
                    result.pushed++
                    continue
                }
                await store.writeLog(markRejected(after, entry.changeId, { message: outcome.message }))
                result.stoppedAt = (await store.readLog()).find((e) => e.changeId === entry.changeId)
                return
            }
            let res: PushResult
            try {
                res = await transport.push(entry.dataset, toWireChange(entry), entry.changeId)
            } catch (e) {
                await store.writeLog(backToPending(await store.readLog(), entry.changeId))
                const f = failure(e)
                if (f.kind === 'forbidden') {
                    await wipe(entry.dataset)
                    continue
                }
                res = { result: 'rejected', message: f.message }
            }
            if (res.result === 'accepted') {
                await onAccepted(entry, res)
                await release(entry)
                result.pushed++
                continue
            }
            if (res.result === 'conflict') {
                if (await onConflict(entry, res)) continue
                return
            }
            await store.transaction(async () => {
                await store.writeLog(markRejected(await store.readLog(), entry.changeId, { message: res.message, fieldErrors: res.fieldErrors }))
                await setRecord(entry, { localStatus: 'rejected' })
            })
            result.stoppedAt = (await store.readLog()).find((e) => e.changeId === entry.changeId)
            return
        }
    }

    const applyPage = async (def: OfflineDataset, page: PullPage, resetting: boolean) => {
        await store.transaction(async () => {
            const log = await store.readLog()
            if (page.versionField !== undefined) await store.setMeta(versionFieldKey(def.name), page.versionField)
            const vf = page.versionField ?? (await versionField(def.name))
            if (resetting) {
                for (const r of await store.getRecords(def.name, { includeDeleted: true })) {
                    if (!hasPendingFor(log, def.name, r.key)) await store.deleteRecord(def.name, r.key)
                }
            }
            for (const upsert of page.upserts ?? []) {
                const key = keyOf(upsert, def.key)
                if (key === undefined) continue
                const version = vf ? upsert[vf] : undefined
                const existing = await store.getRecord(def.name, key)
                if (existing && hasPendingFor(log, def.name, key)) {
                    const moved = vf ? !sameValue(version, existing.version) : !sameValue(upsert, existing.base)
                    if (moved) await store.putRecord({ ...existing, serverChanged: true, serverRecord: upsert })
                    continue
                }
                await store.putRecord({ dataset: def.name, key, record: upsert, base: upsert, version, localStatus: 'clean' })
            }
            for (const key of page.deletedKeys ?? []) {
                const existing = await store.getRecord(def.name, key)
                if (existing && hasPendingFor(log, def.name, key)) {
                    await store.putRecord({ ...existing, serverChanged: true, serverRecord: null })
                } else {
                    await store.deleteRecord(def.name, key)
                }
            }
            await store.setCursor(def.name, page.nextCursor ?? null)
        })
    }

    const pull = async () => {
        const unmetered = ports.unmetered ? await ports.unmetered() : false
        for (const def of ports.datasets.filter(pulls)) {
            const skip = await preloadSkip(store, def, unmetered)
            if (skip) {
                result.skipped[def.name] = skip
                continue
            }
            let count = 0
            try {
                let cursor = await store.getCursor(def.name)
                let resetDone = false
                for (let step = 0; step < MAX_STEPS; step++) {
                    const page = await transport.pull(def.name, cursor, ports.pageSize ?? 500)
                    const resetting: boolean = !!page.resetRequired && !resetDone
                    await applyPage(def, page, resetting)
                    resetDone ||= resetting
                    count += page.upserts?.length ?? 0
                    progress({ phase: 'pull', dataset: def.name, done: count })
                    const next = page.nextCursor ?? null
                    if (!page.more || next === cursor) break
                    cursor = next
                }
                await store.setMeta(lastSyncedAtKey(def.name), now())
            } catch (e) {
                if (e instanceof Stop) throw e
                const f = failure(e)
                if (f.kind === 'forbidden') await wipe(def.name)
                else result.notices.push({ kind: 'pullFailed', dataset: def.name, message: f.message })
            } finally {
                result.pulled[def.name] = count
            }
        }
    }

    try {
        await push()
        await pull()
        if (result.stoppedAt) result.outcome = 'stopped'
        await store.setMeta(RETRY_ATTEMPT_META, 0)
    } catch (e) {
        if (!(e instanceof Stop)) throw e
        result.outcome = e.outcome
        result.waitingFor = e.waitingFor
        if (e.outcome === 'waiting' && e.waitingFor !== 'offline') {
            const attempt = Number((await store.getMeta(RETRY_ATTEMPT_META)) ?? 0)
            result.retryAfterMs = retryDelay(attempt)
            await store.setMeta(RETRY_ATTEMPT_META, attempt + 1)
        }
    }
    progress({ phase: 'done', done: result.pushed })
    return result
}

/** One sync at a time: a call while one runs gets the running one. */
export interface SyncEngine {
    sync(): Promise<SyncResult>
    running(): boolean
    /** an `onDemand` dataset is wanted now: remembered, then synced */
    requestDataset(name: string): Promise<SyncResult>
}

export const createSyncEngine = (ports: SyncPorts): SyncEngine => {
    let inFlight: Promise<SyncResult> | null = null
    const engine: SyncEngine = {
        sync() {
            if (!inFlight) inFlight = runSync(ports).finally(() => { inFlight = null })
            return inFlight
        },
        running: () => inFlight !== null,
        async requestDataset(name: string) {
            await requestDataset(ports.store, name)
            // a sync already running may have passed the dataset: wait for it, then run again
            if (inFlight) await inFlight.catch(() => undefined)
            return engine.sync()
        },
    }
    return engine
}
