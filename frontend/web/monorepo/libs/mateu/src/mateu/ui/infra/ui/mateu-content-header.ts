import { headerToneOf } from '@infra/ui/headerTones.ts'
import { SELECTION_CHANGED_EVENT } from "@infra/ui/selectionGate";
import { actionState, type ActionScope } from "@infra/ui/actionTree.ts";
import { ActionBarFit, actionScopeOf, runActionItem } from "@infra/ui/actionBar.ts";
import { actionMenuTemplate } from "@infra/ui/mateu-action-menu.ts";
import { URL_CHANGED_EVENT } from './urlChanges.ts'
import { automaticPeersOf, AutomaticPeers, followSideways } from './sidewaysNavigation.ts'
import { switchableLevels } from './levelSwitcher.ts'
import './mateu-level-switcher.ts'
import type { SidewaysStep } from './sideways.ts'
import { customElement, property } from "lit/decorators.js";
import { stampButton } from "@infra/ui/renderers/nodeIdStamp.ts";
import { css, html, LitElement, nothing, TemplateResult } from "lit";
import { safeHtml } from "./safeHtml";
import { renderBadgeMetadata } from "@infra/ui/renderers/badgeRenderer.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { isButtonGroup, toolbarGroupComponent } from "@infra/ui/renderers/buttonRenderer.ts";
import { componentRenderer } from "@infra/ui/renderers/ComponentRenderer.ts";
import { badge } from "@infra/ui/badgeStyles.ts";
import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import type ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata.ts";
import type Form from "@mateu/shared/apiClients/dtos/componentmetadata/Form.ts";
import type Component from "@mateu/shared/apiClients/dtos/Component.ts";

import { interpolate, literalText, possiblyHtml } from './interpolation'
import { notePageTitle } from './windowTitle'
import { plainText } from './navTree'
import { isBackButton, isNavButton, isSectionButton } from './toolbarButtonKinds'
import { currentRoute, leaveToRoute, navigateToRoute } from './rowRoute'
import { peerRouteLeavesApp } from './peerNavigation'
import '@infra/presence/mateu-presence-chip.ts'
import { presenceEnabled } from '@infra/presence/presence.ts'
import { shellTrail, shellRouteTrail, trailOf, pathOfPage, Crumb, navigateLikeMenu, onShellMenuChange } from './breadcrumbTrail'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import { ComponentMetadataType } from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import { linkStyles } from "@infra/ui/linkStyles.ts";
import { safeNavigate } from '@infra/ui/safeNavigate.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'
import '@infra/ui/mateu-record-switcher.ts'
import { factActionStyles, renderFactAction } from '@infra/ui/factAction.ts'
import { embeddingChromeOf, isInsideMicroFrontend, isInsideSplitList, ownEmbeddedChromeOf } from '@infra/ui/embeddedChrome.ts'
import { isInsideEmbeddedIsland } from '@infra/ui/embeddedIsland.ts'
import { keyFigureText, type KeyFigure } from '@infra/ui/keyFigure.ts'
import { pressedControl } from '@infra/ui/pendingIndicator.ts'

export { possiblyHtml } from './interpolation'

export const buttonTheme = (button: Button): string | undefined => {
    const parts: string[] = []
    if (button.color && button.color !== 'normal' && button.color !== 'none') parts.push(button.color)
    if (button.buttonStyle) parts.push(button.buttonStyle === 'tertiaryInline' ? 'tertiary-inline' : button.buttonStyle)
    if (button.size && button.size !== 'none' && button.size !== 'normal') parts.push(button.size)
    return parts.length ? parts.join(' ') : undefined
}

/** Maps a Button's theme to DS-neutral CSS classes for the native fallback button. */
export const neutralButtonClass = (button: Button): string => {
    const t = buttonTheme(button) ?? ''
    const c: string[] = []
    if (t.includes('primary')) c.push('primary')
    if (t.includes('tertiary')) c.push('tertiary')
    if (t.includes('error') || button.color === 'error') c.push('danger')
    return c.join(' ')
}

// Re-exported so the existing import site keeps working; the predicates themselves live in a
// module of their own now that the crud shares them. See toolbarButtonKinds.
export { isNavButton, isBackButton, isCancelButton } from './toolbarButtonKinds'

type Box = Pick<DOMRect, 'top' | 'bottom' | 'right' | 'height'>

/**
 * The header of an embedded micro frontend's page with chrome COMPACT: only its actions (the
 * toolbar, the header widgets, the record navigation) — no title, subtitle, avatar, facts or badges.
 */
export const compactHeader = (metadata: Form | undefined): Form | undefined => {
    if (!metadata || (metadata.level ?? 0) !== 0) return metadata
    return {
        ...metadata,
        title: undefined,
        subtitle: undefined,
        avatar: undefined,
        kpis: [],
        badges: [],
        breadcrumbs: [],
        switcher: undefined,
        timestamp: undefined,
        overline: undefined,
        titlePlaceholder: undefined,
    } as unknown as Form
}

/**
 * Whether the header's action cluster does NOT fit (pure, so it is testable without layout): it ran
 * past the row's right edge, or its flex item WRAPPED onto a line below the title block. It used to
 * be "its top is more than 8px below the row's top" — but the cluster is vertically CENTRED, so a
 * header whose title block is merely taller (an overline, a subtitle, a timestamp) read as wrapped
 * and every secondary toolbar action collapsed into "…" with plenty of room left.
 */
export const actionsOverflow = (item: Box, siblings: Box[], cluster: Box, row: Box): boolean =>
    cluster.right > row.right + 1 || siblings.some((s) => s.height > 0 && item.top >= s.bottom - 1)


/**
 * On a phone (or in a panel as narrow) the title takes the whole line, so the actions are ALWAYS on
 * a line below it: that is their place there, not a sign that they do not fit.
 */
export const STACKED_HEADER_WIDTH = 600

/** The automatic previous / next travel as these pseudo routes inside the header (goToPeer). */
const SIDEWAYS = 'mateu-sideways:'

@customElement('mateu-content-header')
export class MateuContentHeader extends LitElement {

    @property()
    metadata?: ComponentMetadata

    @property()
    baseUrl?: string

    @property()
    state?: ComponentState

    @property()
    data?: ComponentData

    @property()
    appState: ComponentState = {}

    @property()
    appData: ComponentData = {}

    /** One line — title, key figures, actions — while the page scrolls under it (mateu-page pins it). */
    @property({ type: Boolean, reflect: true })
    compact = false

    // "More ▾" overflow (actionBar.ts, §B4): the buttons stay inline as long as they FIT — measured,
    // not a count; when they don't, the primaries keep their place and the rest go into the menu.
    private _fit = new ActionBarFit()
    private _shownCount = 0
    private _ro?: ResizeObserver

    connectedCallback() {
        super.connectedCallback()
        // Re-fit the toolbar whenever the header (or window) is resized. The ResizeObserver catches
        // container-driven size changes; the window listener is a robust fallback.
        this._ro = new ResizeObserver(() => this._resetOverflow())
        this._ro.observe(this)
        window.addEventListener('resize', this._resetOverflow)
        // the record on screen may be one of a remembered collection only once the URL names it
        window.addEventListener(URL_CHANGED_EVENT, this._onUrlChanged)
        window.addEventListener('popstate', this._onUrlChanged)
        // The automatic trail reads the shell's menu, which grows when the remote sections answer:
        // a header drawn on a cold load (the section alone) is drawn again with the whole trail.
        this._offShellMenu = onShellMenuChange(() => this.requestUpdate())
        // a selection-gated toolbar button (a bulk action of the listing below) enables and
        // disables with the listing's row selection
        document.addEventListener(SELECTION_CHANGED_EVENT, this._onSelectionChanged)
    }

    private _onSelectionChanged = () => this.requestUpdate()

    private _offShellMenu: (() => void) | undefined

    disconnectedCallback() {
        this._offShellMenu?.()
        this._offShellMenu = undefined
        document.removeEventListener(SELECTION_CHANGED_EVENT, this._onSelectionChanged)
        window.removeEventListener('resize', this._resetOverflow)
        window.removeEventListener(URL_CHANGED_EVENT, this._onUrlChanged)
        window.removeEventListener('popstate', this._onUrlChanged)
        this._ro?.disconnect()
        this._ro = undefined
        super.disconnectedCallback()
    }

    private _onUrlChanged = () => this.requestUpdate()

    /** Show everything inline again, then let updated() shrink to fit — the expand path on resize. */
    private _resetOverflow = () => {
        this._fit.reset()
        this.requestUpdate()
    }

    /** After each render, move one more secondary into the "…" menu while the action cluster still
     *  overflows the header (wrapped to a new line or past the right edge). Monotonic → converges. */
    protected updated(changed: Map<PropertyKey, unknown>) {
        if (changed.has('metadata') || changed.has('state') || changed.has('data')) this._followPageTitle()
        if (changed.has('metadata') || changed.has('data') || changed.has('compact')) {
            if (this._fit.reset()) { this.requestUpdate(); return }
        }
        // Inside a dialog the header is as wide as its content, and moving a button into the menu
        // narrows the dialog, which "overflows" again: every secondary ended in "…". There the
        // actions wrap instead of collapsing.
        if (this._inDialog()) { if (this._fit.reset()) this.requestUpdate(); return }
        const cluster = this.renderRoot.querySelector('.actions-cluster') as HTMLElement | null
        if (!cluster || this._shownCount <= 1) return
        const row = cluster.closest('.form-header, .no-header-row') as HTMLElement | null
        if (!row) return
        // the flex item of the row holding the cluster (the row itself in the no-header layout)
        let item: HTMLElement = cluster
        while (item.parentElement && item.parentElement !== row) item = item.parentElement
        const stacked = row.getBoundingClientRect().width <= STACKED_HEADER_WIDTH && !this.compact
        const siblings = stacked || (item === cluster && cluster.parentElement !== row)
            ? []
            : [...row.children].filter((c) => c !== item).map((c) => c.getBoundingClientRect())
        const overflowing = actionsOverflow(
            item.getBoundingClientRect(), siblings, cluster.getBoundingClientRect(), row.getBoundingClientRect())
        if (this._fit.shrink(overflowing, this._shownCount)) this.requestUpdate()
    }

    /** Whether this header is drawn inside a dialog (crossing shadow roots on the way up). */
    /**
     * The window title follows this page's title when it is a template that resolves only once the
     * page's data is in (a YAML record page: `title: ${state.name}`, the record from `data:`): the
     * server could only name the window by the route ("28"). Only the page's MAIN header (level 0,
     * not a dialog's or an embedded island's) names the window, and only a dynamic title — a fixed
     * one is exactly what the server already sent.
     */
    private _followPageTitle() {
        const metadata = this.metadata as Form | undefined
        const title = metadata?.title
        if (!title || metadata?.titleIsText || (metadata?.level ?? 0) !== 0) return
        if (!String(title).includes('${') || this._inDialog()) return
        // an embedded micro frontend's page never names the window: the host page does
        if (embeddingChromeOf(this)) return
        notePageTitle(plainText(interpolate(title, this.state, this.data)))
    }

    private _inDialog(): boolean {
        let node: any = this
        while (node) {
            const tag = node.tagName
            // a form shown in a Mateu overlay is slotted into the overlay's HOST (its parent is the
            // mateu-drawer/mateu-dialog element, never the role=dialog panel in its shadow root), so the
            // hosts count too — or an edit drawer's "Edit ${state.name}" became the window title
            if (tag === 'VAADIN-DIALOG-OVERLAY' || tag === 'DIALOG' || tag === 'MATEU-DRAWER'
                || tag === 'MATEU-DIALOG' || node.getAttribute?.('role') === 'dialog') return true
            node = node.parentElement ?? (node.getRootNode?.() as ShadowRoot | undefined)?.host
        }
        return false
    }

    handleButtonClick = (button: Button, confirmed = false, event?: Event) => {
        // A header button (a back chevron, a "New") carrying a route NAVIGATES on the client instead
        // of running a server action — so a pure-DSL page reaches its sibling screens with no view
        // model behind it. The `${state.x}` template is resolved against the page state.
        const route = button.route ? interpolate(button.route, this.state, this.data) : undefined
        if (route && !route.includes('${')) {
            leaveToRoute(this, route)
            return
        }
        // A ROUTED listing renders its toolbar HERE (not in the crud), so a "Delete selected" acts on
        // rows the sibling <mateu-table-crud> tracks in its own state. Carry that selection with the
        // action — the enclosing mateu-component's rowsSelectedRequired gate, a bulk restAction and
        // the componentState sent to the server all read it. Absent a listing, this is an empty array
        // and changes nothing.
        const origin = pressedControl(event)
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: button.actionId, parameters: { crud_selected_items: this.listingSelection() },
                ...(confirmed ? { _confirmed: true } : {}),
                ...(origin ? { _originElement: origin } : {}) },
            bubbles: true,
            composed: true
        }))
    }

    /** The row selection of the listing this header belongs to (its sibling crud), or []. */
    private listingSelection = (): unknown[] => {
        const crud = this.findSiblingCrud()
        const sel = (crud as any)?.state?.['crud_selected_items']
        return Array.isArray(sel) ? sel : []
    }

    /** Climb to the ancestor that also holds the listing, then find the crud (piercing shadow). */
    private findSiblingCrud = (): Element | null => {
        const deepQuery = (root: Document | ShadowRoot | Element): Element | null => {
            for (const el of Array.from(root.querySelectorAll('*'))) {
                if (el.tagName === 'MATEU-TABLE-CRUD') return el
                if ((el as any).shadowRoot) {
                    const hit = deepQuery((el as any).shadowRoot)
                    if (hit) return hit
                }
            }
            return null
        }
        let node: Node | null = this
        while (node) {
            const el = node as any
            const container: Element | null =
                el.parentElement ?? (el.getRootNode?.() instanceof ShadowRoot ? (el.getRootNode() as ShadowRoot).host : null)
            if (!container) break
            const hit = deepQuery(container)
            if (hit) return hit
            node = container
        }
        return null
    }

    evalLabel = (raw: string) => interpolate(raw, this.state, this.data)

    /**
     * A header fact's value and the timestamp: DATA (a @KPI field's value, a @Timestamp field's),
     * shown as TEXT — whoever writes the record must not plant markup (a tracking image, a phishing
     * link) in the header of everyone who opens it. A template still reads the state (each value
     * as text) and a literal `\${` shows as written (N8; Redwood, RN and IntelliJ already did).
     */
    factText = (raw: string | undefined) => interpolate(raw ?? '', this.state ?? {}, this.data ?? {})

    /** A key figure: a date and an amount of money in the UI's locale, anything else as it comes. */
    kpiText = (kpi: KeyFigure) =>
        keyFigureText({ text: this.factText(kpi.text ?? ''), dataType: kpi.dataType, locale: this.factText(kpi.locale ?? '') })

    /**
     * The way back, as a chevron before the title.
     *
     * <p>Its label is not dropped, it moves to the accessible name: a screen reader still hears
     * "Back to list", and so does a hover. A glyph with no name is a button nobody can identify.
     */
    renderBackChevron = (button: Button) => {
        if ((this.data ?? {})[button.actionId + '.hidden']) return nothing
        const label = this.evalLabel(button.label)
        return html`
        <button class="back-chevron"
                data-action-id="${button.id || button.actionId}"
                title="${label}"
                aria-label="${label}"
                @click="${(e: Event) => this.handleButtonClick(button, false, e)}">
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M15 5 L8 12 L15 19" fill="none" stroke="currentColor"
                      stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
        </button>`
    }

    /**
     * What this header's buttons' expressions see (enabledWhen / visibleWhen / disabledReason /
     * confirm): the page's state, the app's, and the selected rows — those of the sibling listing a
     * ROUTED plain listing renders its toolbar here for (its bulk buttons enable with its selection),
     * else the page's own (`selectionOf`).
     */
    private actionScope = (): ActionScope => {
        const scope = actionScopeOf({ state: this.state, data: this.data, appState: this.appState, appData: this.appData })
        const listing = this.listingSelection()
        return listing.length ? { ...scope, selection: listing } : scope
    }

    /** Runs a header button: enabled, its `confirm` answered, then its route or its action. */
    private pressBtn = (button: Button, scope: ActionScope, event?: Event) =>
        runActionItem(button, scope, confirmed => this.handleButtonClick(button, confirmed, event))

    renderBtn = (shown: Button, scope: ActionScope = this.actionScope()) => {
        if ((this.data ?? {})[shown.actionId + '.hidden']) return nothing
        const own = actionState(shown, scope)
        if (!own.visible) return nothing
        const button = own.enabled ? shown : { ...shown, disabled: true }
        // a toolbar group (@Toolbar(group) / a ButtonGroup) is the renderer's dropdown or split button
        if (isButtonGroup(button)) {
            const state = scope.selection && (scope.selection as unknown[]).length
                ? { ...(this.state ?? {}), crud_selected_items: scope.selection } : (this.state ?? {})
            return stampButton(button, renderComponent(this, toolbarGroupComponent(button, 'header'), this.baseUrl,
                state, this.data ?? {}, this.appState ?? {}, this.appData ?? {}))
        }
        const label = this.evalLabel(button.label)
        // Renderers with their own design system provide the button through
        // the renderToolbarButton hook; the Vaadin default stays here.
        const custom = componentRenderer.get()?.renderToolbarButton?.(
            button, label, (e?: Event) => this.pressBtn(shown, scope, e), { reason: own.reason })
        if (custom) {
            return stampButton(button, custom)
        }
        // DS-neutral default button (the Vaadin adapter provides a vaadin-button via the
        // renderToolbarButton hook; icons are the adapter's job).
        return stampButton(button, html`
        <button class="mtb ${neutralButtonClass(button)}"
                data-action-id="${button.id || button.actionId}"
                @click="${(e: Event) => this.pressBtn(shown, scope, e)}"
                ?disabled="${button.disabled}"
                aria-description="${own.reason ?? nothing}"
                title="${own.reason ?? nothing}"
        >${label}</button>
    `)
    }

    // Action cluster with the "More ▾" overflow (actionBar.ts): as many buttons inline as FIT the
    // header (primaries first), the rest in a menu of the same tree. The capacity is measured in
    // updated(); here we just render the split.
    renderActions = (actionButtons: Button[]) => {
        const scope = this.actionScope()
        const visible = actionButtons.filter(b => !(this.data ?? {})[b.actionId + '.hidden'])
        const { inline, overflow } = this._fit.split(visible, scope)
        this._shownCount = inline.length + overflow.length
        return html`
            <div class="actions-cluster">
                ${inline.map(b => this.renderBtn(b, scope))}
                ${overflow.length ? actionMenuTemplate({
                    label: chromeText('more'),
                    trigger: 'more',
                    items: overflow,
                    scope,
                    testId: 'header-more',
                    pick: (node, confirmed) => this.handleButtonClick(node as Button, confirmed),
                }) : nothing}
            </div>
        `
    }

    // Previous/next peer-object arrows (the Redwood "next/previous object" header element).
    // Navigates like a breadcrumb link; a missing route disables that side.
    /**
     * The record-presence chip (`@App(presence)`) of a page's MAIN header — never a listing's
     * (mateu-table-crud draws its own header) nor an embedded one. Its view is the class of the
     * enclosing mateu-component; a page that confirms leaving with unsaved changes edits.
     */
    private renderPresence(level: number) {
        if (level !== 0 || !presenceEnabled()) return nothing
        const root = this.getRootNode() as ShadowRoot
        if ((root?.host as HTMLElement | undefined)?.localName === 'mateu-table-crud') return nothing
        let node: Node | null = this
        while (node && (node as Element).localName !== 'mateu-component') {
            node = node.parentNode instanceof ShadowRoot ? node.parentNode.host : node.parentNode
        }
        const component = (node as unknown as { component?: { serverSideType?: string, confirmOnNavigationIfDirty?: boolean } } | null)?.component
        return html`<mateu-presence-chip .view="${component?.serverSideType ?? ''}"
            ?edits="${!!component?.confirmOnNavigationIfDirty}"></mateu-presence-chip>`
    }

    renderPeerNav = (declared: NonNullable<Form['peerNav']>) => {
        // a route may be a template (a YAML page's `nextRoute: customers/${state.nextId}`): resolved
        // here, so a design-system hook gets the routes it navigates to
        const peerNav = {
            ...declared,
            prevRoute: declared.prevRoute ? this.peerRoute(declared.prevRoute) : declared.prevRoute,
            nextRoute: declared.nextRoute ? this.peerRoute(declared.nextRoute) : declared.nextRoute,
        }
        const custom = componentRenderer.get()?.renderPeerNav?.(peerNav, (route) => this.goToPeer(route))
        if (custom) return custom
        return html`
            <div style="display: flex; gap: var(--lumo-space-xs, .25rem); align-items: center;" class="peer-nav">
                <button class="mtb tertiary peer-nav-prev"
                        title="${peerNav.prevLabel ?? chromeText('previous')}"
                        aria-label="${peerNav.prevLabel ?? chromeText('previous')}"
                        ?disabled="${!peerNav.prevRoute}"
                        @click="${() => { if (peerNav.prevRoute) this.goToPeer(peerNav.prevRoute) }}">‹</button>
                <button class="mtb tertiary peer-nav-next"
                        title="${peerNav.nextLabel ?? chromeText('next')}"
                        aria-label="${peerNav.nextLabel ?? chromeText('next')}"
                        ?disabled="${!peerNav.nextRoute}"
                        @click="${() => { if (peerNav.nextRoute) this.goToPeer(peerNav.nextRoute) }}">›</button>
            </div>
        `
    }

    /** A peer route may be a template (a YAML page's `peerNav: {nextRoute: customers/${state.nextId}}`). */
    private peerRoute = (route: string): string => route.startsWith(SIDEWAYS) ? route : interpolate(route, this.state, this.data) ?? route

    // The record/context switcher (the Redwood selectObject/selectContext header element): beside
    // the title, so the user jumps between records without leaving the page. A design-system
    // renderer may draw its own through the renderRecordSwitcher hook.
    renderSwitcher = (switcher: NonNullable<Form['switcher']>) => {
        const custom = componentRenderer.get()?.renderRecordSwitcher?.(switcher)
        if (custom) return custom
        // the switcher's value may be a template (a YAML page's `value: ${state.id}`)
        const resolved = typeof switcher.value === 'string' && switcher.value.includes('${')
            ? { ...switcher, value: interpolate(switcher.value, this.state, this.data) }
            : switcher
        return html`<mateu-record-switcher .switcher=${resolved} .state=${this.state} .data=${this.data}></mateu-record-switcher>`
    }

    /**
     * The trail above the title: the page's own (`@Breadcrumbs` / `BreadcrumbsSupplier`) when it
     * declares one, else the automatic one (breadcrumbTrail) — only on a top-level page, and not when
     * the page or the shell says `@NoBreadcrumbs`.
     */
    private crumbsOf(metadata: Form, level: number): Crumb[] {
        // inside an EMBEDDED micro frontend (MicroFrontend.chrome) there is no trail: the automatic
        // one would trace the HOST's menu and address, and a declared one the remote's own routes,
        // which this page cannot navigate to
        // (any island: one with the default chrome too — it drew the host's trail inside the box)
        // (a list embedded in a record: the record's header already draws the trail)
        if (embeddingChromeOf(this) || isInsideMicroFrontend(this) || isInsideEmbeddedIsland(this)) return []
        if (metadata?.breadcrumbs && metadata.breadcrumbs.length > 0) {
            return metadata.breadcrumbs.map(b => ({ text: interpolate(b.text, this.state, this.data), route: b.link || undefined }))
        }
        if (level > 0 || !metadata || metadata.noBreadcrumbs) return []
        // the title as the heading shows it (`\${` resolved, expressions evaluated), so the trail
        // and the h2 never disagree on one string
        const page = () => ({ title: interpolate(metadata.title, this.state, this.data), pageType: metadata.pageType })
        // the levels the user navigated, as the server resolved the route (navigation in depth):
        // on any top-level page header — a YAML record page is a Form, not a Page
        const trail = trailOf(this.data)
        if (trail && (metadata.type === ComponentMetadataType.Page || metadata.type === ComponentMetadataType.Form
            || metadata.type === ComponentMetadataType.Crud)) {
            return shellRouteTrail(trail, pathOfPage(metadata), page())
        }
        if (metadata.type !== ComponentMetadataType.Page) return []
        return shellTrail(pathOfPage(metadata), page())
    }

    /**
     * The level switcher after a record crumb of the server's trail (navigation in depth §7): only
     * where levelSwitcher.switchableLevels says, and only when it has something to offer (the
     * element draws nothing otherwise).
     */
    private renderLevelSwitcher(crumb: Crumb) {
        if (crumb.level === undefined) return nothing
        const trail = trailOf(this.data)
        if (!trail || !switchableLevels(trail).includes(crumb.level)) return nothing
        return html`<mateu-level-switcher .trail="${trail}" .level="${crumb.level}" .label="${crumb.text}"
            .navigate="${(route: string) => this.goToCrumb(route)}"></mateu-level-switcher>`
    }

    /** Inside the app for a path (the menu's own navigation), a full load for anything else. */
    private goToCrumb(route: string): boolean {
        if (/^[a-z][a-z0-9+.-]*:/i.test(route)) {
            // an absolute URL (any scheme): followed only when it is http(s) — never javascript:
            safeNavigate(route)
            return true
        }
        if (!dirtyGuard.confirmLeave(() => this.goToCrumb(route))) return false
        // like a menu click: the shell reloads the content for that route
        if (navigateLikeMenu(route)) return true
        navigateToRoute(this, route)
        return true
    }

    private goToPeer(route: string) {
        const sideways = this.automaticPeers
        if (sideways && route.startsWith(SIDEWAYS)) {
            const step = route === SIDEWAYS + 'prev' ? sideways.prev : sideways.next
            const go = (to: string): boolean => {
                if (!dirtyGuard.confirmLeave(() => go(to))) return false
                if (!navigateLikeMenu(to)) navigateToRoute(this, to)
                return true
            }
            if (step) void followSideways(currentRoute(this), sideways, step, go)
            return
        }
        if (peerRouteLeavesApp(route)) safeNavigate(route)
        else this.goToCrumb(route)
    }

    /** The automatic previous / next drawn now (sidewaysNavigation), if any. */
    private automaticPeers: AutomaticPeers | undefined = undefined

    /**
     * The automatic previous / next of a record page that declares none: the record's siblings in
     * the collection it was opened from (navigation in depth §6). Only a top-level page that is not a
     * listing's own header, and nothing for a cold deep link. Its "routes" are tokens goToPeer follows.
     */
    private automaticPeerNav(metadata: Form): NonNullable<Form['peerNav']> | undefined {
        this.automaticPeers = undefined
        if ((metadata.level ?? 0) > 0 || metadata.noHeader) return undefined
        if (embeddingChromeOf(this) || isInsideMicroFrontend(this) || isInsideEmbeddedIsland(this) || isInsideSplitList(this)) return undefined
        const root = this.getRootNode() as ShadowRoot
        if ((root?.host as HTMLElement | undefined)?.localName === 'mateu-table-crud') return undefined
        const peers = automaticPeersOf(currentRoute(this))
        if (!peers) return undefined
        this.automaticPeers = peers
        const labelOf = (step: SidewaysStep | null, fallback: 'previous' | 'next') =>
            step && 'route' in step && step.label ? `${chromeText(fallback)}: ${step.label}` : undefined
        return {
            prevRoute: peers.prev ? SIDEWAYS + 'prev' : undefined,
            nextRoute: peers.next ? SIDEWAYS + 'next' : undefined,
            prevLabel: labelOf(peers.prev, 'previous'),
            nextLabel: labelOf(peers.next, 'next'),
        } as NonNullable<Form['peerNav']>
    }

    /**
     * The page title. A DATA title (a record's own toString — `titleIsText` on the wire) is text:
     * whoever names a record must not plant markup (a tracking image, a phishing link) in the header
     * of everyone who opens it. A declared title (`@Title`, a TitleSupplier) may carry markup.
     */
    renderTitle(metadata: Form | undefined) {
        if (metadata?.titleIsText) return literalText(metadata.title) ?? ''
        return safeHtml(possiblyHtml(metadata?.title, this.state ?? {}, this.data ?? {}))
    }

    render(): TemplateResult {
        const ownChrome = ownEmbeddedChromeOf(this)
        // an embedded micro frontend's page with chrome NONE draws no header at all
        if (ownChrome === 'NONE' && ((this.metadata as Form | undefined)?.level ?? 0) === 0) {
            this.toggleAttribute('data-empty', true)
            return html``
        }
        const metadata = ownChrome === 'COMPACT'
            ? compactHeader(this.metadata as Form | undefined)
            : this.metadata as Form | undefined
        if (!metadata) return html``
        const declaredPeerNav = metadata.peerNav && (metadata.peerNav.prevRoute || metadata.peerNav.nextRoute)
            ? metadata.peerNav : undefined
        // no declared peer navigation: the automatic one, for a record reached from a collection
        const peerNav = declaredPeerNav ?? this.automaticPeerNav(metadata)

        const sections = (metadata.toolbar ?? []).filter((b: Button) => isSectionButton(b.actionId))
        const toolbar: Button[] = (metadata.toolbar ?? []).filter((b: Button) => !isSectionButton(b.actionId))
        // Back reads as a chevron before the title — but only where there IS a title to put it
        // before. A header rendering no title (noHeader) keeps it as an ordinary button, because a
        // lone glyph floating in a toolbar names nothing.
        const backAsChevron = !metadata.noHeader
        const navButtons = toolbar.filter((b: Button) =>
            isNavButton(b.actionId) && !(backAsChevron && isBackButton(b.actionId)))
        const backButtons = backAsChevron
            ? toolbar.filter((b: Button) => isBackButton(b.actionId))
            : []
        const actionButtons = toolbar.filter((b: Button) => !isNavButton(b.actionId))
        const divider = navButtons.length > 0 && actionButtons.length > 0
            ? html`<span class="toolbar-divider"></span>`
            : nothing
        // Redwood header text elements. `titlePlaceholder` is a PLACEHOLDER, not a default: it only
        // stands in while there is no title, and never overrides one.
        const overline = (metadata as any).overline as string | undefined
        const titlePlaceholder = metadata.title
            ? undefined
            : ((metadata as any).titlePlaceholder as string | undefined)
        const hasMainHeader = metadata.avatar || metadata.title || metadata.subtitle
            || overline || titlePlaceholder
            || (metadata.kpis?.length > 0) || (metadata.header?.length > 0) || toolbar.length > 0
            || !!peerNav || !!metadata.switcher
        const level = metadata.level ?? 0
        // The `data-nested` attribute drives the :host([data-nested]) CSS rule that drops the
        // top padding so an embedded (level>0) header sits flush with its host card.
        if (level > 0) this.setAttribute('data-nested', '')
        else this.removeAttribute('data-nested')

        const crumbs = this.crumbsOf(metadata as Form, level)
        // Nothing to draw (a listing page whose title lives in the listing itself): say so, so the
        // page drops the gap it keeps between a header and its body — an empty header plus that
        // gap left ~40px of nothing above a listing's own title.
        this.toggleAttribute('data-empty', crumbs.length === 0 && !metadata.noHeader && !hasMainHeader && sections.length === 0)
        return html`
            ${crumbs.length > 0 ? html`
                <nav class="breadcrumbs-bar" aria-label="${chromeText('breadcrumb')}">
                    ${crumbs.map((crumb, index: number) => html`
                        ${index > 0 ? html`<span class="breadcrumb-sep" aria-hidden="true">›</span>` : nothing}
                        ${crumb.route
                            ? html`<button class="breadcrumb-link" @click="${() => this.goToCrumb(crumb.route!)}">${crumb.text}</button>`
                            : html`<span class="${index === crumbs.length - 1 ? 'breadcrumb-current' : 'breadcrumb-group'}"
                                        aria-current="${index === crumbs.length - 1 ? 'page' : nothing}">${crumb.text}</span>`}
                        ${this.renderLevelSwitcher(crumb)}
                    `)}
                </nav>
            ` : nothing}
            ${metadata.noHeader ? html`
                <div style="display: flex; gap: var(--lumo-space-m, 1rem); align-items: center;" class="no-header-row">
                    ${metadata?.header?.map((component: Component) => renderComponent(this, component, this.baseUrl, this.state ?? {}, this.data ?? {}, this.appState, this.appData))}
                    ${peerNav ? this.renderPeerNav(peerNav) : nothing}
                    ${navButtons.map(b => this.renderBtn(b))}
                    ${divider}
                    ${this.renderActions(actionButtons)}
                </div>
            ` : hasMainHeader ? html`
                <div style="display: flex; gap: var(--lumo-space-m, 1rem); width: 100%; align-items: center; flex-wrap: wrap;" class="form-header">
                    ${backButtons.map(this.renderBackChevron)}
                    ${metadata.avatar ? renderComponent(this, metadata.avatar, this.baseUrl, this.state ?? {}, this.data ?? {}, this.appState, this.appData) : nothing}
                    <div class="header-title-block" style="flex: 1; min-width: min(22rem, 100%); overflow: ${metadata.switcher ? 'visible' : 'hidden'};">
                        ${overline ? html`<div class="page-overline">${safeHtml(possiblyHtml(overline, this.state ?? {}, this.data ?? {}))}</div>` : nothing}
                        ${(metadata?.title || titlePlaceholder) && level == 0?html`
                            <div style="display: flex; align-items: center; gap: var(--lumo-space-s, .5rem); min-width: 0;">
                                <h2 style="margin: 0; margin-block-end: 0px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${metadata?.title
                                    ? this.renderTitle(metadata)
                                    : html`<span class="page-title-placeholder">${safeHtml(possiblyHtml(titlePlaceholder!, this.state ?? {}, this.data ?? {}))}</span>`}</h2>
                                ${(metadata as any).kpisBelow && metadata.badges?.length
                                    ? metadata.badges.map((b) => renderBadgeMetadata(b, this.state ?? {}, this.data ?? {}, { pill: true }))
                                    : nothing}
                                ${metadata.switcher ? this.renderSwitcher(metadata.switcher) : nothing}
                            </div>`:nothing}
                        ${metadata.switcher && !((metadata?.title || titlePlaceholder) && level == 0)
                            ? this.renderSwitcher(metadata.switcher) : nothing}
                        ${metadata?.title && level == 1?html`<h3 style="margin: 0; margin-block-end: 0px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%;">${this.renderTitle(metadata)}</h3>`:nothing}
                        ${metadata?.title && level == 2?html`<h4 style="margin: 0; margin-block-end: 0px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%;">${this.renderTitle(metadata)}</h4>`:nothing}
                        ${metadata?.title && level == 3?html`<h5 style="margin: 0; margin-block-end: 0px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%;">${this.renderTitle(metadata)}</h5>`:nothing}
                        ${metadata?.title && level > 3?html`<h6 style="margin: 0; margin-block-end: 0px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; width: 100%;">${this.renderTitle(metadata)}</h6>`:nothing}

                        ${metadata?.subtitle ? html`<span class="page-subtitle" style="display: inline-block; margin-block-end: 0.83em;">${safeHtml(possiblyHtml(metadata?.subtitle, this.state ?? {}, this.data ?? {}))}</span>` : nothing}
                        ${metadata?.timestamp ? html`<span class="page-timestamp" style="display: block; color: var(--lumo-secondary-text-color, #6b7280); font-size: var(--lumo-font-size-s, .875rem);">${this.factText(metadata.timestamp)}</span>` : nothing}
                        ${this.renderPresence(level)}
                    </div>
                    <div class="header-side">
                        ${!(metadata as any).kpisBelow ? metadata?.kpis?.map((kpi) => html`
                            <div class="header-fact">
                                <span class="header-fact-label">${this.evalLabel(kpi.title)}</span>
                                ${kpi.actionId ? html`
                                    <span class="fact-value-row">
                                        <span class="header-fact-value" data-tone="${headerToneOf(kpi.tone) ?? nothing}">${this.kpiText(kpi)}</span>
                                        ${renderFactAction({ ...kpi, label: kpi.title })}
                                    </span>
                                ` : html`<span class="header-fact-value" data-tone="${headerToneOf(kpi.tone) ?? nothing}">${this.kpiText(kpi)}</span>`}
                            </div>
                        `) : nothing}
                        ${metadata?.header?.map((component: Component) => renderComponent(this, component, this.baseUrl, this.state ?? {}, this.data ?? {}, this.appState, this.appData))}
                        ${peerNav ? this.renderPeerNav(peerNav) : nothing}
                        ${navButtons.map(b => this.renderBtn(b))}
                        ${divider}
                        ${this.renderActions(actionButtons)}
                    </div>
                </div>
            ` : nothing}
            ${(metadata as any).kpisBelow && metadata?.kpis?.length ? html`
                <div class="kpi-row">
                    ${metadata.kpis.map((kpi) => html`
                        <div class="kpi-pair">
                            <span class="kpi-label">${this.evalLabel(kpi.title)}</span>
                            <span class="kpi-value" data-tone="${headerToneOf(kpi.tone) ?? nothing}">${this.kpiText(kpi)}</span>
                            ${renderFactAction({ ...kpi, label: kpi.title })}
                        </div>
                    `)}
                </div>
            ` : nothing}
            ${metadata.badges && metadata.badges.length > 0 && !(metadata as any).kpisBelow ? html`
                <div class="header-badges" style="display: flex; flex-wrap: wrap; gap: var(--lumo-space-s, .5rem); padding-bottom: var(--lumo-space-s, .5rem);">
                    ${metadata.badges.map((b) => renderBadgeMetadata(b, this.state ?? {}, this.data ?? {}, { pill: true }))}
                </div>
            ` : nothing}
            ${sections.length > 0 ? this.renderSections(sections, this.evalLabel(metadata.title ?? '')) : nothing}
        `
    }

    /** The page's parts as tabs (isSectionButton): choosing one runs its action. */
    private renderSections(sections: Button[], ariaLabel: string) {
        const labels = sections.map(b => this.evalLabel(b.label))
        const selected = sections.findIndex(b => b.buttonStyle === 'primary')
        const select = (index: number, event: Event) => {
            if (index !== selected) this.pressBtn(sections[index], this.actionScope(), event)
        }
        const custom = componentRenderer.get()?.renderSectionTabs?.(labels, selected, select, ariaLabel)
        return html`<div class="section-tabs">${custom ?? html`
            <nav class="section-tabs-row" aria-label="${ariaLabel}">
                ${labels.map((label, i) => html`<button class="section-tab" aria-current="${i === selected ? 'true' : nothing}"
                    @click="${(e: Event) => select(i, e)}">${label}</button>`)}
            </nav>`}</div>`
    }

    static styles = [factActionStyles, css`
        :host {
            display: block;
            width: 100%;
            padding-top: var(--lumo-space-m);
        }

        /* When rendered nested (e.g. inside an @Inline embedded mediator, level>0) the host
           section/card already provides top spacing, so suppress this header's own padding-top. */
        :host([data-nested]) {
            padding-top: 0;
        }

        /* nothing to show: in a drawer or a dialog (overlayContent.ts) it takes no room either */
        :host([data-empty]) {
            padding-top: var(--mateu-empty-header-space, var(--lumo-space-m));
        }

        /* a page's title has one size, on a listing (mateu-table-crud) and on a form */
        .header-title-block h2 {
            font-size: var(--mateu-page-title-size, var(--lumo-font-size-xl, 1.375rem));
            font-weight: 600;
        }

        /* The way back: a chevron sitting before the title, at its optical size rather than a
           button's. Quiet until pointed at, like the affordance it imitates — a detail view's back
           arrow is furniture, not an action competing with Save. */
        .back-chevron {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex: 0 0 auto;
            width: 2rem;
            height: 2rem;
            padding: 0;
            margin-inline-start: -0.35rem;
            border: none;
            border-radius: 50%;
            background: transparent;
            color: var(--lumo-secondary-text-color, #5a6270);
            cursor: pointer;
        }
        .back-chevron svg { width: 1.25rem; height: 1.25rem; }
        .back-chevron:hover { background: var(--lumo-contrast-5pct, rgba(0,0,0,.05)); color: inherit; }
        .back-chevron:focus-visible { outline: 2px solid var(--lumo-primary-color, #2563eb); outline-offset: 2px; }

        /* Redwood overline: the small line above the title — a category or parent context.
           Quieter and smaller than the title, with the same ellipsis discipline. */
        .page-overline {
            color: var(--lumo-secondary-text-color, #6b7280);
            font-size: var(--lumo-font-size-s, .875rem);
            line-height: 1.2;
            margin-block-end: .15rem;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        /* Redwood pageTitlePlaceholder: stands in for a title that does not exist yet (create
           mode). Rendered inside the title heading so it keeps its size, but muted so it never
           reads as a real title. */
        .page-title-placeholder {
            color: var(--lumo-secondary-text-color, #5f6b7a);
            font-weight: inherit;
        }

        .breadcrumbs-bar {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: var(--lumo-space-xs, .25rem) var(--lumo-space-s, .5rem);
            width: 100%;
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #6b7280);
            padding-bottom: var(--lumo-space-xs, .25rem);
        }
        .breadcrumb-sep { color: var(--lumo-tertiary-text-color, #9ca3af); }
        .breadcrumb-current { color: var(--lumo-body-text-color, inherit); }

        .breadcrumb-link {
            border: none;
            background: transparent;
            cursor: pointer;
            font: inherit;
            color: var(--lumo-primary-text-color, #1676f3);
            padding: 0;
        }

        /* Facts row UNDER the title (hoisted EntityHeader anatomy): label+value pairs,
           label in small caps secondary, value emphasized — mirrors the VB/Redwood header. */
        /* @KPI in the header: the EntityHeader fact look (small-caps muted label over a bold
           value), like the front office stay's TOTAL RESERVA / AGENCIA */
        .header-fact {
            display: flex; flex-direction: column; gap: .1rem; min-width: 0;
            padding-inline-end: var(--lumo-space-s, .5rem);
        }
        .header-fact-label {
            font-size: var(--lumo-font-size-xxs, .7rem); font-weight: 600; letter-spacing: .05em;
            text-transform: uppercase; color: var(--lumo-secondary-text-color, #5f6b7a);
            white-space: nowrap;
        }
        .header-fact-value {
            font-size: var(--lumo-font-size-m, 1rem); font-weight: 600;
            color: var(--lumo-body-text-color, #222);
            white-space: nowrap; line-height: normal;
        }
        .kpi-row {
            display: flex;
            flex-wrap: wrap;
            gap: var(--lumo-space-s, .5rem) 2.5rem;
            align-items: baseline;
            padding: var(--lumo-space-xs, .25rem) 0 var(--lumo-space-s, .5rem);
        }
        .kpi-pair {
            display: flex;
            gap: var(--lumo-space-s, .5rem);
            align-items: baseline;
        }
        /* a hoisted fact's action button: centred on the pair's line, close to its value */
        .kpi-pair .fact-action {
            align-self: center;
            margin-inline-start: calc(-1 * var(--lumo-space-xs, .25rem));
        }
        .kpi-label {
            font-size: var(--lumo-font-size-xs, .8125rem);
            letter-spacing: .03em;
            text-transform: uppercase;
            color: var(--lumo-secondary-text-color, #6b7280);
        }
        .kpi-value {
            font-weight: 600;
        }
        /* a key figure's tone (ToneSupplier) */
        [data-tone='info'] { color: var(--lumo-primary-text-color, #1a5fb4); }
        [data-tone='success'] { color: var(--lumo-success-text-color, #1d7a3e); }
        [data-tone='warning'] { color: var(--lumo-warning-text-color, #8a5300); }
        [data-tone='danger'] { color: var(--lumo-error-text-color, #b3261e); }

        /* Key figures, header widgets and actions, beside the title. Never wider than the header: on a
           phone they wrap under each other instead of running off the right edge. */
        .header-side {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: var(--lumo-space-s, .5rem) var(--lumo-space-m, 1rem);
            min-width: 0;
            max-width: 100%;
        }

        @media (max-width: 600px) {
            .header-badges { padding-top: var(--lumo-space-s, .5rem); }
        }

        /* Pinned (mateu-page): one line with what the user keeps needing — whose record this is, its
           key figures, its actions. */
        :host([compact]) {
            display: flex;
            align-items: center;
            gap: var(--lumo-space-m, 1rem);
            box-sizing: border-box;
            height: var(--mateu-compact-header-h, 3rem);
            padding-top: 0;
            overflow: hidden;
        }
        :host([compact]) .breadcrumbs-bar,
        :host([compact]) .header-badges,
        :host([compact]) .page-overline,
        :host([compact]) .page-subtitle,
        :host([compact]) .page-timestamp,
        :host([compact]) mateu-presence-chip { display: none !important; }
        :host([compact]) .form-header { flex-wrap: nowrap !important; min-width: 0; flex: 1; }
        :host([compact]) .form-header h2 { font-size: var(--lumo-font-size-l, 1.125rem); line-height: 1.3; }
        :host([compact]) .form-header > .header-title-block { min-width: 8rem !important; }
        :host([compact]) .header-side { flex-wrap: nowrap; flex: 0 0 auto; }
        :host([compact]) .kpi-row { flex-wrap: nowrap; padding: 0; gap: var(--lumo-space-m, 1rem); }
        :host([compact]) .header-fact { flex-direction: row; align-items: baseline; gap: .35rem; }

        /* The action cluster stays on one line and moves/wraps as a unit; updated() measures it
           against the header row to decide how many trailing secondaries overflow into the menu. */
        .actions-cluster {
            display: inline-flex;
            align-items: center;
            flex-wrap: nowrap;
            gap: var(--lumo-space-xs, .25rem);
        }

        .toolbar-divider {
            display: inline-block;
            width: 1px;
            height: 1.5rem;
            background-color: var(--lumo-contrast-20pct);
            align-self: center;
            margin: 0 4px;
        }

        .section-tabs { width: 100%; min-width: 0; margin-block: var(--lumo-space-xs, .25rem) var(--lumo-space-m, 1rem); }
        .section-tabs-row { display: flex; overflow-x: auto; border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); }
        .section-tab {
            font: inherit; font-weight: 500; white-space: nowrap; cursor: pointer;
            padding: .5rem .75rem; border: none; border-bottom: 2px solid transparent;
            background: none; color: var(--lumo-secondary-text-color, #5a6270);
        }
        .section-tab[aria-current] { color: var(--lumo-primary-text-color, #1676f3); border-bottom-color: currentColor; }

        /* DS-neutral toolbar button (the Vaadin adapter overrides via renderToolbarButton) */
        .mtb {
            font: inherit; font-weight: 500;
            padding: .4rem .9rem; border-radius: var(--lumo-border-radius-m, 6px);
            border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.25));
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            cursor: pointer;
        }
        .mtb:hover:not(:disabled) { background: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        .mtb:disabled { opacity: .5; cursor: default; }
        .mtb.primary { background: var(--lumo-primary-color, #1676f3); color: var(--lumo-primary-contrast-color, #fff); border-color: transparent; }
        .mtb.tertiary { background: transparent; border-color: transparent; color: var(--lumo-primary-text-color, #1676f3); }
        .mtb.danger { color: var(--lumo-error-text-color, #c0392b); border-color: var(--lumo-error-color-50pct, rgba(192,57,43,.5)); }
        .mtb.danger.primary { background: var(--lumo-error-color, #c0392b); color: #fff; border-color: transparent; }

        ${badge}
    `, linkStyles]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-content-header': MateuContentHeader
    }
}
