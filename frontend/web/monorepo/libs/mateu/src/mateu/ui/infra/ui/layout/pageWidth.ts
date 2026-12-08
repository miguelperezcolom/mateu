import Component from "@mateu/shared/apiClients/dtos/Component";
import ServerSideComponent from "@mateu/shared/apiClients/dtos/ServerSideComponent";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import {ComponentType} from "@mateu/shared/apiClients/dtos/ComponentType";
import {ComponentMetadataType} from "@mateu/shared/apiClients/dtos/ComponentMetadataType";
import PageComponent from "@mateu/shared/apiClients/dtos/componentmetadata/PageComponent.ts";
import Crud from "@mateu/shared/apiClients/dtos/componentmetadata/Crud.ts";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn.ts";
import { templatePageType, pageOwnsViewport } from "./templatePageTypes.ts";

export { templatePageType }

/** Resolved page-width mode — the values the renderer paints (data-page-width). */
export type ResolvedPageWidth = 'fixed' | 'full' | 'edge'

/** Wire names emitted by the backend (PageWidthResolver on the Java side) → resolved mode. */
const WIRE_TO_MODE: Record<string, ResolvedPageWidth> = {
    fixed: 'fixed',
    fullWidth: 'full',
    edgeToEdge: 'edge',
}

/** Content that manages its own gutters and wants the whole viewport width. */
const FULL_BLEED_TYPES: ReadonlySet<ComponentMetadataType> = new Set([
    ComponentMetadataType.Gantt,
    ComponentMetadataType.PlanningBoard,
    ComponentMetadataType.Kanban,
    ComponentMetadataType.Bpmn,
    ComponentMetadataType.Workflow,
    ComponentMetadataType.Map,
    // a foldout's panels unfold sideways: squeezed into the fixed column they could not
    ComponentMetadataType.FoldoutLayout,
])

/** Width default by coarse page type (the Redwood template families). Collection and dashboard
 * pages are about their data, which wants the room: full. Form, process and landing pages are read
 * line by line and stay capped: fixed. Detail pages defer to their content. (Owner decision
 * 2026-11-01: listings and boards at a fixed 1200px truncated their last columns.) */
const PAGE_TYPE_DEFAULT_WIDTH: Record<string, ResolvedPageWidth | undefined> = {
    collection: 'full',
    dashboard: 'full',
    landing: 'fixed',
    form: 'fixed',
    process: 'fixed',
}

const wireToMode = (pageWidth: string | undefined | null): ResolvedPageWidth | undefined =>
    pageWidth ? WIRE_TO_MODE[pageWidth] : undefined

const metadataOf = (node: Component) =>
    node.type == ComponentType.ClientSide ? (node as ClientSideComponent).metadata : undefined

/**
 * The children that belong to THIS page. A server-side component directly under another one is the
 * page's own envelope (and walked); one under a client-side component is an ISLAND — an embedded
 * view (`@Inline` orchestrator, a component-tree supplier dropped into a form, a micro frontend)
 * with its own width and type, which say nothing about the host's. Walking into them, a form with
 * an island holding a Kanban came out `full` and a detail page whose island declared EDGE came out
 * `edge` (review M16).
 */
const ownChildren = (node: Component): Component[] =>
    (node.children ?? []).filter(child =>
        child.type != ComponentType.ServerSide || node.type == ComponentType.ServerSide)

/** First page width declared on a Page metadata in the tree, depth-first. */
const declaredInTree = (node: Component): ResolvedPageWidth | undefined => {
    const metadata = metadataOf(node)
    if (metadata?.type == ComponentMetadataType.Page) {
        const mode = wireToMode((metadata as PageComponent).pageWidth)
        if (mode) return mode
    }
    for (const child of ownChildren(node)) {
        const mode = declaredInTree(child)
        if (mode) return mode
    }
    return undefined
}

/** The view's coarse page type (wrapper first, then a Page metadata in the tree). */
export const pageTypeOf = (component: Component): string | undefined => {
    const fromWrapper = (component as ServerSideComponent).pageType
    if (fromWrapper) return fromWrapper
    const find = (node: Component): string | undefined => {
        const metadata = metadataOf(node)
        if (metadata?.type == ComponentMetadataType.Page && (metadata as PageComponent).pageType) {
            return (metadata as PageComponent).pageType
        }
        for (const child of ownChildren(node)) {
            const found = find(child)
            if (found) return found
        }
        return undefined
    }
    return find(component) ?? bareFormPageTypeOf(component)
}

/**
 * The page type of a route whose content IS a `Form` (a YAML page served bare, with no envelope to
 * carry a page type): the kind of page its `template:` stands for — the same table as the server's
 * PageTypeResolver.ofTemplate — or `form`.
 */
const bareFormPageTypeOf = (component: Component): string | undefined => {
    let node: Component | undefined = component
    while (node && node.type == ComponentType.ServerSide && (node.children ?? []).length === 1) {
        node = node.children![0]
    }
    const metadata = node ? metadataOf(node) : undefined
    if (metadata?.type != ComponentMetadataType.Form) return undefined
    const template = (metadata as unknown as { template?: { type?: string } }).template?.type
    return template ? (templatePageType(template) ?? 'form') : 'form'
}

/** A crud is dense when it edits inline (editable columns) or packs its rows (compact). */
const isDenseCrud = (node: Component): boolean => {
    const metadata = metadataOf(node)
    if (metadata?.type != ComponentMetadataType.Crud) return false
    const crud = metadata as Crud
    if (crud.compact) return true
    return (crud.columns ?? [])
        .some(col => ((col as ClientSideComponent).metadata as GridColumn)?.editable)
}

const contains = (node: Component, predicate: (node: Component) => boolean): boolean =>
    predicate(node) || ownChildren(node).some(child => contains(child, predicate))

/** Whether the page carries a welcome banner (a HeroSection anywhere in the content) — in the
 * Redwood anatomy the accent color strip only shows on pages WITHOUT one. */
export const hasWelcomeBanner = (component: Component | undefined): boolean =>
    !!component && contains(component, node => metadataOf(node)?.type == ComponentMetadataType.HeroSection)

/** An App shell always takes the whole viewport (global header/nav/footer are full-bleed in the
 * RDS app anatomy) — the template width applies to the pages mounted INSIDE it. */
export const isAppShell = (component: Component): boolean => {
    if (metadataOf(component)?.type == ComponentMetadataType.App) return true
    return (component.children ?? [])
        .some(child => metadataOf(child)?.type == ComponentMetadataType.App)
}

/**
 * Resolves the page width a routed view gets (the first parameter of the Oracle Redwood page
 * templates), first rule that answers wins:
 *  1. a width DECLARED on the server-side component or its Page metadata (a form page declared
 *     edge-to-edge gets full: a crud's editor shares its class, and so its declared width, with the
 *     detail page whose foldout panels wanted the edges);
 *  2. a TOP-LEVEL App shell → edge (its pages apply their own width inside — mediator pages carry an
 *     App reference child but are NOT shells, so the shell rule needs the `top` flag);
 *  2b. the APP's default (`@App(pageWidth)`, YAML `AppShell.pageWidth` → `App.pageWidth`, a wire
 *     name passed as `appDefault`): a page that declares nothing takes it — with the same form rule
 *     as a declared width (an edge default gives a form page full);
 *  3. full-bleed content anywhere in the tree (gantt, planning board, kanban, bpmn/workflow, map,
 *     foldout) → edge, except on a FORM page, which never bleeds: full (a YAML page with no template
 *     is a form page, and a board on it still wants the width);
 *  4. the coarse page type: collection / dashboard → full; form / process / landing → fixed (a
 *     bare listing route, a Crud with no page type around it, is a collection);
 *  5. a dense datagrid (inline editing or compact crud) → full;
 *  6. fixed.
 */
export const resolvePageWidth = (component: Component | undefined, opts?: { top?: boolean, appDefault?: string | null }): ResolvedPageWidth => {
    if (!component) return 'fixed'
    // a page that draws the whole viewport (a message page: one card over a full-bleed background)
    if (pageOwnsViewport(component)) return 'edge'
    const pageType = pageTypeOf(component) ?? (isBareListing(component) ? 'collection' : undefined)
    const declared = wireToMode((component as ServerSideComponent).pageWidth) ?? declaredInTree(component)
    if (declared) return declared === 'edge' && pageType === 'form' ? 'full' : declared
    if (opts?.top && isAppShell(component)) return 'edge'
    const appDefault = wireToMode(opts?.appDefault)
    if (appDefault) return appDefault === 'edge' && pageType === 'form' ? 'full' : appDefault
    if (contains(component, node => {
        const type = metadataOf(node)?.type
        return type != undefined && FULL_BLEED_TYPES.has(type)
    })) return pageType === 'form' ? 'full' : 'edge'
    const typeDefault = PAGE_TYPE_DEFAULT_WIDTH[pageType ?? '']
    if (typeDefault) return typeDefault
    if (contains(component, isDenseCrud)) return 'full'
    return 'fixed'
}

/** A route whose whole content IS a listing (a YAML `type: Listing` page), bare or in its envelope. */
const isBareListing = (component: Component): boolean => {
    let node: Component | undefined = component
    while (node && node.type == ComponentType.ServerSide && (node.children ?? []).length === 1) {
        node = node.children![0]
    }
    return !!node && metadataOf(node)?.type == ComponentMetadataType.Crud
}

/**
 * The app default a view's page width falls back to (`App.pageWidth`, a wire name): the nearest
 * enclosing `mateu-app` (across shadow roots) that declares one — a crud's chrome-less MEDIATOR app
 * declares none, so the shell around it answers. Undefined when no app around says anything.
 */
export const appPageWidthAround = (element: Element): string | undefined => {
    let node: Node | null = element
    while (node) {
        const parent: Node | null = (node as Element).parentNode ?? null
        node = parent instanceof ShadowRoot ? parent.host : parent
        if (node && (node as Element).tagName === 'MATEU-APP') {
            const component = (node as unknown as { component?: Component }).component
            const width = (component ? metadataOf(component) as { pageWidth?: string } | undefined : undefined)?.pageWidth
            if (width && WIRE_TO_MODE[width]) return width
        }
    }
    return undefined
}

let documentAppPageWidth: string | undefined

/**
 * The app default of a renderer that keeps no element per app (the React renderers apply the app's
 * extras once per shell answer): the shell sets it, the views read it.
 */
export const setAppPageWidth = (wireName: string | null | undefined): void => {
    documentAppPageWidth = wireName && WIRE_TO_MODE[wireName] ? wireName : undefined
}

export const appPageWidth = (): string | undefined => documentAppPageWidth


// ── Record pages: the header as wide as the listing's (3.0.22, owner decision) ─────────────────

const WIDTH_ORDER: Record<ResolvedPageWidth, number> = { fixed: 0, full: 1, edge: 2 }

/** The wider of two widths. */
export const widerOf = (a: ResolvedPageWidth, b: ResolvedPageWidth): ResolvedPageWidth =>
    WIDTH_ORDER[a] >= WIDTH_ORDER[b] ? a : b

/** The page types a record page has: its view (`detail`) and its editor / creation form (`form`). */
export const isRecordPageType = (pageType: string | undefined | null): boolean =>
    pageType === 'detail' || pageType === 'form'

/**
 * The widths of a RECORD page — a record's view, editor or creation form opened from a listing (a
 * crud's row, an editable view): `header` = max(the listing's width, the body's), `body` = the width
 * the page resolves to as any other page (resolvePageWidth: its own declaration, the app's default,
 * the inference). So going list → record the title and actions stay where they were, the fields keep
 * their reading width (left-aligned under the title) unless something widens them, and the body is
 * never wider than the header: an edge-to-edge body gets an edge-to-edge header.
 */
export const recordPageFrame = (body: ResolvedPageWidth, listing: ResolvedPageWidth): { header: ResolvedPageWidth, body: ResolvedPageWidth } =>
    ({ header: widerOf(listing, body), body })

/**
 * The column a record page's body keeps when the header is wider than it: a fixed body is the
 * server's reading column (900px, the default page column of a form of up to two columns) or the
 * fixed page's 1392px. `none` when the body is as wide as the header.
 */
export const recordBodyCap = (frame: { header: ResolvedPageWidth, body: ResolvedPageWidth }, component: Component | undefined): string => {
    if (frame.body === frame.header || frame.body !== 'fixed') return 'none'
    return component && contains(component, node => isReadingColumn((node as { style?: string }).style)) ? '900px' : '1392px'
}

const isReadingColumn = (style: string | undefined): boolean =>
    !!style && style.replace(/\s+/g, '').replace(/;+$/, '').toLowerCase() === 'max-width:900px;margin:auto'

/**
 * Whether a view shows a record opened from a listing: it lives inside a crud's (or an editable
 * view's) chrome-less MEDIATOR app — across shadow roots — and its page is a record page.
 */
export const insideMediatorApp = (element: Element): boolean => {
    let node: Node | null = element
    while (node) {
        const parent: Node | null = (node as Element).parentNode ?? null
        node = parent instanceof ShadowRoot ? parent.host : parent
        if (node && (node as Element).tagName === 'MATEU-APP') {
            const component = (node as unknown as { component?: Component }).component
            const variant = (component ? metadataOf(component) as { variant?: string } | undefined : undefined)?.variant
            if (variant === 'MEDIATOR') return true
        }
    }
    return false
}

/**
 * The width the listing around a record page takes: the view that holds the mediator app (the crud's
 * envelope, a `collection` page) resolved as a page — its own declaration, the app's default, else a
 * collection's `full`. An editable view's envelope is a `detail` page, so outside a listing a record
 * page's header simply follows its body.
 */
export const listingWidthAround = (element: Element): ResolvedPageWidth => {
    let node: Node | null = element
    let pastMediator = false
    while (node) {
        const parent: Node | null = (node as Element).parentNode ?? null
        node = parent instanceof ShadowRoot ? parent.host : parent
        const el = node as Element | null
        if (!el || !el.tagName) continue
        if (el.tagName === 'MATEU-APP') pastMediator = true
        if (pastMediator && el.tagName === 'MATEU-UX') {
            const envelope = (el as unknown as { fragment?: { component?: Component } }).fragment?.component
            return envelope ? resolvePageWidth(envelope, { appDefault: appPageWidthAround(el) }) : 'full'
        }
    }
    return 'full'
}
