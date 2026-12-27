import {customElement, property, state} from "lit/decorators.js";
import { noteListingSearch, pageSearchKey } from './listingSearches.ts'
import {css, html, nothing, PropertyValues, TemplateResult} from "lit";
import './mateu-component'
import './mateu-skeleton'
import { announcePlaceholder } from './waitIndicator'
import {parseOverrides} from "@infra/ui/common";
import UIFragment from "@mateu/shared/apiClients/dtos/UIFragment";
import ConnectedElement from "@infra/ui/ConnectedElement";
import {service} from "@application/service";
import {mateuApiClient} from "@infra/http/AxiosMateuApiClient";
import {appState} from "@domain/state";
import {renderComponent} from "@infra/ui/renderers/renderComponent.ts";
import {componentRenderer} from "@infra/ui/renderers/ComponentRenderer.ts";
import {UIFragmentAction} from "@mateu/shared/apiClients/dtos/UIFragmentAction.ts";
import {ComponentType} from "@mateu/shared/apiClients/dtos/ComponentType.ts";
import {ComponentMetadataType} from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import type ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata.ts";
import {sseService} from "@application/SSEService.ts";
import {ComponentState, ComponentData} from "@infra/ui/renderers/types.ts";
import type ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent.ts";
import type Component from "@mateu/shared/apiClients/dtos/Component.ts";
import type ServerSideComponent from "@mateu/shared/apiClients/dtos/ServerSideComponent.ts";
import {nanoid} from "nanoid";
import type UIIncrement from "@mateu/shared/apiClients/dtos/UIIncrement";
import {applyPreloaded} from "@infra/ui/preloadedIncrement.ts";
import { embeddingChromeOf, isWindowless } from "@infra/ui/embeddedChrome.ts";
import {appPageWidthAround, hasWelcomeBanner, insideMediatorApp, isAppShell, isRecordPageType, listingWidthAround, pageTypeOf, recordBodyCap, recordPageFrame, resolvePageWidth} from "@infra/ui/layout/pageWidth.ts";
import {MESSAGE_PAGE_STYLES, pageOwnsViewport, pageTemplateOf} from "@infra/ui/layout/messagePage.ts";
import {trackFabAnchor} from "@infra/ui/layout/fabRail.ts";
import {dropBackendStructures, getCachedStructure, putCachedStructure, structureCacheKey} from "@infra/routeStructureCache.ts";
import {rememberShape, shapeSeenAt} from "@infra/ui/pageShape.ts";
import {cachedLayoutGuard, SeedTracker} from "@infra/http/cachedLayoutRecovery.ts";
import {withoutResolvedMicroFrontends} from "@infra/resolvedMicroFrontends.ts";
import {getStaticFragment, putStaticFragment} from "@infra/staticViewCache.ts";
import {mergeOntoScreen} from "@infra/ui/fragmentMerge.ts";
import { linkStyles } from "@infra/ui/linkStyles.ts";
import { badge } from "@infra/ui/badgeStyles.ts";
import {actionIsForCurrentView, staleCheck, uxIdentity, ViewGeneration} from "@infra/ui/staleViewGuard.ts";

/** Whether the page this document was opened on has been shown (one per document). */
let openedPageShown = false

@customElement('mateu-ux')
export class MateuUx extends ConnectedElement {
    manageActionRequestedEvent(_event: CustomEvent<unknown>): void {
        throw new Error("Method not implemented.");
    }

    protected createRenderRoot(): HTMLElement | DocumentFragment {
        if (componentRenderer.mustUseShadowRoot()) {
            return super.createRenderRoot()
        }
        return this;
    }

    // public properties
    @property()
    consumedRoute = ''
    @property()
    serverSideType: string | undefined = undefined
    @property()
    uriPrefix: string | undefined = undefined
    @property()
    overrides: string | undefined = undefined;
    @property()
    homeRoute: string | undefined = undefined;
    @property()
    route: string | undefined = undefined;
    @property()
    top: boolean | undefined = undefined;
    @property()
    instant: string | undefined

    /** Initial componentState for the route loads this ux fires — used by embedded mediator
     * islands so the host-seeded initialData (e.g. a stayId) reaches the island's FIRST render
     * (and its route-flip reloads) instead of loading with an empty state. */
    @property()
    initialState: Record<string, unknown> | undefined
    /**
     * The answer to this ux's first load, already in hand: a micro frontend the HOST resolved
     * (`resolve = SERVER`). Painted instead of asking the server, once; everything after it (its
     * actions, its triggers, a navigation inside it) goes to this ux's baseUrl — the remote — as
     * always.
     */
    @property({ attribute: false })
    preloaded: UIIncrement | undefined

    /** The {@link preloaded} answer already painted: it answers ONE load, never a later one. */
    private consumedPreloaded: UIIncrement | undefined

    @property()
    appState: ComponentState = {}
    @property()
    appData: ComponentData = {}

    preventNavigation = false

    // state

    overridesParsed: Object = {};

    @state()
    fragment: UIFragment | undefined = undefined;

    /**
     * Loading placeholder for a route that has nothing to show yet.
     *
     * The existing veil dims content that is already on screen — it has no answer for the FIRST
     * load of a route, where the screen is simply blank. On a fast backend that blank lasts a
     * frame and nobody notices; on a slow one it is several seconds of nothing, which reads as a
     * broken page rather than a loading one. A skeleton says "content is coming, and roughly this
     * shape" and gives the wait a visible structure.
     *
     * Only when there is NO content: once a fragment has rendered, a re-load keeps the old
     * content under the veil, because stale content beats a skeleton that throws away context.
     */
    @state()
    private showSkeleton = false

    /**
     * Focus handling across a route change.
     *
     * After navigating, the focus sits wherever it was — usually the menu link that was just
     * clicked. A keyboard user then has to Tab forward through the whole shell to reach the
     * content they asked for, and a screen-reader user is left reading the old position. Moving
     * the focus to the new content's heading is the accepted answer for a single-page app.
     *
     * Deliberately narrow: only the TOP-level ux (an embedded island must never steal the focus),
     * only on a real route change (not on a re-render, which would yank the focus out of a field
     * mid-edit), and not on the first load (the document already starts at the top, and moving
     * the focus there would be noise).
     */
    private pendingRouteFocus = false
    private hasRenderedContent = false

    /**
     * Key of the route whose AUTHORITATIVE structure this ux is currently showing (set when a
     * real fragment lands). Guards the cache seed: we only paint a cached structure when moving
     * to a DIFFERENT route — never when re-loading the one already on screen (e.g. an `instant`
     * self-refresh), where blowing the live content away for a data-less skeleton would be a
     * regression.
     */
    private lastAuthoritativeKey: string | undefined

    /**
     * The server's structure ETag for the structure this ux currently shows (seeded from cache or
     * set when a real fragment lands). Echoed as knownStructureHash on the next load so the server
     * can reply state-only when the structure is unchanged (phase b). Undefined = full structure.
     */
    private currentStructureHash: string | undefined

    /**
     * The cached structure this ux painted as a prediction for the load in flight (as stored, JSON),
     * until the authoritative fragment lands: an identical one only brings state and data.
     */
    private seededStructure: string | undefined

    /**
     * The cache seed on screen until the server settles it: a request its components fire meanwhile
     * is refused-and-retried instead of told as "not allowed" when the cache was wrong about the app
     * (cachedLayoutRecovery.ts). Read by nested uxs too (see seedTrackersAbove).
     */
    readonly seedTracker = new SeedTracker()

    /** The seed trackers of the uxs this one is nested in, nearest first (across shadow roots). */
    private seedTrackersAbove(): SeedTracker[] {
        const trackers: SeedTracker[] = []
        let node: Node | null = (this as unknown as Node).parentNode
            ?? ((this as unknown as { host?: Node }).host ?? null)
        while (node) {
            const tracker = (node as unknown as { seedTracker?: unknown }).seedTracker
            if (tracker instanceof SeedTracker) trackers.push(tracker)
            node = node.parentNode ?? ((node as unknown as { host?: Node }).host ?? null)
        }
        return trackers
    }

    /**
     * The component the page chrome below was last stamped from, so a view that re-reads itself
     * on a timer does not re-walk its own tree three times a tick.
     */
    private lastStampedComponent: Component | undefined

    /**
     * The identity (id + base url) this ux had when the content now on screen was produced for it
     * — a fragment landing, or a structure seeded from the cache. When Lit reuses this element for
     * another page the identity moves on before the new content lands, and actions the outgoing
     * content still fires must not reach the new page's server (see staleViewGuard.ts).
     */
    private contentIdentity: string | undefined

    /**
     * Which view this ux is on: bumped on every navigation to another view (identity or route;
     * a reload of the same one keeps it). A request remembers the generation it was sent for, and
     * its answer dies silently once the ux has moved on (staleViewGuard.ts). Read through
     * `viewGeneration` so the check sees the live values.
     */
    private generation = 0
    private generationKey: string | undefined
    private readonly viewGeneration: ViewGeneration = Object.defineProperties({} as ViewGeneration, {
        generation: { get: () => this.generation },
        callbackToken: { get: () => this.callbackToken },
        connected: { get: () => this.isConnected },
    })
    private releaseFabAnchor: (() => void) | undefined

    /** Stable client-cache key for this ux's current route load (see routeStructureCache.ts). */
    private structureCacheKey(): string {
        return structureCacheKey({
            baseUrl: this.baseUrl,
            consumedRoute: this.consumedRoute,
            route: this.route,
            serverSideType: this.serverSideType,
            initialState: this.initialState,
        })
    }

    private shapeKey(): string {
        return `${this.baseUrl ?? ''}|${this.consumedRoute ?? ''}|${this.route ?? ''}`
    }

    /** The page behind this address, for the app's own frame: it loads first and does not know what it will hold. */
    private addressKey(): string {
        return `address|${window.location.pathname}`
    }

    private focusNewContent() {
        requestAnimationFrame(() => {
            const root = this.renderRoot as ParentNode
            const heading = root?.querySelector?.('h1, h2, [role="heading"]') as HTMLElement | null
            const target = heading ?? (this as unknown as HTMLElement)
            if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1')
            target.focus?.({ preventScroll: true } as FocusOptions)
        })
    }

    /** Delays the skeleton so a fast load never flashes one. */
    private skeletonTimer: ReturnType<typeof setTimeout> | undefined

    /** Long enough that a healthy backend never shows a skeleton at all. */
    private static SKELETON_DELAY_MS = 400

    /**
     * A route load reports its lifecycle on this element (it is the initiator of the `''`
     * action fired from `updated()`). The at-target check keeps a descendant component's own
     * traffic — which bubbles through here — from driving the page-level placeholder.
     */
    private loadLifecycleListener = (e: Event) => {
        const path = typeof e.composedPath === 'function' ? e.composedPath() : []
        if ((path[0] ?? e.target) !== this) return
        clearTimeout(this.skeletonTimer)
        if (e.type === 'backend-called-event') {
            if (this.fragment?.component) return
            // The skeleton IS this request's indicator: the caller's veil stays silent (one
            // indicator per request — waitIndicator.ts). Set here, at target, before the event
            // bubbles to the caller.
            announcePlaceholder(e)
            this.skeletonTimer = setTimeout(() => { this.showSkeleton = true }, MateuUx.SKELETON_DELAY_MS)
        } else {
            this.showSkeleton = false
        }
    }

    actionRequestedListener: EventListenerOrEventListenerObject = (e: Event) => {
        if (e instanceof CustomEvent) {
            e.preventDefault()
            e.stopPropagation()
            this.manageActionEvent(e)
        }
    }

    historyPushed: EventListenerOrEventListenerObject = (e: Event) => {
        if (e instanceof CustomEvent) {
            e.preventDefault()
            e.stopPropagation()
            this.preventNavigation = true
            this.route = e.detail.route
        }
    }

    routeChangedListener: EventListenerOrEventListenerObject = (e: Event) => {
        if (e instanceof CustomEvent) {
            e.preventDefault()
            e.stopPropagation()

            // The content moved on by itself (a crud's row opening its record in place, a save): what
            // is on screen is no longer this ux's route, whatever the route attribute says. Forget its
            // ETag, or a later load of that route (the breadcrumb back to the list) tells the server it
            // already has the structure, gets a state-only answer and leaves the record on screen, with
            // the address bar already on the list. This ux's own announcement of a load is not that.
            if (e.composedPath()[0] !== this) {
                this.lastAuthoritativeKey = undefined
                this.currentStructureHash = undefined
            }

            // a micro frontend island (embedded with a chrome or not) moves in place: the address
            // bar is the host page's
            if (isWindowless(this)) return

            let effectiveRoute = e.detail.route

            // A mediator's internal navigation (e.g. the crud's PushStateToHistory "/new") is
            // relative to this ux's consumed route. On renderer shells that serve many routes from
            // one page consumedRoute is e.g. "/products", so the URL must
            // become "/products/new"; on Vaadin each route is its own page (consumedRoute '' or
            // '_empty') and this is a no-op.
            if (typeof effectiveRoute === 'string' && (effectiveRoute === '' || effectiveRoute.startsWith('/'))
                && this.consumedRoute && this.consumedRoute !== '_empty' && this.consumedRoute.startsWith('/')
                && !effectiveRoute.startsWith(this.consumedRoute)) {
                effectiveRoute = this.consumedRoute + effectiveRoute
            }

            if (this.uriPrefix) {
                if (effectiveRoute.startsWith('/') && this.uriPrefix.endsWith('/')) {
                    effectiveRoute = this.uriPrefix + effectiveRoute.substring(1)
                } else if (!effectiveRoute.startsWith('/') && !this.uriPrefix.endsWith('/')) {
                    effectiveRoute = this.uriPrefix + '/' + effectiveRoute
                } else {
                    effectiveRoute = this.uriPrefix + effectiveRoute
                }
            }

            this.dispatchEvent(new CustomEvent('url-update-requested', {
                detail: {
                    route: effectiveRoute
                },
                bubbles: true,
                composed: true
            }))
        }
    }

    backendFailedListener: EventListenerOrEventListenerObject = (e: Event) => {
        e.preventDefault()
        e.stopPropagation()
        if (e instanceof CustomEvent) {
            if ((e as CustomEvent).detail.actionId == '') {
                // the route load failed: the prediction on screen goes with it
                this.seedTracker.settle('replaced')
                this.fragment = {
                    targetComponentId: this.id,
                    data: {},
                    state: {},
                    component: {
                        type: ComponentType.ClientSide,
                        metadata: {
                            type: ComponentMetadataType.Element,
                            name: "div",
                            content: "Not found"
                        } as ComponentMetadata,
                        "id": "fieldId"
                    } as ClientSideComponent,
                    action: UIFragmentAction.Replace,
                    containerId: undefined
                }
            }
        }
    }

    private detail1: {
        route: string
        consumedRoute: string
        parameters: Record<string, unknown>
        componentState: Record<string, unknown>
        actionId: string
        serverSideType: string
        initiatorComponentId: string
        initiator: HTMLElement
        background: boolean
        sse: boolean
        timeoutMillis?: number
        idempotent?: boolean
        knownStructureHash?: string
        callback: ((result?: unknown) => void) | undefined
        callbackonly: boolean
        callbackToken: string
        origin?: import("./actionOrigin.ts").ActionOriginWire
        superseded?: () => boolean
        flowSettle?: (outcome: 'ok' | 'error' | 'cancelled', answer?: { closesOverlay?: boolean }) => void
    } | undefined = undefined

    manageActionEvent = (e: CustomEvent) => {
        e.preventDefault()
        e.stopPropagation()
        this.detail1 = e.detail as {
            route: string
            consumedRoute: string
            parameters: Record<string, unknown>
            componentState: Record<string, unknown>
            actionId: string
            serverSideType: string
            initiatorComponentId: string
            initiator: HTMLElement
            background: boolean
            sse: boolean
            timeoutMillis?: number
            idempotent?: boolean
            knownStructureHash?: string
            callback: ((result?: unknown) => void) | undefined
            callbackonly: boolean
            callbackToken: string
            origin?: import("./actionOrigin.ts").ActionOriginWire
            superseded?: () => boolean
            /** a flow waiting for this action (flowSteps.ts): told how it ended */
            flowSettle?: (outcome: 'ok' | 'error' | 'cancelled', answer?: { closesOverlay?: boolean }) => void
        };
        const detail = this.detail1
        if (e.type == 'server-side-action-requested'
            && detail.initiator !== (this as unknown as HTMLElement)
            && !actionIsForCurrentView(this.contentIdentity, uxIdentity(this.id, this.baseUrl), detail.actionId)) {
            // Fired by the OUTGOING page's content after this element was re-bound to another
            // page: sending it would carry that page's serverSideType to this page's server. The
            // initiator is told the run is over (not bubbling: the page's own load is in flight,
            // and its veil is not this run's to lower).
            console.debug?.('mateu-ux: dropped an action of the previous view', detail.actionId,
                detail.serverSideType, 'now', this.baseUrl, this.route)
            detail.initiator?.dispatchEvent?.(new CustomEvent('backend-cancelled-event', {
                detail: { actionId: detail.actionId },
            }))
            detail.flowSettle?.('cancelled')
            return
        }
        if (e.type == 'server-side-action-requested') {
                // a listing's search, kept to ask it for another page later (sideways navigation)
                // (a component's own OnLoad search names no listing: kept for the page it ran on)
                const crudId = (detail.parameters as { crudId?: unknown } | undefined)?.crudId
                if (detail.actionId === 'search') {
                    noteListingSearch(typeof crudId === 'string' ? crudId : pageSearchKey(), { baseUrl: this.baseUrl, route: detail.route ?? '',
                        consumedRoute: detail.consumedRoute, initiatorComponentId: detail.initiatorComponentId,
                        appState: this.getCustomisedAppState(), serverSideType: detail.serverSideType,
                        componentState: detail.componentState, parameters: (detail.parameters ?? {}) as Record<string, unknown> })
                }
                const embedded = embeddingChromeOf(this)
                // sent while a cache seed is on screen (this ux's or one it is nested in)? a 403/404
                // then drops the cache and is settled with the server's answer, not told as a refusal
                const baseUrl = this.baseUrl
                const cachedLayout = cachedLayoutGuard(this.seedTracker,
                    detail.initiator === (this as unknown as HTMLElement) && !detail.actionId,
                    this.seedTrackersAbove(),
                    () => dropBackendStructures(baseUrl))
                let selectedService = service
                if (detail.sse) {
                    selectedService = sseService
                }
                selectedService.runAction(mateuApiClient, this.baseUrl,
                    detail.route??'',
                    detail.consumedRoute,
                    detail.actionId,
                    detail.initiatorComponentId,
                    this.getCustomisedAppState(),
                    detail.serverSideType,
                    detail.componentState,
                    detail.parameters,
                    detail.initiator,
                detail.background,
                detail.callback,
                    detail.callbackonly,
                    detail.callbackToken,
                    // Per-action transport knobs declared on the wire (@Action), plus the structure
                    // ETag for a route load (phase b of the client structure cache).
                    {timeoutMillis: detail.timeoutMillis, idempotent: detail.idempotent,
                        // an embed moves in place, so the route it loads may not be what is on
                        // screen: it never claims to hold a structure
                        knownStructureHash: embedded ? undefined : detail.knownStructureHash,
                        // an EMBEDDED micro frontend (MicroFrontend.chrome) says so on every
                        // request: its server then sends no window commands
                        embeddedChrome: embedded,
                        // where the action came from (click, shortcut, trigger…) — actionOrigin.ts
                        origin: detail.origin,
                        flowSettle: detail.flowSettle,
                        cachedLayout,
                        // its answer dies silently if this ux has moved on to another view by then
                        // (a route load: also if a newer route load superseded it)
                        // …or if its component sent a newer request for the same read meanwhile (a
                        // listing's search: the latest one is the only one wanted)
                        isStale: (() => {
                            const viewGone = staleCheck(this.viewGeneration,
                                detail.initiator === (this as unknown as HTMLElement) && !detail.actionId)
                            const superseded = detail.superseded
                            return superseded ? () => viewGone() || superseded() : viewGone
                        })()});
        }
    }

    private mergedAppState?: { app: unknown, own: unknown, merged: ComponentState }

    /**
     * The app state this ux's content reads `${appState.x}` from. The top-level ux is handed the
     * app's store; an EMBEDDED one (a micro frontend) is handed only the island's declared appState,
     * so what the island's own answers put in the app's store — a route's `appState:` seed — never
     * reached its page and rendered empty. The island's declared values win over the store. The
     * merge is memoised by identity, so a re-render hands children the same object (Lit sets an
     * object property on every render).
     */
    effectiveAppState(): ComponentState {
        const app = appState.value as ComponentState | undefined
        const own = this.appState
        if (!app || own === app) return own
        const cached = this.mergedAppState
        if (cached && cached.app === app && cached.own === own) return cached.merged
        const merged = {...app, ...(own ?? {})}
        this.mergedAppState = {app, own, merged}
        return merged
    }

    getCustomisedAppState = () => {
        let customisedAppState = {...appState.value}
        if (this.overrides) {
            const overrides = parseOverrides(this.overrides)
            customisedAppState = {...customisedAppState, ...overrides}
        }
        return customisedAppState
    }

    connectedCallback() {
        super.connectedCallback()
        this.overridesParsed = parseOverrides(this.overrides);
        this.addEventListener('server-side-action-requested', this.actionRequestedListener)
        this.addEventListener('backend-call-failed', this.backendFailedListener)
        this.addEventListener('history-pushed', this.historyPushed)
        this.addEventListener('route-changed', this.routeChangedListener)
        this.addEventListener('backend-called-event', this.loadLifecycleListener)
        this.addEventListener('backend-succeeded-event', this.loadLifecycleListener)
        this.addEventListener('backend-failed-event', this.loadLifecycleListener)
        this.addEventListener('backend-cancelled-event', this.loadLifecycleListener)
    }

    disconnectedCallback() {
        super.disconnectedCallback();
        this.seedTracker.settle('replaced')
        this.releaseFabAnchor?.()
        this.releaseFabAnchor = undefined
        this.removeEventListener('server-side-action-requested', this.actionRequestedListener)
        this.removeEventListener('backend-call-failed', this.backendFailedListener)
        this.removeEventListener('history-pushed', this.historyPushed)
        this.removeEventListener('route-changed', this.routeChangedListener)
        this.removeEventListener('backend-called-event', this.loadLifecycleListener)
        this.removeEventListener('backend-succeeded-event', this.loadLifecycleListener)
        this.removeEventListener('backend-failed-event', this.loadLifecycleListener)
        this.removeEventListener('backend-cancelled-event', this.loadLifecycleListener)
        clearTimeout(this.skeletonTimer)
    }



    protected override shouldUpdate(_changedProperties: PropertyValues): boolean {
        if (this.fragment?.component) {
            const appOnlyChange = [..._changedProperties.keys()].every(k => k === 'appState' || k === 'appData')
            if (appOnlyChange) {
                const child = this.renderRoot.querySelector('mateu-component') as any
                if (child) {
                    if (_changedProperties.has('appState')) child.appState = this.effectiveAppState()
                    if (_changedProperties.has('appData')) child.appData = this.appData
                    return false
                }
            }
        }
        return true
    }

    protected updated(_changedProperties: PropertyValues) {
        //super.updated(_changedProperties);
        // if (_changedProperties.has('homeRoute')) {
        //     this.route = this.homeRoute
        // }
        if (_changedProperties.has('id') ||
            _changedProperties.has('baseUrl') ||
            _changedProperties.has('route')  ||
            _changedProperties.has('consumedRoute') ||
            _changedProperties.has('instant')) {
            if (!this.preventNavigation) {
                const generationKey = uxIdentity(this.id, this.baseUrl) + '|' + (this.route ?? '')
                if (generationKey !== this.generationKey) {
                    // another view: whatever is still in flight for the previous one is moot
                    this.generationKey = generationKey
                    this.generation++
                }
                this.callbackToken = this.instant || nanoid()
                // Predict the screen's structure from the client cache so its real layout paints
                // immediately instead of a generic skeleton. This is a PREDICTION: the server
                // request below still fires and its authoritative fragment overwrites this seed
                // in applyFragment (stale-while-revalidate). Structure only — state/data stay
                // empty and arrive fresh from the server, so no stale business data is shown.
                // Skipped when re-loading the route already on screen, to preserve its live
                // content (see lastAuthoritativeKey). See routeStructureCache.ts.
                const cacheKey = this.structureCacheKey()
                // A @StaticView already loaded this session: its whole response never varies, so
                // render the cached full fragment and SKIP the server round-trip entirely. Deferred
                // to a microtask so it lands after this synchronous updated() sets pendingRouteFocus
                // below — exactly as a real server response would, so focus still follows the route.
                const staticFull =
                    cacheKey !== this.lastAuthoritativeKey ? getStaticFragment(cacheKey) : undefined
                const preloaded =
                    this.preloaded && this.preloaded !== this.consumedPreloaded ? this.preloaded : undefined
                if (preloaded) {
                    // resolved by the host: this IS the answer to the load, no request
                    this.consumedPreloaded = preloaded
                    const token = this.callbackToken
                    queueMicrotask(() => applyPreloaded(preloaded, this, token))
                } else if (staticFull) {
                    queueMicrotask(() => this.applyFragment(staticFull))
                } else {
                    if (cacheKey !== this.lastAuthoritativeKey) {
                        // Fresh navigation: seed from cache (if any) and adopt its ETag; a miss clears
                        // the ETag so we don't echo the previous route's hash. When re-loading the SAME
                        // route (key unchanged) we keep both the live content AND its hash, so the
                        // request still carries knownStructureHash and the server can reply state-only.
                        const cached = getCachedStructure(cacheKey)
                        // a seed of the previous navigation still pending will never be confirmed
                        this.seedTracker.settle('replaced')
                        if (cached) this.seedTracker.open()
                        this.currentStructureHash = cached?.hash
                        this.seededStructure = cached ? JSON.stringify(cached.component) : undefined
                        if (cached) {
                            this.fragment = {
                                targetComponentId: this.id,
                                component: cached.component,
                                state: {},
                                // the route scope only (a function of the route): the seed's
                                // sources read ${route.x} before the server answers
                                data: cached.route ? { _routeParams: cached.route } : {},
                                action: UIFragmentAction.Replace,
                                containerId: undefined,
                            }
                            // The seed IS the structure now on screen, so the chrome has to
                            // follow it here: if the server answers state-only, no full
                            // structure will arrive to stamp it later.
                            this.stampPageChrome()
                            this.contentIdentity = uxIdentity(this.id, this.baseUrl)
                        }
                    }
                    this.manageActionEvent(new CustomEvent('server-side-action-requested', {
                    detail: {
                        route: this.route,
                        consumedRoute: this.consumedRoute,
                        userData: undefined,
                        actionId: '',
                        serverSideType: this.serverSideType,
                        initiatorComponentId: this.id,
                        initiator: this,
                        componentState: this.initialState,
                        // ETag the client already holds for this route → the server omits the
                        // structure and replies state-only when it still matches (phase b).
                        knownStructureHash: this.currentStructureHash,
                        callbackToken: this.callbackToken
                    },
                    bubbles: true,
                    composed: true
                }))
                }
            }
        }
        if (_changedProperties.has('route') && !!this.top) {
            // Remember that the NEXT content to arrive is the result of a navigation, so the
            // focus can follow it there.
            if (!this.preventNavigation) this.pendingRouteFocus = true
            if (!this.preventNavigation) {
                this.dispatchEvent(new CustomEvent('route-changed', {
                    detail: {
                        route: this.route
                    },
                    bubbles: true,
                    composed: true
                }))
            }
        }
        if (this.preventNavigation) {
            this.preventNavigation = false
        }
    }

    // write state to reactive properties
    /**
     * Dev live reload ({@link ../dev/liveReload.ts}): state to lay over the NEXT route answer, so
     * what the user typed survives the re-render even when the server does not echo it.
     */
    private liveReloadState: Record<string, unknown> | undefined

    /**
     * Dev live reload: re-requests the route on screen, in place, carrying {@code state} (the
     * content's live componentState) so a view model is hydrated from it, and re-applying it over
     * the answer. Not a navigation: same route, same element, no history entry.
     */
    liveReload(state: Record<string, unknown> | undefined) {
        // A previous live reload whose answer never landed (the backend was going down — its
        // watcher can still report an edit made while it shuts down) still holds what the user
        // typed: keep it under the fresh snapshot instead of dropping it.
        const merged = { ...(this.liveReloadState ?? {}), ...(state ?? {}) }
        this.liveReloadState = Object.keys(merged).length > 0 ? merged : undefined
        const previous = this.initialState
        this.initialState = { ...(previous ?? {}), ...merged }
        this.instant = nanoid()
        // The load is dispatched from updated(); afterwards the seed goes back to what it was, so
        // a later navigation of this ux does not carry this screen's state to another one.
        this.updateComplete.then(() => { this.initialState = previous })
    }

    /**
     * Shows a fragment that is NOT this route's content — a screen the AI chat generated (the
     * built-in render target of render-screen). Not cached as the route's structure, and the route's
     * ETag is forgotten, so the next load of this route — any navigation, the same menu entry
     * included — is a fresh one and brings the real screen back instead of merging onto this one.
     */
    showTransient(fragment: UIFragment) {
        this.fragment = { ...fragment, targetComponentId: this.id }
        this.lastAuthoritativeKey = undefined
        this.currentStructureHash = undefined
        this.hasRenderedContent = true
        this.stampPageChrome()
    }

    applyFragment(fragment: UIFragment) {
        if (this.liveReloadState && fragment.action !== UIFragmentAction.Add) {
            fragment = { ...fragment, state: { ...(fragment.state ?? {}), ...this.liveReloadState } }
            this.liveReloadState = undefined
        }
        // Every fragment reaching here answers a request this ux sent under its current id
        // (ConnectedElement routes them by targetComponentId), so what it shows is this identity's.
        this.contentIdentity = uxIdentity(this.id, this.baseUrl)
        if (this.seedTracker?.pending && fragment.action !== UIFragmentAction.Add) {
            // the server's answer for the route on screen: a seed is a prediction no longer. It is
            // confirmed when the answer keeps the structure (state-only, or the very same one).
            const seededJson = this.seededStructure
            this.seedTracker.settle(!fragment.component
                || (seededJson !== undefined
                    && seededJson === JSON.stringify(withoutResolvedMicroFrontends(fragment.component)))
                ? 'confirmed' : 'replaced')
        }
        if (!fragment.component && this.fragment?.component) {
            // A state/data-only fragment (e.g. a host-page push emitted while an embedded
            // mediator loads) must not blank the routed content — merge it onto the current
            // fragment instead of replacing it wholesale.
            // (kept as it is when the reply changes nothing: see mergeOntoScreen)
            this.fragment = mergeOntoScreen(this.fragment, fragment)
            // The structure on screen may never have been stamped — a cache seed followed by a
            // state-only reply reaches this return without a full structure ever arriving.
            this.stampPageChrome()
            return
        }
        const seeded = this.seededStructure
        this.seededStructure = undefined
        if (seeded && fragment.component && fragment.action !== UIFragmentAction.Add
            && this.fragment?.component && seeded === JSON.stringify(withoutResolvedMicroFrontends(fragment.component))) {
            // The authoritative answer IS the predicted structure (a static or YAML page, which
            // carries no structureHash, so the server could not say so by replying state-only):
            // keep the components on screen and take only its state and data. Replacing them
            // re-mounted the page — it flickered and ran its OnLoad (its record fetch) twice.
            this.fragment = mergeOntoScreen(this.fragment, fragment)
            this.lastAuthoritativeKey = this.structureCacheKey()
            if (this.pendingRouteFocus && this.hasRenderedContent) {
                this.focusNewContent()
            }
            this.pendingRouteFocus = false
            this.hasRenderedContent = true
            this.stampPageChrome()
            return
        }
        this.fragment = fragment
        if (fragment.component) {
            // Cache the authoritative STRUCTURE so the next visit to this route can paint it
            // instantly. Overlay pushes (Add) are not route content — skip them. Remember the
            // key so an in-place re-load of this same route won't reseed a data-less structure
            // over the live content.
            if (fragment.action !== UIFragmentAction.Add) {
                const cacheKey = this.structureCacheKey()
                // Store the server's ETag next to the structure and remember it as the one now on
                // screen, so the next load of this route echoes it and the server can reply
                // state-only (phase b). Non-server components carry no hash → undefined.
                const hash = (fragment.component as ServerSideComponent).structureHash
                const routeScope = (fragment.data as { _routeParams?: unknown } | undefined)?._routeParams
                putCachedStructure(cacheKey, fragment.component, hash,
                    routeScope && typeof routeScope === 'object' ? routeScope as Record<string, unknown> : undefined)
                rememberShape(this.shapeKey(), fragment.component)
                // the page the document was opened on (later ones may land before the address moves)
                if (!openedPageShown && this.hasAttribute('data-content-view')) {
                    openedPageShown = true
                    rememberShape(this.addressKey(), fragment.component)
                }
                this.lastAuthoritativeKey = cacheKey
                this.currentStructureHash = hash
                // A @StaticView: cache the WHOLE fragment (structure + state + data) for the session
                // so the next visit renders from cache and skips the round-trip entirely.
                if ((fragment.component as ServerSideComponent).staticView) {
                    putStaticFragment(cacheKey, fragment)
                }
            }
            if (this.pendingRouteFocus && this.hasRenderedContent) {
                this.focusNewContent()
            }
            this.pendingRouteFocus = false
            this.hasRenderedContent = true
        }
        this.stampPageChrome()
    }

    /**
     * Tags the host with the page chrome the stylesheets key off: the resolved page width
     * (fixed|full|edge) so the renderer can size the content column — a renderer paints the RDS
     * page-width modes from it — the coarse page type
     * (landing|collection|detail|form|process|dashboard) as a stylesheet/conformance hook, and
     * whether the page carries a welcome banner, since the Redwood accent strip only shows on
     * pages without one.
     *
     * <p><b>From what is ON SCREEN, not from a fragment that just arrived,</b> and that is the
     * whole point of it being a method. Only ONE of the three ways content reaches this element
     * carries a full structure of its own. The client cache SEEDS a structure straight onto
     * {@code this.fragment} before the request even goes out, and a server that recognises the
     * echoed ETag replies state-only (phase b), which {@code applyFragment} merges without a
     * component. Stamping only where a full structure landed left both of those wearing the
     * PREVIOUS route's width — which is exactly what made a width look sticky: one screen that
     * inferred {@code fixed} kept every cached screen visited after it capped, and a reload
     * straight into a cached route came up with no width stamped at all, so every screen bled to
     * the viewport edge until something re-stamped it.
     *
     * <p>Keyed on the component identity, so a view that re-reads itself on a timer does not walk
     * its own tree three times a tick to arrive at the answer it already had.
     */
    private stampPageChrome() {
        const component = this.fragment?.component
        if (!component || component === this.lastStampedComponent) {
            return
        }
        this.lastStampedComponent = component
        // A view holding an app nested in another (a remote shell's root) is a shell, not a page:
        // it takes no width of its own — its content view applies the page's, once. Giving it the
        // page width too stacked two 24px gutters on a full-width page.
        const nestedShell = !this.top && isAppShell(component)
        const body = nestedShell ? 'edge'
            : resolvePageWidth(component, { top: this.top, appDefault: appPageWidthAround(this) })
        // A record opened from a listing (a crud's view / editor / creation form): the view — and so
        // the header — is as wide as the listing (or as the body, when that is wider), and the body
        // keeps the width it resolved to, centred under the header (mateu-page reads the cap).
        const record = !nestedShell && isRecordPageType(pageTypeOf(component)) && insideMediatorApp(this)
        const frame = record ? recordPageFrame(body, listingWidthAround(this)) : { header: body, body }
        this.dataset.pageWidth = frame.header
        this.toggleAttribute('data-record-frame', record)
        const bodyCap = record ? recordBodyCap(frame, component) : 'none'
        if (bodyCap !== 'none') {
            this.dataset.recordBody = frame.body
            this.style.setProperty('--mateu-record-body-cap', bodyCap)
        } else {
            delete this.dataset.recordBody
            this.style.removeProperty('--mateu-record-body-cap')
        }
        // The content view — not the app shell around it, nor a widget in its header — owns the aside
        // channel the FABs (and a form's section index) live in: a view an app renders as its
        // content (data-content-view), or a top view with no app around it. A view holding an app
        // is a shell, and its own content view takes the channel.
        this.releaseFabAnchor?.()
        this.releaseFabAnchor = undefined
        const top = this.top === true || String(this.top) === 'true'
        if ((top || this.hasAttribute('data-content-view')) && !isAppShell(component)) {
            this.releaseFabAnchor = trackFabAnchor(this, this.dataset.pageWidth as 'fixed' | 'full' | 'edge')
        }
        this.dataset.pageType = pageTypeOf(component) ?? ''
        this.dataset.hasWelcomeBanner = String(hasWelcomeBanner(component))
        this.dataset.pageTemplate = pageTemplateOf(component) ?? ''
        // A page that draws the whole viewport itself (a message page) asks the app shell around it
        // to put its chrome away while it is on screen (mateu-app, data-page-owns-viewport); every
        // other page a content view shows gives the chrome back.
        if (top || this.hasAttribute('data-content-view')) {
            const owns = !isAppShell(component) && pageOwnsViewport(component)
            this.dispatchEvent(new CustomEvent('page-owns-viewport-changed', {
                detail: { owns }, bubbles: true, composed: true,
            }))
        }
    }

    render(): TemplateResult {
        if (!this.fragment?.component && this.showSkeleton) {
            // A title bar and what this browser saw here the last time: rows, or a few field pairs.
            // A route never seen gets plain lines — a wrong-shaped skeleton is worse than a neutral one.
            const shape = shapeSeenAt(this.shapeKey()) ?? (openedPageShown ? undefined : shapeSeenAt(this.addressKey()))
            return html`
                <div class="route-skeleton ${shape ?? ''}" aria-busy="true" aria-live="polite">
                    <mateu-skeleton variant="text" count="1"></mateu-skeleton>
                    ${shape === 'listing' ? html`<mateu-skeleton variant="grid" count="8"></mateu-skeleton>`
                        : shape === 'form' ? html`<mateu-skeleton variant="form" count="4"></mateu-skeleton>`
                        : html`<mateu-skeleton variant="text" count="6"></mateu-skeleton>`}
                </div>
            `
        }
        return html`
           ${this.fragment?.component?renderComponent(
               this,
               this.fragment?.component,
                   this.baseUrl,
                   this.fragment?.state??{},
                   this.fragment?.data??{},
                   this.effectiveAppState(),
                   this.appData
           ):nothing}
       `
    }

    static styles = [MESSAGE_PAGE_STYLES, css`
        /* The content ux is a flex COLUMN, not a block — the missing link in the viewport-height
           flex chain (coherence-plan #8): the shell content area is already flex:1;min-height:0, so
           a flex-column ux lets a direct child that declares sizing "fill" (a listing's
           mateu-component: flex:1 1 auto;min-height:0;overflow:auto) take the remaining height and
           scroll internally instead of pushing the page. A "hug" child (a form) keeps its natural
           height and the content area scrolls as before. min-height:100% keeps a short page filling
           the viewport; an embedded island's parent is auto-height, so the percentage resolves to 0
           there and the child keeps its natural size (no harm). */
        :host {
            display: flex;
            flex-direction: column;
            min-height: 100%;
            min-width: 0;
        }

        .container {
            padding-left: 0; padding-right: 0;
            width:100%;
            max-width: 1392px;
            margin: 0 auto;
        }

        /* Redwood's page widths ("Page resolutions and margins", data-page-width — the RESOLVED
           fixed|full|edge value applyFragment stamps on the host; only the CONTENT mateu-ux):
           - fixed: the content grows to 1392px, then the margins grow and centre it — so at
             1440px and above the margin is (width − 1392) / 2, never less than the gutter;
           - full: a 24px margin up to 1440px, then it grows with the screen up to 96px (reached
             at 1584px), and from there the content grows;
           - edge: no margins — the shell's gutters drop through the no-padding hook
             (compact-changed) and mateu-page's header keeps its own.
           The content owns the gutter, so a STANDALONE page (no app shell) is not edge-to-edge
           by accident. */
        /* --mateu-content-gutter: the gutter a shell WITHOUT padded content area asks its content
           view for (MENU_ON_TOP's two-band shell: 24px, 16px on a phone); a padded .app-content
           sets it to 0. Fixed keeps its 1392px column and gets the gutter when narrower. */
        :host {
            /* what every page keeps to its sides when no shell says: the shells' own gutter, 24px,
               down to 16px on a phone. One for all page types, or each title starts somewhere else. */
            --mateu-standalone-gutter: clamp(1rem, 2.5vw, 1.5rem);
        }
        :host([data-page-width='fixed']) {
            box-sizing: border-box;
            max-width: min(calc(1392px + 2 * var(--mateu-content-gutter, var(--mateu-standalone-gutter))), 100%);
            margin-inline: auto;
            /* a STANDALONE page (no app shell to set the gutter) keeps the design system's side
               gutter — on a phone the content used to touch the screen edges (UX review W-V-GUTTER);
               every shell sets --mateu-content-gutter itself (0 where its content area is padded) */
            padding-inline: var(--mateu-content-gutter, var(--mateu-standalone-gutter));
        }
        :host([data-page-width='full']) {
            box-sizing: border-box;
            /* the gutter, plus what Redwood's full-width margin grows past 1440px (up to 96px) */
            padding-inline: calc(var(--mateu-content-gutter, var(--mateu-standalone-gutter)) + clamp(0px, (100% - 1440px) / 2, 72px));
        }
        /* the view that took the gutter is the page: views nested in it (islands, a drawer's
           content) are not, and must not take it again. An edge view (a remote shell's root)
           passes it through to the page it holds. */
        :host([data-page-width='fixed']) *,
        :host([data-page-width='full']) * {
            --mateu-content-gutter: 0px;
            --mateu-edge-header-gutter: 0px;
        }
        /* An edge page's CONTENT bleeds, but its header (breadcrumbs, title, banners) keeps the
           gutter the shell asked for — mateu-page reads it (RDS anatomy: only the content band
           reaches the edges). Inside a padded .app-content the gutter is 0: the shell pads it. */
        :host([data-page-width='edge']) {
            --mateu-edge-header-gutter: var(--mateu-content-gutter, var(--mateu-standalone-gutter));
        }
        /* The server's default page column (max-width 900px — a form's reading measure) only
           applies to a FIXED page: a full or edge one takes the width it resolved to (pageColumnCap,
           renderComponent.ts). A fixed view nested in it starts again from 900px. */
        :host([data-page-width='full']),
        :host([data-page-width='edge']) {
            --mateu-page-column-cap: none;
        }
        :host([data-page-width='fixed']) {
            --mateu-page-column-cap: 900px;
        }

        /* The aside channel (layout/fabRail.ts): when the page has FABs or a section index, the
           content view leaves room at its end for them, so they sit OUTSIDE the work area. Fixed:
           narrowed only as much as its margin lacks for the channel, both sides alike to stay
           centred (the box is the 1392px column plus a channel each side). Full: the channel is
           its end padding. The values are measured and set by the view that owns the channel. */
        :host([data-page-width='fixed'][data-aside]) {
            max-width: min(calc(1392px + 2 * var(--mateu-content-gutter, 0px)), 100% - 2 * var(--mateu-aside-squeeze, 0px));
        }
        :host([data-page-width='full'][data-aside]) {
            padding-inline-end: var(--mateu-aside-pad-end, 24px);
        }

        /* Loading placeholder for a route with nothing on screen yet. */
        .route-skeleton {
            padding: var(--lumo-space-m, 1rem);
            max-width: 40rem;
        }
        .route-skeleton.listing { max-width: none; }
        .route-skeleton mateu-skeleton:first-child {
            max-width: 16rem;
            margin-block-end: var(--lumo-space-l, 1.5rem);
        }
  `, linkStyles,
    // A fragment applied straight to the ux (no mateu-component in between — e.g. the visual
    // editor's canvas) still paints `<span theme="badge …">` like the app does.
    badge]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-ux': MateuUx
    }
}


