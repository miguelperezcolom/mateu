/**
 * Parts that load after the page (Mateu 3.4): the CONTRACT every renderer follows, as one pure
 * module. Any part (a card, a key figure, a section, a tab, a field) and any listing column may
 * declare `load:`. The page is shown without it; the part shows a placeholder, then its content.
 * Each part has its own error with Retry (or a refusal, without Retry), and its own guard against
 * late answers; one part failing never touches another.
 *
 * What lives here (and is pinned by conformance/client/deferred-parts.json and
 * deferred-placeholder.json): the shape of `load` on the wire and its checks, the request key
 * (dedupe and "reload when the request changes"), turns, the merge of a late answer against what
 * the user typed, the save gate, the placeholder a part shows, the cell queue (visible first, at
 * most {@link MAX_CONCURRENT_CELLS} at a time, equal requests once), batch matching, and the
 * proxied cell call's parameters and seal origin.
 *
 * What does NOT live here (each renderer's own, with its existing pieces): drawing the placeholder
 * (mateu-skeleton and its kin), fetching (the direct leg and the `__restfetch__` proxied leg),
 * rendering `${…}` templates (source-templates.json), the 400 ms placeholder delay, and updating
 * one cell without redrawing the list.
 *
 * Loads under `node --experimental-strip-types` (React Native, the TS backend tests): relative
 * `.ts` imports only, no enums, no DOM.
 */

// ── the wire ────────────────────────────────────────────────────────────────────────────────

/** A REST source as the wire already carries it (RestDataSourceDto), with what a load reads. */
export interface LoadSource {
    ref?: string | null
    url?: string | null
    method?: string | null
    headers?: Record<string, string> | null
    body?: string | null
    itemsPath?: string | null
    valuePath?: string | null
    proxy?: boolean
}

export type LoadWhen = 'afterPaint' | 'shown'
export type PlaceholderKind = 'skeleton' | 'spinner' | 'none'

/**
 * `load` on a component (ClientSideComponentDto.load) or on a listing column (GridColumnDto.load).
 * Exactly one of `source` and `action`. A column takes `source` (and `batch`), never `action` or
 * `into`. Every field is optional on the wire; {@link problemOfLoad} says what is wrong.
 */
export interface LoadDto {
    /** A REST source (catalogue `ref` or inline), direct or proxied. */
    source?: LoadSource | null
    /** A server action of the page's view model; its answer's state fills the `into` keys. */
    action?: string | null
    /** Where in a source's answer the value is (dot path); none = the whole answer. Parts only. */
    resultPath?: string | null
    /** The state keys the answer fills; default the part's id. Parts only. */
    into?: string[] | null
    /** When it is asked for: after the page is painted (default), or when the part is shown. */
    on?: LoadWhen | null
    /** What the part shows while it loads: a skeleton (default), a spinner, or nothing. */
    placeholder?: PlaceholderKind | null
    /** How many lines / cards / rows the skeleton draws (the author's hint); default by shape. */
    placeholderCount?: number | null
    /** Action ids after whose success the part loads again (besides its own request changing). */
    reloadAfter?: string[] | null
    /** Columns only: ONE call per page; `${ids}` in its templates is the page's distinct key values. */
    batch?: LoadBatch | null
    /**
     * Columns only, written by the server: the row fields the column's source reads (its
     * `${row.x}` placeholders, after resolving a catalogue `ref`, plus a batch's key). A proxied
     * catalogue source's url need not reach the browser, so the browser keys and sends cells by
     * these, never by parsing a url it may not have. Absent: {@link rowReadsOf} of the source.
     */
    reads?: string[] | null
}

export interface LoadBatch {
    source: LoadSource
    /** The row field whose values go into `${ids}`, and the answer item field they are matched by. */
    key: string
    /** Where the answer's list is (dot path); none = the answer is the list. */
    itemsPath?: string | null
    /** The value of an item for the cell (dot path); none = the whole item. */
    valuePath?: string | null
}

/** The most cell requests in flight at once, per listing. */
export const MAX_CONCURRENT_CELLS = 6
/** A part's own request that changes is asked for again after this quiet time. */
export const RELOAD_DEBOUNCE_MS = 300
/** The prefix of a proxied column cell's seal origin (see {@link columnSealOrigin}). */
export const COLUMN_SEAL_ORIGIN = '_column:'
/** `__restfetch__` source kinds of a load (the rows of a listing are `rows`, options `options`). */
export const LOAD_SOURCE_KIND = { part: 'part', cell: 'cell', cellBatch: 'cellBatch' } as const

/**
 * What is wrong with a `load`, in one sentence; null when nothing is. Validators say it at
 * authoring time; a renderer that meets one shows the part's error (no request) and warns once.
 */
export function problemOfLoad(load: unknown, where: 'part' | 'column'): string | null {
    if (!load || typeof load !== 'object' || Array.isArray(load)) return 'load must be an object.'
    const l = load as LoadDto
    const hasSource = !!l.source && typeof l.source === 'object'
    const hasAction = typeof l.action === 'string' && l.action.trim() !== ''
    if (hasSource && hasAction) return 'load takes a source or an action, not both.'
    if (where === 'column') {
        if (hasAction) return 'A column loads from a source, not an action.'
        if (l.into !== undefined && l.into !== null) return 'A column has no into: its value is the cell.'
        if (l.resultPath !== undefined && l.resultPath !== null) return 'A column reads its value with source.valuePath, not resultPath.'
        if (!hasSource && !l.batch) return 'A column load needs a source or a batch.'
        if (l.batch && (typeof l.batch.key !== 'string' || !l.batch.key || !l.batch.source)) return 'batch needs a source and a key.'
    } else {
        if (!hasSource && !hasAction) return 'load needs a source or an action.'
        if (l.batch !== undefined && l.batch !== null) return 'Only a column takes batch.'
        if (l.into !== undefined && l.into !== null
            && (!Array.isArray(l.into) || l.into.length === 0 || l.into.some((k) => typeof k !== 'string' || !k))) {
            return 'into is a list of state keys.'
        }
    }
    if (l.reads !== undefined && l.reads !== null) {
        if (where !== 'column') return 'Only a column takes reads.'
        if (!Array.isArray(l.reads) || l.reads.some((k) => typeof k !== 'string' || !k)) return 'reads is a list of row fields.'
    }
    if (l.on !== undefined && l.on !== null && l.on !== 'afterPaint' && l.on !== 'shown') return 'on is afterPaint or shown.'
    if (l.placeholder !== undefined && l.placeholder !== null
        && l.placeholder !== 'skeleton' && l.placeholder !== 'spinner' && l.placeholder !== 'none') {
        return 'placeholder is skeleton, spinner or none.'
    }
    return null
}

/** The state keys a part's answer fills. */
export function intoKeys(load: LoadDto, partId: string): string[] {
    return Array.isArray(load.into) && load.into.length ? load.into : [partId]
}

// ── the request ─────────────────────────────────────────────────────────────────────────────

/** Renders one `${…}` template in the part's scope (each renderer's own, source-templates.json). */
export type RenderTemplate = (template: string) => string

/**
 * The key of a part's request: equal keys are one request (dedupe, the cache), and a key that
 * changes is the only thing besides `reloadAfter` that loads a part again. A source's key is its
 * method, rendered url, rendered headers (sorted) and rendered body, plus its proxy flag and ref;
 * an action's is its id (its request is the page's state, which never reloads it by itself).
 */
export function requestKeyOf(load: LoadDto, render: RenderTemplate): string {
    if (typeof load.action === 'string' && load.action) return 'action|' + load.action
    const source = load.source ?? load.batch?.source ?? {}
    return sourceKey(source, render)
}

export function sourceKey(source: LoadSource, render: RenderTemplate): string {
    const headers = source.headers && typeof source.headers === 'object'
        ? Object.keys(source.headers).sort().map((k) => k + ':' + render(String(source.headers![k]))).join('\n')
        : ''
    return [
        source.proxy ? 'proxy' : 'direct',
        source.ref ?? '',
        (source.method ?? 'GET').toUpperCase(),
        render(source.url ?? ''),
        headers,
        source.body ? render(source.body) : '',
    ].join('|')
}

/**
 * Whether a part loads again: its request key changed (after {@link RELOAD_DEBOUNCE_MS} of quiet,
 * the renderer's timer), or an action named in `reloadAfter` succeeded. Nothing else reloads it:
 * not the user's other writes, not a re-render. A reload keeps the old content (under a small
 * spinner); it never goes back to the placeholder.
 */
export function reloads(load: LoadDto, previousKey: string | null, nextKey: string, succeededAction?: string | null): boolean {
    if (previousKey !== null && previousKey !== nextKey) return true
    return !!succeededAction && Array.isArray(load.reloadAfter) && load.reloadAfter.includes(succeededAction)
}

// ── turns: late answers ─────────────────────────────────────────────────────────────────────

/**
 * One counter per part (or cell): each request takes a turn; an answer whose turn is not the
 * latest is dropped. The renderer also drops answers for a view no longer on screen
 * (staleViewGuard) and for a listing page or search no longer shown.
 */
export class Turns {
    private latest = 0
    next(): number {
        return ++this.latest
    }
    isLatest(turn: number): boolean {
        return turn === this.latest
    }
}

// ── a column's cell: the source, its key, its value ─────────────────────────────────────────

/**
 * A source with its catalogue entry applied: the entry's fields, then the inline ones over them.
 * Every key, read and request of a load is computed on the resolved source. A `ref` the page's
 * catalogue does not have resolves to the inline fields alone.
 */
export function resolveSource(source: LoadSource, catalogue: Readonly<Record<string, LoadSource>> | null | undefined): LoadSource {
    const entry = source.ref && catalogue && Object.prototype.hasOwnProperty.call(catalogue, source.ref) ? catalogue[source.ref] : null
    if (!entry) return source
    const out: Record<string, unknown> = { ...entry }
    for (const [k, v] of Object.entries(source)) if (v !== undefined && v !== null) out[k] = v
    return out as LoadSource
}

/** The row fields a column's cell depends on: the server's `reads`, else the resolved source's. */
export function cellReadsOf(load: LoadDto, resolved: LoadSource): string[] {
    if (Array.isArray(load.reads)) return load.reads.filter((k) => typeof k === 'string' && k !== '')
    return rowReadsOf(resolved)
}

/**
 * The key of one cell's request, which the {@link CellQueue} dedupes and caches by. It holds the
 * request's RAW answer: each cell then applies its own column's `valuePath` ({@link cellValueOf}),
 * so two columns on one url share the request but not the value.
 * - Direct: `direct|` + the resolved source's {@link sourceKey}, its templates rendered for the
 *   row; shared by every column and row that renders the same request.
 * - Proxied: `proxy|<listingId>.<columnId>|<ref>|` + the row's read values (keyText, in
 *   `reads` order, `\u0000`-joined): one column's only, since the seal and `_sourceId` are that
 *   column's and sharing would skip the other column's check; and it never needs the url.
 */
export function cellKeyOf(listingId: string, columnId: string, load: LoadDto, resolved: LoadSource,
    row: Record<string, unknown>, render: RenderTemplate): string {
    if (resolved.proxy) {
        const values = cellReadsOf(load, resolved).map((k) => keyText(row?.[k]) ?? '')
        return ['proxy', `${listingId}.${columnId}`, resolved.ref ?? '', values.join('\u0000')].join('|')
    }
    return 'direct|' + sourceKey(resolved, render)
}

/** A cell's value from its request's raw answer: the column source's `valuePath`; missing = null. */
export function cellValueOf(rawAnswer: unknown, resolved: LoadSource): unknown {
    const v = pathOf(rawAnswer, resolved.valuePath)
    return v === undefined ? null : v
}

// ── the merge: a late answer against what the user typed ────────────────────────────────────

export interface MergeInput {
    /** The part's state as it is now. */
    state: Record<string, unknown>
    /** The clean baseline (what a save compares against). */
    baseline: Record<string, unknown>
    /** The answer: a source's body, or an action answer's state for this part. */
    answer: unknown
    /** Where the value is in a source's answer (dot path). Not for an action's answer. */
    resultPath?: string | null
    into: string[]
    /** Keys the user changed since the request was made: never overwritten. */
    editedSince: ReadonlySet<string>
    /** True for an action's answer: `answer` is a state object, read key by key. */
    fromAction?: boolean
}

export interface MergeResult {
    state: Record<string, unknown>
    baseline: Record<string, unknown>
    /** The keys written, in `into` order. */
    written: string[]
}

/**
 * Writes only the `into` keys, never one the user changed since the part was asked for, and moves
 * the clean baseline for each key it writes, so a late answer never marks the page dirty nor reads
 * as a change at save time. A single `into` key takes the whole value (a source's) or that key of
 * the state (an action's); several keys take each one from the value, which must then be an object
 * (a missing key is left as it is). A single key whose value is missing is written as null.
 */
export function mergeLoaded(input: MergeInput): MergeResult {
    const value = input.fromAction ? input.answer : pathOf(input.answer, input.resultPath)
    const state = { ...input.state }
    const baseline = { ...input.baseline }
    const written: string[] = []
    const single = input.into.length === 1 && !input.fromAction
    for (const key of input.into) {
        if (input.editedSince.has(key)) continue
        let next: unknown
        if (single) {
            next = value
        } else {
            if (!value || typeof value !== 'object' || Array.isArray(value)) continue
            if (!Object.prototype.hasOwnProperty.call(value, key)) continue
            next = (value as Record<string, unknown>)[key]
        }
        if (next === undefined) next = null
        state[key] = next
        baseline[key] = next
        written.push(key)
    }
    return { state, baseline, written }
}

/**
 * A dot path into a value (`data.items`, `items.0.name`); none or blank = the value itself. Each
 * segment is an object's OWN key, or — on a list — a decimal index (`0`, `12`; no sign, no
 * leading zero). Nothing else: not `length`, not `constructor`, not a key inherited from anywhere.
 * Missing = undefined (written as null where a value is stored, see {@link mergeLoaded}).
 */
export function pathOf(value: unknown, path?: string | null): unknown {
    if (path === undefined || path === null || path.trim() === '') return value
    let at: unknown = value
    for (const segment of path.split('.')) {
        if (Array.isArray(at)) {
            if (!/^(0|[1-9][0-9]*)$/.test(segment)) return undefined
            const i = Number(segment)
            if (i >= at.length) return undefined
            at = at[i]
        } else if (at !== null && typeof at === 'object') {
            if (!Object.prototype.hasOwnProperty.call(at, segment)) return undefined
            at = (at as Record<string, unknown>)[segment]
        } else {
            return undefined
        }
    }
    return at
}

/**
 * A key value as text, the same in every language (a JSON number 7.0 parses to 7 in JS and to a
 * double in the JVM): a string as is; a whole number as its integer digits (`7`, never `7.0`;
 * only up to 2^53 − 1 is exact, beyond it keys are not reliable); any other finite number in its
 * shortest round-trip form (`1.5`, `0.1`); true / false; anything else (null, empty, objects,
 * lists, NaN) is no key: null.
 */
export function keyText(value: unknown): string | null {
    if (typeof value === 'string') return value === '' ? null : value
    if (typeof value === 'boolean') return value ? 'true' : 'false'
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) return null
        return Number.isInteger(value) ? value.toFixed(0) : String(value)
    }
    return null
}

// ── part status, the save gate ──────────────────────────────────────────────────────────────

/** `refused`: a 403 or a part the caller may not load — shown as "not available", no Retry. */
export type PartStatus = 'pending' | 'loaded' | 'failed' | 'refused'

export interface GatedPart {
    id: string
    label: string
    /** Whether the part holds fields the user can edit (only those gate a save). */
    editable: boolean
    status: PartStatus
}

export type SaveGate =
    | { kind: 'go' }
    | { kind: 'wait'; ids: string[] }
    | { kind: 'refuse'; id: string; label: string }

/**
 * Before a save: read-only parts never block it. An editable part that failed or was refused
 * refuses the save ("‹label› couldn't be loaded: retry it before saving" — empty values would
 * overwrite stored ones); one still loading makes the save wait (its busy button), up to the
 * part's timeout, after which it counts as failed.
 */
export function saveGate(parts: readonly GatedPart[]): SaveGate {
    for (const p of parts) {
        if (p.editable && (p.status === 'failed' || p.status === 'refused')) return { kind: 'refuse', id: p.id, label: p.label }
    }
    const waiting = parts.filter((p) => p.editable && p.status === 'pending').map((p) => p.id)
    return waiting.length ? { kind: 'wait', ids: waiting } : { kind: 'go' }
}

/** What a refused save says (English; renderers translate it with their chrome texts). */
export const SAVE_REFUSED_TEXT = (label: string): string => `${label} couldn't be loaded: retry it before saving.`

// ── the placeholder ─────────────────────────────────────────────────────────────────────────

export type PlaceholderShape = 'card' | 'grid' | 'form' | 'text'

export interface PlaceholderPlan {
    kind: PlaceholderKind
    shape: PlaceholderShape
    count: number
}

const CARD_TYPES = new Set(['Card', 'MetricCard', 'Stat', 'CalloutCard', 'ComparisonCard', 'OfferCard', 'Scoreboard',
    'Meter', 'ProgressBar', 'Chart', 'TrendChart', 'Funnel', 'Heatmap', 'DashboardPanel'])
const GRID_TYPES = new Set(['Crud', 'Grid', 'Kanban', 'VirtualList', 'MatrixGrid', 'Ledger', 'StatusList', 'TaskQueue',
    'FileList', 'Directory', 'Timeline'])
const FORM_TYPES = new Set(['Form', 'FormLayout', 'FormSection', 'FormSubSection', 'FormRow', 'Tab', 'TabLayout',
    'AccordionPanel', 'Details', 'Container', 'VerticalLayout', 'HorizontalLayout', 'Div', 'Page', 'BoardLayoutItem'])
const DEFAULT_COUNT: Record<PlaceholderShape, number> = { card: 1, grid: 5, form: 3, text: 1 }

/**
 * What a part shows while it loads, from its component type (on the wire even though its content
 * is not) and the author's choice. A cell is `text`, one line. Each renderer draws the shape with
 * its own skeleton; one without a skeleton draws a spinner (in a cell, "…"), never nothing while
 * still reserving the space. The part keeps its space; the placeholder appears only after the
 * renderer's usual 400 ms, so a quick answer does not flicker.
 */
export function placeholderOf(componentType: string | null | undefined, load: LoadDto | null | undefined, cell = false): PlaceholderPlan {
    const shape: PlaceholderShape = cell ? 'text'
        : CARD_TYPES.has(componentType ?? '') ? 'card'
        : GRID_TYPES.has(componentType ?? '') ? 'grid'
        : FORM_TYPES.has(componentType ?? '') ? 'form'
        : 'text'
    const kind: PlaceholderKind = load?.placeholder === 'spinner' || load?.placeholder === 'none' ? load.placeholder : 'skeleton'
    const hinted = load?.placeholderCount // 5.0 counts as 5 (a whole number, whatever its JSON spelling)
    const count = typeof hinted === 'number' && Number.isInteger(hinted) && hinted > 0 ? Math.min(hinted, 50) : DEFAULT_COUNT[shape]
    return { kind, shape, count: cell ? 1 : count }
}

// ── columns: the cell queue ─────────────────────────────────────────────────────────────────

export type CellAnswer = { ok: true; value: unknown } | { ok: false; refused: boolean; message: string }

/**
 * The cells of one listing (one per view). Each wanted key ({@link cellKeyOf}) is fetched once:
 * equal keys share one request and its raw answer, cached for the view's life; a failure is cached
 * too and not asked again on scroll, only by {@link retry}. At most `limit` at a time; the keys
 * wanted last go first (the renderer wants the rows on screen whenever the visible range changes).
 *
 * ONE listener per queue, given to the constructor, told ONCE per fetch that settles (a key the
 * queue already knows is not told again on `want`: the renderer reads {@link known} when it draws
 * a cell, then wants the ones it does not know).
 *
 * Threads: every method and the listener run on the UI thread; only `fetch`'s work may run off it,
 * and its result is handed back on the UI thread (in JS, a promise). The listener is never called
 * from inside `want`, `retry` or `clearWaiting`.
 */
export class CellQueue {
    private readonly cache = new Map<string, CellAnswer>()
    private readonly inFlight = new Set<string>()
    private queue: string[] = []
    private disposed = false

    private readonly fetch: (key: string) => Promise<CellAnswer>
    private readonly onAnswer: (key: string, answer: CellAnswer) => void
    private readonly limit: number

    constructor(fetch: (key: string) => Promise<CellAnswer>, onAnswer: (key: string, answer: CellAnswer) => void,
        limit: number = MAX_CONCURRENT_CELLS) {
        this.fetch = fetch
        this.onAnswer = onAnswer
        this.limit = limit
    }

    /** The answer already known for a key, if any (a failure too, until {@link retry}). */
    known(key: string): CellAnswer | undefined {
        return this.cache.get(key)
    }

    /**
     * Wants these keys, in this order (the visible rows first). Known and in-flight ones are left
     * alone; the rest go to the front of the waiting list, in order, ahead of older wants.
     */
    want(keys: readonly string[]): void {
        if (this.disposed) return
        const fresh: string[] = []
        for (const key of keys) {
            if (this.cache.has(key) || this.inFlight.has(key) || fresh.includes(key)) continue
            fresh.push(key)
        }
        this.queue = [...fresh, ...this.queue.filter((k) => !fresh.includes(k))]
        this.pump()
    }

    /** Asks again for a failed key (Retry); a key that did not fail is left as it is. */
    retry(key: string): void {
        const known = this.cache.get(key)
        if (known && !known.ok) this.cache.delete(key)
        this.want([key])
    }

    /**
     * The page or search changed: the keys still waiting are dropped (not started). What is in
     * flight finishes and is cached and told; the cache stays.
     */
    clearWaiting(): void {
        this.queue = []
    }

    /** The view went away: nothing more starts, answers in flight are dropped, nothing is told. */
    dispose(): void {
        this.disposed = true
        this.queue = []
        this.cache.clear()
    }

    private pump(): void {
        while (!this.disposed && this.inFlight.size < this.limit && this.queue.length) {
            const key = this.queue.shift()!
            this.inFlight.add(key)
            let settled: Promise<CellAnswer>
            try {
                settled = this.fetch(key)
            } catch (e) {
                settled = Promise.resolve({ ok: false, refused: false, message: String(e) })
            }
            settled
                .catch((e): CellAnswer => ({ ok: false, refused: false, message: e instanceof Error ? e.message : String(e) }))
                .then((answer) => {
                    this.inFlight.delete(key)
                    if (this.disposed) return
                    this.cache.set(key, answer)
                    this.onAnswer(key, answer)
                    this.pump()
                })
        }
    }
}

// ── columns: batch ──────────────────────────────────────────────────────────────────────────

/** `${ids}` of a batch call: the page's distinct, non-empty key values, in row order, comma-joined. */
export function batchIdsOf(rows: readonly Record<string, unknown>[], key: string): string {
    const seen: string[] = []
    for (const row of rows) {
        const s = keyText(row?.[key])
        if (s !== null && !seen.includes(s)) seen.push(s)
    }
    return seen.join(',')
}

/**
 * A batch answer matched back to the rows: key value (as text) → the cell's value. A row whose key
 * the answer does not name gets null (an empty cell, not an error); an answer that is not a list
 * (after `itemsPath`) is an error for every cell of the page.
 */
export function matchBatch(answer: unknown, batch: LoadBatch): Map<string, unknown> | null {
    const items = pathOf(answer, batch.itemsPath)
    if (!Array.isArray(items)) return null
    const out = new Map<string, unknown>()
    for (const item of items) {
        if (!item || typeof item !== 'object') continue
        if (!Object.prototype.hasOwnProperty.call(item, batch.key)) continue
        const id = keyText((item as Record<string, unknown>)[batch.key])
        if (id !== null && !out.has(id)) {
            const v = pathOf(item, batch.valuePath)
            out.set(id, v === undefined ? null : v)
        }
    }
    return out
}

/** The value of a batch-loaded cell for a row (null when the answer does not name it). */
export function batchCellValue(matched: Map<string, unknown>, row: Record<string, unknown>, key: string): unknown {
    const id = keyText(row?.[key])
    return id !== null && matched.has(id) ? matched.get(id) : null
}

// ── columns: the proxied leg ────────────────────────────────────────────────────────────────

/**
 * The seal origin of a server-backed listing's column: the seal the server puts on each row
 * (`_seals[columnId]`, UploadTickets' s1/s2 format, islandType = the listing's row type) is bound to this
 * user, this listing column and this source.
 */
export function columnSealOrigin(listingId: string, columnId: string, sourceRef: string | null | undefined): string {
    return `${COLUMN_SEAL_ORIGIN}${listingId}.${columnId}|${sourceRef ?? ''}`
}

/** The parameter a proxied cell call sends its seal in (the marker islands use). */
export const ROW_SEAL = '_seal'
/** The row field that carries the seals of its loaded columns: column id → seal. */
export const ROW_SEALS = '_seals'

/** The seal a row carries for one column, if any. */
export function rowSealOf(row: Record<string, unknown>, columnId: string): string | undefined {
    const seals = row?.[ROW_SEALS]
    if (!seals || typeof seals !== 'object' || Array.isArray(seals)) return undefined
    const seal = (seals as Record<string, unknown>)[columnId]
    return typeof seal === 'string' && seal ? seal : undefined
}

/**
 * The parameters of a proxied cell call (`__restfetch__`). A server-backed listing's rows carry
 * `_seals` (one per loaded proxied column), and the call sends that column's as `_seal`: the server opens it, refuses (403) a missing, tampered, expired, foreign or other-source
 * seal, and uses the sealed values instead of the ones sent. A REST rowsSource listing's rows carry
 * none (the row came from the API through the browser): they pass as typed, and the endpoint checks.
 */
export function cellCallParameters(listingId: string, columnId: string, row: Record<string, unknown>,
    reads: readonly string[]): Record<string, unknown> {
    const sent: Record<string, unknown> = {}
    for (const k of reads) if (Object.prototype.hasOwnProperty.call(row, k)) sent[k] = row[k]
    const params: Record<string, unknown> = { _sourceKind: LOAD_SOURCE_KIND.cell, _sourceId: `${listingId}.${columnId}`, _row: sent }
    const seal = rowSealOf(row, columnId)
    if (seal) params[ROW_SEAL] = seal
    return params
}

/** The parameters of a proxied batch call: one per page, each row's sent values and seal. */
export function batchCallParameters(listingId: string, columnId: string, rows: readonly Record<string, unknown>[],
    reads: readonly string[]): Record<string, unknown> {
    return {
        _sourceKind: LOAD_SOURCE_KIND.cellBatch,
        _sourceId: `${listingId}.${columnId}`,
        _rows: rows.map((row) => {
            const one = cellCallParameters(listingId, columnId, row, reads)
            return ROW_SEAL in one ? { ...(one._row as object), [ROW_SEAL]: one[ROW_SEAL] } : one._row
        }),
    }
}

/** The row fields a column's source reads: the `row.<field>` placeholders of its templates. */
export function rowReadsOf(source: LoadSource): string[] {
    const reads: string[] = []
    const templates = [source.url ?? '', source.body ?? '', ...Object.values(source.headers ?? {})]
    for (const t of templates) {
        for (const m of String(t).matchAll(/\$\{\s*row\.([A-Za-z_$][A-Za-z0-9_$]*)/g)) {
            if (!reads.includes(m[1])) reads.push(m[1])
        }
    }
    return reads
}
