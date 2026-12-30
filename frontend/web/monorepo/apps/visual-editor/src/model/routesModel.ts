import { stringify } from 'yaml'
import { parseSpec } from './specYaml'

/**
 * The editor's model of a mount's route registry (`routes.yaml`): the list of entries binding a URL
 * to a definition, a view model and its parameters. Distinct from a page/partial (a component tree)
 * — this is structured data, edited as a table, and needs no backend.
 *
 * See `RouteEntry` (backend) and `routes-schema.json`. Two file shapes are accepted: a `routes:`
 * envelope (which may also carry an `app:` block — the data-authored app shell) or a bare list of
 * entries. Everything alongside `routes:` (the `app:` block, any future key) is preserved verbatim
 * so the routes editor never clobbers what the app editor owns.
 */
export interface RouteRow {
    route: string
    /** The layout file this route renders — authored as `layout:`. */
    definition?: string
    viewModel?: string
    fixedParams?: Record<string, unknown>
    defaultParams?: Record<string, unknown>
    /** The route's `data:` — a named source (`swapi-person`) or an inline `{ ref | url, … }` descriptor. */
    data?: string | Record<string, unknown>
    /** On a route with children: the child (relative) that opens when the parent is reached alone. */
    defaultChild?: string
    /** Nested routes rendered in this route's slot — a record master's routed tabs. */
    children?: RouteRow[]
    /** Every other key of the entry (`state`, `appData`, `show`, `parent`, a future one…), kept verbatim. */
    extra?: Record<string, unknown>
}

export interface RoutesDoc {
    routes: RouteRow[]
    /** True when the source used a `routes:` envelope; false for a bare top-level list. */
    enveloped: boolean
    /** Top-level keys other than `routes` (e.g. `app:`), kept verbatim and re-emitted on save. */
    preamble: Record<string, unknown>
}

/** Whether this YAML is a route file (`type: Routes`, a `routes:` envelope, or a bare list). */
export function isRoutesYaml(yaml: string): boolean {
    let root: unknown
    try { root = parseSpec(yaml) } catch { return false }
    if (Array.isArray(root)) return true
    if (!root || typeof root !== 'object') return false
    const type = (root as any).type
    if (type === 'UI' || type === 'AppShell') return false // a mount / app shell, not a route table
    return type === 'Routes' || Array.isArray((root as any).routes)
}

const KNOWN = ['route', 'layout', 'viewModel', 'fixedParams', 'defaultParams', 'data', 'defaultChild', 'children']

function toRow(entry: any): RouteRow {
    const row: RouteRow = { route: typeof entry?.route === 'string' ? entry.route : '' }
    if (typeof entry?.layout === 'string') row.definition = entry.layout
    if (typeof entry?.viewModel === 'string') row.viewModel = entry.viewModel
    if (entry?.fixedParams && typeof entry.fixedParams === 'object') row.fixedParams = entry.fixedParams
    if (entry?.defaultParams && typeof entry.defaultParams === 'object') row.defaultParams = entry.defaultParams
    if (typeof entry?.data === 'string' || (entry?.data && typeof entry.data === 'object')) row.data = entry.data
    if (typeof entry?.defaultChild === 'string') row.defaultChild = entry.defaultChild
    if (Array.isArray(entry?.children)) row.children = entry.children.map(toRow)
    const extra: Record<string, unknown> = {}
    if (entry && typeof entry === 'object') {
        for (const k of Object.keys(entry)) if (!KNOWN.includes(k)) extra[k] = entry[k]
    }
    if (Object.keys(extra).length) row.extra = extra
    return row
}

export function parseRoutes(yaml: string): RoutesDoc {
    let root: unknown
    try { root = parseSpec(yaml) } catch { root = null }
    if (Array.isArray(root)) {
        return { routes: root.map(toRow), enveloped: false, preamble: {} }
    }
    if (root && typeof root === 'object' && Array.isArray((root as any).routes)) {
        // Drop the `type` discriminator from the preamble — it is re-emitted as `type: Routes` on
        // serialize. Everything else (e.g. `$schema`) is preserved.
        const { routes, type, ...preamble } = root as any
        void type
        return { routes: routes.map(toRow), enveloped: true, preamble }
    }
    // Not a recognisable routes file (or empty): start an empty envelope.
    return { routes: [], enveloped: true, preamble: {} }
}

function rowToRaw(row: RouteRow): Record<string, unknown> {
    const out: Record<string, unknown> = { route: row.route ?? '' }
    if (row.definition !== undefined) out.layout = row.definition
    if (row.viewModel !== undefined) out.viewModel = row.viewModel
    if (row.data !== undefined) out.data = row.data
    if (row.fixedParams) out.fixedParams = row.fixedParams
    if (row.defaultParams) out.defaultParams = row.defaultParams
    if (row.defaultChild !== undefined) out.defaultChild = row.defaultChild
    if (row.children) out.children = row.children.map(rowToRaw)
    return { ...out, ...(row.extra ?? {}) }
}

/** Serialize back, omitting empty fields and empty param maps, and preserving the preamble. */
export function serializeRoutes(doc: RoutesDoc): string {
    // Always the `type: Routes` envelope so every route file is discriminated uniformly with the
    // mount (UI) and app (AppShell) files.
    return stringify({ type: 'Routes', ...doc.preamble, routes: doc.routes.map(rowToRaw) })
}

/** The name a route's `data:` refers to (a bare name or `{ ref }`), for the picker; '' when inline/absent. */
export function dataRef(data: RouteRow['data']): string {
    if (typeof data === 'string') return data
    if (data && typeof data.ref === 'string') return data.ref
    return ''
}

/** Every route of the tree with its ABSOLUTE path (children joined to their parent), depth-first. */
export function flattenRoutes(rows: RouteRow[], prefix = ''): (RouteRow & { absolute: string })[] {
    const out: (RouteRow & { absolute: string })[] = []
    for (const r of rows) {
        const absolute = prefix ? (r.route ? `${prefix}/${r.route}` : prefix) : r.route
        out.push({ ...r, absolute })
        if (r.children?.length) out.push(...flattenRoutes(r.children, absolute))
    }
    return out
}

/**
 * A record master whose tabs are pages: the parent route plus one child per tab, the first opening
 * by default — the routes half of the «master with routed tabs» recipe (route-registry.md).
 */
export function masterWithTabs(route: string, tabs: string[]): RouteRow {
    const children: RouteRow[] = tabs.map((t) => ({ route: t, definition: `${t}.yaml` }))
    return { route, definition: 'master.yaml', defaultChild: tabs[0], children }
}

/** Parse a `key=value, key2=value2` string into a param map, coercing obvious booleans/numbers. */
export function parseParams(text: string): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const pair of splitPairs(text)) {
        const eq = pair.indexOf('=')
        if (eq < 0) continue
        const key = pair.slice(0, eq).trim()
        if (!key) continue
        out[key] = coerce(pair.slice(eq + 1).trim())
    }
    return out
}

/** Split on the commas that separate pairs: not those inside a JSON value (`"a, b"`, `{…}`, `[…]`). */
function splitPairs(text: string): string[] {
    const out: string[] = []
    let from = 0, depth = 0, quoted = false
    for (let i = 0; i < text.length; i++) {
        const c = text[i]
        if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; continue }
        // a quote opens a JSON text only where a value starts: 5" pipe is just text
        if (c === '"' && (depth || /=\s*$/.test(text.slice(from, i)))) quoted = true
        else if ((c === '{' || c === '[') && (depth || /=\s*$/.test(text.slice(from, i)))) depth++
        else if ((c === '}' || c === ']') && depth) depth--
        else if (c === ',' && !depth) { out.push(text.slice(from, i)); from = i + 1 }
    }
    out.push(text.slice(from))
    return out
}

/** Render a param map back as a `key=value, …` string for editing. */
export function formatParams(params: Record<string, unknown> | undefined): string {
    if (!params) return ''
    return Object.entries(params).map(([k, v]) => `${k}=${formatValue(v)}`).join(', ')
}

/** A value as it is typed: plain when that reads back the same, JSON when it would not (`"1"`, a list, a comma). */
function formatValue(v: unknown): string {
    if (typeof v !== 'string') return JSON.stringify(v)
    return coerce(v) === v && v === v.trim() && !v.includes(',') && !/^["{[]/.test(v) ? v : JSON.stringify(v)
}

function coerce(value: string): unknown {
    if (value === 'null') return null
    if (/^["{[]/.test(value)) {
        try { return JSON.parse(value) } catch { return value }
    }
    if (value === 'true') return true
    if (value === 'false') return false
    if (value !== '' && !isNaN(Number(value)) && /^-?\d+(\.\d+)?$/.test(value)) return Number(value)
    return value
}
