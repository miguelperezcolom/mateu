import type MenuOption from "@mateu/shared/apiClients/dtos/componentmetadata/MenuOption";
import type RestSourceEntry from "@mateu/shared/apiClients/dtos/componentmetadata/RestSourceEntry";
import { chromeTextf } from './chromeTexts.ts'

/**
 * The navigation tree: one menu, worked out from the route — which section and which entry are
 * active, the menu path to a page, and how the menus of federated remotes are merged into the
 * shell's.
 *
 * <p>Pure — the menu and the path in, the answer out — so every renderer shares the same rules and
 * they can be tested without a DOM. The Redwood bridge cannot import TypeScript: it carries a port of
 * these rules in apps/redwood/poc (navTree.mjs), under the same tests.
 *
 * <p>A remote section arrives as a placeholder ({@code remote: true}, no children) until its remote
 * answers. What the shell knows of it before that — its label and the route prefix its screens live
 * under ({@link mountPrefix}) — is enough for the active section and the first breadcrumb, so a cold
 * load does not have to wait for the remote to show where the user is.
 */

/** A route as compared here: no query or fragment, a leading slash, no trailing one. */
export const normRoute = (r: string | undefined | null): string => {
    let s = (r ?? '').trim()
    const q = s.search(/[?#]/)
    if (q >= 0) s = s.slice(0, q)
    if (s && !s.startsWith('/')) s = '/' + s
    while (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1)
    return s
}

/** A label as text: markup out (repeatedly, so nothing is rebuilt from the pieces), then any bracket left. */
export const plainText = (text: string | undefined): string => {
    let s = text ?? ''
    let previous: string
    do {
        previous = s
        s = s.replace(/<[^<>]*>/g, '')
    } while (s !== previous)
    return s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim()
}

/** True when `path` is `route` or lives under it. The root never matches by prefix. */
export const routeCovers = (route: string, path: string): boolean =>
    !!route && route !== '/' && (path === route || path.startsWith(route + '/'))

/** A remote section still waiting for (or given up on) its remote's menu. */
/**
 * The URL path of the root of the app served at `baseUrl`: `/back-office` for a non-root mount,
 * `/` for the root one (and for a remote base url, which is not a path of this page).
 */
export const mountRootPath = (baseUrl: string | undefined | null): string => {
    if (!baseUrl || baseUrl.includes('://')) return '/'
    const path = '/' + baseUrl.replace(/^\/+|\/+$/g, '')
    return path === '/' ? '/' : path
}

export const isMount = (option: MenuOption | undefined): boolean => !!option && !!option.remote

/**
 * The prefix a remote section's screens live under, as the shell knows it before the remote
 * answers: the one the server sends (`routePrefix`, the remote's own mount path), else its path,
 * else its route.
 */
export const mountPrefix = (option: MenuOption): string =>
    isMount(option) ? normRoute(option.routePrefix || option.path || option.route) : ''

/**
 * Where the screen on display was loaded from, to tell apart two entries with the same route.
 *
 * <p>A remote's routes are mount-relative and spliced into the shell's menu as they are, so two
 * remotes — two apps of one service, say, each with its own «Concerts» — can both hold `/concerts`.
 * By route alone both are the active one, and the menu band marked both sections at once. The base
 * url the content came from (`base`; the remote's, or the shell's own) is what names the one the
 * user went through. `shellBase` is the shell's base url: the base of the entries that name none.
 */
export interface SelectionSource {
    base: string | undefined
    shellBase: string | undefined
}

/** A base url with no trailing '/'s, in linear time (a /\/+$/ regex backtracks on a long run of slashes). */
const trimBase = (base: string | undefined | null): string => {
    const s = (base ?? '').trim()
    let end = s.length
    while (end > 0 && s.codePointAt(end - 1) === 47) end--
    return s.slice(0, end)
}

/** Whether `option` (an entry, or a remote section) is served from the base `source` names. */
const servedFrom = (option: MenuOption, source: SelectionSource): boolean =>
    trimBase(option.baseUrl || source.shellBase) === trimBase(source.base || source.shellBase)

/**
 * How specifically `option` (with whatever it holds) covers `path`: the length of the longest
 * route in it that `path` is or lives under; -1 when none does. A remote section counts with its
 * prefix; a group with its own route and every entry below it. With a `source`, only the entries
 * (and remote sections) served from that base count.
 */
export const coverLength = (option: MenuOption | undefined, path: string, source?: SelectionSource): number => {
    if (!option || option.separator) return -1
    const current = normRoute(path)
    if (isMount(option)) {
        const prefix = mountPrefix(option)
        return routeCovers(prefix, current) && (!source || servedFrom(option, source)) ? prefix.length : -1
    }
    let best = -1
    const own = normRoute(option.route)
    const children = option.submenus ?? []
    // a group's own route is a heading's, not a page served from somewhere: it counts as it is
    if (routeCovers(own, current) && (!source || children.length > 0 || servedFrom(option, source))) best = own.length
    for (const child of children) best = Math.max(best, coverLength(child, current, source))
    return best
}

/** Whether `option` is the active one — or holds it — for `path` (served from `source`, if given). */
export const isActiveFor = (option: MenuOption, path: string, source?: SelectionSource): boolean =>
    coverLength(option, path, source) >= 0

/**
 * Whether `option` is the active one for `path` AMONG `menu`: it covers `path` (isActiveFor) and no
 * entry of the menu covers it more specifically. An entry whose route is only a PREFIX of the
 * current one (`/orders` on `/orders/pending`) stays active only while nothing longer answers — on
 * `/orders/42` (no entry of its own) it is, on `/orders/pending` the «Pending» entry is, alone. A
 * group holding the most specific entry is active too (it covers with that entry's length).
 */
export const isMostSpecificFor = (option: MenuOption, menu: MenuOption[] | undefined, path: string, source?: SelectionSource): boolean => {
    const own = coverLength(option, path, source)
    if (own < 0) return false
    return (menu ?? []).every(other => coverLength(other, path, source) <= own)
}

/**
 * The spelling of `path` the menu's entries use. Under a non-root mount (`/shop`) the route on
 * screen is mount-relative (`/orders/pending`, a fresh load) while an entry authored with the full
 * path carries the mount (`/shop/orders/pending`, a RouteLink) — and after a click the shell holds the
 * entry's own spelling. Whichever of the two the menu covers more specifically is the one to compare;
 * `path` itself on a tie (or at the root mount).
 */
export const menuSpellingOf = (menu: MenuOption[] | undefined, path: string, mountPath: string | undefined, source?: SelectionSource): string => {
    const mount = normRoute(mountPath)
    const current = normRoute(path)
    if (!mount || mount === '/' || current === mount || current.startsWith(mount + '/')) return path
    const withMount = mount + (current === '/' ? '' : current)
    const best = (p: string) => Math.max(-1, ...(menu ?? []).map(option => coverLength(option, p, source)))
    return best(withMount) > best(path) + mount.length ? withMount : path
}

/**
 * The `source` to tell the active entry by: itself when some entry of the menu served from it
 * covers `path`, undefined otherwise — route alone, then, as before. The base a screen was loaded
 * from does not always name an entry (a page a local screen navigated to, a base spelt another way),
 * and an unknown base must not leave the menu with nothing active.
 */
export function selectionSourceFor(menu: MenuOption[] | undefined, path: string, source: SelectionSource | undefined): SelectionSource | undefined {
    if (!source || !source.base) return undefined
    return (menu ?? []).some(option => coverLength(option, path, source) >= 0) ? source : undefined
}

/**
 * The index of the top-level option that holds `path` most specifically — a section of a remote
 * that has not answered yet included — or NaN when none does. On a tie the first one wins.
 */
export function activeTopIndex(menu: MenuOption[] | undefined, path: string, source?: SelectionSource): number {
    let bestIdx = NaN
    let bestLength = -1
    const from = selectionSourceFor(menu, path, source)
    ;(menu ?? []).forEach((option, i) => {
        const length = coverLength(option, path, from)
        if (length > bestLength) {
            bestLength = length
            bestIdx = i
        }
    })
    return bestIdx
}

export interface TrailCrumb {
    text: string
    /** Where the crumb goes; absent on a group with no route of its own, and on the last crumb. */
    route?: string
}

/**
 * The menu path to `path`: the entry whose route is the longest prefix of it, and the groups above
 * it. The home entry (route "" or "/") never wins by prefix — it would match everything.
 *
 * <p>Hidden entries count: they are not drawn, but a page under one still sits somewhere (an inbox
 * reached from a header widget is still Inbox › Tasks). A remote section that has not answered
 * counts by its prefix, as the section alone — `pending`, because what is below it is not known yet.
 */
export function menuTrail(menu: MenuOption[] | undefined, path: string, source?: SelectionSource): { crumbs: TrailCrumb[], matched?: string, pending?: boolean } {
    const current = normRoute(path)
    // two remotes holding the route: the trail goes through the one the screen came from
    const from = selectionSourceFor(menu, path, source)
    let best: { crumbs: TrailCrumb[], route: string, pending: boolean } | undefined
    // A group is a heading, not a page: its route (a federated section's prefix, "/admin") usually
    // leads nowhere. Its crumb navigates only if some ENTRY of the menu has exactly that route.
    const pages = leafRoutes(menu)
    const consider = (route: string, crumbs: TrailCrumb[], pending: boolean) => {
        // a real entry beats a section's prefix of the same length: it says more
        if (!best || route.length > best.route.length || (route.length === best.route.length && best.pending && !pending)) {
            best = { crumbs, route, pending }
        }
    }
    const walk = (options: MenuOption[] | undefined, above: TrailCrumb[]) => {
        for (const option of options ?? []) {
            if (!option || option.separator) continue
            const label = plainText(option.label)
            if (isMount(option)) {
                const prefix = mountPrefix(option)
                if (routeCovers(prefix, current) && (!from || servedFrom(option, from))) consider(prefix, [...above, { text: label }], true)
                continue
            }
            const route = normRoute(option.route)
            const children = option.submenus ?? []
            if (children.length > 0) {
                walk(children, [...above, route && route !== '/' && pages.has(route) ? { text: label, route } : { text: label }])
                continue
            }
            if (routeCovers(route, current) && (!from || servedFrom(option, from))) consider(route, [...above, { text: label, route }], false)
        }
    }
    walk(menu, [])
    return best ? { crumbs: best.crumbs, matched: best.route, ...(best.pending ? { pending: true } : {}) } : { crumbs: [] }
}

/** The routes the menu's entries (not its groups) open: the ones a crumb can safely go to. */
export function leafRoutes(menu: MenuOption[] | undefined): Set<string> {
    const out = new Set<string>()
    const walk = (options: MenuOption[] | undefined) => {
        for (const option of options ?? []) {
            if (!option || option.separator || isMount(option)) continue
            const children = option.submenus ?? []
            if (children.length > 0) { walk(children); continue }
            const route = normRoute(option.route)
            if (route && route !== '/') out.add(route)
        }
    }
    walk(menu)
    return out
}

/**
 * The menu ENTRY that owns `route`: the one whose route is the route itself or its longest prefix
 * (a crud record under its listing). Undefined when no entry owns it — a remote section that has
 * not answered is not an entry: there is nothing in it to open yet.
 */
export function menuEntryFor(menu: MenuOption[] | undefined, route: string, source?: SelectionSource): MenuOption | undefined {
    const target = normRoute(route)
    const from = selectionSourceFor(menu, route, source)
    let best: { option: MenuOption, route: string } | undefined
    const walk = (options: MenuOption[] | undefined) => {
        for (const option of options ?? []) {
            if (!option || option.separator || isMount(option)) continue
            const children = option.submenus ?? []
            if (children.length > 0) { walk(children); continue }
            const r = normRoute(option.route)
            if (routeCovers(r, target) && (!from || servedFrom(option, from)) && (!best || r.length > best.route.length)) {
                best = { option, route: r }
            }
        }
    }
    walk(menu)
    return best?.option
}

const mapMounts = (menu: MenuOption[], change: (option: MenuOption) => MenuOption): MenuOption[] => {
    let changed = false
    const out = menu.map(option => {
        if (isMount(option)) {
            const next = change(option)
            if (next !== option) changed = true
            return next
        }
        if (option.submenus && option.submenus.length > 0) {
            const submenus = mapMounts(option.submenus, change)
            if (submenus !== option.submenus) {
                changed = true
                return { ...option, submenus }
            }
        }
        return option
    })
    return changed ? out : menu
}

/**
 * What a deep link already says about the remote sections. The server mounted the page at `path`
 * from one remote (`homeBaseUrl`); when that remote's prefix does not cover the path — the shell
 * named the field after something else — the path's first segment is where its screens live. The
 * same array when there is nothing to learn.
 *
 * <p>The browser's path, not the app's `homeRoute`: that one is the route WITHIN the remote, which
 * may have had the remote's own root stripped.
 */
export function withPrefixesFromHome(menu: MenuOption[], homeBaseUrl: string | undefined, path: string | undefined): MenuOption[] {
    const route = normRoute(path)
    if (!homeBaseUrl || !route || route === '/') return menu
    const segment = '/' + route.split('/')[1]
    return mapMounts(menu, option =>
        option.baseUrl === homeBaseUrl && !routeCovers(mountPrefix(option), route)
            ? { ...option, routePrefix: segment }
            : option)
}

/** What a remote answered with: its app's menu, route and type. */
export interface RemoteApp {
    menu: MenuOption[]
    route?: string
    serverSideType?: string
    /** The remote's REST source catalogue: the screens it serves name these sources. */
    restSources?: RestSourceEntry[]
}

/** A remote's answer, or the fact that it did not answer. */
export type RemoteAnswer = { app: RemoteApp } | { failed: true }

/** Why a section is disabled, in the UI's language. */
export function unavailableHint(label: string, lang?: string): string {
    return chromeTextf('sectionUnavailable', { name: plainText(label) }, lang)
}

const markHidden = (menu: MenuOption[]): MenuOption[] =>
    menu.map(option => ({
        ...option,
        visible: false,
        ...(option.submenus && option.submenus.length > 0 ? { submenus: markHidden(option.submenus) } : {}),
    }))

/** The remote's entries, pointed at the remote (an entry that names its own base keeps it). */
const adopted = (menu: MenuOption[], mount: MenuOption, app: RemoteApp): MenuOption[] => {
    const serverSideType = mount.serverSideType && mount.serverSideType !== '' ? mount.serverSideType : app.serverSideType
    return menu.map(option => {
        if (option.baseUrl) return option
        if (option.submenus && option.submenus.length > 0) {
            return { ...option, submenus: adopted(option.submenus, mount, app) }
        }
        return {
            ...option,
            consumedRoute: app.route ?? '',
            baseUrl: mount.baseUrl,
            serverSideType,
            uriPrefix: mount.route,
        }
    })
}

/**
 * The shell's menu with each remote section replaced by what its remote answered.
 *
 * <ul>
 *     <li>An answer replaces the section with the remote's top-level entries. When the shell
 *     declared the section's label (`shellLabel`) and the remote answers with ONE entry — the usual
 *     «a group named after the service» — that entry takes the shell's label (and its icon, if it
 *     has one): the shell's word wins, so the bar does not change under the reader. With SEVERAL
 *     entries they go into a group named (and placed, by its path) as the shell named the mount,
 *     in every variant — HAMBURGER_SECTIONS already made it a section. Pasting them flat put each
 *     of the remote's pages (its own «Home» too) next to the shell's, and the label was lost.
 *     Without a declared label they are pasted as they come: there is no name to give the group.
 *     The entries keep their routes and their remote (baseUrl/uriPrefix), so navigation and deep
 *     links are claimed by route exactly as before; only the menu's shape changes.</li>
 *     <li>A hidden section's entries come in hidden (visible: false): not drawn, still part of the
 *     tree for breadcrumbs and the active section.</li>
 *     <li>A remote that did not answer leaves its section in place, unavailable: disabled, with a
 *     hint saying why. The others are merged all the same.</li>
 *     <li>A section with no answer at all (not asked) stays as it is.</li>
 * </ul>
 *
 * <p>With `sections` (HAMBURGER_SECTIONS) a remote mounted at the TOP level is one section
 * whatever it answers: one group is that section, as above; several entries, or a single page,
 * become the entries of a section named as the shell named the mount. Pasting them would turn each
 * of the remote's pages into a section of its own, and the band under the header would have
 * nothing to show.
 *
 * <p>Never mutates: groups holding a remote section are new objects, so whatever decides on a
 * reference change (Lit) sees the change.
 */
export function mergeRemoteMenus(menu: MenuOption[], answers: Map<MenuOption, RemoteAnswer>, lang?: string,
                                 options: { sections?: boolean } = {}, depth = 0): MenuOption[] {
    const merged: MenuOption[] = []
    for (const option of menu) {
        if (isMount(option)) {
            const answer = answers.get(option)
            if (!answer) {
                merged.push(option)
            } else if ('failed' in answer) {
                merged.push({
                    ...option,
                    unavailable: true,
                    disabled: true,
                    description: unavailableHint(option.label, lang),
                })
            } else {
                let entries = adopted(answer.app.menu ?? [], option, answer.app)
                const oneGroup = entries.length === 1 && (entries[0].submenus?.length ?? 0) > 0
                const declared = !!(option.shellLabel && option.label)
                if (options.sections && depth === 0 && !oneGroup && entries.length > 0) {
                    entries = [asSection(option, entries)]
                } else if (declared && entries.length > 1) {
                    // the shell named this remote: its entries go under that name
                    entries = [asSection(option, entries)]
                } else if (declared && entries.length === 1) {
                    entries = [{ ...entries[0], label: option.label, icon: option.icon || entries[0].icon }]
                }
                merged.push(...(option.visible === false ? markHidden(entries) : entries))
            }
        } else if (option.submenus && option.submenus.length > 0) {
            merged.push({ ...option, submenus: mergeRemoteMenus(option.submenus, answers, lang, options, depth + 1) })
        } else {
            merged.push(option)
        }
    }
    return merged
}

/** A route claimed by two sources of the merged menu: the shell itself and/or its remotes. */
export interface RouteCollision {
    route: string
    /** Who had it first (menu order): `the shell`, or the remote, by its label and base url. */
    first: string
    /** Who claims it as well. */
    second: string
}

/** How a remote is named in a warning: its label and where it lives. */
export const remoteSourceName = (mount: MenuOption): string =>
    `RemoteMenu "${plainText(mount.label) || '?'}" (${mount.baseUrl ?? ''}${mount.route ? ' ' + mount.route : ''})`

/**
 * The routes two sources of a federated menu both claim: the shell's own entries and each remote
 * that answered. A remote's routes are mount-relative and spliced in as they are, so the shell's
 * `/inicio` and a remote's `/inicio` are the SAME address — which one a click, a deep link or a
 * reload reaches depends on who registered it last. Reported, never resolved: renaming is the
 * author's call. A remote that did not answer claims nothing yet.
 */
export function routeCollisions(menu: MenuOption[], answers: Map<MenuOption, RemoteAnswer>): RouteCollision[] {
    const owner = new Map<string, string>()
    const found: RouteCollision[] = []
    // a remote's own remote sections are left out (leafRoutes): theirs are not known yet
    const claim = (routes: Set<string>, source: string) => {
        for (const route of routes) {
            const first = owner.get(route)
            if (first === undefined) owner.set(route, source)
            else if (first !== source) found.push({ route, first, second: source })
        }
    }
    claim(leafRoutes(menu), 'the shell')
    for (const mount of remoteMounts(menu)) {
        const answer = answers.get(mount)
        if (!answer || 'failed' in answer) continue
        claim(leafRoutes(answer.app.menu), remoteSourceName(mount))
    }
    return found
}

const reportedCollisions = new Set<string>()

/**
 * Logs each route collision of the merged menu ONCE per page (the merge runs again as each remote
 * answers and on every retry): a console warning naming the route and both sources, so the author
 * renames one. Returns the ones it logged now.
 */
export function warnRouteCollisions(menu: MenuOption[], answers: Map<MenuOption, RemoteAnswer>,
                                    warn: (message: string) => void = (m) => console.warn(m)): RouteCollision[] {
    const fresh = routeCollisions(menu, answers).filter(c => {
        const key = c.route + '\u0000' + c.first + '\u0000' + c.second
        if (reportedCollisions.has(key)) return false
        reportedCollisions.add(key)
        return true
    })
    for (const c of fresh) {
        warn(`mateu: route collision — "${c.route}" is claimed by ${c.first} and by ${c.second}. `
            + 'Only one of them is reached by that address (clicks, deep links, reloads); '
            + 'give one of them a different route.')
    }
    return fresh
}

/** Forgets what was reported (tests). */
export const resetReportedCollisions = (): void => reportedCollisions.clear()

/** A remote's entries as ONE section, named (and placed, by its path) as the shell named the mount. */
const asSection = (mount: MenuOption, entries: MenuOption[]): MenuOption => ({
    label: mount.label,
    icon: mount.icon,
    path: mount.path,
    route: '',
    separator: false,
    visible: mount.visible,
    description: undefined,
    submenus: entries,
} as MenuOption)

/**
 * Every remote section in the tree, at whatever depth it sits — hidden ones included (the caller
 * decides which to ask). A remote section is not descended into: whatever it has underneath is the
 * remote's to declare, and it has not answered yet.
 */
export function remoteMounts(menu: MenuOption[] | undefined): MenuOption[] {
    const found: MenuOption[] = []
    for (const option of menu ?? []) {
        if (isMount(option)) found.push(option)
        else if (option.submenus && option.submenus.length > 0) found.push(...remoteMounts(option.submenus))
    }
    return found
}

/**
 * The menu without the options that are not drawn (visible: false), at any depth. The same array
 * when there is nothing to take out, so the caller can tell whether anything changed.
 */
export function withoutHidden(menu: MenuOption[]): MenuOption[] {
    let changed = false
    const kept: MenuOption[] = []
    for (const option of menu) {
        if (option.visible === false) {
            changed = true
            continue
        }
        if (option.submenus && option.submenus.length > 0) {
            const submenus = withoutHidden(option.submenus)
            if (submenus !== option.submenus) {
                changed = true
                kept.push({ ...option, submenus })
                continue
            }
        }
        kept.push(option)
    }
    return changed ? kept : menu
}

/**
 * HAMBURGER_SECTIONS (Opera Cloud style): the menu's top level are the SECTIONS, in the hamburger;
 * the band under the header holds the second level of the section on screen. These are the two
 * questions that presentation asks of the tree, answered from the route alone — the same rule as
 * the active section of every other variant ({@link activeTopIndex}), so a remote section that has
 * not answered yet is already the active one on a cold load, by its prefix.
 */

/** The section (top-level option) that holds `path`, or undefined when none does — the home, say. */
export function activeSection(menu: MenuOption[] | undefined, path: string, source?: SelectionSource): MenuOption | undefined {
    const index = activeTopIndex(menu, path, source)
    return Number.isNaN(index) ? undefined : menu![index]
}

/**
 * Where choosing a section in the hamburger goes: the section itself when it is a page (a top-level
 * entry with nothing under it), else its first entry that can be opened, depth first — what Opera
 * calls the section's home. Hidden entries, separators and remote sections are skipped: there is
 * nothing to open in them yet. Undefined when there is nothing to open at all (a remote section
 * that has not answered, or did not).
 */
export function sectionHome(section: MenuOption | undefined): MenuOption | undefined {
    if (!section || section.separator || section.visible === false || isMount(section) || section.unavailable) return undefined
    const children = section.submenus ?? []
    if (children.length === 0) return section
    for (const child of children) {
        const home = sectionHome(child)
        if (home) return home
    }
    return undefined
}
