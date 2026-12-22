// User-switchable result views: a listing that declares `gridLayouts` (the server's
// Listing.gridLayouts()) lets the user switch its rows between those layouts. The choice is
// remembered per listing in the browser — one localStorage entry per origin holding
// {scope: layout}, where the scope is the listing's pathname + its component id (two listings on
// one page keep their own) — and it also travels with a saved view (savedViewsStore's
// `_gridLayout` layout key). Purely client-side: the server keeps sending `gridLayout` (the
// default) and `gridLayouts` (the choices), and the rows already fetched are re-drawn.

export const GRID_LAYOUTS_STORAGE_KEY = 'mateu-grid-layouts'

/** The layouts a user may switch between: ways of looking at the same rows (tree is a data shape). */
export const SWITCHABLE_GRID_LAYOUTS = ['table', 'list', 'cards', 'masterDetail'] as const

export type SwitchableGridLayout = typeof SWITCHABLE_GRID_LAYOUTS[number]

/** The scope a listing's choice is kept under: its route and its id. */
export const gridLayoutScope = (listingId?: string, pathname: string = window.location.pathname): string =>
    `${pathname}#${listingId || 'crud'}`

const readAll = (): Record<string, string> => {
    try {
        const parsed = JSON.parse(localStorage.getItem(GRID_LAYOUTS_STORAGE_KEY) ?? '{}')
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Record<string, string> : {}
    } catch {
        return {}
    }
}

const writeAll = (all: Record<string, string>) => {
    try {
        localStorage.setItem(GRID_LAYOUTS_STORAGE_KEY, JSON.stringify(all))
    } catch {
        // storage unavailable (private mode…): the choice just won't survive a reload
    }
}

export const readGridLayout = (scope: string): string | undefined => {
    const value = readAll()[scope]
    return typeof value === 'string' ? value : undefined
}

/** Remembers the user's choice; undefined (or the listing's default) forgets it. */
export const writeGridLayout = (scope: string, layout: string | undefined, defaultLayout?: string) => {
    const all = readAll()
    if (!layout || layout === defaultLayout) delete all[scope]
    else all[scope] = layout
    writeAll(all)
}

/** The choices a listing offers (switchable ones, no duplicates); fewer than two = none. */
export const offeredGridLayouts = (gridLayouts: readonly string[] | undefined | null): SwitchableGridLayout[] => {
    const offered: SwitchableGridLayout[] = []
    for (const layout of gridLayouts ?? []) {
        if ((SWITCHABLE_GRID_LAYOUTS as readonly string[]).includes(layout) && !offered.includes(layout as SwitchableGridLayout)) {
            offered.push(layout as SwitchableGridLayout)
        }
    }
    return offered.length >= 2 ? offered : []
}

/** The layout to draw: the remembered choice when it is still offered, else the wire's default. */
export const chosenGridLayout = (offered: readonly string[], wireDefault: string | undefined, remembered: string | undefined): string | undefined =>
    remembered && offered.includes(remembered) ? remembered : wireDefault

/** A glyph per layout for the switcher (the accessible name is the text, not the glyph). */
export const GRID_LAYOUT_GLYPHS: Record<SwitchableGridLayout, string> = {
    table: '▦',
    list: '☰',
    cards: '▣',
    masterDetail: '◫',
}
