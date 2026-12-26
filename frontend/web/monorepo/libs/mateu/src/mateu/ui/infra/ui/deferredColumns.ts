/**
 * The cells of a listing's columns that load after the rows (`GridColumn.load`, Mateu 3.5): one
 * controller per listing view, shared by every web renderer (Vaadin, Aura, Primer, SLDS, UI5).
 * It owns the {@link CellQueue}, turns the rows on screen into requests by the frozen rules of
 * deferredParts.ts, and tells the renderer — once per frame at most, never once per cell — that
 * some cells changed, so it can repaint them in place (`grid.requestContentUpdate()`, a store
 * update), keeping the rows, their selection and the scroll where they are.
 *
 * No DOM, no Lit: the renderer gives the I/O (a direct fetch, the proxied `__restfetch__`) and a
 * scheduler; tests drive it with plain functions.
 */
import {
    answerOfFetch, batchCallParameters, batchCellValue, batchIdsOf, batchKeyOf, batchRowKeyOf, batchTemplateOf,
    CellQueue, cellCallParameters, type LoadSlots, cellKeyOf, cellValueOf, countsAsStateChange, Generation, matchBatch,
    matchProxiedBatch, readsOf, StaleGuard,
    type CellAnswer, type LoadDto, type LoadSource, type StateChangeOrigin,
} from './deferredParts.ts'

/** Dispatched (bubbling) by a listing's table to ask its listing to fetch the rows again. */
export const LISTING_RELOAD_EVENT = 'mateu-listing-reload'

/**
 * Dispatched on `window` by a page when one of its actions succeeded (`detail.actionId`): the
 * listings whose columns name it in `reloadAfter` load those cells again.
 */
export const ACTION_SUCCEEDED_EVENT = 'mateu-action-succeeded'

/** Whether any column's request reads the page's state (`${state.…}`): a state change rekeys it. */
export const columnsReadState = (columns: readonly LoadedColumnDef[]): boolean =>
    columns.some((c) => JSON.stringify([c.load.source ?? null, c.load.batch ?? null, c.load.reads ?? null]).includes('state.'))

/** A column with a `load`, as the renderer knows it. */
export interface LoadedColumnDef {
    id: string
    load: LoadDto
}

/** What a cell shows now. */
export type CellView =
    | { kind: 'loading' }
    | { kind: 'value', value: unknown }
    | { kind: 'failed', message: string }
    | { kind: 'refused', message: string }
    | { kind: 'stale', message: string }

/** What a direct fetch answered: the raw JSON, or an error carrying the HTTP status (0 = transport). */
export type DirectFetch = (source: LoadSource, row: Record<string, unknown> | null, ids: string | null) => Promise<unknown>
/** What a proxied call answered: the HTTP status and the increment's appData. */
export type ProxiedFetch = (parameters: Record<string, unknown>) => Promise<{ http: number, appData: Record<string, unknown> | null }>

export interface DeferredColumnsOptions {
    listingId: string
    columns: LoadedColumnDef[]
    /** The resolved source of a column's load (catalogue entry under the inline fields). */
    resolve: (source: LoadSource) => LoadSource
    /** Renders one template for a row (url-aware where it is a url); `${ids}` is handled here. */
    render: (template: string, row: Record<string, unknown> | null) => string
    state: () => Record<string, unknown>
    direct: DirectFetch
    proxied: ProxiedFetch
    /** Some cells changed: repaint them in place. Called at most once per `schedule` tick. */
    onChange: () => void
    /** Refetch the listing's rows (a stale answer, at most once by itself; the user's Reload). */
    reloadRows: () => void
    /** A row's id for solo keys (unique on the page). */
    rowIdOf: (row: Record<string, unknown>, index: number) => string
    schedule?: (run: () => void) => void
    limit?: number
    timeoutMs?: number
    /** The page's load slots, shared with its parts and other listings (none: this listing's own limit only). */
    slots?: LoadSlots
}

const statusOf = (e: unknown): number => {
    const s = (e as { status?: unknown })?.status
    return typeof s === 'number' ? s : 0
}
const messageOf = (e: unknown): string => {
    const d = (e as { detail?: unknown })?.detail
    if (typeof d === 'string' && d) return d
    return e instanceof Error ? e.message : String(e)
}

/** A direct fetch's outcome as a CellAnswer: a 401/403 from the service is `refused` (it answers the user). */
export async function directAnswer(run: () => Promise<unknown>): Promise<CellAnswer> {
    try {
        return { ok: true, value: await run() }
    } catch (e) {
        const status = statusOf(e)
        if (status === 401 || status === 403) return { ok: false, refused: true, message: 'Not available.' }
        return { ok: false, refused: false, message: messageOf(e) }
    }
}

export class DeferredColumns {
    private readonly o: DeferredColumnsOptions
    private readonly queue: CellQueue
    private readonly generation = new Generation()
    private readonly stale = new StaleGuard()
    /** key → how to ask for it (set when a row is wanted) */
    private readonly requests = new Map<string, () => Promise<CellAnswer>>()
    /** a batch key's matched map, once answered */
    private readonly batches = new Map<string, Map<string, unknown> | null>()
    private rows: Record<string, unknown>[] = []
    private keys = new Map<Record<string, unknown>, Map<string, string>>()
    private batchKeys = new Map<string, string>()
    private pending = false
    private disposed = false

    constructor(options: DeferredColumnsOptions) {
        this.o = options
        this.queue = new CellQueue((key) => this.requests.get(key)?.() ?? Promise.resolve({ ok: false, refused: false, message: 'gone' }),
            (key, answer) => this.answered(key, answer), options.limit, options.timeoutMs, options.slots,
            (key) => this.isCurrent(key))
    }

    /** Whether a column loads after the rows. */
    has(columnId: string): boolean {
        return this.o.columns.some((c) => c.id === columnId)
    }

    /**
     * The rows on screen, in order (the visible ones first): called whenever the listing's rows
     * were fetched (a page, a search, a reload). Everything known is forgotten (fresh seals) and the
     * cells are asked for again, the first rows first.
     */
    setRows(rows: readonly Record<string, unknown>[]): void {
        if (this.disposed) return
        this.queue.reset()
        this.generation.next()
        this.requests.clear()
        this.batches.clear()
        this.rows = rows.filter((r) => r && typeof r === 'object')
        this.rekey()
    }

    /** The page state changed: only a change by the user or the server can change a request. */
    stateChanged(origin: StateChangeOrigin): void {
        if (this.disposed || !countsAsStateChange(origin)) return
        this.generation.next()
        this.rekey()
    }

    /** An action succeeded: a column naming it in `reloadAfter` loads again. */
    actionSucceeded(actionId: string): void {
        if (this.o.columns.some((c) => c.load.reloadAfter?.includes(actionId))) this.setRows(this.rows)
    }

    /** What the cell of this row and column shows now. */
    cell(row: Record<string, unknown>, columnId: string): CellView {
        const column = this.o.columns.find((c) => c.id === columnId)
        if (!column) return { kind: 'value', value: row?.[columnId] }
        const batchKey = this.batchKeys.get(columnId)
        const key = column.load.batch ? batchKey : this.keys.get(row)?.get(columnId)
        if (!key) return { kind: 'loading' }
        const answer = this.queue.known(key)
        if (!answer) return { kind: 'loading' }
        if (!answer.ok) {
            if (answer.stale) return { kind: 'stale', message: answer.message }
            return answer.refused ? { kind: 'refused', message: answer.message } : { kind: 'failed', message: answer.message }
        }
        const resolved = this.o.resolve((column.load.batch?.source ?? column.load.source)!)
        if (column.load.batch) {
            const matched = this.batches.get(key)
            if (!matched) return { kind: 'failed', message: 'Not a list.' }
            return { kind: 'value', value: batchCellValue(matched, row, batchRowKeyOf(column.load.batch)) }
        }
        return { kind: 'value', value: cellValueOf(answer.value, resolved) }
    }

    /** Retry a failed cell (a batch retries the whole page). */
    retry(row: Record<string, unknown>, columnId: string): void {
        const column = this.o.columns.find((c) => c.id === columnId)
        if (!column) return
        const key = column.load.batch ? this.batchKeys.get(columnId) : this.keys.get(row)?.get(columnId)
        if (key) this.queue.retry(key)
        this.changed()
    }

    /** The user's Reload after a stale answer: re-arms the automatic one and refetches the rows. */
    userReload(): void {
        this.stale.userReloaded()
        this.o.reloadRows()
    }

    dispose(): void {
        this.disposed = true
        this.queue.dispose()
    }

    private rekey(): void {
        const state = this.o.state()
        const wanted: string[] = []
        this.keys = new Map()
        this.batchKeys = new Map()
        // a batch is one request per page: asked first
        for (const column of this.o.columns) {
            if (!column.load.batch || !this.rows.length) continue
            const resolved = this.o.resolve(column.load.batch.source)
            const key = batchKeyOf(this.o.listingId, column.id, column.load, resolved, this.rows, state,
                (t) => this.o.render(t, null), this.generation.value)
            this.batchKeys.set(column.id, key)
            if (!this.requests.has(key)) this.requests.set(key, this.batchRequest(column, resolved, key))
            wanted.push(key)
        }
        // then row by row, the first rows (the visible ones) first
        const cellColumns = this.o.columns.filter((c) => !c.load.batch && c.load.source)
            .map((c) => ({ column: c, resolved: this.o.resolve(c.load.source!) }))
        this.rows.forEach((row, index) => {
            const byColumn = new Map<string, string>()
            this.keys.set(row, byColumn)
            for (const { column, resolved } of cellColumns) {
                const key = cellKeyOf(this.o.listingId, column.id, column.load, resolved, row, this.o.rowIdOf(row, index), state,
                    (t) => this.o.render(t, row), this.generation.value)
                byColumn.set(column.id, key)
                if (!this.requests.has(key)) this.requests.set(key, this.cellRequest(column, resolved, row))
                wanted.push(key)
            }
        })
        this.queue.want(wanted)
        this.changed()
    }

    /** Whether a key is one the rows on screen ask for now (a queued one the state moved past is not sent). */
    private isCurrent(key: string): boolean {
        for (const k of this.batchKeys.values()) if (k === key) return true
        for (const byColumn of this.keys.values()) for (const k of byColumn.values()) if (k === key) return true
        return false
    }

    private cellRequest(column: LoadedColumnDef, resolved: LoadSource, row: Record<string, unknown>): () => Promise<CellAnswer> {
        if (!resolved.proxy) return () => directAnswer(() => this.o.direct(resolved, row, null))
        const { reads } = readsOf(column.load, resolved)
        const parameters = cellCallParameters(this.o.listingId, column.id, row, reads)
        return () => this.o.proxied(parameters).then(({ http, appData }) => answerOfFetch(http, appData), (e) => answerOfFetch(statusOf(e) || 500, null))
    }

    private batchRequest(column: LoadedColumnDef, resolved: LoadSource, key: string): () => Promise<CellAnswer> {
        const batch = { ...column.load.batch!, source: resolved }
        const rows = this.rows
        if (!resolved.proxy) {
            const ids = batchIdsOf(rows, batchRowKeyOf(batch))
            return async () => {
                const answer = await directAnswer(() => this.o.direct(resolved, null, ids))
                if (answer.ok) {
                    const matched = matchBatch(answer.value, batch)
                    this.batches.set(key, matched)
                    if (!matched) return { ok: false, refused: false, message: 'Not a list.' }
                }
                return answer
            }
        }
        const { reads } = readsOf(column.load, resolved)
        const parameters = batchCallParameters(this.o.listingId, column.id, rows, reads)
        return async () => {
            let answer: CellAnswer
            try {
                const { http, appData } = await this.o.proxied(parameters)
                answer = answerOfFetch(http, appData)
            } catch (e) {
                answer = answerOfFetch(statusOf(e) || 500, null)
            }
            if (answer.ok) {
                const matched = matchProxiedBatch(answer.value)
                this.batches.set(key, matched)
                if (!matched) return { ok: false, refused: false, message: 'Not a load answer.' }
            }
            return answer
        }
    }

    private answered(_key: string, answer: CellAnswer): void {
        if (!answer.ok && answer.stale && this.stale.autoReload()) this.o.reloadRows()
        this.changed()
    }

    private changed(): void {
        if (this.pending || this.disposed) return
        this.pending = true
        const schedule = this.o.schedule ?? ((run) => queueMicrotask(run))
        schedule(() => {
            this.pending = false
            if (!this.disposed) this.o.onChange()
        })
    }
}

/** The top-level row fields a column's load reads (`row.customer.id` → `customer`), its batch row key included. */
export function rowFieldsReadBy(load: LoadDto | null | undefined): string[] {
    if (!load) return []
    const source = load.batch?.source ?? load.source
    const reads = source ? readsOf(load, source).reads : []
    const fields = reads.filter((r) => r.startsWith('row.')).map((r) => r.slice(4).split('.')[0])
    if (load.batch) fields.push(batchRowKeyOf(load.batch).split('.')[0])
    return [...new Set(fields)]
}

/** The `${ids}` of a direct batch, inserted raw into a template rendered otherwise as usual. */
export const renderWithIds = (template: string, ids: string, render: (t: string) => string): string =>
    batchTemplateOf(template, ids, render)
