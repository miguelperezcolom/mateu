/**
 * Where a CRUD listing row's `view` lands, so the row's link can name it (newTab.ts). Dependency-free
 * and alias-free: the React renderers import it as it is; libs/mateu re-exports it from rowOpen.ts.
 */

/** A row that opens: not a group marker, not `viewable: false` (rowOpen.rowOpens). */
const opens = (row: unknown): boolean => {
    if (row == null || typeof row !== 'object') return false
    const r = row as Record<string, unknown>
    return !r.__mateuGroup && r.viewable !== false
}

/** The event a CRUD that edits in a drawer refreshes on (Crud.SAVED_IN_DRAWER_EVENT): its rows open a drawer. */
export const SAVED_IN_DRAWER_EVENT = 'mateu-crud:saved-in-drawer'
/** The marker of a listing embedded in a page (EmbeddedOrchestratorFieldBuilder.EMBEDDED_MARKER). */
export const EMBEDDED_MARKER = '_embeddedMediator'

/**
 * The URL path a CRUD listing's `view` of `row` lands on, so the row's link can name it (Ctrl/⌘-click,
 * a middle click, "Open link in new tab"): the server moves a top-level CRUD to `<its route>/<id>`
 * (NavigateToViewActionHandler / CrudNavigationAdjuster), `id` = the row's id field: the listing
 * state's `idFieldForRow` when it carries one, else `idField` (the listing's identifier column, or its
 * `id` column — what the listing itself reads a row's id from). So, from the path the listing is on
 * (`path`, the address bar's, query dropped), `path/<id>`.
 *
 * Undefined — the row keeps opening by its action only — when that is not where it goes: no id
 * field or no id, a row that does not open, a listing embedded in a page (it moves inside its tab),
 * a CRUD that edits in a drawer (no record page).
 */
export function viewRecordPath(args: {
    path: string
    row: unknown
    state?: Record<string, unknown>
    idField?: string
    triggers?: ReadonlyArray<{ eventName?: string | null } | null | undefined> | null
    route?: string | null
}): string | undefined {
    const { row, state } = args
    const idField = state?.['idFieldForRow'] ?? args.idField
    if (typeof idField !== 'string' || !idField || !opens(row)) return undefined
    const id = (row as Record<string, unknown>)[idField]
    if (id === undefined || id === null || id === '' || typeof id === 'object') return undefined
    const marker = state?.[EMBEDDED_MARKER]
    if (marker === true || marker === 'true' || marker === 1 || marker === '1') return undefined
    if (args.route && args.route.includes(EMBEDDED_MARKER)) return undefined
    if ((args.triggers ?? []).some(t => t?.eventName === SAVED_IN_DRAWER_EVENT)) return undefined
    const base = String(args.path ?? '').split(/[?#]/)[0].replace(/\/+$/, '')
    return base + '/' + encodeURIComponent(String(id))
}
