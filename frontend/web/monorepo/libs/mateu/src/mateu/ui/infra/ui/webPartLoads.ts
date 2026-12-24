/**
 * {@link DeferredParts} wired for the web renderers: the parts of a page found in its tree, the
 * direct leg through `fetchExternalJson` (the catalogue, sample mode, mocks, auth headers), the
 * proxied leg through `__restfetch__` (`_sourceKind: part`), the action leg as the ordinary silent
 * background run with `_load: <partId>`; and how a part is drawn (`renderDeferredPart`).
 */
import { html, nothing, type TemplateResult } from 'lit'
import type Component from '../../../shared/apiClients/dtos/Component'
import type RestDataSource from '../../../shared/apiClients/dtos/componentmetadata/RestDataSource'
import { fetchExternalJson } from '../http/externalOptions'
import { resolveRestSource } from '../http/restSourceCatalogue'
import { templateResolver } from './interpolation'
import { chromeText } from './chromeTexts.ts'
import { intoKeys, LOAD_SOURCE_KIND, pageLoadSlots, placeholderOf, type LoadDto, type LoadSource } from './deferredParts.ts'
import { DeferredParts, type ActionLoadAnswer, type DeferredPartsOptions, type PartView } from './deferredPartsHost.ts'
import './mateu-deferred-part.ts'
import { lacksPartId, MISSING_PART_ID_TEXT, partIdOf, showsAny } from './deferredPartsTree.ts'
import type { PartViews } from './mateu-deferred-part.ts'

type Node = Component & { load?: LoadDto | null, metadata?: Record<string, unknown> }

export { invalidPartsOf, partsOf, partsSignature } from './deferredPartsTree.ts'

export interface WebPartLoadsHost {
    /** The element the proxied calls and action loads are dispatched from (the page). */
    element: HTMLElement
    /**
     * Hands a request to the page itself. A page doesn't hear an event it dispatches on its own
     * element (it handles those from inside it; its own would bubble past it, unclaimed), so the
     * page passes its handler here. Without it, the event is dispatched on `element`.
     */
    request?: (detail: Record<string, unknown>) => void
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
    const dispatch = (detail: Record<string, unknown>) => host.request ? host.request(detail)
        : host.element.dispatchEvent(new CustomEvent('action-requested', { detail, bubbles: true, composed: true }))
    return new DeferredParts({
        // the page's slots, shared with its listings' cells: two of the browser's connections stay free
        slots: pageLoadSlots(),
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
            // the load came in THIS page's answer: the page runs it even when its actions don't
            // list `__restfetch__` (a framework view's own page lists none)
            serverNamed: true,
        })),
        action: (partId, actionId) => new Promise<ActionLoadAnswer>((resolve) => {
            let answered = false
            dispatch({
                actionId,
                parameters: { _load: partId },
                callback: (inc: Parameters<typeof stateOfIncrement>[0]) => { answered = true; resolve({ ok: true, state: stateOfIncrement(inc) }) },
                callbackonly: true,
                background: true,
                serverNamed: true,
                _load: partId,
                // how the run ended, when it ended without an answer (a transport error, a refusal)
                _loadSettle: (_outcome: string, answer?: { status?: number }) => {
                    if (answered) return
                    // the app's own 401/403 on the call (as for the REST legs): refused, "Not available."
                    const refused = answer?.status === 401 || answer?.status === 403
                    resolve({ ok: false, refused, message: chromeText(refused ? 'partNotAvailable' : 'partFailed') })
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
    /** The error a part that can't be asked for shows (A16: a duplicate id), else undefined. */
    invalidDeferredPart?(id: string): string | undefined
    retryDeferredPart(id: string): void
    /** A20: while an AutoSave is refused because of this part (a 403), the line saying nothing is being saved. */
    deferredPartNotSaving?(id: string): string | undefined
    shownDeferredPart(id: string): void
    reloadStalePage(): void
    /** Whether a part that has not answered yet fills this field (it shows that it's loading). */
    deferredFieldWaits?(fieldId: string): boolean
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

/**
 * Inside a part's in-place paint: what this node is drawn as instead of itself, when it shows one
 * of the part's values; null to draw it as usual. Called by renderComponent for every node.
 */
export function inPlaceOf(node: Component): TemplateResult | null {
    const p = painting[painting.length - 1]
    if (!p || (node as Node).load) return null
    if (!showsAny(node, p.keys)) return null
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

/**
 * A field OUTSIDE a part that the part fills (its `into` names it: a card filling the form's Name),
 * while the part is loading for the first time: its label, and a skeleton where the input goes
 * (shown after the same .4 s as a part's, so a fast answer never flashes). It
 * can't be typed into, so a late answer never meets something typed; blank would read as "no data".
 * Null to draw it as usual (no page holds parts, nothing loading fills it, or the part reloads: the
 * field stays, and what the user types then is never overwritten — `editedSince`).
 */
export function waitingFieldOf(container: Element, node: Component): TemplateResult | null {
    const meta = (node as Node).metadata
    if ((node as Node).load || meta?.['type'] !== 'FormField' || typeof meta['fieldId'] !== 'string') return null
    if (!partsHostOf(container)?.deferredFieldWaits?.(meta['fieldId'])) return null
    const label = typeof meta['label'] === 'string' ? meta['label'] : ''
    return html`<div class="mateu-field-wait" data-part-status="pending" aria-busy="true" role="status"
        aria-label="${label ? `${label}: ${chromeText('loading')}` : chromeText('loading')}"
        style="display: flex; flex-direction: column; gap: .25rem; padding: .5rem 0;">${label
            ? html`<span style="font-size: var(--lumo-font-size-s, .875rem); color: var(--lumo-secondary-text-color, #666);">${label}</span>`
            : nothing}<style>@keyframes mateu-field-appear { to { opacity: 1 } }</style><mateu-skeleton variant="text" count="1"
            style="min-width: 6rem; width: 100%; opacity: 0; animation: mateu-field-appear 0s linear .4s forwards;"></mateu-skeleton></div>`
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
const invalidPart = (text: string): TemplateResult => html`<div class="mateu-part-error" role="alert"
    data-part-status="invalid"
    style="display: flex; align-items: center; gap: .5rem; padding: .5rem 0; color: var(--lumo-secondary-text-color, #666);"
    >${text}</div>`

export function renderDeferredPart(container: Element, node: Component, paint: () => TemplateResult): TemplateResult | null {
    const load = (node as Node).load
    // A16: a part without an id, or with an id another part of its view has too, can't be asked
    // for; it says so in its place instead of drawing empty
    if (lacksPartId(node)) return invalidPart(MISSING_PART_ID_TEXT)
    const id = partIdOf(node)
    if (!load || !id) return null
    const host = partsHostOf(container)
    const invalid = host?.invalidDeferredPart?.(id)
    if (invalid) return invalidPart(invalid)
    const view = host?.deferredPartView(id)
    if (!host || !view) return null
    return html`<mateu-deferred-part
        .view="${view}"
        .views="${host}"
        .partId="${id}"
        .partStyle="${(node as { style?: string }).style}"
        .plan="${placeholderOf((node as Node).metadata?.['type'] as string | undefined, load)}"
        .keys="${intoKeys(load, id)}"
        .inPlace="${load.placeholder !== 'spinner' && load.placeholder !== 'none' && typeof load.placeholderCount !== 'number'}"
        .content="${paint}"
        .notSaving="${() => host.deferredPartNotSaving?.(id)}"
        .retry="${() => host.retryDeferredPart(id)}"
        .reload="${() => host.reloadStalePage()}"
        .shown="${() => host.shownDeferredPart(id)}"
        slot="${(node as { slot?: string }).slot ?? nothing}"
    ></mateu-deferred-part>`
}
