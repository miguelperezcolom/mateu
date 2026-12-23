// Saved views on listings: a named snapshot of the smart search bar's conditions (free-text keyword
// + every applied filter value, range bounds included), per listing (its pathname — the same
// per-route granularity the URL-filter sync uses). Marking a view as default makes the listing open
// with it applied when the URL carries no explicit filter params.
//
// Two homes, one API:
//  - the BROWSER (localStorage, one entry per origin holding {scope: SavedView[]}) — the app keeps
//    them there (`mateu.saved-views.storage=browser`) or the caller is anonymous;
//  - the SERVER (`AppDto.savedViewsOnServer`): the `_saved-views-*` app-level actions own them and
//    this module keeps a MEMORY cache per listing (never localStorage: on a shared computer the next
//    person must not see them). Reads answer from the cache and fetch the listing once; every change
//    is sent and the server's answer replaces the cache. The server checks everything.

export interface SavedView {
    name: string
    /** filter values by state key (searchText + <fieldId> / <fieldId>_from / <fieldId>_to …) */
    values: Record<string, unknown>
    isDefault?: boolean
}

/** How this page reaches the server's saved views: one call per action, answering the listing's views. */
export type SavedViewsServer = (
    action: 'list' | 'save' | 'delete' | 'default' | 'rename',
    parameters: Record<string, unknown>,
) => Promise<SavedView[]>

const KEY = 'mateu-saved-views'

let server: SavedViewsServer | undefined
const cache = new Map<string, SavedView[]>()
const loading = new Map<string, Promise<SavedView[]>>()
const listeners = new Set<(scope: string) => void>()

/** The app says where its views live (called with the App metadata; undefined = the browser). */
export const configureSavedViewsServer = (next: SavedViewsServer | undefined) => {
    if (next === server) return
    server = next
    cache.clear()
    loading.clear()
}

export const savedViewsOnServer = (): boolean => server !== undefined

/** Called when a listing's views changed (the server answered, or a local edit). */
export const onSavedViewsChange = (listener: (scope: string) => void): (() => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

const changed = (scope: string) => listeners.forEach(l => { try { l(scope) } catch { /* a listener's own problem */ } })

const readAll = (): Record<string, SavedView[]> => {
    try {
        return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, SavedView[]>
    } catch {
        return {}
    }
}

const writeAll = (views: Record<string, SavedView[]>) => {
    try {
        localStorage.setItem(KEY, JSON.stringify(views))
    } catch {
        // storage unavailable (private mode…): views just won't survive a reload
    }
}

const answered = (scope: string, views: SavedView[]) => {
    cache.set(scope, Array.isArray(views) ? views : [])
    changed(scope)
}

/** Fetches a listing's views from the server (once at a time); resolves with them. */
export const loadSavedViews = (scope: string): Promise<SavedView[]> => {
    if (!server) return Promise.resolve(listSavedViews(scope))
    const pending = loading.get(scope)
    if (pending) return pending
    const call = server('list', { scope })
        .then(views => { answered(scope, views); return cache.get(scope) ?? [] })
        .catch(() => { if (!cache.has(scope)) answered(scope, []); return cache.get(scope) ?? [] })
        .finally(() => loading.delete(scope))
    loading.set(scope, call)
    return call
}

/** Whether the listing's views are known (always in the browser; once fetched from the server). */
export const savedViewsLoaded = (scope: string): boolean => !server || cache.has(scope)

const send = (scope: string, action: 'save' | 'delete' | 'default' | 'rename', parameters: Record<string, unknown>) => {
    if (!server) return
    server(action, { scope, ...parameters })
        .then(views => answered(scope, views))
        // refused or failed: the server's own list is the truth again (the error was already shown)
        .catch(() => { cache.delete(scope); void loadSavedViews(scope) })
}

export const listSavedViews = (scope: string): SavedView[] => {
    if (server) {
        if (!cache.has(scope)) void loadSavedViews(scope)
        return cache.get(scope) ?? []
    }
    return readAll()[scope] ?? []
}

/** Saves (or replaces, matching by name) a view. Empty names or empty snapshots are ignored. */
export const saveView = (scope: string, view: SavedView) => {
    const name = view.name?.trim()
    if (!name || Object.keys(view.values ?? {}).length === 0) return
    if (server) {
        const views = (cache.get(scope) ?? []).filter(existing => existing.name !== name)
        cache.set(scope, [...views, { ...view, name }])
        changed(scope)
        send(scope, 'save', { name, values: view.values, isDefault: view.isDefault === true })
        return
    }
    const all = readAll()
    const views = (all[scope] ?? []).filter(existing => existing.name !== name)
    views.push({ ...view, name })
    all[scope] = views
    writeAll(all)
}

export const deleteView = (scope: string, name: string) => {
    if (server) {
        cache.set(scope, (cache.get(scope) ?? []).filter(existing => existing.name !== name))
        changed(scope)
        send(scope, 'delete', { name })
        return
    }
    const all = readAll()
    const views = (all[scope] ?? []).filter(existing => existing.name !== name)
    if (views.length === 0) {
        delete all[scope]
    } else {
        all[scope] = views
    }
    writeAll(all)
}

/** Marks one view as the scope's default — or clears it when it already was (or name is undefined). */
export const setDefaultView = (scope: string, name: string | undefined) => {
    const toggled = (views: SavedView[]) => views.map(view => ({
        ...view,
        isDefault: view.name === name ? !view.isDefault : false,
    }))
    if (server) {
        const next = toggled(cache.get(scope) ?? [])
        cache.set(scope, next)
        changed(scope)
        send(scope, 'default', { name: next.find(view => view.isDefault)?.name ?? null })
        return
    }
    const all = readAll()
    all[scope] = toggled(all[scope] ?? [])
    writeAll(all)
}

export const defaultView = (scope: string): SavedView | undefined =>
    listSavedViews(scope).find(view => view.isDefault)

// ── the listing's LAYOUT in a view: sort, columns (order + hidden), page size and result view ──
// Kept as reserved keys of the same `values` (plain lists and numbers: what the server accepts),
// so a view stays one flat map on the wire and in every store.

export const SORT_KEY = '_sort'
export const COLUMN_ORDER_KEY = '_columnOrder'
export const HIDDEN_COLUMNS_KEY = '_hiddenColumns'
export const PAGE_SIZE_KEY = '_pageSize'
/** the user's choice of result view (table / list / cards / masterDetail) on a listing that offers several */
export const GRID_LAYOUT_KEY = '_gridLayout'
export const LAYOUT_KEYS = [SORT_KEY, COLUMN_ORDER_KEY, HIDDEN_COLUMNS_KEY, PAGE_SIZE_KEY, GRID_LAYOUT_KEY]

export interface SortEntry { fieldId: string, direction: string }

export interface ListingLayout {
    sort?: SortEntry[]
    columnOrder?: string[]
    hiddenColumns?: string[]
    pageSize?: number
    gridLayout?: string
}

/** The layout as view values — only what differs from the listing's own default. */
export const layoutValuesOf = (layout: ListingLayout, defaultPageSize?: number, defaultGridLayout?: string): Record<string, unknown> => {
    const values: Record<string, unknown> = {}
    const sort = (layout.sort ?? []).filter(s => s && s.fieldId && s.direction)
    if (sort.length) values[SORT_KEY] = sort.map(s => `${s.fieldId}:${s.direction}`)
    if (layout.columnOrder?.length) values[COLUMN_ORDER_KEY] = [...layout.columnOrder]
    if (layout.hiddenColumns?.length) values[HIDDEN_COLUMNS_KEY] = [...layout.hiddenColumns]
    const size = Number(layout.pageSize)
    if (size > 0 && size !== Number(defaultPageSize)) values[PAGE_SIZE_KEY] = size
    if (layout.gridLayout && layout.gridLayout !== defaultGridLayout) values[GRID_LAYOUT_KEY] = layout.gridLayout
    return values
}

const stringList = (value: unknown): string[] =>
    Array.isArray(value) ? value.map(String).filter(Boolean) : typeof value === 'string' && value ? value.split(',') : []

/** The layout a view carries (nothing set = the listing's default). */
export const layoutOf = (values: Record<string, unknown> | undefined): ListingLayout => {
    const v = values ?? {}
    const sort = stringList(v[SORT_KEY]).map(entry => {
        const at = entry.lastIndexOf(':')
        return at > 0 ? { fieldId: entry.substring(0, at), direction: entry.substring(at + 1) } : { fieldId: entry, direction: 'ascending' }
    })
    const size = Number(v[PAGE_SIZE_KEY])
    return {
        sort,
        columnOrder: stringList(v[COLUMN_ORDER_KEY]),
        hiddenColumns: stringList(v[HIDDEN_COLUMNS_KEY]),
        pageSize: size > 0 ? size : undefined,
        gridLayout: typeof v[GRID_LAYOUT_KEY] === 'string' && v[GRID_LAYOUT_KEY] ? v[GRID_LAYOUT_KEY] as string : undefined,
    }
}

/** The view's conditions without its layout (what the filter chips show). */
export const conditionsOf = (values: Record<string, unknown> | undefined): Record<string, unknown> =>
    Object.fromEntries(Object.entries(values ?? {}).filter(([key]) => !LAYOUT_KEYS.includes(key)))

/** Renames a view (its values and its star stay). An empty name, or one taken, is ignored here —
 *  kept on the server, the server refuses it and says why. */
export const renameView = (scope: string, name: string, newName: string) => {
    const next = newName?.trim()
    if (!next || next === name) return
    if (server) {
        cache.set(scope, (cache.get(scope) ?? []).map(view => view.name === name ? { ...view, name: next } : view))
        changed(scope)
        send(scope, 'rename', { name, newName: next })
        return
    }
    const all = readAll()
    const views = all[scope] ?? []
    if (views.some(view => view.name === next)) return
    all[scope] = views.map(view => view.name === name ? { ...view, name: next } : view)
    writeAll(all)
}

/**
 * A view's conditions as they apply to the listing NOW: keys it no longer has (a filter renamed or
 * removed since the view was saved) are dropped and named, so the user is told instead of seeing a
 * condition silently ignored. `knownKeys` = the listing's state keys (searchText, each filter,
 * `<field>_from`/`_to` for ranges).
 */
export const reconcileView = (view: SavedView, knownKeys: Iterable<string>, knownColumns?: Iterable<string>): { values: Record<string, unknown>, dropped: string[] } => {
    const known = new Set(knownKeys)
    const columns = knownColumns ? new Set(knownColumns) : undefined
    const values: Record<string, unknown> = {}
    const dropped: string[] = []
    for (const [key, value] of Object.entries(view.values ?? {})) {
        if (LAYOUT_KEYS.includes(key)) {
            if (!columns || key === PAGE_SIZE_KEY || key === GRID_LAYOUT_KEY) { values[key] = value; continue }
            // a sort or a column of a field the listing no longer has
            const kept = stringList(value).filter(entry => {
                const id = key === SORT_KEY ? entry.substring(0, entry.lastIndexOf(':') > 0 ? entry.lastIndexOf(':') : entry.length) : entry
                if (columns.has(id)) return true
                dropped.push(id)
                return false
            })
            if (kept.length) values[key] = kept
        } else if (known.has(key)) values[key] = value
        else dropped.push(key.replace(/_(from|to)$/, ''))
    }
    return { values, dropped: [...new Set(dropped)] }
}

/** The views an answer carries (`data._savedViews`); throws with the server's message on a refusal. */
export const savedViewsOf = (increment: { fragments?: { data?: unknown }[], messages?: { variant?: string, title?: string, text?: string }[] } | undefined): SavedView[] => {
    for (const fragment of increment?.fragments ?? []) {
        const views = (fragment?.data as Record<string, unknown> | undefined)?.['_savedViews']
        if (Array.isArray(views)) return views as SavedView[]
    }
    const refusal = increment?.messages?.find(m => m.variant === 'error' || m.variant === 'warning')
    throw new Error(refusal?.text || refusal?.title || 'The saved views could not be updated')
}

/**
 * A condition set in a comparable form: unset values (null, '', []) dropped, keys sorted, and a
 * multi-value as its sorted values joined by commas — a list saved from the bar and the same list
 * read back from the URL (`a,b`) are the same condition. The same rule runs in the Redwood renderer
 * (apps/redwood/poc/prefs.mjs, sameViewValues).
 */
const isUnset = (v: unknown): boolean =>
    v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)

const listOf = (v: unknown): string[] | null => {
    if (Array.isArray(v)) return v.map(String)
    if (typeof v === 'string' && v.includes(',')) return v.split(',')
    return null
}

const byText = (a: string, b: string): number => a.localeCompare(b)

const comparable = (values: Record<string, unknown> | undefined): string => {
    const entries = Object.entries(values ?? {})
        .filter(([, v]) => !isUnset(v))
        .map(([k, v]): [string, string] => {
            const list = listOf(v)
            return [k, list ? list.map(s => s.trim()).filter(Boolean).sort(byText).join(',') : String(v)]
        })
        .sort(([a], [b]) => byText(a, b))
    return JSON.stringify(entries)
}

export const sameViewValues = (a: Record<string, unknown> | undefined, b: Record<string, unknown> | undefined): boolean =>
    comparable(a) === comparable(b)

/** The saved view the current conditions ARE (null when nothing is applied or none matches): the
 *  listing shows its name, so the user sees which view is on and how to get back to it. */
export const activeView = (views: SavedView[], values: Record<string, unknown>): SavedView | undefined =>
    comparable(values) === '[]' ? undefined : views.find(view => sameViewValues(view.values, values))
