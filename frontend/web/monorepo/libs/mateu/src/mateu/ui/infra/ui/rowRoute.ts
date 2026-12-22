import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import { evaluateTemplate } from './interpolation.ts'
import { safeHref, safeNavigate } from './safeNavigate.ts'
import { routeTargetUrl } from './navigationUrl.ts'
import { navigationWantsNewTab, openInNewTab } from './newTab.ts'
import { publicBase, underPublicBase } from '@infra/http/publicBase.ts'

/**
 * A listing's `rowRoute`: where a row click goes.
 *
 * <p>Without it, the only detail a listing with no view model could offer was `masterDetail` — a
 * pane painted from the row already fetched, which is not addressable, not shareable and gone on
 * reload. A route is all three, and it is what turns a listing into the entrance to a record rather
 * than the whole of it.
 *
 * The template is evaluated with the clicked row in scope as `row`, alongside the listing's own
 * `state` and `data` — and `route`, the path parameters of every level of the route on screen
 * (`data._routeParams`): `people/${row.id}`, `./${row.id}`, `/customers/${route.customerId}/orders/${row.id}`.
 * A template starting with `./` or `../` resolves UNDER `current` (the route on screen); see
 * {@link rowRouteTarget}. Without `current`, the route the browser is on.
 */
export function rowRouteOf(
    template: string | undefined,
    row: unknown,
    state?: Record<string, unknown>,
    data?: Record<string, unknown>,
    current?: string,
): string | undefined {
    return rowRouteTarget(template, row, { state, data }, current ?? currentRoute())
}

/** The scopes a row route reads besides the row. `route` defaults to `data._routeParams`. */
export interface RowRouteScope {
    state?: Record<string, unknown>
    data?: Record<string, unknown>
    route?: Record<string, unknown>
}

/**
 * THE row-route rule, pinned by conformance/client/row-routes.json (Redwood `rowRouteTargetOf`,
 * React Native `rowRouteTarget`, IntelliJ `RowOpen.routeOf` say the same):
 *
 * - the placeholders are interpolated against `row`, `state`, `data` and `route`. In a template that
 *   is ONE placeholder (`${row.url}`) the value is taken whole; in a composed one every value is a
 *   path segment, percent-encoded, so `../../admin` or `x?y=1#z` can neither leave its segment nor
 *   add a query. A placeholder with no value, or a dot segment a value made, gives NO route: better
 *   to do nothing than to land somewhere nobody declared;
 * - a whole URL (a scheme, `//`) is left as it is: it leaves the app;
 * - `./x` and `../x` resolve under `current`, read as a directory (its query dropped, never above
 *   the mount root): a row of "ACME's orders" opens `/customers/acme/orders/1234`, one level deeper;
 * - `/x` and a bare `x` are mount-relative, the meaning a bare template always had (the server sends
 *   `./…` when a bare template names a level below the route, see RouteChains.relativeRowRoute).
 *
 * Returns the app route (a resolved relative one from the mount root, `/…`; any other as written),
 * or the URL; undefined when there is none.
 */
export function rowRouteTarget(
    template: string | undefined,
    row: unknown,
    scope: RowRouteScope = {},
    current: string = '',
): string | undefined {
    if (!template || row == null) return undefined
    const state = scope.state
    const data = scope.data
    const route = scope.route ?? (data?.['_routeParams'] as Record<string, unknown> | undefined) ?? {}
    const extra = { row, route }
    const whole = /^\s*\$\{[^}]*\}\s*$/.test(template)
    let missing = false
    const valueOf = (placeholder: string): string => {
        let value: string
        try {
            value = evaluateTemplate(placeholder, state ?? {}, data ?? {}, extra)
        } catch {
            value = ''
        }
        if (value === '' || value === placeholder) missing = true
        return value
    }
    const interpolated = whole
        ? valueOf(template).trim()
        : template.replace(/\$\{[^}]*\}/g, (placeholder) => encodeURIComponent(valueOf(placeholder)))
    if (missing || !interpolated || interpolated.includes('${')) return undefined
    if (isExternalRoute(interpolated)) return interpolated.trim()
    return resolveRoute(interpolated, current, whole ? 0 : relativePrefixLength(template))
}

/** How many characters of the template's start are its relative prefix (`./`, `../../`). */
const relativePrefixLength = (template: string): number => {
    const m = /^\s*((?:\.\.?\/)+|\.\.?$)/.exec(template)
    return m ? m[0].length : 0
}

/**
 * `route` (interpolated) resolved against `current`. Only the template's own leading `./` / `../`
 * steps resolve; a `.` or `..` segment after them came from a value and gives no route.
 */
const resolveRoute = (route: string, current: string, prefix: number): string | undefined => {
    const trimmed = route.trim()
    const cut = trimmed.search(/[?#]/)
    const path = cut < 0 ? trimmed : trimmed.substring(0, cut)
    const suffix = cut < 0 ? '' : trimmed.substring(cut)
    const relative = prefix > 0
    const stack = relative ? segmentsOf(String(current ?? '').split(/[?#]/)[0]) : []
    const steps = relative ? path.substring(0, prefix) : ''
    for (const step of steps.split('/')) {
        if (step === '..') stack.pop()
    }
    for (const segment of segmentsOf(relative ? path.substring(prefix) : path)) {
        if (segment === '.' || segment === '..') return undefined
        stack.push(segment)
    }
    // an absolute or bare route keeps its spelling (a bare one is joined under the mount by the
    // navigation, as it always was); a resolved relative one is spelled from the mount root
    return relative ? '/' + stack.join('/') + suffix : trimmed
}

const segmentsOf = (path: string): string[] => path.split('/').filter(s => s !== '')

/**
 * The route the browser is on, mount-relative: the address bar's path without the page's mount
 * (the top `mateu-ui`'s path prefix) — what a `./` row route resolves under.
 */
export function currentRoute(from?: Element): string {
    if (typeof window === 'undefined' || !window.location) return ''
    const path = window.location.pathname ?? ''
    const ui = (from ? closestAcrossShadows(from, 'mateu-ui') : document?.querySelector?.('mateu-ui')) as
        (Element & { pathPrefix?: string }) | undefined | null
    const prefix = trimSlashesAtEnd(ui?.pathPrefix ?? ui?.getAttribute?.('pathprefix') ?? ui?.getAttribute?.('pathPrefix') ?? '')
    if (prefix && (path === prefix || path.startsWith(prefix + '/'))) return path.substring(prefix.length) || '/'
    return path
}

/**
 * Navigate, using the pair every shell already honors — the same one the command centre and the
 * menu use. Emitting these rather than touching a router keeps this working on Vaadin, Redwood and
 * the DS shells alike, with no shell-specific glue.
 */
export function navigateToRoute(from: HTMLElement, route: string): void {
    // A route that is a whole URL (`${row.imageLarge}`, `https://…`) leaves the app: it opens in a
    // new tab, through the one door that refuses `javascript:` and friends.
    if (isExternalRoute(route)) {
        safeNavigate(route, { newTab: true })
        return
    }
    // A route is relative to ITS mount: in a page EMBEDDED from another mount of this app (a
    // MicroFrontend of `/yaml-mount` inside `/`), it names a place under that mount — the host's
    // router resolved it under its own and landed on "Page not found" (Explorer F4). That place is
    // another app's page: loaded by the browser, like Redwood's leftMountFor.
    const mount = embeddingMountOf(from)
    if (mount !== undefined) {
        safeNavigate(trimSlashesAtEnd(mount) + '/' + route.replace(/^\/+/, ''))
        return
    }
    for (const type of ['route-changed', 'navigate-to-requested']) {
        from.dispatchEvent(new CustomEvent(type, { detail: { route }, bubbles: true, composed: true }))
    }
}

/**
 * A button that navigates inside the app leaves the screen, so it asks about unsaved changes like a
 * menu click or a breadcrumb. A whole URL opens in another tab and loses nothing.
 */
export function leaveToRoute(from: HTMLElement, route: string): boolean {
    // Ctrl/⌘-click or a middle click on what navigates (a routed button, a row, a card): the place
    // opens in a new tab and this screen — with whatever is typed in it — stays (newTab.ts)
    if (navigationWantsNewTab() && openInNewTab(routeHref(from, route))) return true
    if (!isExternalRoute(route) && !dirtyGuard.confirmLeave()) return false
    navigateToRoute(from, route)
    return true
}

/**
 * The `href` of an app route as the address bar will show it once {@link navigateToRoute} follows
 * it: resolved by the page's top-level `mateu-ui` (its mount path and base url), so on an app
 * mounted at `/back-office` the link reads `/back-office/people/3`, not `/people/3` (which is
 * another app, or nothing). Without a `mateu-ui` around, `/<route>`.
 */
export function appRouteHref(from: Element, route: string): string {
    const ui = closestAcrossShadows(from, 'mateu-ui') as (Element & { baseUrl?: string, pathPrefix?: string }) | undefined
    const fallback = '/' + route.replace(/^\/+/, '')
    if (!ui || typeof window === 'undefined') return fallback
    try {
        const url = routeTargetUrl(route.startsWith('/') ? route : '/' + route, ui.baseUrl, ui.pathPrefix, window.location.origin)
        return url.pathname + url.search + url.hash
    } catch {
        return fallback
    }
}

/**
 * The `href` of a route the top-level `mateu-ui` is told about (`route-changed`), resolved exactly as
 * it resolves it before pushing it to the address bar (routeTargetUrl, with the public base): the
 * place a menu entry's plain click goes to, so a Ctrl/⌘-click or "Open link in new tab" on its anchor
 * opens the same place (newTab.ts). Without a `mateu-ui` around, `/<route>` (as appRouteHref);
 * undefined when it cannot resolve.
 */
export function topRouteHref(from: Element, route: string): string | undefined {
    const ui = closestAcrossShadows(from, 'mateu-ui') as (Element & { baseUrl?: string, pathPrefix?: string }) | undefined
    if (typeof window === 'undefined') return undefined
    if (!ui) return '/' + route.replace(/^\/+/, '')
    try {
        const url = routeTargetUrl(route, ui.baseUrl, ui.pathPrefix, window.location.origin, publicBase())
        if (url.origin !== window.location.origin) return url.href
        return url.pathname + url.search + url.hash
    } catch {
        return undefined
    }
}

/**
 * The `href` of the place {@link navigateToRoute} takes `route` to — for the `<a>` of a navigation
 * drawn in the content (a page's menu entry, a breadcrumb, a link to a record), so Ctrl/⌘-click, a
 * middle click and "Open link in new tab" open that same place (newTab.ts). A whole URL is its own
 * href (refused schemes give none); a route of another mount this page embeds is under that mount;
 * any other is resolved by the top-level `mateu-ui`.
 */
export function routeHref(from: Element, route: string | undefined | null): string | undefined {
    if (!route) return undefined
    if (isExternalRoute(route)) return safeHref(route)
    const mount = embeddingMountOf(from)
    if (mount !== undefined) return underPublicBase(trimSlashesAtEnd(mount) + '/' + route.replace(/^\/+/, ''))
    return topRouteHref(from, route)
}

/** Trailing '/'s off, in linear time (a /\/+$/ regex backtracks on a long run of slashes). */
const trimSlashesAtEnd = (s: string): string => {
    let end = s.length
    while (end > 0 && s.codePointAt(end - 1) === 47) end--
    return s.slice(0, end)
}

const samePath = (a: string | undefined | null, b: string | undefined | null): boolean =>
    trimSlashesAtEnd(a ?? '') === trimSlashesAtEnd(b ?? '')

/**
 * The base path of ANOTHER mount of this app that `from` is embedded from — the nearest micro
 * frontend's `mateu-ux` whose base url is a same-origin path different from the page's
 * `mateu-ui` — or undefined (the page's own mount, a remote of another origin, no shell around).
 */
export function embeddingMountOf(from: Element): string | undefined {
    const ui = closestAcrossShadows(from, 'mateu-ui') as (Element & { baseUrl?: string }) | undefined
    const ux = closestAcrossShadows(from, 'mateu-ux[micro-frontend]') as (Element & { baseUrl?: string }) | undefined
    if (!ui || !ux) return undefined
    const base = ux.baseUrl ?? ux.getAttribute('baseurl') ?? ux.getAttribute('baseUrl') ?? undefined
    if (!base || !base.startsWith('/') || base.startsWith('//') || base.startsWith('/\\')) return undefined
    // under a public base the page's mount is spelled with it (/crm/admin) and the island's as the
    // server names it (/admin): both are compared as the browser sees them (GA review 2, N-14)
    const pageBase = ui.baseUrl ?? ui.getAttribute('baseurl')
    return samePath(underPublicBase(base), underPublicBase(pageBase)) ? undefined : base
}

const closestAcrossShadows = (from: Element, selector: string): Element | undefined => {
    let node: Node | null = from
    while (node) {
        if (node instanceof Element) {
            const hit = node.closest(selector)
            if (hit) return hit
        }
        const root: Node = (node as Element).getRootNode?.() ?? node
        node = root instanceof ShadowRoot ? root.host : null
    }
    return undefined
}

/**
 * The row fields a `rowRoute` needs, beyond the visible columns.
 *
 * <p>A row fetched from an external source only carries the columns the listing declares — that is
 * what keeps the payload to what is on screen. But the field that identifies the record is usually
 * NOT one of them: nobody wants an id column, and yet `people/${row.id}` cannot work without it. So
 * the template says which extra fields to carry, and they are fetched alongside the visible ones.
 */
export function rowRouteFields(template: string | undefined): string[] {
    if (!template) return []
    const fields = new Set<string>()
    for (const match of template.matchAll(/\$\{\s*row\.([A-Za-z0-9_]+)/g)) {
        fields.add(match[1])
    }
    return [...fields]
}

/**
 * Whether a route leaves the app: it carries a scheme (`https://…`, and also `mailto:` or a refused
 * `javascript:`) or is protocol-relative (`//host/…`). Every other route is the app's own,
 * mount-relative. The same rule in every renderer: Redwood `isExternalRoute` (poc/core/content.mjs),
 * RN `isExternalRoute` (core/rowOpen.ts), IntelliJ `RowOpen.isExternal`.
 */
export function isExternalRoute(route: string | undefined | null): boolean {
    if (!route) return false
    // a browser reads `/\host` and `\\host` as `//host`: another site, not one of the app's routes
    const r = route.trim().replace(/\\/g, '/')
    return /^[a-z][a-z0-9+.-]*:/i.test(r) || r.startsWith('//')
}
