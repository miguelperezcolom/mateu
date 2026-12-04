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
    action: 'list' | 'save' | 'delete' | 'default',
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

const send = (scope: string, action: 'save' | 'delete' | 'default', parameters: Record<string, unknown>) => {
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

/**
 * A view's conditions as they apply to the listing NOW: keys it no longer has (a filter renamed or
 * removed since the view was saved) are dropped and named, so the user is told instead of seeing a
 * condition silently ignored. `knownKeys` = the listing's state keys (searchText, each filter,
 * `<field>_from`/`_to` for ranges).
 */
export const reconcileView = (view: SavedView, knownKeys: Iterable<string>): { values: Record<string, unknown>, dropped: string[] } => {
    const known = new Set(knownKeys)
    const values: Record<string, unknown> = {}
    const dropped: string[] = []
    for (const [key, value] of Object.entries(view.values ?? {})) {
        if (known.has(key)) values[key] = value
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
