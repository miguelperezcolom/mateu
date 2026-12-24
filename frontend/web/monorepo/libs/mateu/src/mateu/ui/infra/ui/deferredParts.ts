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
     * Written by the server on every load whose (resolved) source is proxied: what its templates
     * read, as full paths `row.<path>` and `state.<path>` (a batch's row key included). A proxied
     * catalogue source's url need not reach the browser, so the browser keys and sends by these,
     * never by parsing a url it may not have. Absent: {@link templateReadsOf} of the source.
     */
    reads?: string[] | null
}

export interface LoadBatch {
    source: LoadSource
    /** The answer item's field the rows are matched by. */
    key: string
    /** The row's field (dot path) whose values go into `${ids}`; default `key`. */
    rowKey?: string | null
    /** Where the answer's list is (dot path); none = the answer is the list. */
    itemsPath?: string | null
    /** The value of an item for the cell (dot path); none = the whole item. */
    valuePath?: string | null
}

/**
 * The most load requests in flight at once on a page: its parts and its listings' cells TOGETHER
 * (the renderers share one {@link LoadSlots}). A browser opens six connections per host, so two
 * always stay free: a Save or a page change never queues behind slow cells.
 */
export const MAX_CONCURRENT_CELLS = 4

/**
 * The page's load slots, shared by its parts and its cells (at most {@link MAX_CONCURRENT_CELLS}).
 * `take(granted)` calls `granted(release)` once a slot is free: AT ONCE when one is (a request
 * starts in the same turn, as without slots), else in the order asked. A release is good once. A
 * controller releases what it holds when it is disposed, and lets a slot it was given for a
 * request no longer wanted go at once.
 */
export class LoadSlots {
    private running = 0
    private readonly waiting: ((release: () => void) => void)[] = []
    constructor(readonly limit: number = MAX_CONCURRENT_CELLS) {}

    take(granted: (release: () => void) => void): void {
        this.waiting.push(granted)
        this.grant()
    }

    /** How many are in flight now (tests, diagnostics). */
    get inFlight(): number { return this.running }

    private grant(): void {
        while (this.running < this.limit && this.waiting.length) {
            const next = this.waiting.shift()!
            this.running++
            let released = false
            next(() => {
                if (released) return
                released = true
                this.running--
                this.grant()
            })
        }
    }
}

let pageSlotsNow = new LoadSlots()
/** The slots of the page in this window: every part and every cell of it shares them. */
export const pageLoadSlots = (): LoadSlots => pageSlotsNow
/** A fresh set of the page's slots (tests: one case's hung requests never hold the next one's). */
export const resetPageLoadSlots = (): void => { pageSlotsNow = new LoadSlots() }

/** No limit: a controller made without a page's slots (its own tests) behaves as before. */
export const unlimitedSlots = (): LoadSlots => new LoadSlots(Number.POSITIVE_INFINITY)
/** Every load fetch (part, cell, batch) gives up after this long: a failure, its slot freed. */
export const FETCH_TIMEOUT_MS = 30_000
/** A request dropped before it was sent (its view or page changed while it waited for a slot). */
const DROPPED: CellAnswer = { ok: false, refused: false, message: 'dropped' }
/** What a load that timed out says (English). */
export const TIMEOUT_TEXT = 'This took too long. Retry.'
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
export function problemOfLoad(load: unknown, where: 'part' | 'column', partId?: string): string | null {
    if (!load || typeof load !== 'object' || Array.isArray(load)) return 'load must be an object.'
    const l = load as LoadDto
    if (where === 'part' && l.source && typeof l.source === 'object') {
        // a source that reads what it fills would reload itself as long as the value changes
        const filled = Array.isArray(l.into) && l.into.length ? l.into : partId ? [partId] : []
        const reads = [...templateReadsOf(l.source).reads, ...(Array.isArray(l.reads) ? l.reads : [])]
        const own = reads.find((r) => r.startsWith('state.') && filled.includes(r.slice(6).split('.')[0]))
        if (own) return `A part's source cannot read what it fills (${own}).`
    }
    const hasSource = !!l.source && typeof l.source === 'object'
    const hasAction = typeof l.action === 'string' && l.action.trim() !== ''
    if (hasSource && hasAction) return 'load takes a source or an action, not both.'
    for (const [source, isBatch] of [[l.source, false], [l.batch?.source, true]] as const) {
        if (source && typeof source === 'object' && !isBatch && templateRefsOf(source).includes('ids')) return 'Only a batch reads ${ids}.'
    }
    if (where === 'column') {
        if (hasAction) return 'A column loads from a source, not an action.'
        if (l.into !== undefined && l.into !== null) return 'A column has no into: its value is the cell.'
        if (l.resultPath !== undefined && l.resultPath !== null) return 'A column reads its value with source.valuePath, not resultPath.'
        if (!hasSource && !l.batch) return 'A column load needs a source or a batch.'
        if (hasSource && l.batch) return 'A column takes a source or a batch, not both.'
        if (l.batch && (typeof l.batch.key !== 'string' || !l.batch.key || !l.batch.source)) return 'batch needs a source and a key.'
        if (l.batch && templateReadsOf(l.batch.source).reads.some((r) => r.startsWith('row.'))) {
            return 'A batch reads the page through ${ids}, not ${row.…}.'
        }
        const columnSource = hasSource ? l.source! : l.batch!.source
        if ((columnSource.method ?? 'GET').toUpperCase() !== 'GET') return "A column's source is a GET."

    } else {
        if (!hasSource && !hasAction) return 'load needs a source or an action.'
        if (l.batch !== undefined && l.batch !== null) return 'Only a column takes batch.'
        if (l.into !== undefined && l.into !== null
            && (!Array.isArray(l.into) || l.into.length === 0 || l.into.some((k) => typeof k !== 'string' || !k))) {
            return 'into is a list of state keys.'
        }
    }
    if (l.reads !== undefined && l.reads !== null) {
        if (!Array.isArray(l.reads) || l.reads.some((k) => typeof k !== 'string' || !PLAIN_REF.test(k))) {
            return 'reads is a list of row.<path> and state.<path>.'
        }
    }
    for (const source of [l.source, l.batch?.source]) {
        // a ref-only source has no templates here; the server checks the resolved one the same way
        if (source && typeof source === 'object' && source.proxy && typeof source.url === 'string' && source.url
            && !templateReadsOf(source).exact) {
            return 'A proxied source reads ${row.<path>}, ${state.<path>}, ${secret.<name>} or a batch\'s ${ids} only.'
        }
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
export function requestKeyOf(load: LoadDto, render: RenderTemplate, scope?: ReadScope): string {
    if (typeof load.action === 'string' && load.action) return 'action|' + load.action
    const source = load.source ?? load.batch?.source ?? {}
    if (!source.proxy) return sourceKey(source, render)
    // proxied: the url may not be here; the key is what the request reads, or unknown
    const values = readsKeyOf(load, source, scope ?? {})
    return values === null ? REQUEST_UNKNOWN : ['proxy', source.ref ?? '', (source.method ?? 'GET').toUpperCase(), values].join('|')
}

/**
 * The key of a request the browser cannot work out for certain (a proxied source whose reads it
 * does not know, or a read that is an object or a list). Such a request is never shared nor
 * cached, and a part with it reloads whenever the page's state changes (after
 * {@link RELOAD_DEBOUNCE_MS}). A wrong value is worse than one more request.
 */
export const REQUEST_UNKNOWN = '?'

/** What a template can read: `row.<path>` / `state.<path>` (own keys, list indexes). */
export interface ReadScope {
    row?: Record<string, unknown> | null
    state?: Record<string, unknown> | null
}

const SECRET_REF = /^secret\.[A-Za-z_][A-Za-z0-9_]*$/
const PLAIN_REF = /^(row|state)(\.(?:[A-Za-z_$][A-Za-z0-9_$]*|0|[1-9][0-9]*))+$/

/**
 * What a source's templates read, by full path. `exact` only when it has a url (a proxied
 * catalogue entry may not reach the browser) and every `${…}` in its url, body and headers is a
 * plain `row.<path>` or `state.<path>`: anything else (`row['id']`, `state.x + row.id`, a call)
 * cannot be keyed, checked or sealed for certain — for a proxied source that is an invalid load.
 */
export function templateReadsOf(source: LoadSource): { reads: string[], exact: boolean } {
    const reads: string[] = []
    let exact = typeof source.url === 'string' && source.url !== ''
    const templates = [source.url ?? '', source.body ?? '', ...Object.values(source.headers ?? {})]
    for (const t of templates) {
        for (const m of String(t).matchAll(/\$\{([^}]*)\}/g)) {
            const ref = m[1].trim()
            // `${ids}` (a batch's) and `${secret.X}` (the server's, never the browser's) are not reads
            if (ref === 'ids' || SECRET_REF.test(ref)) continue
            // anything else — another root (`appState`, `data`, `route`), brackets, operators,
            // calls — cannot be keyed, checked or sealed for certain
            if (!PLAIN_REF.test(ref)) { exact = false; continue }
            if (!reads.includes(ref)) reads.push(ref)
        }
    }
    return { reads, exact }
}

/** Every `${…}` expression of a source's templates, trimmed, in order. */
function templateRefsOf(source: LoadSource): string[] {
    const out: string[] = []
    for (const t of [source.url ?? '', source.body ?? '', ...Object.values(source.headers ?? {})]) {
        for (const m of String(t).matchAll(/\$\{([^}]*)\}/g)) out.push(m[1].trim())
    }
    return out
}

/** The reads of a load: the server's `reads` (exact by definition), else the source's own. */
export function readsOf(load: LoadDto, resolved: LoadSource): { reads: string[], exact: boolean } {
    if (Array.isArray(load.reads)) return { reads: load.reads.filter((k) => typeof k === 'string' && PLAIN_REF.test(k)), exact: true }
    return templateReadsOf(resolved)
}

/**
 * One read's value as key text: missing `u`, null `n`, a value `v:` + {@link keyText} (an empty
 * string is `v:`); an object or a list has no certain text: null.
 */
export function readText(scope: ReadScope, ref: string): string | null {
    const dot = ref.indexOf('.')
    const root = ref.slice(0, dot) === 'row' ? scope.row : scope.state
    const v = pathOf(root ?? undefined, ref.slice(dot + 1))
    if (v === undefined) return 'u'
    if (v === null) return 'n'
    if (v === '') return 'v:'
    const t = keyText(v)
    return t === null ? null : 'v:' + t
}

/** `<ref>=<text>` per read, in order, `\u0000`-joined; null when not exact or any read is uncertain. */
function readsKeyOf(load: LoadDto, resolved: LoadSource, scope: ReadScope, only?: 'row' | 'state'): string | null {
    const { reads, exact } = readsOf(load, resolved)
    if (!exact) return null
    const texts: string[] = []
    for (const ref of reads) {
        if (only && !ref.startsWith(only + '.')) continue
        const t = readText(scope, ref)
        if (t === null) return null
        texts.push(ref + '=' + t)
    }
    return texts.join('\u0000')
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
/**
 * Where a state change came from. Only `user` (the value-changed path) and `server` (an ordinary
 * action's answer, a server push) count as `stateChanged` for a part with an unknown key: a
 * change written by ANY load (its own or another part's merge) never does, or two such parts
 * would reload each other forever.
 */
export type StateChangeOrigin = 'user' | 'server' | 'load'
export const countsAsStateChange = (origin: StateChangeOrigin): boolean => origin !== 'load'

export function reloads(load: LoadDto, previousKey: string | null, nextKey: string, succeededAction?: string | null,
    stateChanged = false): boolean {
    if (previousKey !== null && nextKey === REQUEST_UNKNOWN && stateChanged) return true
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

/**
 * The key of one cell's request, which the {@link CellQueue} dedupes and caches by. When the
 * browser cannot tell the request for certain, the cell does not share: it is asked once per row.
 * - Direct: `direct|` + the resolved source's {@link sourceKey}, its templates rendered for the
 *   row (exact by construction); shared by every column and row that renders the same request.
 *   The queue holds the RAW answer and each column applies its own `valuePath` ({@link cellValueOf}).
 * - Proxied, one column's only (its seal and check are its own), never by url; the server applies
 *   the column's `itemsPath`/`valuePath` and answers the value alone (a sibling field the column
 *   does not show never reaches the browser):
 *   - a sealed row: `proxy|<listing>.<column>|seal:<seal>|` + the `state.` reads — the server
 *     gave the key (the seal binds the row's values);
 *   - an unsealed row (a REST rowsSource listing): `proxy|<listing>.<column>|<ref>|` + all reads;
 *   - reads not exact, or a read that is an object / list: `solo|<listing>.<column>|g<generation>|<rowId>`,
 *     where `generation` is the listing view's {@link Generation}: it moves on every rows fetch
 *     and every counted state change, so a solo answer never outlives the rows and state it was
 *     asked for (and two pages' row "0" never share).
 */
export function cellKeyOf(listingId: string, columnId: string, load: LoadDto, resolved: LoadSource,
    row: Record<string, unknown>, rowId: string, state: Record<string, unknown> | null | undefined,
    render: RenderTemplate, generation = 0): string {
    if (!resolved.proxy) return 'direct|' + sourceKey(resolved, render)
    const column = `${listingId}.${columnId}`
    const seal = rowSealOf(row, columnId)
    const scope = { row, state }
    const values = seal ? readsKeyOf(load, resolved, scope, 'state') : readsKeyOf(load, resolved, scope)
    if (values === null) return ['solo', column, 'g' + generation, rowId].join('|')
    return seal ? ['proxy', column, 'seal:' + seal, values].join('|') : ['proxy', column, resolved.ref ?? '', values].join('|')
}

/**
 * A cell's value from its request's answer: a direct one applies the column source's `valuePath`
 * to the raw answer; a proxied one is the server's envelope with the value (the server applied the
 * paths). Missing = null.
 */
export function cellValueOf(answer: unknown, resolved: LoadSource): unknown {
    // proxied: the server's envelope ({@link ProxiedAnswer}); the cell's fetch has already turned
    // an answer that is not one into a failed CellAnswer, so here not found is an empty cell
    if (resolved.proxy) {
        const un = unwrapProxied(answer)
        return un.ok && un.found && un.value !== undefined ? un.value : null
    }
    const v = pathOf(answer, resolved.valuePath)
    return v === undefined ? null : v
}

/**
 * A listing view's generation: +1 whenever its rows are fetched (a page, a search, a reload) and
 * whenever the page state changes in a way that counts ({@link countsAsStateChange}). Solo keys
 * carry it. A rows fetch also calls {@link CellQueue.reset} (fresh seals); a counted state change
 * only moves the generation.
 */
export class Generation {
    private n = 0
    get value(): number {
        return this.n
    }
    next(): number {
        return ++this.n
    }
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
    /**
     * True for a proxied source: `answer` is the server's envelope ({@link ProxiedAnswer}); the
     * server has applied `resultPath` already, so it is not applied again here.
     */
    proxied?: boolean
    /**
     * An editable part: every `into` key must be in the answer (an `{error}` object, or one missing
     * a field, writes NOTHING and says `missing` — a save would send blanks). A read-only part
     * writes the keys it finds and is `missing` only when it finds none.
     */
    editable?: boolean
    /**
     * An action load: the page's `_pageSeal` as it was SENT with the request (null when none). If
     * the page's seal changed since (an ordinary action, a save, answered in between), the answer
     * is from before it: nothing is written (neither state nor seal) and `rerun` is true — the
     * renderer asks for the load again. Without this a late answer would put an old seal back,
     * and the server would take its locked values from before the save.
     */
    sentPageSeal?: string | null
    /**
     * An action load: true while an ordinary action of the page (anything whose answer can bring a
     * `_pageSeal`, background ones included; not the loads themselves) has been sent and has not
     * settled. Its answer will replace the seal with one that never saw this load's values, so the
     * answer is dropped: nothing written, `rerun` — and the rerun waits for it ({@link rerunMayStart}).
     */
    actionInFlight?: boolean
}

/**
 * What the server answers a proxied part or cell: the value at its path, or that there is none.
 * `{ "found": true, "value": <v> }` (v may be null) | `{ "found": false }`. Anything else is a
 * failure. (Java: never `Map.of` — it refuses a null value.)
 */
export type ProxiedAnswer = { found: true; value: unknown } | { found: false }

/** The value of a proxied answer: `{found}` → its value; not found → undefined; not an envelope → a failure (null). */
export function unwrapProxied(answer: unknown): { ok: true; found: boolean; value: unknown } | { ok: false } {
    if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return { ok: false }
    const a = answer as Record<string, unknown>
    if (a.found === true && Object.prototype.hasOwnProperty.call(a, 'value')) return { ok: true, found: true, value: a.value }
    if (a.found === false) return { ok: true, found: false, value: undefined }
    return { ok: false }
}

/**
 * How a load's answer travels. `__restfetch__` answers HTTP 200 with a UI increment whose
 * `appData` holds EITHER
 * - `_restfetch`: the envelope ({@link ProxiedAnswer}; a batch's value is its `{keyText: value}`
 *   map), OR
 * - `_restfetchError`: `{ status, message?, detail?, reason? }`. `reason` is set only for Mateu's OWN
 *   verdicts: `stale` (status 409: a missing, bad or expired seal, a restart — one text for all,
 *   {@link STALE_TEXT}), `refused` (status 403: not shown to this caller now, no access), `invalid`
 *   (status 400: an unknown `_sourceKind`, a `_rows` over the server's page size, an invalid load).
 *   Without `reason` it is the UPSTREAM service's failure (its status, 0 for transport): `failed`,
 *   whatever the status — an upstream 403 is never our refusal. Its text: the first non-empty string of
 *   `detail` (what the service said), `message` (the server's generic text), else `HTTP <status>`.
 *   Our own verdicts never read `detail`: `stale` is always STALE_TEXT, `refused` / `invalid` read
 *   `message` only.
 * An HTTP 401/403 on the call itself (the app's own security) is `refused`; any other non-2xx or a
 * transport error is `failed`. An action load answers like any action (its 403 is `refused`).
 */
export function answerOfFetch(httpStatus: number, appData: Record<string, unknown> | null | undefined): CellAnswer {
    if (httpStatus === 401 || httpStatus === 403) return { ok: false, refused: true, message: 'Not available.' }
    if (httpStatus < 200 || httpStatus >= 300) return { ok: false, refused: false, message: 'HTTP ' + httpStatus }
    const err = appData?.['_restfetchError'] as { status?: unknown, message?: unknown, detail?: unknown, reason?: unknown } | undefined
    if (err && typeof err === 'object') {
        const text = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined)
        if (err.reason === 'stale') return { ok: false, refused: false, stale: true, message: STALE_TEXT }
        if (err.reason === 'refused') return { ok: false, refused: true, message: text(err.message) ?? 'Not available.' }
        if (err.reason !== undefined) return { ok: false, refused: false, message: text(err.message) ?? 'HTTP ' + String(err.status ?? 0) }
        // an upstream failure: what the service said (`detail`) before the server's generic text
        return { ok: false, refused: false, message: text(err.detail) ?? text(err.message) ?? 'HTTP ' + String(err.status ?? 0) }
    }
    const body = appData?.['_restfetch']
    if (!unwrapProxied(body).ok) return { ok: false, refused: false, message: 'Not a load answer.' }
    return { ok: true, value: body }
}

/** A part's status from its fetch's answer (a loaded answer can still be `missing`: see mergeLoaded). */
export function partStatusOf(answer: CellAnswer): PartStatus {
    if (answer.ok) return 'loaded'
    if (answer.stale) return 'stale'
    return answer.refused ? 'refused' : 'failed'
}

/** How many reruns in a row an action load gets before it is `failed` (with Retry). */
export const MAX_LOAD_RERUNS = 3

/** A rerun starts only when no ordinary action of the page is in flight. */
export const rerunMayStart = (actionInFlight: boolean): boolean => !actionInFlight

/**
 * After a `rerun` answer: given the reruns already made in a row, whether to ask again or give up
 * (`failed`, with Retry; Retry starts the count again at 0). Without a limit a page that polls
 * faster than the load answers would never stop asking.
 */
export const rerunVerdict = (rerunsSoFar: number): 'rerun' | 'failed' => (rerunsSoFar < MAX_LOAD_RERUNS ? 'rerun' : 'failed')

/** The key of the page seal an action answer carries (PageScope). */
export const PAGE_SEAL = '_pageSeal'

export interface MergeResult {
    state: Record<string, unknown>
    baseline: Record<string, unknown>
    /** The keys written, in `into` order. */
    written: string[]
    /**
     * True when the answer held no value for the part (a missing `resultPath`; several keys from
     * a value that is not an object): nothing was written, and the part is `failed` — writing
     * nulls could, at the next save, blank what is stored.
     */
    missing: boolean
    /** An action load answered after the page's seal changed: dropped whole; ask again. */
    rerun: boolean
}

/**
 * Writes only the `into` keys, never one the user changed since the part was asked for, and moves
 * the clean baseline for each key it writes, so a late answer never marks the page dirty nor reads
 * as a change at save time. A single `into` key takes the whole value (a source's) or that key of
 * the state (an action's); several keys take each one from the value, which must then be an object
 * (a key it does not have is left as it is). An answer with no value at all writes nothing and
 * says `missing`: the renderer shows the part as failed.
 */
export function mergeLoaded(input: MergeInput): MergeResult {
    const state = { ...input.state }
    const baseline = { ...input.baseline }
    const none = (): MergeResult => ({ state: { ...input.state }, baseline: { ...input.baseline }, written: [], missing: true, rerun: false })
    if (input.fromAction) {
        const now = typeof input.state[PAGE_SEAL] === 'string' ? input.state[PAGE_SEAL] : null
        const sent = input.sentPageSeal ?? null
        if (now !== sent || input.actionInFlight) return { state, baseline, written: [], missing: false, rerun: true }
    }
    let value: unknown
    if (input.fromAction) value = input.answer
    else if (input.proxied) {
        const un = unwrapProxied(input.answer)
        if (!un.ok || !un.found) return none()
        value = un.value
    } else value = pathOf(input.answer, input.resultPath)
    const single = input.into.length === 1 && !input.fromAction
    if (single) {
        if (value === undefined) return none()
    } else if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return none()
    }
    const has = (key: string) => single || Object.prototype.hasOwnProperty.call(value, key)
    const expected = input.into.filter((k) => !input.editedSince.has(k))
    if (input.editable && expected.some((k) => !has(k))) return none()
    const written: string[] = []
    for (const key of expected) {
        if (!has(key)) continue
        const next = single ? value : (value as Record<string, unknown>)[key]
        state[key] = next
        baseline[key] = next
        written.push(key)
    }
    if (!written.length && expected.length) return none()
    // an action's answer carries the page seal that pins what it computed: it replaces the old one
    if (input.fromAction && typeof (value as Record<string, unknown>)[PAGE_SEAL] === 'string') {
        state[PAGE_SEAL] = (value as Record<string, unknown>)[PAGE_SEAL]
        baseline[PAGE_SEAL] = state[PAGE_SEAL]
        written.push(PAGE_SEAL)
    }
    return { state, baseline, written, missing: false, rerun: false }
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
/**
 * `idle`: not asked for yet (`on: shown`, never shown). `stale`: the page is out of date (a bad
 * or expired seal, a restart): "This page is out of date. Reload it." — reloading the page (or the
 * listing) clears it.
 */
export type PartStatus = 'idle' | 'pending' | 'loaded' | 'failed' | 'refused' | 'stale'

export interface GatedPart {
    id: string
    label: string
    /** Whether the part holds fields the user can edit (only those gate a save). */
    editable: boolean
    status: PartStatus
}

export type SaveGate =
    | { kind: 'go' }
    | { kind: 'load'; ids: string[] }
    | { kind: 'wait'; ids: string[] }
    | { kind: 'refuse'; id: string; label: string; reason: 'failed' | 'refused' | 'stale' }

/**
 * Before a save: read-only parts never block it. An editable part:
 * - failed: the save is refused, "‹label› couldn't be loaded: retry it before saving." (its Retry
 *   is on the part) — empty values would overwrite stored ones;
 * - refused: refused, "‹label› isn't available to you, so this can't be saved. Cancel to leave
 *   without saving." — the way out is the page's Cancel / back, which discards;
 * - stale: refused, "This page is out of date. Reload it." (with the Reload);
 * - idle (never shown, so never asked for): `load` — the renderer asks for it now, without
 *   showing it, then the gate is asked again (waiting): saving without it would send its fields
 *   empty;
 * - pending: `wait` (its busy button), up to the part's timeout, after which it counts as failed.
 */
export function saveGate(parts: readonly GatedPart[]): SaveGate {
    for (const p of parts) {
        if (p.editable && (p.status === 'failed' || p.status === 'refused' || p.status === 'stale')) {
            return { kind: 'refuse', id: p.id, label: p.label, reason: p.status }
        }
    }
    const idle = parts.filter((p) => p.editable && p.status === 'idle').map((p) => p.id)
    if (idle.length) return { kind: 'load', ids: idle }
    const waiting = parts.filter((p) => p.editable && p.status === 'pending').map((p) => p.id)
    return waiting.length ? { kind: 'wait', ids: waiting } : { kind: 'go' }
}

/** What a refused save says (English; renderers translate it with their chrome texts). */
export const SAVE_REFUSED_TEXT = (label: string): string => `${label} couldn't be loaded: retry it before saving.`
/** What a save refused for a part the user may not load says (English). */
export const SAVE_NOT_AVAILABLE_TEXT = (label: string): string =>
    `${label} isn't available to you, so this can't be saved. Cancel to leave without saving.`
/** What a stale part or cell says (English; PageScope's text). */
export const STALE_TEXT = 'This page is out of date. Reload it.'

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

/**
 * A cell's (or a batch's) answer. `refused`: a 403 for the caller (not available, no Retry).
 * `stale`: the seal was bad or expired (one reason for all, nothing disclosed): cached like any
 * answer until {@link CellQueue.reset}; the renderer shows {@link STALE_TEXT} with a Reload and
 * refetches the rows itself at most ONCE per view ({@link StaleGuard}); after that only the
 * user's Reload does.
 */
export type CellAnswer = { ok: true; value: unknown } | { ok: false; refused: boolean; stale?: boolean; message: string }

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
    private generation = 0
    private running = 0

    private readonly fetch: (key: string) => Promise<CellAnswer>
    private readonly onAnswer: (key: string, answer: CellAnswer) => void
    private readonly limit: number

    private readonly timeoutMs: number

    private readonly slots: LoadSlots
    private readonly held = new Set<() => void>()

    /** Whether a queued key is still one the listing shows when its slot comes (none: always). */
    private readonly wanted: ((key: string) => boolean) | undefined

    constructor(fetch: (key: string) => Promise<CellAnswer>, onAnswer: (key: string, answer: CellAnswer) => void,
        limit: number = MAX_CONCURRENT_CELLS, timeoutMs: number = FETCH_TIMEOUT_MS, slots: LoadSlots = unlimitedSlots(),
        wanted?: (key: string) => boolean) {
        this.wanted = wanted
        this.slots = slots
        this.timeoutMs = timeoutMs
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
     * The rows on screen changed WITHOUT a rows fetch (a jump in a long, already loaded list): the
     * keys still waiting are dropped (not started); what is in flight lands; the cache stays. A
     * page or search change fetches rows, so it is {@link reset}.
     */
    clearWaiting(): void {
        this.queue = []
    }

    /**
     * Everything known is forgotten and answers in flight are dropped: the listing's rows were
     * fetched again (a page or search change, a Reload: fresh seals), or an action in a column's
     * `reloadAfter` succeeded. Requests still running count against the limit until they settle.
     */
    reset(): void {
        this.generation++
        this.queue = []
        this.cache.clear()
        this.inFlight.clear()
    }

    /** The view went away: nothing more starts, answers in flight are dropped, nothing is told. */
    dispose(): void {
        this.disposed = true
        this.queue = []
        this.cache.clear()
        // the page's slots it holds go back now: another view's loads are not kept waiting
        this.held.forEach((release) => release())
        this.held.clear()
    }

    private pump(): void {
        while (!this.disposed && this.running < this.limit && this.queue.length) {
            const key = this.queue.shift()!
            const generation = this.generation
            this.inFlight.add(key)
            this.running++
            // one of the PAGE's slots first (shared with its parts and other listings); the time
            // limit runs from when the request is sent, not while it waits for a slot
            const settled = new Promise<CellAnswer>((resolveSettled) => this.slots.take((release) => {
                this.held.add(release)
                const done = () => { this.held.delete(release); release() }
                // no longer wanted (a page change, the view gone): the slot goes at once, unsent
                if (this.disposed || generation !== this.generation) { done(); resolveSettled(DROPPED); return }
                // a key the state has moved past (it would be sent with the new state under the old key): unsent
                if (this.wanted && !this.wanted(key)) { done(); resolveSettled(DROPPED); return }
                let fetched: Promise<CellAnswer>
                try {
                    fetched = this.fetch(key)
                } catch (e) {
                    fetched = Promise.resolve({ ok: false, refused: false, message: String(e) })
                }
                // a hung request gives up its slot: with every slot hung no cell would ever start
                let timer: ReturnType<typeof setTimeout> | undefined
                const timedOut = new Promise<CellAnswer>((resolve) => {
                    timer = setTimeout(() => resolve({ ok: false, refused: false, message: TIMEOUT_TEXT }), this.timeoutMs)
                })
                resolveSettled(Promise.race([fetched, timedOut]).finally(() => { clearTimeout(timer); done() }))
            }))
            settled
                .catch((e): CellAnswer => ({ ok: false, refused: false, message: e instanceof Error ? e.message : String(e) }))
                .then((answer) => {
                    this.running-- // counted until it settles, whatever generation it belongs to
                    if (answer === DROPPED && !this.disposed && generation === this.generation) {
                        this.inFlight.delete(key)
                        this.pump()
                        return
                    }
                    if (this.disposed || generation !== this.generation) {
                        this.pump()
                        return
                    }
                    this.inFlight.delete(key)
                    this.cache.set(key, answer) // stale too, until reset(): never asked again by a redraw
                    try {
                        this.onAnswer(key, answer)
                    } catch {
                        // the listener's own bug: the other cells still load
                    }
                    this.pump()
                })
        }
    }
}

// ── columns: batch ──────────────────────────────────────────────────────────────────────────

/** The row field (dot path) a batch puts into `${ids}`: `rowKey`, default `key`. */
export function batchRowKeyOf(batch: LoadBatch): string {
    return typeof batch.rowKey === 'string' && batch.rowKey ? batch.rowKey : batch.key
}

/**
 * `${ids}` of a direct batch call: the page's distinct key values ({@link keyText} of each row's
 * `rowKey` path), in row order, each URL-encoded (`encodeURIComponent`: a comma inside an id is
 * `%2C`), comma-joined. Rows without a value are left out. (A proxied batch's ids come from the
 * seals, on the server.)
 */
export function batchIdsOf(rows: readonly Record<string, unknown>[], rowKey: string): string {
    const seen: string[] = []
    for (const row of rows) {
        const s = keyText(pathOf(row, rowKey))
        if (s !== null && !seen.includes(s)) seen.push(s)
    }
    return seen.map((id) => encodeURIComponent(id)).join(',')
}

const IDS_SENTINEL = '\u0000ids\u0000'

/**
 * The final url (or body) of a direct batch: `${ids}` goes in RAW — it is already encoded by
 * {@link batchIdsOf}, and the template renderer (which encodes every value it substitutes) must not
 * encode it again; the rest of the template is rendered as usual. `/c?ids=${ids}` for ids
 * `a,b` and `c` is `/c?ids=a%2Cb,c`.
 */
export function batchTemplateOf(template: string, ids: string, render: RenderTemplate): string {
    const marked = template.replace(/\$\{\s*ids\s*\}/g, IDS_SENTINEL)
    return render(marked).split(IDS_SENTINEL).join(ids)
}

/**
 * The key of a batch (one per listing page): a batch is ONE request in the {@link CellQueue}, with
 * its own turn, its stale and refused answers cached like a cell's until `reset`, and Retry
 * retrying the whole batch.
 * - Direct: `batch|direct|<listing>.<column>|` + METHOD + the final url ({@link batchTemplateOf})
 *   + rendered headers.
 * - Proxied: `batch|proxy|<listing>.<column>|` + the rows' seals (all sealed) or ids (none sealed)
 *   + the `state.` reads; mixed seals, or uncertain state reads: `batch|solo|<listing>.<column>|g<generation>`.
 */
export function batchKeyOf(listingId: string, columnId: string, load: LoadDto, resolved: LoadSource,
    rows: readonly Record<string, unknown>[], state: Record<string, unknown> | null | undefined, render: RenderTemplate,
    generation = 0): string {
    // the batch with its source RESOLVED (resolveSource): an unresolved ref has no url to key by
    const batch = { ...load.batch!, source: resolved }
    const column = `${listingId}.${columnId}`
    const ids = batchIdsOf(rows, batchRowKeyOf(batch))
    if (!batch.source.proxy) {
        const headers = Object.keys(batch.source.headers ?? {}).sort()
            .map((k) => k + ':' + batchTemplateOf(String(batch.source.headers![k]), ids, render)).join('\n')
        return ['batch', 'direct', column, (batch.source.method ?? 'GET').toUpperCase(),
            batchTemplateOf(batch.source.url ?? '', ids, render), headers].join('|')
    }
    const seals = rows.map((r) => rowSealOf(r, columnId))
    const stateValues = readsKeyOf(load, batch.source, { state }, 'state')
    const sealed = seals.every((x) => x !== undefined)
    const unsealed = seals.every((x) => x === undefined)
    if (stateValues === null || (!sealed && !unsealed)) return ['batch', 'solo', column, 'g' + generation].join('|')
    return ['batch', 'proxy', column, sealed ? 'seals:' + seals.join(',') : 'ids:' + ids, stateValues].join('|')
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

/**
 * A proxied batch's answer: the envelope `{"found": true, "value": { "<keyText>": value }}` — the
 * server matched it already and sends the column's value only; a key it does not name is an empty
 * cell. Anything else (not an envelope, not found, a value that is not an object) is an error for
 * the page's cells.
 */
export function matchProxiedBatch(answer: unknown): Map<string, unknown> | null {
    const un = unwrapProxied(answer)
    if (!un.ok || !un.found) return null
    const map = un.value
    if (!map || typeof map !== 'object' || Array.isArray(map)) return null
    const out = new Map<string, unknown>()
    for (const [k, v] of Object.entries(map as Record<string, unknown>)) out.set(k, v === undefined ? null : v)
    return out
}

/** The value of a batch-loaded cell for a row (null when the answer does not name it). */
export function batchCellValue(matched: Map<string, unknown>, row: Record<string, unknown>, rowKey: string): unknown {
    const id = keyText(pathOf(row, rowKey))
    return id !== null && matched.has(id) ? matched.get(id) : null
}

// ── columns: the proxied leg ────────────────────────────────────────────────────────────────

/** What a column seal's origin binds (all of it the server's; the browser never builds one). */
export interface ColumnSealOriginParts {
    /** The host page's view type (its class / YAML page id). */
    pageType: string
    /** The host page's route pattern (`/orders/:id`), empty when it has none. */
    route: string
    listingId: string
    columnId: string
    /** The resolved source's ref, empty for an inline one. */
    sourceRef: string
    /** Lower-case hex SHA-256 of {@link sourceTemplateText} of the resolved source. */
    sourceHash: string
}

/**
 * The seal origin of a server-backed listing's column: `_column:` + the parts, each
 * `encodeURIComponent`-ed, `|`-joined (so `a.b`+`c` never equals `a`+`b.c`). A seal minted for one
 * page, route, listing, column or source never opens for another. The source is `batch.source`
 * for a batch column, `source` otherwise (a column has one or the other).
 */
export function columnSealOrigin(parts: ColumnSealOriginParts): string {
    return COLUMN_SEAL_ORIGIN + [parts.pageType, parts.route, parts.listingId, parts.columnId, parts.sourceRef, parts.sourceHash]
        .map((x) => encodeURIComponent(x ?? '')).join('|')
}

/**
 * What a source's hash covers: its templates as written (before any rendering), one per line:
 * METHOD, url, each header as `name:value` sorted by name, body. The same text in every backend.
 */
export function sourceTemplateText(source: LoadSource): string {
    const headers = Object.keys(source.headers ?? {}).sort().map((k) => k + ':' + String(source.headers![k]))
    return [(source.method ?? 'GET').toUpperCase(), source.url ?? '', ...headers, source.body ?? ''].join('\n')
}

/**
 * The automatic reload after a stale answer: once per view, then only by the user's click (several
 * instances without a shared secret would otherwise loop). A user's Reload re-arms it.
 */
export class StaleGuard {
    private used = false
    /** Whether this stale answer may refetch the rows by itself (true at most once until {@link userReloaded}). */
    autoReload(): boolean {
        if (this.used) return false
        this.used = true
        return true
    }
    userReloaded(): void {
        this.used = false
    }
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
    // `_row`: the `row.` reads by full path (`customer.id`), as the row has them. The server never
    // renders from them for a sealed row (the seal's values win) and never puts them in the scope.
    const sent: Record<string, unknown> = {}
    for (const ref of reads) {
        if (!ref.startsWith('row.')) continue
        const v = pathOf(row, ref.slice(4))
        if (v !== undefined) sent[ref.slice(4)] = v
    }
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
