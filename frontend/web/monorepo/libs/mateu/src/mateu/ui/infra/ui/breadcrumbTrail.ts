import MenuOption from "@mateu/shared/apiClients/dtos/componentmetadata/MenuOption";
import { menuEntryFor, menuTrail, normRoute, plainText, TrailCrumb, type SelectionSource } from "./navTree";
import { chromeLanguage, chromeText } from '@infra/ui/chromeTexts.ts'
import { levelKeyOf } from './levelSwitcher.ts'
import { noteRecent } from './levelRecents.ts'

/**
 * The automatic breadcrumb trail: where a page sits, worked out from what the shell already has —
 * no page declares it.
 *
 * <p>Two sources, in order. The menu path to the page's route: the group(s) and the entry the menu
 * shows for it ("Call center › Reservas"), including the sections a federated pod contributed. Then
 * the CRUD level, from what the route has past that entry: a record ("QN29HB · Giulia Keller",
 * titled with the page's own title when the page IS that record), then «Editar» / «Nuevo». A page that
 * declares its own trail (`@Breadcrumbs`, `BreadcrumbsSupplier`) keeps it; `@NoBreadcrumbs` on the
 * page or on the shell turns this off.
 *
 * <p>It is pure — the menu, the path and the page in, the crumbs out — so both renderers can share it
 * and it can be tested without a DOM.
 */
export interface Crumb extends TrailCrumb {
    /** The index of the server's trail level this crumb draws (a trail crumb only): the level switcher's. */
    level?: number
}

export interface PageInfo {
    /** The page's title, possibly with markup. */
    title?: string
    /** Redwood page-template family from the wire: collection | detail | form | … */
    pageType?: string
    /** The UI language; the document's (or the browser's) when absent. */
    lang?: string
}

const norm = normRoute
const plain = plainText

/**
 * The menu path to `path` — see navTree.menuTrail, where it lives now so the active section and the
 * trail answer from the same rules. Re-exported here, where its callers have always found it.
 */
export { menuTrail, menuEntryFor }

/**
 * Titles of pages seen at their own route, so the «Editar» page can name the record it edits and a
 * level of the server's trail with no cheap label (a deep link) is named as the user saw it.
 */
const recordTitles = new Map<string, string>()

/** Remembers the title of the page shown at `route` (normalised), for the trails drawn later. */
export function noteRouteTitle(route: string | undefined, title: string | undefined): void {
    const text = plain(title)
    if (route === undefined || !text) return
    recordTitles.set(norm(route), text)
}

/** One level of the server's trail (`_trail` in a view fragment's data). */
export interface TrailLevel {
    /** The level's concrete, mount-relative route. */
    route: string
    /** Its name; absent when the server could not name it cheaply. */
    label?: string
    /** `collection` | `record`. */
    kind?: string
    /** Records of this level the server named itself (a GeneralOverview's switcher, §7). */
    siblings?: { route: string, label?: string | null }[]
}

/** The server's trail out of a fragment's data, or undefined when it has none. */
export function trailOf(data: unknown): TrailLevel[] | undefined {
    const trail = (data as { _trail?: unknown } | undefined)?._trail
    if (!Array.isArray(trail) || trail.length === 0) return undefined
    const levels = trail.filter((level): level is TrailLevel =>
        !!level && typeof level === 'object' && typeof (level as TrailLevel).route === 'string')
    return levels.length > 0 ? levels : undefined
}

const lastSegment = (route: string): string => {
    const segments = norm(route).split('/').filter(Boolean)
    const last = segments[segments.length - 1] ?? ''
    try {
        return decodeURIComponent(last)
    } catch {
        return last
    }
}

/**
 * The crumbs of the server's trail (conformance/client/trail-crumbs.json, the reference): each
 * level's label; for the current level without one, the page's title; else the title seen at that
 * route (`seen`); else its id. Every crumb but the last links to its level. Fewer than two levels
 * draw nothing.
 */
export function trailCrumbs(trail: TrailLevel[] | undefined, pageTitle?: string,
                            seen: (route: string) => string | undefined = route => recordTitles.get(norm(route))): Crumb[] {
    if (!trail || trail.length < 2) return []
    return trail.map((level, index) => {
        const last = index === trail.length - 1
        const label = plain(level.label)
        const text = label
            || (last ? plain(pageTitle) : '')
            || seen(level.route)
            || lastSegment(level.route)
        return last ? { text } : { text, route: level.route }
    })
}

/**
 * The whole automatic trail for a page at `path`. Empty when the menu does not know the route (a
 * page reached from nowhere the menu shows gets no half-guessed trail), and when the trail would be
 * a single crumb — the page title says that already.
 */
export function autoTrail(menu: MenuOption[] | undefined, path: string, page: PageInfo = {}, source?: SelectionSource): Crumb[] {
    const { crumbs, matched, pending } = menuTrail(menu, path, source)
    if (!matched) return []
    const trail = [...crumbs]
    if (pending) {
        // A remote section that has not answered (yet, or at all): the section is known — the
        // shell named it — and nothing below it is. The section, then the page's own title.
        const title = plain(page.title)
        if (title && title !== trail[trail.length - 1]?.text) trail.push({ text: title })
        return trail.length < 2 ? [] : trail
    }
    const rest = norm(path).slice(matched.length).split('/').filter(Boolean)
    // the UI language (chromeTexts' rule: the page's, else <html lang>, else the browser's)
    const lang = chromeLanguage(page.lang)
    if (rest.length > 0) {
        const id = decodeURIComponent(rest[0])
        if (id === 'new' || id === 'create') {
            trail.push({ text: chromeText('newRecord', lang) })
        } else {
            const recordRoute = matched + '/' + rest[0]
            const title = plain(page.title)
            if (rest.length === 1 && title) recordTitles.set(recordRoute, title)
            trail.push({ text: recordTitles.get(recordRoute) || id, route: recordRoute })
            if (rest[1] === 'edit') {
                trail.push({ text: chromeText('edit', lang) })
            } else if (rest.length > 1) {
                trail.push({ text: title || decodeURIComponent(rest[rest.length - 1]) })
            }
        }
    }
    if (trail.length < 2) return []
    // the last crumb is where the user is: it goes nowhere
    const last = trail[trail.length - 1]
    trail[trail.length - 1] = { text: last.text }
    return trail
}

/** The crumb the page's "go to parent" leads to: the last one before the current with a route. */
export function parentCrumb(trail: Crumb[]): Crumb | undefined {
    for (let i = trail.length - 2; i >= 0; i--) {
        if (trail[i].route) return trail[i]
    }
    return undefined
}

// The shell's menu, as the outermost app published it. A federated pod's own app renders inside
// the shell and must not replace it: the first app to publish owns the store.
let shellMenu: MenuOption[] | undefined
let shellNoBreadcrumbs = false
let owner: unknown

let shellNavigator: ((option: MenuOption, route: string) => void) | undefined
let shellHref: ((option: MenuOption, route: string) => string | undefined) | undefined

// Where the shell's content came from (navTree.SelectionSource): two remotes may hold the same route.
let shellSource: (() => SelectionSource | undefined) | undefined

const shellMenuListeners = new Set<() => void>()

export function publishShellMenu(from: unknown, menu: MenuOption[] | undefined, noBreadcrumbs: boolean | undefined,
                                 navigate?: (option: MenuOption, route: string) => void,
                                 source?: () => SelectionSource | undefined,
                                 hrefOf?: (option: MenuOption, route: string) => string | undefined): void {
    if (owner && owner !== from && (owner as { isConnected?: boolean }).isConnected !== false) return
    owner = from
    shellHref = hrefOf
    const changed = shellMenu !== menu || shellNoBreadcrumbs !== !!noBreadcrumbs
    shellMenu = menu
    shellNoBreadcrumbs = !!noBreadcrumbs
    shellNavigator = navigate
    shellSource = source
    // A header already drawn keeps the trail it was drawn with: the remote sections arriving (or
    // failing) is news it has to hear, or a cold load stays with the section alone.
    if (changed) shellMenuListeners.forEach(listener => listener())
}

/** Called whenever the shell's menu changes — the remote sections merged in. Returns the unsubscribe. */
export function onShellMenuChange(listener: () => void): () => void {
    shellMenuListeners.add(listener)
    return () => { shellMenuListeners.delete(listener) }
}

/**
 * Navigates to a crumb's route the way a click on the menu does — through the shell's own
 * navigation, which reloads the content (a federated pod's page included). Dispatching the plain
 * route events from inside the page only rewrote the URL: the crud showing the record kept it on
 * screen. False when the shell has no entry for the route (the caller falls back).
 */
/**
 * The URL {@link navigateLikeMenu} takes `route` to, for a crumb's `<a href>` (newTab.ts: Ctrl/⌘-click
 * opens it in a new tab). Undefined when the shell has no entry for the route (the caller resolves
 * it as a plain route).
 */
export function hrefLikeMenu(route: string): string | undefined {
    if (!shellNavigator || !shellHref) return undefined
    const option = menuEntryFor(shellMenu, route, shellSource?.())
    return option ? shellHref(option, route) : undefined
}

export function navigateLikeMenu(route: string): boolean {
    if (!shellNavigator) return false
    const option = menuEntryFor(shellMenu, route, shellSource?.())
    if (!option) return false
    shellNavigator(option, route)
    return true
}

/**
 * The breadcrumb of a page whose answer carried the server's trail: {@link trailCrumbs}, with the
 * menu path to the first level in place of its crumb when the shell's menu holds that exact route
 * (the menu-path prefix stays). Remembers the page's title for the trails drawn later.
 */
export function shellRouteTrail(trail: TrailLevel[], path: string, page: PageInfo): Crumb[] {
    if (shellNoBreadcrumbs || trail.length === 0) return []
    const current = trail[trail.length - 1]
    const pageTitle = plain(page.title)
    noteRouteTitle(current.route, plain(current.label) || pageTitle)
    // a record level shown: one of the recent records of its level (the switcher lists them)
    const last = trail.length - 1
    if (last > 0 && (current.kind === 'record' || (current.siblings?.length ?? 0) > 0)) {
        noteRecent(levelKeyOf(trail, last), current.route, plain(current.label) || pageTitle || null)
    }
    const crumbs: Crumb[] = trailCrumbs(trail, pageTitle).map((crumb, level) => ({ ...crumb, level }))
    if (crumbs.length === 0) return crumbs
    // The URL may carry the mount's path in front of the mount-relative trail: the menu speaks it.
    const here = norm(path)
    const leaf = norm(current.route)
    const mount = here.endsWith(leaf) ? here.slice(0, here.length - leaf.length) : ''
    const first = norm(mount + norm(trail[0].route))
    const menu = menuTrail(shellMenu, first, shellSource?.())
    if (menu.matched !== undefined && !menu.pending && norm(menu.matched) === first && menu.crumbs.length > 0) {
        return [...menu.crumbs, ...crumbs.slice(1)]
    }
    return crumbs
}

export function shellTrail(path: string, page: PageInfo): Crumb[] {
    if (shellNoBreadcrumbs) return []
    return autoTrail(shellMenu, path, page, shellSource?.())
}

/**
 * The path a page was rendered FOR: the URL when its metadata first reached a header. A menu click
 * changes the URL at once and the page it asked for arrives seconds later; reading the live URL
 * meant the PREVIOUS page, re-rendered meanwhile, showed the NEW location's trail over its own title.
 * Keyed on the metadata object, so the old page keeps its own trail until the new one replaces it —
 * trail and title change together, with the content.
 */
const pagePaths = new WeakMap<object, string>()
export const pathOfPage = (metadata: object): string => {
    let path = pagePaths.get(metadata)
    if (path === undefined) {
        path = typeof window !== 'undefined' ? window.location.pathname : ''
        pagePaths.set(metadata, path)
    }
    return path
}
