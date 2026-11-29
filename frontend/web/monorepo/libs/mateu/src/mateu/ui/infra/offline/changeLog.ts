/**
 * The change log (protocol.md §4, offline-sync.md §5.2): everything done on the device that the
 * server has not accepted yet, in the order it was done. Record changes (`kind: 'change'`) and
 * plain queued requests (`kind: 'action'`, today's React Native outbox item) share one order, so
 * an action that depends on a record change is never sent before it.
 *
 * Every function is pure: it takes a log and answers a NEW one (the store persists it). The
 * guarantees of the React Native queue it generalises are kept:
 *  - sent in order, one at a time, each with its `changeId` as `Idempotency-Key`;
 *  - a refused (rejected) or undecided (conflict) entry STOPS the log: what follows may depend on it;
 *  - an entry ever handed to the transport keeps its changeId and its body for every retry (the
 *    server may have applied a timed-out send) — so it is never coalesced into.
 *
 * Coalescing (several edits of one record before a sync become one change):
 *  update after create → the create with the newer record; update after update → one update, the
 *  changed fields merged (later wins), the FIRST baseVersion kept; delete after create → both gone;
 *  delete after update → a delete with the update's baseVersion. Never across an action entry (any
 *  action after the earlier change), never into an entry that was sent. No imports but types.
 */
import type { Row } from './offlineSearch.ts'
import type { ChangeOp, LogEntry, QueuedAction, WireChange } from './types.ts'

export interface NewChange {
    dataset: string
    key: string
    op: ChangeOp
    record?: Row | null
    changedFields?: Row | null
    baseVersion?: unknown
    madeAt?: number
}

export interface LogIds {
    newId: () => string
    now: () => number
}

const nextSeq = (log: readonly LogEntry[]): number => log.reduce((max, e) => Math.max(max, e.seq), 0) + 1

const isOpen = (e: LogEntry): boolean => e.status !== 'done'

/** Appends a record change, coalescing it with the record's previous pending change when allowed. */
export const appendChange = (log: readonly LogEntry[], change: NewChange, ids: LogIds): LogEntry[] => {
    const madeAt = change.madeAt ?? ids.now()
    let last = -1
    for (let i = log.length - 1; i >= 0 && last < 0; i--) {
        const e = log[i]
        if (e.kind === 'change' && e.dataset === change.dataset && e.key === change.key && isOpen(e)) last = i
    }
    // an action after the record's previous change may depend on its intermediate state
    if (last >= 0 && log.slice(last + 1).some((e) => e.kind === 'action')) last = -1
    const fresh: LogEntry = {
        seq: nextSeq(log),
        changeId: ids.newId(),
        kind: 'change',
        dataset: change.dataset,
        key: change.key,
        op: change.op,
        record: change.record ?? null,
        changedFields: change.op === 'update' ? (change.changedFields ?? null) : null,
        baseVersion: change.baseVersion ?? null,
        madeAt,
        status: 'pending',
        attempts: 0,
    }
    const prev = last >= 0 ? log[last] : undefined
    if (!prev || prev.status !== 'pending' || (prev.attempts ?? 0) > 0 || prev.op === 'delete' || change.op === 'create') {
        return [...log, fresh]
    }
    const out = [...log]
    if (change.op === 'delete') {
        if (prev.op === 'create') {
            out.splice(last, 1) // never existed on the server: nothing to send
            return out
        }
        out[last] = { ...prev, op: 'delete', record: change.record ?? null, changedFields: null, madeAt }
        return out
    }
    // update after create or update
    const changed = { ...(prev.changedFields ?? {}), ...(change.changedFields ?? {}) }
    const record = change.record ?? { ...(prev.record ?? {}), ...(change.changedFields ?? {}) }
    out[last] = prev.op === 'create'
        ? { ...prev, record, madeAt }
        : { ...prev, record, changedFields: changed, madeAt }
    return out
}

/** Appends a queued request (never coalesced). */
export const appendAction = (log: readonly LogEntry[], action: QueuedAction, ids: LogIds, dataset = '', key = ''): LogEntry[] =>
    [...log, { seq: nextSeq(log), changeId: ids.newId(), kind: 'action', dataset, key, madeAt: ids.now(), status: 'pending', attempts: 0, action }]

export type NextToSend =
    | { kind: 'send'; entry: LogEntry }
    | { kind: 'blocked'; entry: LogEntry }
    | { kind: 'empty' }

/**
 * The head of the log. `sending` (an interrupted send) goes again with the same changeId; a
 * `rejected` / `conflict` head blocks everything after it; `blocked` entries (their dataset was
 * refused, 403) are out of the flow — kept for the user to see and discard — and skipped.
 */
export const nextToSend = (log: readonly LogEntry[]): NextToSend => {
    for (const e of log) {
        if (e.status === 'done' || e.status === 'blocked') continue
        if (e.status === 'pending' || e.status === 'sending') return { kind: 'send', entry: e }
        return { kind: 'blocked', entry: e }
    }
    return { kind: 'empty' }
}

const update = (log: readonly LogEntry[], changeId: string, patch: (e: LogEntry) => LogEntry): LogEntry[] =>
    log.map((e) => (e.changeId === changeId ? patch(e) : e))

export const markSending = (log: readonly LogEntry[], changeId: string): LogEntry[] =>
    update(log, changeId, (e) => ({ ...e, status: 'sending', attempts: (e.attempts ?? 0) + 1 }))

/** Back to pending after a transport failure (same changeId, same body: idempotent retry). */
export const backToPending = (log: readonly LogEntry[], changeId: string): LogEntry[] =>
    update(log, changeId, (e) => ({ ...e, status: 'pending' }))

export const markRejected = (log: readonly LogEntry[], changeId: string, error: LogEntry['error']): LogEntry[] =>
    update(log, changeId, (e) => ({ ...e, status: 'rejected', error }))

export const markConflict = (log: readonly LogEntry[], changeId: string, conflict: LogEntry['conflict']): LogEntry[] =>
    update(log, changeId, (e) => ({ ...e, status: 'conflict', conflict }))

/**
 * The server accepted the entry: it leaves the log, and the later changes of the same record now
 * stand on the version the server answered (else they would conflict with our own change). A
 * server that gave the record another key renames it in the later entries too.
 */
export const applyAccepted = (log: readonly LogEntry[], changeId: string, newVersion?: unknown, newKey?: string): LogEntry[] => {
    const accepted = log.find((e) => e.changeId === changeId)
    if (!accepted) return [...log]
    return log
        .filter((e) => e.changeId !== changeId)
        .map((e) => {
            if (e.kind !== 'change' || e.dataset !== accepted.dataset || e.key !== accepted.key) return e
            return {
                ...e,
                key: newKey ?? e.key,
                baseVersion: newVersion !== undefined ? newVersion : e.baseVersion,
            }
        })
}

/** A dataset the caller may no longer hold (403): its entries leave the flow, kept as `blocked`. */
export const blockDataset = (log: readonly LogEntry[], dataset: string): LogEntry[] =>
    log.map((e) => (e.kind === 'change' && e.dataset === dataset && e.status !== 'done' ? { ...e, status: 'blocked' } : e))

/**
 * Replaces an entry by a NEW change (another changeId: its body differs, and the server remembers
 * the old key with the old body) at the same place in the order — a merged or forced re-send, or
 * the user's resolution of a conflict.
 */
export const replaceEntry = (log: readonly LogEntry[], changeId: string, patch: Partial<LogEntry>, ids: LogIds): LogEntry[] =>
    update(log, changeId, (e) => ({
        ...e,
        ...patch,
        changeId: ids.newId(),
        status: 'pending',
        attempts: 0,
        error: undefined,
        conflict: undefined,
    }))

/** The user's "Try again" on a refused / blocked entry. */
export const retryEntry = (log: readonly LogEntry[], changeId: string): LogEntry[] =>
    update(log, changeId, (e) => ({ ...e, status: 'pending', error: undefined }))

/** The user's "Discard". */
export const discardEntry = (log: readonly LogEntry[], changeId: string): LogEntry[] => log.filter((e) => e.changeId !== changeId)

/** Drops every open entry of one record (its change was overruled by the server). */
export const discardRecord = (log: readonly LogEntry[], dataset: string, key: string): LogEntry[] =>
    log.filter((e) => !(e.kind === 'change' && e.dataset === dataset && e.key === key))

export const hasPendingFor = (log: readonly LogEntry[], dataset: string, key: string): boolean =>
    log.some((e) => e.kind === 'change' && e.dataset === dataset && e.key === key && isOpen(e))

/** Counts for the sync indicator: what waits to be sent, and what waits for the user. */
export const logCounts = (log: readonly LogEntry[]): { pending: number; attention: number } => ({
    pending: log.filter((e) => e.status === 'pending' || e.status === 'sending').length,
    attention: log.filter((e) => e.status === 'rejected' || e.status === 'conflict' || e.status === 'blocked').length,
})

/** The `change` of `_offline-push`. */
export const toWireChange = (e: LogEntry): WireChange => ({
    key: e.key,
    op: e.op ?? 'update',
    record: e.record ?? null,
    changedFields: e.changedFields ?? null,
    baseVersion: e.baseVersion ?? null,
    madeAt: new Date(e.madeAt).toISOString(),
    changeId: e.changeId,
})
