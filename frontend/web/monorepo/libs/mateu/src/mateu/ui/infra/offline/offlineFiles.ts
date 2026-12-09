/**
 * Files in UP/BOTH datasets (design/offline/protocol.md §6). A field the dataset lists in
 * `fileFields` holds, on the device, a LOCAL reference `mateu-local-file:<id>?name=&type=&size=`
 * until the sync uploads the bytes (the platform keeps them; the engine only sees the string) and
 * replaces it by the `mateu-file:` value the server stored. Pure helpers, no storage, no DOM.
 */
import type { Row } from './offlineSearch.ts'
import type { LogEntry } from './types.ts'

export const LOCAL_FILE_SCHEME = 'mateu-local-file:'
export const STORED_FILE_SCHEME = 'mateu-file:'

/** `data._offline_upload_ticket`: where and with what to upload one field's files. */
export interface UploadTicket {
    uploadUrl: string
    ticket: string
    maxBytes?: number
    accept?: string
    /** the store issues pre-signed targets: ask `uploadUrl + "/target"` first */
    direct?: boolean
}

/** The platform's side of offline files: it alone can read the bytes a local reference names. */
export interface OfflineFiles {
    /** uploads the file and answers the `mateu-file:` value the server stored */
    upload(localRef: string, ticket: UploadTicket): Promise<string>
    /** the file was synced: its bytes may go */
    release(localRef: string): Promise<void>
}

export interface LocalFile {
    id: string
    name?: string
    type?: string
    size?: number
}

export const isLocalFileRef = (value: unknown): value is string =>
    typeof value === 'string' && value.startsWith(LOCAL_FILE_SCHEME)

/** `mateu-local-file:<id>?name=&type=&size=` (the query percent-encoded like `StoredFile.toValue`). */
export const localFileRef = (file: LocalFile): string => {
    const query: string[] = []
    if (file.name !== undefined) query.push(`name=${encodeURIComponent(file.name)}`)
    if (file.type !== undefined) query.push(`type=${encodeURIComponent(file.type)}`)
    if (file.size !== undefined) query.push(`size=${file.size}`)
    return LOCAL_FILE_SCHEME + encodeURIComponent(file.id) + (query.length ? `?${query.join('&')}` : '')
}

/** The parts of a local reference, or null when the value is none. */
export const parseLocalFileRef = (value: unknown): LocalFile | null => {
    if (!isLocalFileRef(value)) return null
    const rest = value.slice(LOCAL_FILE_SCHEME.length)
    const q = rest.indexOf('?')
    const file: LocalFile = { id: decodeURIComponent(q < 0 ? rest : rest.slice(0, q)) }
    if (q >= 0) {
        for (const pair of rest.slice(q + 1).split('&')) {
            const eq = pair.indexOf('=')
            if (eq < 0) continue
            const k = pair.slice(0, eq)
            const v = decodeURIComponent(pair.slice(eq + 1))
            if (k === 'name') file.name = v
            else if (k === 'type') file.type = v
            else if (k === 'size' && v !== '' && !Number.isNaN(Number(v))) file.size = Number(v)
        }
    }
    return file
}

const refsIn = (value: unknown): string[] => {
    if (isLocalFileRef(value)) return [value]
    if (Array.isArray(value)) return value.filter(isLocalFileRef)
    return []
}

/** The local references an entry still carries, per file field, in order, without repeats. */
export const localRefsOf = (entry: LogEntry, fileFields: readonly string[] | undefined): { field: string; ref: string }[] => {
    const out: { field: string; ref: string }[] = []
    if (entry.kind !== 'change' || entry.op === 'delete' || !fileFields?.length) return out
    const seen = new Set<string>()
    for (const field of fileFields) {
        for (const ref of [...refsIn(entry.record?.[field]), ...refsIn(entry.changedFields?.[field])]) {
            if (seen.has(field + '\u0000' + ref)) continue
            seen.add(field + '\u0000' + ref)
            out.push({ field, ref })
        }
    }
    return out
}

const replaced = (value: unknown, uploaded: Record<string, string>): unknown => {
    if (isLocalFileRef(value)) return uploaded[value] ?? value
    if (Array.isArray(value)) return value.map((v) => (isLocalFileRef(v) ? uploaded[v] ?? v : v))
    return value
}

/** `row` with every uploaded reference of the file fields replaced by its stored value. */
export const withStoredFiles = (row: Row | null | undefined, fileFields: readonly string[], uploaded: Record<string, string>): Row | null => {
    if (!row) return row ?? null
    let out: Row | null = null
    for (const field of fileFields) {
        if (!(field in row)) continue
        const next = replaced(row[field], uploaded)
        if (next !== row[field]) {
            out ??= { ...row }
            out[field] = next
        }
    }
    return out ?? row
}

/** The entry with `uploaded` added and its body carrying the stored values (same changeId). */
export const entryWithUploads = (entry: LogEntry, fileFields: readonly string[], uploaded: Record<string, string>): LogEntry => {
    const all = { ...(entry.uploaded ?? {}), ...uploaded }
    return {
        ...entry,
        uploaded: all,
        record: withStoredFiles(entry.record, fileFields, all),
        changedFields: entry.changedFields == null ? entry.changedFields : withStoredFiles(entry.changedFields, fileFields, all),
    }
}

/** How many local references of (dataset, field) the open entries of the log hold: a ticket's `count`. */
export const pendingFileCount = (log: readonly LogEntry[], dataset: string, field: string): number => {
    let n = 0
    for (const e of log) {
        if (e.dataset !== dataset || e.status === 'done' || e.status === 'blocked') continue
        n += localRefsOf(e, [field]).filter((r) => !(e.uploaded && r.ref in e.uploaded)).length
    }
    return n
}

/** Field errors of a file the sync could not upload (protocol.md §6). */
export const FILE_TOO_LARGE = 'This file is too large.'
export const FILE_NOT_ACCEPTED = 'This type of file is not accepted.'
export const FILES_NOT_SUPPORTED = 'Files cannot be uploaded from this device.'
export const FILE_NOT_UPLOADED = 'The file could not be uploaded.'
