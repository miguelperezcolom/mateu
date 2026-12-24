/**
 * {@link DeferredParts} wired for the web renderers: the parts of a page found in its tree, the
 * direct leg through `fetchExternalJson` (the catalogue, sample mode, mocks, auth headers), the
 * proxied leg through `__restfetch__` (`_sourceKind: part`), the action leg as the ordinary silent
 * background run with `_load: <partId>`; and how a part is drawn (`renderDeferredPart`).
 */
import { html, nothing, type TemplateResult } from 'lit'
import type Component from '../../../shared/apiClients/dtos/Component'
import type RestDataSource from '../../../shared/apiClients/dtos/componentmetadata/RestDataSource'
import { ComponentType } from '../../../shared/apiClients/dtos/ComponentType'
import { fetchExternalJson } from '../http/externalOptions'
import { resolveRestSource } from '../http/restSourceCatalogue'
import { templateResolver } from './interpolation'
import { chromeText } from './chromeTexts.ts'
import { intoKeys, LOAD_SOURCE_KIND, placeholderOf, type LoadDto, type LoadSource } from './deferredParts.ts'
import { DeferredParts, type ActionLoadAnswer, type DeferredPartsOptions, type PartDef, type PartView } from './deferredPartsHost.ts'
import './mateu-deferred-part.ts'
import type { PartViews } from './mateu-deferred-part.ts'

type Node = Component & { load?: LoadDto | null, metadata?: Record<string, unknown> }

const labelOf = (node: Node): string => {
    const m = node.metadata ?? {}
    for (const k of ['title', 'label', 'header', 'caption']) {
        const v = m[k]
        if (typeof v === 'string' && v.trim()) return v
    }
    return node.id ?? ''
}

/** Whether a part holds a field the user can edit (only those gate a save). */
const holdsEditableField = (node: unknown, seen = new Set<unknown>()): boolean => {
    if (!node || typeof node !== 'object' || seen.has(node)) return false
    seen.add(node)
    if (Array.isArray(node)) return node.some((n) => holdsEditableField(n, seen))
    const o = node as Record<string, unknown>
    if (o['type'] === 'FormField' && typeof o['fieldId'] === 'string' && !o['readOnly']) return true
    return Object.values(o).some((v) => v && typeof v === 'object' && holdsEditableField(v, seen))
}

/**
 * The parts with a `load` in a page's tree, down to (not into) the server-side components inside
 * it: those are pages of their own, with their own parts.
 */
export function partsOf(root: Component | undefined): PartDef[] {
    const out: PartDef[] = []
    const visit = (node: Node | undefined, top: boolean) => {
        if (!node || typeof node !== 'object') return
        if (!top && node.type !== ComponentType.ClientSide) return
        if (node.load && node.id && node.type === ComponentType.ClientSide) {
            out.push({ id: node.id, load: node.load, type: node.metadata?.['type'] as string | undefined,
                label: labelOf(node), editable: holdsEditableField(node) })
        }
        for (const child of node.children ?? []) visit(child as Node, false)
    }
    visit(root as Node, true)
    return out
}

/** A signature of a tree's parts: the controller is made again only when it changes. */
export const partsSignature = (defs: readonly PartDef[]): string => JSON.stringify(defs.map((d) => [d.id, d.load, d.editable]))

export interface WebPartLoadsHost {
    /** The element the proxied calls and action loads are dispatched from (the page). */
    element: HTMLElement
    state: () => Record<string, unknown>
    baseline: () => Record<string, unknown>
    data: () => Record<string, unknown>
    apply: DeferredPartsOptions['apply']
    actionInFlight: () => boolean
    onChange: () => void
    fetchImpl?: typeof fetch
}

/** The state an action's answer carries for this page: its fragments' states, merged. */
const stateOfIncrement = (inc: { fragments?: { state?: Record<string, unknown> | null }[] } | undefined): Record<string, unknown> =>
    Object.assign({}, ...(inc?.fragments ?? []).map((f) => (f?.state && typeof f.state === 'object' ? f.state : {})))

export function webPartLoads(host: WebPartLoadsHost): DeferredParts {
    const resolver = () => templateResolver(host.state() as never, host.data() as never)
    const dispatch = (detail: Record<string, unknown>) => host.element.dispatchEvent(new CustomEvent('action-requested', {
        detail, bubbles: true, composed: true,
    }))
    return new DeferredParts({
        resolve: (source) => resolveRestSource(source as RestDataSource) as LoadSource,
        render: (template) => { const r = resolver(); return (r.url ?? r)(template) ?? template },
        state: host.state,
        baseline: host.baseline,
        apply: host.apply,
        direct: (source) => fetchExternalJson(source as RestDataSource, resolver(), host.fetchImpl ?? fetch),
        proxied: (partId) => new Promise((resolve) => dispatch({
            actionId: '__restfetch__',
            parameters: { _sourceKind: LOAD_SOURCE_KIND.part, _sourceId: partId },
            callback: (inc: { appData?: Record<string, unknown> } | undefined) => resolve({ http: 200, appData: inc?.appData ?? null }),
            callbackonly: true,
            background: true,
        })),
        action: (partId, actionId) => new Promise<ActionLoadAnswer>((resolve) => {
            let answered = false
            dispatch({
                actionId,
                parameters: { _load: partId },
                callback: (inc: Parameters<typeof stateOfIncrement>[0]) => { answered = true; resolve({ ok: true, state: stateOfIncrement(inc) }) },
                callbackonly: true,
                background: true,
                _load: partId,
                // how the run ended, when it ended without an answer (a transport error, a refusal)
                _loadSettle: (outcome: string, answer?: { status?: number }) => {
                    if (answered) return
                    // the app's own 401/403 on the call (as for the REST legs): refused, "Not available."
                    const refused = answer?.status === 401 || answer?.status === 403
                    resolve({ ok: false, refused, message: refused ? chromeText('partNotAvailable') : outcome })
                },
            })
        }),
        actionInFlight: host.actionInFlight,
        onChange: host.onChange,
        texts: { failed: chromeText('partFailed'), notAvailable: chromeText('partNotAvailable') },
        schedule: (run) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => run()) : queueMicrotask(run)),
    })
}

/** What a page that holds parts offers the renderer drawing them. */
export interface DeferredPartsHostElement extends PartViews {
    deferredPartView(id: string): PartView | undefined
    retryDeferredPart(id: string): void
    shownDeferredPart(id: string): void
    reloadStalePage(): void
}

const isPartsHost = (el: unknown): el is DeferredPartsHostElement =>
    !!el && typeof (el as DeferredPartsHostElement).deferredPartView === 'function'

/** The nearest page (across shadow roots) that holds parts, from the element drawing a node. */
export function partsHostOf(from: Element | null | undefined): DeferredPartsHostElement | undefined {
    let el: Element | null | undefined = from
    while (el) {
        if (isPartsHost(el)) return el
        el = el.parentElement ?? ((el.getRootNode?.() as ShadowRoot | undefined)?.host ?? null)
    }
    return undefined
}

// ── drawing a part that has not loaded: what is known stays, the values are skeletons ──────

/**
 * While a part's content is painted before its values came (loading, failed), the nodes that show
 * one of its `into` keys are drawn as a skeleton line (loading) or, the first of them, as the error
 * with Retry (failed); everything else — the title, the labels that do not depend on the load — is
 * drawn as it is. Set only for the synchronous paint of a part's content (a stack: parts nest).
 */
interface Painting {
    keys: ReadonlySet<string>
    mode: 'loading' | 'failed'
    /** How many value nodes it met (none: the content told nothing, the whole-part placeholder is drawn). */
    hits: number
    error: () => TemplateResult
    errorDrawn: boolean
}
const painting: Painting[] = []

/** The keys a node shows, read off its OWN metadata (not its child components'). */
const shownKeys = (node: Node): string[] => {
    const m = node.metadata ?? {}
    const out: string[] = []
    if (m['type'] === 'FormField' && typeof m['fieldId'] === 'string') out.push(m['fieldId'])
    const own = JSON.stringify(m, (k, v) => (k !== '' && v && typeof v === 'object' && 'type' in v
        && ((v as { type?: unknown }).type === ComponentType.ClientSide || (v as { type?: unknown }).type === ComponentType.ServerSide) ? undefined : v))
    for (const match of own.matchAll(/\$\{\s*state\.([A-Za-z_$][A-Za-z0-9_$]*)/g)) out.push(match[1])
    return out
}

/**
 * Inside a part's in-place paint: what this node is drawn as instead of itself, when it shows one
 * of the part's values; null to draw it as usual. Called by renderComponent for every node.
 */
export function inPlaceOf(node: Component): TemplateResult | null {
    const p = painting[painting.length - 1]
    if (!p || (node as Node).load) return null
    if (!shownKeys(node as Node).some((k) => p.keys.has(k))) return null
    p.hits++
    if (p.mode === 'loading') {
        const field = (node as Node).metadata?.['type'] === 'FormField'
        return html`<div class="mateu-part-wait" aria-hidden="true" style="min-width: 6rem; width: 100%;"><mateu-skeleton
            variant="${field ? 'form' : 'text'}" count="1"></mateu-skeleton></div>`
    }
    if (p.errorDrawn) return html``
    p.errorDrawn = true
    return p.error()
}

/** Paints a part's content in place (see {@link inPlaceOf}); `hits` says whether it told anything. */
export function paintInPlace(keys: readonly string[], mode: Painting['mode'], paint: () => unknown,
    error: () => TemplateResult): { template: unknown, hits: number } {
    const p: Painting = { keys: new Set(keys), mode, hits: 0, error, errorDrawn: false }
    painting.push(p)
    try {
        return { template: paint(), hits: p.hits }
    } finally {
        painting.pop()
    }
}

/**
 * A node with a `load`, drawn by its page's parts: the placeholder, the error, or its content
 * (`paint`). Null when no page holds it (an older host, a node drawn outside a page): drawn as is.
 */
export function renderDeferredPart(container: Element, node: Component, paint: () => TemplateResult): TemplateResult | null {
    const load = (node as Node).load
    if (!load || !node.id) return null
    const host = partsHostOf(container)
    const view = host?.deferredPartView(node.id)
    if (!host || !view) return null
    const id = node.id
    return html`<mateu-deferred-part
        .view="${view}"
        .views="${host}"
        .partId="${id}"
        .partStyle="${(node as { style?: string }).style}"
        .plan="${placeholderOf((node as Node).metadata?.['type'] as string | undefined, load)}"
        .keys="${intoKeys(load, id)}"
        .inPlace="${load.placeholder !== 'spinner' && load.placeholder !== 'none' && typeof load.placeholderCount !== 'number'}"
        .content="${paint}"
        .retry="${() => host.retryDeferredPart(id)}"
        .reload="${() => host.reloadStalePage()}"
        .shown="${() => host.shownDeferredPart(id)}"
        slot="${(node as { slot?: string }).slot ?? nothing}"
    ></mateu-deferred-part>`
}
