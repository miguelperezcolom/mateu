/**
 * The wire shapes of protocol.md §2 and the engine's own records. Types only (erased at runtime),
 * so every platform loads the engine without this file costing anything.
 */
import type { Row } from './offlineSearch.ts'

export type SyncDirection = 'down' | 'up' | 'both'
export type ConflictPolicy = 'server_wins' | 'client_wins' | 'merge_fields' | 'ask'
export type ChangeOp = 'create' | 'update' | 'delete'

/** One dataset of `_offline-manifest`. */
export interface OfflineDataset {
    name: string
    direction: SyncDirection | string
    key: string
    conflicts?: ConflictPolicy | string
    keepForSeconds?: number | null
    refuseStale?: boolean
    keepAfterPush?: boolean
    wipeOnSignOut?: boolean
    maxRecords?: number
    canCreateOffline?: boolean
    fileFields?: string[]
    schema?: string
    /** when the device downloads it: always (default), on an unmetered network, or once asked for */
    preload?: 'always' | 'wifiOnly' | 'onDemand' | string
    /** how many records to expect (for "Ready for offline · 1 234 records") */
    estimatedRecords?: number | null
    /** the REST sources serving it — a YAML page's data (protocol.md §7); null for any other dataset */
    rest?: OfflineRestBinding | null
}

/** The catalogue sources a REST dataset is read and written through (protocol.md §7). */
export interface OfflineRestBinding {
    list: string
    record?: string | null
    create?: string | null
    update?: string | null
    delete?: string | null
    /** the fields free text searches (empty = every text/number field) */
    searchable?: string[]
}

export interface OfflineManifest {
    datasets: OfflineDataset[]
    routes: { route: string; dataset: string }[]
    /** nobody is signed in, and there are datasets this answer leaves out for that alone */
    signedOut?: boolean
}

/** The `change` of `_offline-push`. */
export interface WireChange {
    key: string
    op: ChangeOp
    record: Row | null
    changedFields: Row | null
    baseVersion: unknown
    madeAt: string
    changeId: string
}

export type PushResult =
    | { result: 'accepted'; newVersion?: unknown; stored?: Row | null }
    | { result: 'rejected'; message?: string; fieldErrors?: Record<string, string> }
    | { result: 'conflict'; current?: Row | null; currentVersion?: unknown }

/** `data._offline_pull`. */
export interface PullPage {
    upserts: Row[]
    deletedKeys: string[]
    nextCursor?: string | null
    more?: boolean
    resetRequired?: boolean
    versionField?: string | null
}

/** A non-record request kept for later (today's React Native outbox item, generalised). */
export interface QueuedAction {
    route: string
    consumedRoute?: string
    actionId: string
    serverSideType?: string
    componentState?: Row
    parameters?: Row
    initiatorComponentId?: string
}

export type EntryStatus = 'pending' | 'sending' | 'rejected' | 'conflict' | 'blocked' | 'done'

/** One entry of the change log (protocol.md §4). */
export interface LogEntry {
    seq: number
    changeId: string
    kind: 'change' | 'action'
    dataset: string
    key: string
    op?: ChangeOp
    record?: Row | null
    changedFields?: Row | null
    baseVersion?: unknown
    /** epoch ms */
    madeAt: number
    status: EntryStatus
    /** times it was handed to the transport: an entry ever sent is never coalesced into */
    attempts?: number
    /** a CLIENT_WINS re-send already happened for this entry */
    forced?: boolean
    error?: { message?: string; fieldErrors?: Record<string, string> }
    conflict?: { current?: Row | null; currentVersion?: unknown }
    action?: QueuedAction
    /** local file reference → the `mateu-file:` value it was uploaded as (protocol.md §6): a retry
     *  never uploads a file twice, and the references are released once the change is accepted */
    uploaded?: Record<string, string>
}

export type LocalStatus = 'clean' | 'pending' | 'rejected' | 'conflict'

/** A record as the device keeps it: the current value plus the server version it was edited from. */
export interface StoredRecord {
    dataset: string
    key: string
    record: Row
    /** the last value the server sent (null for a record created here and not yet accepted) */
    base: Row | null
    version?: unknown
    localStatus: LocalStatus
    /** deleted here, the delete not yet accepted: hidden from listings */
    deleted?: boolean
    /** the server's version moved while a local change was pending (pulled value in `serverRecord`) */
    serverChanged?: boolean
    serverRecord?: Row | null
}

/** `data._offline_pack`. */
export interface OfflinePack {
    route: string
    dataset: string
    build?: string
    list: unknown
    view?: unknown
    edit?: unknown
    create?: unknown
    templateId: string
    /** the field a record is titled by online (its `toString()` / `name()` returns it), when one is */
    titleField?: string | null
    searchable?: string[]
    filters?: { fieldId: string; dataType?: string; stereotype?: string; options?: unknown[] }[]
    offlineActions?: string[]
    indexFields?: string[]
    /** field → offline search type, when the wire FormFieldDto cannot say it (`booleanPrimitive`,
     *  `integerPrimitive`: Java primitives, whose default filter value counts as unset) — wins over
     *  the type read off `filters` */
    fieldTypes?: Record<string, string>
    /** field → the local dataset that answers its lookup / options search */
    lookups?: Record<string, string | OfflineLookup>
}

/** A lookup the pack names with more detail than the dataset alone (tolerated for later). */
export interface OfflineLookup {
    dataset: string
    labelField?: string
    searchable?: string[]
}
