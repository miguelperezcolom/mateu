import type RestDataSource from '@mateu/shared/apiClients/dtos/componentmetadata/RestDataSource.ts'
import { externalAuthHeaders } from './externalAuth.ts'
import { declaresJson } from './jsonTemplate.ts'
import { underPublicBase } from './publicBase.ts'
import { ExternalRestError, fieldErrorsOf, serviceMessageOf } from './serviceMessage.ts'
import { interceptRestSource, type RestSourceCall } from './restInterceptor.ts'
import { UnknownRestSourceError, getRestSource, isSampled, pathOfField, remoteCataloguesSettled, resolveRestSource, sampleOf, totalPathOf } from './restSourceCatalogue.ts'
import type { TemplateResolver } from '../ui/interpolation.ts'
import { chromeText } from '../ui/chromeTexts.ts'

/**
 * Client-side consumption of an arbitrary (non-Mateu) REST endpoint for a field's select options —
 * the first surface of the "decouple the UI from the Mateu backend" line. The renderer fetches the
 * endpoint directly (no Mateu server mediating), navigates to the response array and maps each item
 * into an option. Pure helpers (`getByPath`/`mapItemsToOptions`) are vitest-tested; `fetch` is
 * injectable so `fetchExternalOptions` is too.
 */

export interface FetchedOption {
    value: unknown
    label: string
}

/** Navigate a dot path (`data.items`, `name.common`) into a JSON value; an empty path is identity. */
export function getByPath(obj: unknown, path?: string): unknown {
    if (!path) return obj
    return path.split('.').reduce<unknown>(
        (acc, key) => (acc != null && typeof acc === 'object' ? (acc as Record<string, unknown>)[key] : undefined),
        obj,
    )
}

/**
 * Shape a JSON response into options: navigate `itemsPath` to the array, then read `valuePath`/
 * `labelPath` from each item. A primitive array element becomes its own value and label; a missing
 * value falls back to the label (and vice-versa) so half-specified mappings still render.
 */
export function mapItemsToOptions(
    json: unknown,
    itemsPath?: string,
    valuePath: string = 'value',
    labelPath: string = 'label',
): FetchedOption[] {
    const arr = getByPath(json, itemsPath)
    if (!Array.isArray(arr)) return []
    return arr.map((item) => {
        if (item != null && typeof item === 'object') {
            const value = getByPath(item, valuePath)
            const label = getByPath(item, labelPath)
            return { value: value ?? label, label: String(label ?? value ?? '') }
        }
        return { value: item, label: String(item) }
    })
}

/**
 * Shape a JSON response into listing rows: navigate `itemsPath` to the array, then read each column
 * from each item. By default a column's id IS its dot path (so a `Row(code, name)` reads
 * `code`/`name`); `pathOf` overrides that per column, which is how a source's field map lets a nested
 * response field (`customer.name`) fill a flat column (`customerName`).
 */
export function mapItemsToRows(
    json: unknown,
    itemsPath: string | undefined,
    columnIds: string[],
    pathOf: (columnId: string) => string = (id) => id,
    childrenId?: string,
): Record<string, unknown>[] {
    const arr = getByPath(json, itemsPath)
    if (!Array.isArray(arr)) return []
    const shape = (items: unknown[]): Record<string, unknown>[] => items.map((item) => {
        const row: Record<string, unknown> = {}
        for (const id of columnIds) row[id] = getByPath(item, pathOf(id))
        // A tree's rows nest: each carries the next level under `childrenId`. That is not a column,
        // so a row projected onto the columns alone lost it and the tree showed only its roots.
        // The children are items of the same shape, projected the same way, level after level.
        if (childrenId) {
            const kids = getByPath(item, pathOf(childrenId))
            if (Array.isArray(kids)) row[childrenId] = shape(kids)
        }
        return row
    })
    return shape(arr)
}

/** Interpolate the url/headers/body of a {@link RestDataSource} and fetch it — the shared leg of the
 * options, rows and action fetches. `resolve` interpolates `${state.x}` templates (pass the shared
 * `interpolate`); defaults to identity for tests. Throws on a non-2xx response.
 *
 * `resolveJson` is the same resolver with its VALUES json-escaped, used for the body when the
 * request declares JSON: a name with a quote or a description with a newline would otherwise close
 * the string early and the endpoint would answer 400, with nothing on screen to say why. Callers
 * that have a state to interpolate should pass it; without it the body is resolved unescaped, which
 * is what a non-JSON body wants. */
/** Context handed to a registered {@link registerExternalJsonMock} resolver. */
export interface ExternalJsonMockContext {
    url: string
    ref?: string
    method: string
}

/** A mock resolver: return fixture JSON to short-circuit the fetch, or `undefined` to fall through. */
export type ExternalJsonMock = (ctx: ExternalJsonMockContext) => unknown | undefined

let externalJsonMock: ExternalJsonMock | null = null

/**
 * Register a mock that can short-circuit {@link fetchExternalJson} — the single choke point for options,
 * listing rows and REST actions. Used by the visual editor's `mock` preview source to serve fixture rows
 * with no live data source. Opt-in and null by default, so every normal app is unaffected. Pass null to clear.
 */
export function registerExternalJsonMock(fn: ExternalJsonMock | null): void {
    externalJsonMock = fn
}

export async function fetchExternalJson(
    declared: RestDataSource,
    resolve: TemplateResolver = (t) => t,
    fetchImpl: typeof fetch = fetch,
    resolveJson?: (tpl: string | undefined) => string | undefined,
): Promise<unknown> {
    // A descriptor may name a catalogue entry instead of carrying a url. Resolving HERE covers every
    // surface at once — options, rows and actions all come through this function. A name nobody
    // knows YET may belong to a federated remote whose app is still being asked (a cold deep link
    // into it): wait for those answers before deciding it is unknown.
    if (declared?.ref && !getRestSource(declared.ref)) await remoteCataloguesSettled()
    const source = resolveRestSource(declared)
    const method = (source.method || 'GET').toUpperCase()
    // The url is resolved with its values percent-encoded by position (`templateResolver(...).url`,
    // see interpolateUrl) — the same rules the proxied leg applies on the server.
    const resolveUrl = resolve.url ?? resolve
    // A registered mock (the visual editor's `mock` preview source) may serve this without a network
    // call — checked BEFORE the url is required, so a fixture can answer a source that has no live url yet.
    if (externalJsonMock) {
        const mockUrl = source.url ? (resolveUrl(source.url) ?? source.url) : ''
        const mocked = externalJsonMock({ url: mockUrl, ref: declared.ref, method })
        if (mocked !== undefined) return mocked
    }
    // SAMPLE mode (see restSourceCatalogue): a source carrying sample data answers with it — a read
    // gets a copy of the sample, a write succeeds without persisting anything (null = nothing to
    // merge, like a 204). The server's proxied leg applies the very same rule.
    if (isSampled(declared)) {
        if (method !== 'GET' && method !== 'HEAD') return null
        return structuredClone(sampleOf(declared))
    }
    const online = async (): Promise<unknown> => {
        if (!source.url) {
            if (declared.ref && !getRestSource(declared.ref)) throw new UnknownRestSourceError(declared.ref)
            throw new Error('External REST fetch has no url')
        }
        // a root-relative url is the app's own endpoint: under its public base (publicBase.ts)
        const url = underPublicBase(resolveUrl(source.url) ?? source.url)
        const headers: Record<string, string> = {}
        for (const [k, v] of Object.entries(source.headers ?? {})) headers[k] = resolve(v) ?? v
        // A registered client-side auth provider supplies dynamic headers (e.g. a bearer token from a
        // secure store) for this DIRECT fetch — merged last so it wins over any declared header.
        Object.assign(headers, await externalAuthHeaders({ url, method }))
        const init: RequestInit = { method, headers }
        if (method !== 'GET' && method !== 'HEAD' && source.body) {
            const forBody = (resolveJson && declaresJson(headers)) ? resolveJson : resolve
            init.body = forBody(source.body) ?? source.body
        }
        // An identical READ already in flight is shared, not repeated: a record page whose route `data:`
        // and a listing over the same record (a gallery reading its `gallery` array) asked the API twice
        // for /missions/6 within 10 ms. Each caller gets its own copy — they map and merge it apart.
        if (method === 'GET' || method === 'HEAD') {
            const key = method + ' ' + url + ' ' + JSON.stringify(headers)
            let pending = inFlightReads(fetchImpl).get(key)
            if (!pending) {
                pending = readJson(fetchImpl, url, init)
                inFlightReads(fetchImpl).set(key, pending)
                const forget = () => { inFlightReads(fetchImpl).delete(key) }
                pending.then(forget, forget)
            }
            return pending.then(json => json === null || typeof json !== 'object' ? json : structuredClone(json))
        }
        return readJson(fetchImpl, url, init)
    }
    // A catalogue source goes through the platform's interceptor, if one is registered — offline
    // sync answers a YAML page's calls from the device's copy (restInterceptor.ts).
    if (!declared?.ref) return online()
    return interceptRestSource({
        ref: declared.ref,
        method,
        url: source.url ? (resolveUrl(source.url) ?? source.url) : '',
        state: resolve.state ?? {},
        itemsPath: source.itemsPath,
        totalPath: totalPathOf(declared) ?? null,
        proxied: false,
        template: { url: source.url, body: source.body },
    }, online)
}

/**
 * The {@link RestSourceCall} of a PROXIED call of `declared` (`__restfetch__`): what the server will
 * resolve the templates with is the component state, so that is the call's state.
 */
export function proxiedCallOf(declared: RestDataSource, method: string | undefined, state: Record<string, unknown>): RestSourceCall {
    const source = resolveRestSource(declared)
    return {
        ref: declared.ref ?? '',
        method: (method || source.method || 'GET').toUpperCase(),
        url: '',
        state,
        itemsPath: source.itemsPath,
        totalPath: totalPathOf(declared) ?? null,
        proxied: true,
        template: { url: source.url, body: source.body },
    }
}

const inFlight = new WeakMap<typeof fetch, Map<string, Promise<unknown>>>()

/** The reads in flight through one fetch implementation (tests pass their own). */
const inFlightReads = (fetchImpl: typeof fetch): Map<string, Promise<unknown>> => {
    let reads = inFlight.get(fetchImpl)
    if (!reads) inFlight.set(fetchImpl, reads = new Map())
    return reads
}

/**
 * How long a direct REST call may take, body included (W-1): `fetch` has no timeout, so a stalled
 * API left the page waiting for ever — and a REST action is how a definition-only page or a static
 * bundle WRITES. Same ceiling as the Mateu transport's default.
 */
export const EXTERNAL_REST_TIMEOUT_MS = 60000

async function readJson(fetchImpl: typeof fetch, url: string, init: RequestInit,
                        timeoutMs: number = EXTERNAL_REST_TIMEOUT_MS): Promise<unknown> {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined
    let timedOut = false
    const timer = controller ? setTimeout(() => { timedOut = true; controller.abort() }, timeoutMs) : undefined
    try {
        return await readJsonOnce(fetchImpl, url, controller ? { ...init, signal: controller.signal } : init)
    } catch (e) {
        // our own abort is a timeout the user is told about, not a silent cancellation
        if (timedOut) throw new ExternalRestError(0, chromeText('failTimeout'))
        throw e
    } finally {
        if (timer !== undefined) clearTimeout(timer)
    }
}

async function readJsonOnce(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<unknown> {
    const res = await fetchImpl(url, init)
    if (!res.ok) {
        // keep what the service said about it (its error body) for the user's toast
        // and the fields it names (a validation answer), for the form
        let detail: string | undefined
        let fieldErrors: Record<string, string> | undefined
        try {
            const text = typeof res.text === 'function' ? await res.text() : undefined
            detail = serviceMessageOf(text)
            fieldErrors = fieldErrorsOf(text)
        } catch {
            detail = undefined
        }
        throw new ExternalRestError(res.status, detail, fieldErrors)
    }
    // A write commonly answers 204 No Content (a DELETE almost always does): an empty body is a
    // success with nothing to merge, not a JSON parse error — which used to turn every such delete
    // into a "Request failed" toast after the record was already gone.
    if (res.status === 204 || res.status === 205) return null
    if (typeof res.text !== 'function') return res.json()
    const text = await res.text()
    return text.trim() === '' ? null : JSON.parse(text)
}

/**
 * Fetch a field's options from its {@link RestDataSource}. `resolve` interpolates `${state.x}`
 * templates in the url/headers/body against the current field context (pass the shared
 * `interpolate`); it defaults to identity for tests. Throws on a non-2xx response.
 */
export async function fetchExternalOptions(
    source: RestDataSource,
    resolve: TemplateResolver = (t) => t,
    fetchImpl: typeof fetch = fetch,
): Promise<FetchedOption[]> {
    const json = await fetchExternalJson(source, resolve, fetchImpl)
    const resolved = resolveRestSource(source)
    return mapItemsToOptions(json, resolved.itemsPath, resolved.valuePath, resolved.labelPath)
}

/**
 * Fetch a listing's rows from its {@link RestDataSource}, mapping each JSON item into a row keyed by
 * column id (see {@link mapItemsToRows}). `resolve` interpolates the url/headers/body — pass the
 * shared `interpolate` so `${state.searchText}`/`${state.page}`/`${state.size}` reach a server-side
 * endpoint.
 */
export async function fetchExternalRows(
    source: RestDataSource,
    columnIds: string[],
    resolve: TemplateResolver = (t) => t,
    fetchImpl: typeof fetch = fetch,
    childrenId?: string,
): Promise<Record<string, unknown>[]> {
    const json = await fetchExternalJson(source, resolve, fetchImpl)
    const resolved = resolveRestSource(source)
    // Each column is read by the path the SOURCE maps its id to, which is how a nested response
    // field reaches a flat column: a column id cannot itself be `customer.name`.
    return mapItemsToRows(json, resolved.itemsPath, columnIds, (id) => pathOfField(source, id), childrenId)
}

/**
 * The same fetch, for a source whose SERVER does the searching, filtering and paging.
 *
 * <p>The difference that matters is the total: a page of rows cannot say how many rows matched, so
 * without it a client has to fetch everything to render a pager — which is the whole reason the
 * endpoint was asked to page in the first place. A source declares where the total lives with
 * `totalPath`, and that declaration is also the SIGNAL that the server already applied the
 * conditions, so the caller must not re-apply them over the page it got back.
 *
 * Returns a null total when the response does not carry one, so the caller can fall back rather than
 * render a pager over a number that is not there.
 */
export async function fetchExternalPage(
    source: RestDataSource,
    columnIds: string[],
    resolve: TemplateResolver = (t) => t,
    fetchImpl: typeof fetch = fetch,
    childrenId?: string,
): Promise<{ rows: Record<string, unknown>[]; total: number | null }> {
    const json = await fetchExternalJson(source, resolve, fetchImpl)
    return pageOf(json, source, columnIds, childrenId)
}

/** Shapes an already-fetched response into rows + total. Shared by the direct and proxied paths. */
export function pageOf(
    json: unknown,
    source: RestDataSource,
    columnIds: string[],
    childrenId?: string,
): { rows: Record<string, unknown>[]; total: number | null } {
    const resolved = resolveRestSource(source)
    const rows = mapItemsToRows(json, resolved.itemsPath, columnIds, (id) => pathOfField(source, id), childrenId)
    const raw = getByPath(json, totalPathOf(source))
    const total = typeof raw === 'number' ? raw : Number(raw)
    return { rows, total: Number.isFinite(total) ? total : null }
}
