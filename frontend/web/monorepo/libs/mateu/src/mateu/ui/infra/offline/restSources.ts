/**
 * Definition-only YAML pages offline (protocol.md §7): a page's calls of REST sources that a dataset
 * binds (`rest: {list, record, create, update, delete}` in `offline.yaml`) answered from the device's
 * copy — a read searched with §3's rules, a write turned into a change of the log. The interceptor
 * `createOfflineRestInterceptor` is what a platform registers with `registerRestSourceInterceptor`
 * (libs/mateu `infra/http/restInterceptor.ts`); React Native's `restFetch` calls the same hook.
 *
 * Pure and portable (React Native loads it as it is): relative imports only.
 */
import { recordLocalChange, type LocalChangePorts } from './localChanges.ts'
import { offlineSearch, type OfflineCriterion, type OfflineFieldType, type OfflineQuery, type OfflineSearchSpec, type Row } from './offlineSearch.ts'
import type { OfflineStore } from './offlineStore.ts'
import type { OfflineDataset, OfflineRestBinding, StoredRecord } from './types.ts'

/** What a source does for its dataset. */
export type RestRole = 'list' | 'record' | 'create' | 'update' | 'delete'

/** A source name bound to a dataset. */
export interface BoundRestSource {
    dataset: OfflineDataset
    binding: OfflineRestBinding
    role: RestRole
}

/** One call of a catalogue source (the shape of `RestSourceCall` in restInterceptor.ts). */
export interface RestCall {
    ref: string
    method: string
    url?: string
    state: Row
    itemsPath?: string
    totalPath?: string | null
    proxied: boolean
    template?: { url?: string; body?: string }
}

/** A local answer that stands for an HTTP refusal (a record the copy does not hold → 404). */
export class OfflineRestError extends Error {
    readonly status: number
    readonly detail: string | undefined
    constructor(status: number, detail?: string) {
        super(`Offline answer: ${status}`)
        this.name = 'OfflineRestError'
        this.status = status
        this.detail = detail
    }
}

const ROLES: RestRole[] = ['list', 'record', 'create', 'update', 'delete']

/** Every source name a dataset's REST binding uses → the dataset and the role (first binding wins). */
export const restBindingsOf = (datasets: readonly OfflineDataset[]): Map<string, BoundRestSource> => {
    const out = new Map<string, BoundRestSource>()
    for (const dataset of datasets) {
        const binding = dataset.rest
        if (!binding) continue
        for (const role of ROLES) {
            const name = binding[role]
            if (typeof name === 'string' && name !== '' && !out.has(name)) out.set(name, { dataset, binding, role })
        }
    }
    return out
}

/** The `${state.x}` names a template reads (`state.x`, `state?.x`, `state['x']`). */
export const templateVariables = (...templates: (string | undefined | null)[]): string[] => {
    const out: string[] = []
    const add = (name: string) => { if (!out.includes(name)) out.push(name) }
    for (const template of templates) {
        if (!template) continue
        for (const m of template.matchAll(/\bstate\s*(?:\?\.|\.)\s*([A-Za-z_$][\w$]*)/g)) add(m[1])
        for (const m of template.matchAll(/\bstate\s*(?:\?\.)?\[\s*['"]([^'"]+)['"]\s*\]/g)) add(m[1])
    }
    return out
}

const RESERVED = new Set(['searchText', 'page', 'size', 'sort'])

const blank = (v: unknown) => v === null || v === undefined || (typeof v === 'string' && v.trim() === '')

/** The records' field types, read off their values (a map dataset carries no declared types). */
export const fieldTypesOfRecords = (records: readonly Row[]): Record<string, OfflineFieldType> => {
    const out: Record<string, OfflineFieldType> = {}
    for (const record of records) {
        for (const [field, value] of Object.entries(record)) {
            if (value === null || value === undefined) continue
            const type: OfflineFieldType = typeof value === 'boolean' ? 'boolean'
                : typeof value === 'number' ? (Number.isInteger(value) ? 'integer' : 'number')
                    : typeof value === 'string' ? 'string' : 'object'
            const was = out[field]
            if (was === undefined || type === 'string' || (was === 'integer' && type === 'number')) out[field] = type
        }
    }
    return out
}

/**
 * The search a `list` call makes, read off the state it was resolved with: `searchText`, `page`,
 * `size`, `sort`, and every other `${state.x}` the source's templates name as a filter — `x_from` /
 * `x_to` → between / gte / lte on `x`, a list value → `in`, anything else a plain filter (a string
 * field by containment, the rest by equality). A blank value is unset.
 */
export const restQueryOf = (call: Pick<RestCall, 'state' | 'template'>): OfflineQuery => {
    const state = call.state ?? {}
    const filters: Row = {}
    const criteria: OfflineCriterion[] = []
    const ranges = new Map<string, { from?: unknown; to?: unknown }>()
    for (const name of templateVariables(call.template?.url, call.template?.body)) {
        if (RESERVED.has(name)) continue
        const value = state[name]
        const range = /^(.*)_(from|to)$/.exec(name)
        if (range) {
            const bounds = ranges.get(range[1]) ?? {}
            if (!blank(value)) bounds[range[2] as 'from' | 'to'] = value
            ranges.set(range[1], bounds)
            continue
        }
        if (Array.isArray(value)) {
            const values = value.filter((v) => !blank(v))
            if (values.length > 0) criteria.push({ field: name, operator: 'in', values })
            continue
        }
        if (!blank(value)) filters[name] = value
    }
    for (const [field, { from, to }] of ranges) {
        if (from !== undefined && to !== undefined) criteria.push({ field, operator: 'between', values: [from, to] })
        else if (from !== undefined) criteria.push({ field, operator: 'gte', values: [from] })
        else if (to !== undefined) criteria.push({ field, operator: 'lte', values: [to] })
    }
    const rawSort = Array.isArray(state['sort']) ? (state['sort'] as Row[]) : []
    const sort = rawSort
        .filter((s) => s && typeof s === 'object')
        .map((s) => ({ field: String(s['fieldId'] ?? s['field'] ?? ''), direction: String(s['direction'] ?? 'ascending') }))
    const number = (v: unknown, fallback: number) => {
        const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN
        return Number.isFinite(n) ? n : fallback
    }
    return {
        searchText: typeof state['searchText'] === 'string' ? state['searchText'] : '',
        filters,
        criteria,
        sort,
        page: number(state['page'], 0),
        size: number(state['size'], 0),
    }
}

/** `value` placed at a dot path of a new object (`content` → `{content: value}`); blank = value itself. */
const atPath = (target: Row, path: string, value: unknown): void => {
    const parts = path.split('.')
    let node = target
    for (const part of parts.slice(0, -1)) {
        if (typeof node[part] !== 'object' || node[part] === null) node[part] = {}
        node = node[part] as Row
    }
    node[parts[parts.length - 1]] = value
}

const visible = (records: StoredRecord[]): Row[] => records.filter((r) => !r.deleted).map((r) => r.record)

/** The answer of a `list` call: the endpoint's shape, rows at `itemsPath`, the total at `totalPath`. */
export const answerRestList = (bound: BoundRestSource, call: RestCall, records: StoredRecord[]): unknown => {
    const rows = visible(records)
    const fields = fieldTypesOfRecords(rows)
    const searchable = bound.binding.searchable && bound.binding.searchable.length > 0
        ? bound.binding.searchable
        : Object.entries(fields).filter(([, t]) => t === 'string' || t === 'integer' || t === 'number').map(([f]) => f)
    const spec: OfflineSearchSpec = { fields, searchable }
    const paged = !!call.totalPath
    const query = restQueryOf(call)
    // without a total the endpoint answers the collection and the listing pages it itself
    const result = offlineSearch(rows, paged ? query : { ...query, page: 0, size: 0 }, spec)
    if (!call.itemsPath) return result.rows
    const out: Row = {}
    atPath(out, call.itemsPath, result.rows)
    if (paged) atPath(out, call.totalPath as string, result.total)
    return out
}

const keyOf = (bound: BoundRestSource, state: Row): string | null => {
    const value = state[bound.dataset.key || 'id']
    return blank(value) ? null : String(value)
}

/** The fields of `state` a write sends: what its templates name, else every state key but `_…`. */
const writtenFields = (call: RestCall, known: Row | null): Row => {
    const state = call.state ?? {}
    const named = templateVariables(call.template?.url, call.template?.body).filter((n) => n in state)
    const out: Row = {}
    const keys = named.length > 0
        ? named
        : Object.keys(state).filter((k) => !k.startsWith('_') && k !== 'crud_selected_items' && !RESERVED.has(k)
            && (known === null || k in known))
    for (const k of keys) out[k] = state[k]
    return out
}

export interface OfflineRestPorts extends LocalChangePorts {
    store: OfflineStore
}

/**
 * The local answer of `call`, a call of a source `bound` names: a read from the copy, a write
 * recorded as a change (store + log, one transaction).
 */
export const answerRestCall = async (ports: OfflineRestPorts, bound: BoundRestSource, call: RestCall): Promise<unknown> => {
    const { store } = ports
    const dataset = bound.dataset
    switch (bound.role) {
        case 'list':
            return answerRestList(bound, call, await store.getRecords(dataset.name))
        case 'record': {
            const key = keyOf(bound, call.state)
            const stored = key === null ? null : await store.getRecord(dataset.name, key)
            if (!stored || stored.deleted) throw new OfflineRestError(404)
            return { ...stored.record }
        }
        case 'create': {
            const record = writtenFields(call, null)
            const keyField = dataset.key || 'id'
            if (blank(record[keyField])) delete record[keyField]
            const { key } = await recordLocalChange(ports, dataset, { op: 'create', record })
            return { ...record, [keyField]: key }
        }
        case 'update': {
            const key = keyOf(bound, call.state)
            const stored = key === null ? null : await store.getRecord(dataset.name, key)
            if (!stored || stored.deleted) throw new OfflineRestError(404)
            const record = { ...stored.record, ...writtenFields(call, stored.record), [dataset.key || 'id']: stored.record[dataset.key || 'id'] ?? key }
            await recordLocalChange(ports, dataset, { op: 'update', key: stored.key, record })
            return record
        }
        case 'delete': {
            const key = keyOf(bound, call.state)
            const stored = key === null ? null : await store.getRecord(dataset.name, key)
            if (!stored || stored.deleted) return null // already gone here: the wish holds
            await recordLocalChange(ports, dataset, { op: 'delete', key: stored.key })
            return null
        }
    }
}

/** Whether a failed online call means "no connection" (answer locally) rather than a refusal. */
export const isConnectionFailure = (error: unknown): boolean => {
    if (error === null || typeof error !== 'object') return false
    const e = error as { status?: unknown; name?: unknown }
    if (e.status === 0) return true
    return e.name === 'TypeError' || e.name === 'AbortError' || e.name === 'TimeoutError'
}

export interface OfflineRestInterceptorPorts extends OfflineRestPorts {
    /** the datasets of the manifest (a function: it changes with the next sync) */
    datasets: () => readonly OfflineDataset[]
    /** connectivity is down: answer at once, without trying (absent = always try) */
    isOffline?: () => boolean
    /** whether a failed online call is a connection failure (default {@link isConnectionFailure}) */
    fallsBack?: (error: unknown) => boolean
}

const writes = (role: RestRole) => role === 'create' || role === 'update' || role === 'delete'

const pushes = (dataset: OfflineDataset) => String(dataset.direction).toLowerCase() !== 'down'

/**
 * The interceptor of every catalogue source call (`registerRestSourceInterceptor`): a call of a
 * source no dataset binds goes `online()` untouched; one a dataset binds is answered locally while
 * connectivity is down, or when `online()` fails as a connection failure — any other failure (the
 * endpoint's 4xx) is the endpoint's answer and is rethrown. A record with a change not yet synced is
 * answered from the copy even online (it is what the user last saw, and the server may not hold it
 * yet). Writes of a DOWN dataset are never recorded.
 */
export const createOfflineRestInterceptor = (ports: OfflineRestInterceptorPorts) =>
    async (call: RestCall, online: () => Promise<unknown>): Promise<unknown> => {
        const bound = restBindingsOf(ports.datasets()).get(call.ref)
        if (!bound || (writes(bound.role) && !pushes(bound.dataset))) return online()
        const local = () => answerRestCall(ports, bound, call)
        if (ports.isOffline?.()) return local()
        if (bound.role === 'record') {
            const key = keyOf(bound, call.state)
            const stored = key === null ? null : await ports.store.getRecord(bound.dataset.name, key)
            if (stored && stored.localStatus !== 'clean') return local()
        }
        try {
            return await online()
        } catch (error) {
            if ((ports.fallsBack ?? isConnectionFailure)(error)) return local()
            throw error
        }
    }
