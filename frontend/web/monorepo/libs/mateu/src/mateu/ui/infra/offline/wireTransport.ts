/**
 * The transport port over the wire of protocol.md §2: the reserved app-level actions
 * `_offline-manifest`, `_offline-pack`, `_offline-pull`, `_offline-push` and `_offline-upload-ticket` on the ordinary sync
 * endpoint, each answering in the FIRST fragment's `data` under its key. The platform supplies the
 * one call it already makes (`call(actionId, parameters, headers)` → the UIIncrement), with its
 * credentials and base url.
 *
 * An answer carrying the servers' admission refusal ("Too many pending requests") is THROWN as a
 * 503 — not a verdict on the change, only "not now" — so the engine waits and retries (RN outbox
 * rule). Any other error message on a push is a refusal. Portable: no runtime imports.
 */
import type { ActionOutcome, SyncTransport } from './syncEngine.ts'
import type { UploadTicket } from './offlineFiles.ts'
import type { OfflineManifest, OfflinePack, PullPage, PushResult, QueuedAction, WireChange } from './types.ts'

export type WireCall = (actionId: string, parameters: Record<string, unknown>, headers?: Record<string, string>) => Promise<unknown>
/** Sends a queued request as it was (RN `Sender`). */
export type ActionCall = (action: QueuedAction, headers: Record<string, string>) => Promise<unknown>

export const IDEMPOTENCY_HEADER = 'Idempotency-Key'
/** Java `IdempotencyKeys.BUSY_TITLE` (same words in .NET and Python). */
export const SERVER_BUSY_TITLE = 'Too many pending requests'

type Json = Record<string, unknown>

const messagesOf = (increment: unknown): Json[] => {
    const m = (increment as Json | null | undefined)?.['messages']
    return Array.isArray(m) ? (m as Json[]) : []
}

export const isServerBusy = (increment: unknown): boolean =>
    messagesOf(increment).some((m) => m?.['variant'] === 'error' && m?.['title'] === SERVER_BUSY_TITLE)

/** The text of an error answer, or null. */
export const refusalOf = (increment: unknown): string | null => {
    const error = messagesOf(increment).find((m) => m?.['variant'] === 'error')
    if (!error) return null
    const text = [error['title'], error['text']].filter((s) => typeof s === 'string' && s !== '').join(': ')
    return text || ''
}

/** `data[key]` of the first fragment that carries it. */
export const dataOf = <T>(increment: unknown, key: string): T | undefined => {
    const fragments = (increment as Json | null | undefined)?.['fragments']
    if (!Array.isArray(fragments)) return undefined
    for (const f of fragments as Json[]) {
        const data = f?.['data'] as Json | undefined
        if (data && key in data) return data[key] as T
    }
    return undefined
}

const busy = () => Object.assign(new Error(SERVER_BUSY_TITLE), { response: { status: 503 } })
/** An answer without the expected data: the server does not speak this protocol (or refused it). */
const malformed = (actionId: string, increment: unknown) =>
    Object.assign(new Error(`${actionId}: ${refusalOf(increment) ?? 'no data'}`), { response: { status: 502 } })

export interface WireTransport extends SyncTransport {
    manifest(): Promise<OfflineManifest>
    pack(route: string): Promise<OfflinePack>
}

export const createWireTransport = (call: WireCall, sendAction?: ActionCall): WireTransport => {
    const read = async <T>(actionId: string, key: string, parameters: Json, headers?: Record<string, string>): Promise<T> => {
        const increment = await call(actionId, parameters, headers)
        if (isServerBusy(increment)) throw busy()
        const data = dataOf<T>(increment, key)
        if (data === undefined) throw malformed(actionId, increment)
        return data
    }
    return {
        manifest: () => read<OfflineManifest>('_offline-manifest', '_offline_manifest', {}),
        pack: (route) => read<OfflinePack>('_offline-pack', '_offline_pack', { route }),
        pull: (dataset, cursor, limit) => read<PullPage>('_offline-pull', '_offline_pull', { dataset, cursor, limit }),
        push: async (dataset: string, change: WireChange, idempotencyKey: string): Promise<PushResult> => {
            const increment = await call('_offline-push', { dataset, change }, { [IDEMPOTENCY_HEADER]: idempotencyKey })
            if (isServerBusy(increment)) throw busy()
            const data = dataOf<PushResult>(increment, '_offline_push')
            if (data) return data
            const refusal = refusalOf(increment)
            if (refusal !== null) return { result: 'rejected', message: refusal }
            throw malformed('_offline-push', increment)
        },
        uploadTicket: async (dataset: string, field: string, count: number): Promise<UploadTicket> => {
            const increment = await call('_offline-upload-ticket', { dataset, field, count })
            if (isServerBusy(increment)) throw busy()
            const data = dataOf<UploadTicket>(increment, '_offline_upload_ticket')
            if (data) return data
            const refusal = refusalOf(increment)
            // "Files cannot be uploaded here." (no store takes the field): a refusal of the file,
            // never of the dataset
            if (refusal !== null) {
                throw Object.assign(new Error(refusal), { response: { status: 404 }, fileRefusal: refusal })
            }
            throw malformed('_offline-upload-ticket', increment)
        },
        action: sendAction
            ? async (action: QueuedAction, idempotencyKey: string): Promise<ActionOutcome> => {
                const increment = await sendAction(action, { [IDEMPOTENCY_HEADER]: idempotencyKey })
                if (isServerBusy(increment)) throw busy()
                const refusal = refusalOf(increment)
                return refusal !== null ? { kind: 'rejected', message: refusal } : { kind: 'done' }
            }
            : undefined,
    }
}
