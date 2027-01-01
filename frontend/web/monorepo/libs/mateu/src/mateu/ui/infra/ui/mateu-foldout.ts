import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from 'lit/decorators.js';
import FoldoutPanelInfo from "@mateu/shared/apiClients/dtos/componentmetadata/FoldoutPanelInfo";
import FoldoutNavigation from "@mateu/shared/apiClients/dtos/componentmetadata/FoldoutNavigation";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { onActivate } from '@infra/a11y/activate.ts'
import { foldoutOpenStates } from '@infra/ui/foldoutGeometry.ts'

/**
 * Redwood-style foldout: a fixed overview panel on the left plus lateral fold-out panels.
 * Closed panels render as a narrow vertical strip with the rotated title; clicking folds them
 * out. Open panels sit side by side and the row scrolls horizontally when it overflows.
 * Content arrives through light-DOM slots: slot="overview", slot="panel-N" and — for what a folded
 * panel's strip shows under its title — slot="summary-N".
 */
@customElement('mateu-foldout')
export class MateuFoldout extends LitElement {

    @property({ type: Array })
    panels: FoldoutPanelInfo[] = []

    @property({ type: String })
    headerTitle = ''

    @property({ type: Array })
    badges: string[] = []

    // "vertical" (overview pinned on the left) | "horizontal" (overview across the top)
    @property({ type: String, reflect: true })
    orientation = 'vertical'

    @property({ attribute: false })
    navigation: FoldoutNavigation | null = null

    // actionId dispatched by the overview's Edit affordance ('' = no Edit button)
    @property({ type: String })
    overviewEditActionId = ''

    @state()
    private openPanels: Set<number> = new Set()

    // Panel extended view (RDS): when set, the layout is replaced by this panel's detail content.
    @state()
    private expandedPanel: number | null = null

    private navAction(actionId?: string) {
        if (!actionId) {
            return
        }
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId, parameters: {} },
            bubbles: true,
            composed: true
        }))
    }

    // Keep the extended view in sync with the URL: back/forward clears (or restores) it in place,
    // independently of whether the router re-renders this component on popstate.
    private _onPopState = () => {
        const hash = decodeURIComponent((location.hash || '').replace(/^#/, ''))
        if (hash.startsWith('expand=')) {
            const anchor = hash.slice('expand='.length)
            const i = this.panels.findIndex((p, idx) => this.panelAnchor(p, idx) === anchor)
            this.expandedPanel = i >= 0 ? i : null
        } else {
            this.expandedPanel = null
        }
    }

    // Panels the user opened/folded by hand: they win over the auto rule until the page changes.
    private toggled = new Set<number>()
    private resizeObserver?: ResizeObserver

    // autoOpen panels (no `open:` authored) open while they fit the row (foldoutOpenStates); the
    // rest follow `open`. Re-run on resize; a hand-toggled panel keeps the user's choice.
    private applyAutoOpen() {
        if (!this.panels.some(p => p.autoOpen === true)) return
        const remPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        const states = foldoutOpenStates(
            this.panels.map(p => ({ open: p.open === true, autoOpen: p.autoOpen, width: p.width })),
            this.clientWidth || null,
            { overviewPx: 22 * remPx, stripPx: 3 * remPx, defaultPanelPx: 22 * remPx, remPx })
        const next = new Set([...this.openPanels].filter(i => this.toggled.has(i) || this.panels[i]?.autoOpen !== true))
        states.forEach((open, i) => { if (open && !this.toggled.has(i)) next.add(i) })
        if (next.size !== this.openPanels.size || [...next].some(i => !this.openPanels.has(i))) this.openPanels = next
    }

    connectedCallback() {
        super.connectedCallback()
        window.addEventListener('popstate', this._onPopState)
        if (typeof ResizeObserver !== 'undefined') {
            this.resizeObserver = new ResizeObserver(() => this.applyAutoOpen())
            this.resizeObserver.observe(this)
        }
    }

    disconnectedCallback() {
        window.removeEventListener('popstate', this._onPopState)
        this.resizeObserver?.disconnect()
        this.resizeObserver = undefined
        super.disconnectedCallback()
    }

    private initialized = false

    protected willUpdate() {
        if (!this.initialized && this.panels.length) {
            this.openPanels = new Set(this.panels.map((p, i) => p.open ? i : -1).filter(i => i >= 0))
            this.toggled = new Set()
            this.applyAutoOpen()
            const hash = decodeURIComponent((location.hash || '').replace(/^#/, ''))
            if (hash.startsWith('expand=')) {
                // Deep-linked extended view: restore the expanded panel on load.
                const anchor = hash.slice('expand='.length)
                const i = this.panels.findIndex((p, idx) => this.panelAnchor(p, idx) === anchor)
                if (i >= 0) this.expandedPanel = i
            } else if (hash) {
                // Bookmarking: if the URL carries a panel anchor, open that panel on load.
                const i = this.panels.findIndex((p, idx) => this.panelAnchor(p, idx) === hash)
                if (i >= 0) this.openPanels.add(i)
            }
            this.initialized = true
        }
    }

    protected firstUpdated() {
        // Scroll the bookmarked panel into view once its DOM exists.
        const hash = decodeURIComponent((location.hash || '').replace(/^#/, ''))
        if (!hash) return
        const el = this.renderRoot.querySelector(`[data-anchor="${CSS.escape(hash)}"]`)
        if (el) el.scrollIntoView({ block: 'nearest' })
    }

    // A stable, URL-safe anchor for a panel (its title slug, falling back to the index).
    private panelAnchor(panel: FoldoutPanelInfo, index: number): string {
        const slug = (panel.title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
        return slug || `panel-${index}`
    }

    // Bookmarking (RDS Foldout behavior): record the focused panel's anchor in the URL WITHOUT
    // pushing to browser history (replaceState), so back/forward is unaffected.
    private bookmarkPanel(index: number) {
        const anchor = this.panelAnchor(this.panels[index], index)
        try {
            history.replaceState(history.state, '', '#' + anchor)
        } catch {
            /* SecurityError in sandboxed frames — bookmarking is best-effort */
        }
    }

    private clearBookmark(index: number) {
        const anchor = this.panelAnchor(this.panels[index], index)
        if (decodeURIComponent((location.hash || '').replace(/^#/, '')) !== anchor) return
        try {
            history.replaceState(history.state, '', location.pathname + location.search)
        } catch { /* best-effort */ }
    }

    // Panel extended view (RDS): expanding a panel replaces the layout with its detail content and
    // pushes a history entry, so the browser back button (and the in-view Back control) returns to
    // the default view. mateu-ui reloads the route on popstate, so back naturally restores default.
    private expandPanel(index: number, e?: Event) {
        e?.stopPropagation()
        this.expandedPanel = index
        const anchor = this.panelAnchor(this.panels[index], index)
        try {
            history.pushState(history.state, '', '#expand=' + anchor)
        } catch { /* best-effort */ }
    }

    private collapsePanel() {
        // Pop the pushed entry; the router's popstate handler reloads the route → default view.
        try {
            history.back()
        } catch {
            this.expandedPanel = null
        }
    }

    /** A rejected save reveals the folded panel holding its first invalid field (revealInvalid.ts). */
    mateuReveal(child: Element) {
        const match = /^panel-(\d+)$/.exec(child.getAttribute('slot') ?? '')
        if (!match) return
        const index = Number(match[1])
        if (!this.openPanels.has(index)) this.toggle(index)
    }

    private toggle(index: number) {
        this.toggled.add(index)
        const next = new Set(this.openPanels)
        if (next.has(index)) {
            next.delete(index)
            this.clearBookmark(index)
        } else {
            next.add(index)
            this.bookmarkPanel(index)
        }
        this.openPanels = next
    }

    static styles = css`
        :host {
            display: flex;
            flex-direction: column;
            width: 100%;
            box-sizing: border-box;
            min-height: var(--mateu-foldout-min-height, 24rem);
            height: var(--mateu-foldout-height, auto);
            margin: var(--mateu-foldout-outer-margin, 0);
        }
        /* Navigation Header (RDS Foldout anatomy): a top bar to move to the previous/next object of
           the same type or go to the parent. Rendered only when navigation is provided. */
        .nav-header {
            display: flex;
            align-items: center;
            gap: .75rem;
            padding: var(--mateu-foldout-nav-padding, var(--mateu-foldout-header-padding, var(--mateu-foldout-panel-padding, var(--lumo-space-m, 1rem))));
            padding-top: var(--mateu-foldout-nav-pad-y, .5rem);
            padding-bottom: var(--mateu-foldout-nav-pad-y, .5rem);
            border-bottom: var(--mateu-foldout-nav-border, 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)));
        }
        .nav-header .nav-parent {
            display: inline-flex;
            align-items: center;
            gap: .35rem;
            border: none;
            background: none;
            cursor: pointer;
            padding: .25rem .35rem;
            border-radius: var(--lumo-border-radius-m, 6px);
            color: var(--mateu-foldout-nav-parent-color, var(--lumo-primary-text-color, #1976d2));
            font: inherit;
            font-weight: 600;
        }
        .nav-header .nav-parent:hover {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.04));
        }
        .nav-header .nav-title {
            font-weight: 600;
            color: var(--mateu-foldout-nav-title-color, var(--lumo-body-text-color, inherit));
        }
        .nav-header .nav-spacer {
            flex: 1;
        }
        .nav-header .nav-move {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 2rem;
            height: 2rem;
            border: var(--mateu-foldout-nav-move-border, 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.16)));
            background: var(--lumo-base-color, #fff);
            border-radius: var(--lumo-border-radius-m, 6px);
            cursor: pointer;
            color: var(--lumo-body-text-color, inherit);
            font-size: 1rem;
            line-height: 1;
        }
        .nav-header .nav-move:hover {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.04));
        }
        /* Optional header band above the columns (RDS "overview title" + Label/Value chips +
           full-width accent bar). Rendered only when headerTitle is set. */
        .header-band {
            display: flex;
            flex-direction: column;
        }
        .header-content {
            padding: var(--mateu-foldout-header-padding, var(--mateu-foldout-panel-padding, var(--lumo-space-m, 1rem)));
            padding-bottom: var(--mateu-foldout-header-content-gap, .75rem);
            display: flex;
            flex-direction: column;
            gap: .5rem;
        }
        .header-title {
            margin: 0;
            font-size: var(--mateu-foldout-header-title-size, var(--lumo-font-size-xxl, 1.5rem));
            font-weight: var(--mateu-foldout-header-title-weight, 700);
            color: var(--mateu-foldout-header-title-color, var(--lumo-header-text-color, inherit));
        }
        .header-badges {
            display: flex;
            flex-wrap: wrap;
            gap: .5rem;
        }
        .header-badge {
            border: 1px solid var(--mateu-foldout-badge-border, var(--lumo-contrast-30pct, rgba(0,0,0,.2)));
            border-radius: var(--mateu-foldout-badge-radius, 999px);
            padding: var(--mateu-foldout-badge-padding, .1rem .625rem);
            font-size: var(--mateu-foldout-badge-size, var(--lumo-font-size-s, .8rem));
            color: var(--mateu-foldout-badge-color, var(--lumo-secondary-text-color, inherit));
            white-space: nowrap;
        }
        .header-accent {
            height: var(--mateu-foldout-header-accent-height, 4px);
            background: var(--mateu-foldout-header-accent-bg, var(--mateu-foldout-title-accent-color, transparent));
        }
        /* Row holding the overview + fold-out panels; fills the remaining height below the header. */
        .columns {
            display: flex;
            flex: 1;
            min-height: 0;
            gap: var(--mateu-foldout-gap, var(--lumo-space-m, 1rem));
            align-items: stretch;
        }
        /* Horizontal configuration (RDS Foldout spec): the overview spans the top full-width and the
           panels lay out in a row below it, instead of the overview being pinned on the left. */
        :host([orientation="horizontal"]) .columns {
            flex-direction: column;
        }
        :host([orientation="horizontal"]) .overview {
            flex: 0 0 auto;
            width: 100%;
            overflow: visible;
        }
        /* The visual treatment is tokenised: the fallbacks reproduce the original bordered-card
           look (Vaadin), while a design system can switch to the RDS "Foldout" anatomy — frameless
           columns split by vertical dividers, a gold accent under each panel title — by setting the
           --mateu-foldout-* custom properties. */
        .overview {
            position: relative;
            flex: 0 0 var(--mateu-foldout-overview-width, 20rem);
            min-width: 0;
            background: var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff));
            border: var(--mateu-foldout-overview-border, 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)));
            border-radius: var(--mateu-foldout-panel-radius, var(--lumo-border-radius-l, 12px));
            padding: var(--mateu-foldout-overview-padding, var(--lumo-space-m, 1rem));
            box-sizing: border-box;
            overflow: auto;
        }
        /* Overview Edit affordance (RDS edit flow): dispatches overviewEditActionId, whose backend
           method opens a Dialog (vertical) or navigates to an edit page (horizontal). */
        .overview-edit {
            position: absolute;
            top: var(--mateu-foldout-overview-edit-top, .5rem);
            right: var(--mateu-foldout-overview-edit-right, .5rem);
            display: inline-flex;
            align-items: center;
            gap: .3rem;
            border: var(--mateu-foldout-overview-edit-border, 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.16)));
            background: var(--lumo-base-color, #fff);
            color: var(--mateu-foldout-nav-parent-color, var(--lumo-primary-text-color, #1976d2));
            cursor: pointer;
            font: inherit;
            font-weight: 600;
            font-size: var(--lumo-font-size-s, .875rem);
            padding: .2rem .5rem;
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        .overview-edit:hover {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.04));
        }
        .rail {
            display: flex;
            gap: var(--mateu-foldout-gap, var(--lumo-space-s, .5rem));
            flex: 1;
            min-width: 0;
            overflow-x: auto;
            align-items: stretch;
        }
        .panel {
            flex: var(--mateu-foldout-panel-flex, 1 1 22rem);
            min-width: var(--mateu-foldout-panel-min-width, 18rem);
            background: var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff));
            border: var(--mateu-foldout-panel-border, 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)));
            border-left: var(--mateu-foldout-divider, var(--mateu-foldout-panel-border, 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08))));
            border-radius: var(--mateu-foldout-panel-radius, var(--lumo-border-radius-l, 12px));
            padding: var(--mateu-foldout-panel-padding, var(--lumo-space-m, 1rem));
            box-sizing: border-box;
            display: flex;
            flex-direction: column;
            gap: .5rem;
            overflow: auto;
        }
        /* Per-section background tint (RDS gives each column its own colour). Cycles through four
           tokens; each falls back to the flat panel background so non-RDS renderers are unaffected. */
        .rail .panel:nth-of-type(4n+1) { background: var(--mateu-foldout-panel-bg-a, var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff))); }
        .rail .panel:nth-of-type(4n+2) { background: var(--mateu-foldout-panel-bg-b, var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff))); }
        .rail .panel:nth-of-type(4n+3) { background: var(--mateu-foldout-panel-bg-c, var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff))); }
        .rail .panel:nth-of-type(4n+4) { background: var(--mateu-foldout-panel-bg-d, var(--mateu-foldout-panel-bg, var(--lumo-base-color, #fff))); }
        .panel-header {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: .5rem;
        }
        .panel-header h3 {
            margin: 0;
            font-size: var(--mateu-foldout-title-size, var(--lumo-font-size-l, 1.125rem));
            font-weight: var(--mateu-foldout-title-weight, 600);
        }
        /* RDS heading accent: a short gold rule under the panel title. Hidden by default so
           non-RDS renderers keep flat titles. */
        .panel-header h3::after {
            content: "";
            display: var(--mateu-foldout-title-accent-display, none);
            width: var(--mateu-foldout-title-accent-width, 1.75rem);
            height: var(--mateu-foldout-title-accent-height, 2px);
            margin-top: var(--mateu-foldout-title-accent-gap-above, 6px);
            margin-bottom: var(--mateu-foldout-title-accent-gap-below, 0);
            background: var(--mateu-foldout-title-accent-color, transparent);
        }
        .panel-header .subtitle {
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #666);
        }
        .strip {
            flex: 0 0 2.75rem;
            border: var(--mateu-foldout-strip-border, 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)));
            border-radius: var(--mateu-foldout-panel-radius, var(--lumo-border-radius-l, 12px));
            background: var(--mateu-foldout-strip-bg, var(--lumo-contrast-5pct, rgba(0,0,0,.03)));
            cursor: pointer;
            display: flex;
            flex-direction: column;
            align-items: center;
            padding: var(--lumo-space-s, .5rem) 0;
            gap: .5rem;
        }
        .strip-summary {
            writing-mode: vertical-rl;
            font-size: var(--lumo-font-size-xs, .75rem);
            font-weight: 600;
            color: var(--lumo-body-text-color, #1f2937);
            max-height: 50%;
            overflow: hidden;
        }
        .strip-summary ::slotted(*) { margin: 0; }
        .strip:hover {
            background: var(--lumo-contrast-10pct, rgba(0,0,0,.06));
        }
        .strip span {
            writing-mode: vertical-rl;
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #666);
            white-space: nowrap;
        }
        button.fold {
            display: var(--mateu-foldout-fold-display, inline-block);
            border: none;
            background: none;
            cursor: pointer;
            color: var(--lumo-secondary-text-color, #666);
            font-size: 1rem;
            padding: 0;
            line-height: 1;
        }
        .panel-actions {
            display: inline-flex;
            align-items: center;
            gap: .5rem;
        }
        /* "Show all" affordance — hidden by default so non-RDS renderers keep flat panels; a design
           system opts in by setting --mateu-foldout-expand-display. */
        button.panel-expand {
            display: var(--mateu-foldout-expand-display, none);
            border: none;
            background: none;
            cursor: pointer;
            color: var(--lumo-secondary-text-color, #666);
            font-size: 1rem;
            padding: 0;
            line-height: 1;
        }
        /* Panel extended view: the panel's detail content shown full-bleed with a Back control. */
        .expanded-view {
            display: flex;
            flex-direction: column;
            flex: 1;
            min-height: 0;
        }
        .expanded-header {
            display: flex;
            align-items: baseline;
            gap: .75rem;
            padding: var(--mateu-foldout-header-padding, var(--mateu-foldout-panel-padding, var(--lumo-space-m, 1rem)));
            padding-bottom: var(--mateu-foldout-header-content-gap, .75rem);
            border-bottom: var(--mateu-foldout-nav-border, 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.08)));
        }
        .expanded-header .nav-parent {
            display: inline-flex;
            align-items: center;
            gap: .35rem;
            border: none;
            background: none;
            cursor: pointer;
            padding: .25rem .35rem;
            border-radius: var(--lumo-border-radius-m, 6px);
            color: var(--mateu-foldout-nav-parent-color, var(--lumo-primary-text-color, #1976d2));
            font: inherit;
            font-weight: 600;
        }
        .expanded-header .nav-parent:hover {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.04));
        }
        .expanded-header .nav-title {
            font-size: var(--mateu-foldout-title-size, var(--lumo-font-size-l, 1.125rem));
            font-weight: var(--mateu-foldout-title-weight, 600);
        }
        .expanded-header .subtitle {
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #666);
        }
        .expanded-body {
            flex: 1;
            min-height: 0;
            overflow: auto;
            padding: var(--mateu-foldout-panel-padding, var(--lumo-space-m, 1rem));
        }
    `

    render() {
        // Extended view: the layout is replaced by the expanded panel's detail content.
        if (this.expandedPanel != null && this.panels[this.expandedPanel]) {
            const p = this.panels[this.expandedPanel]
            return html`
                <div class="expanded-view" part="expanded-view">
                    <div class="expanded-header">
                        <button class="nav-parent" title="${chromeText('back')}"
                                @click="${() => this.collapsePanel()}">
                            <span>‹</span><span>${chromeText('back')}</span>
                        </button>
                        <span class="nav-title">${p.title}</span>
                        ${p.subtitle ? html`<span class="subtitle">${p.subtitle}</span>` : nothing}
                    </div>
                    <div class="expanded-body">
                        <slot name="panel-${this.expandedPanel}"></slot>
                    </div>
                </div>
            `
        }
        const nav = this.navigation
        return html`
            ${nav ? html`
                <div class="nav-header" part="nav-header">
                    ${nav.parentActionId ? html`
                        <button class="nav-parent" title="${nav.parentLabel ?? chromeText('back')}"
                                @click="${() => this.navAction(nav.parentActionId)}">
                            <span>‹</span><span>${nav.parentLabel ?? chromeText('back')}</span>
                        </button>
                    ` : nothing}
                    ${nav.title ? html`<span class="nav-title">${nav.title}</span>` : nothing}
                    <span class="nav-spacer"></span>
                    ${nav.previousActionId ? html`
                        <button class="nav-move" title="${chromeText('previous')}" aria-label="${chromeText('previous')}"
                                @click="${() => this.navAction(nav.previousActionId)}">‹</button>
                    ` : nothing}
                    ${nav.nextActionId ? html`
                        <button class="nav-move" title="${chromeText('next')}" aria-label="${chromeText('next')}"
                                @click="${() => this.navAction(nav.nextActionId)}">›</button>
                    ` : nothing}
                </div>
            ` : nothing}
            ${this.headerTitle ? html`
                <div class="header-band" part="header-band">
                    <div class="header-content">
                        <h2 class="header-title">${this.headerTitle}</h2>
                        ${this.badges.length ? html`
                            <div class="header-badges">
                                ${this.badges.map(b => html`<span class="header-badge">${b}</span>`)}
                            </div>
                        ` : ''}
                    </div>
                    <div class="header-accent" part="header-accent"></div>
                </div>
            ` : ''}
            <div class="columns" part="columns">
                <div class="overview" part="overview">
                    ${this.overviewEditActionId ? html`
                        <button class="overview-edit" title="${chromeText('edit')}"
                                @click="${() => this.navAction(this.overviewEditActionId)}">
                            <span>✎</span><span>${chromeText('edit')}</span>
                        </button>
                    ` : nothing}
                    <slot name="overview"></slot>
                </div>
                <div class="rail" part="rail">
                    ${this.panels.map((panel, index) => this.openPanels.has(index) ? html`
                        <div class="panel" part="panel" data-anchor="${this.panelAnchor(panel, index)}" data-node-id="${panel.id ?? nothing}"
                             style="${panel.width ? `flex-basis: ${panel.width}; min-width: min(${panel.width}, 100%);` : nothing}"
                             @click="${() => this.bookmarkPanel(index)}">
                            <div class="panel-header">
                                <div>
                                    <h3>${panel.title}</h3>
                                    ${panel.subtitle ? html`<div class="subtitle">${panel.subtitle}</div>` : ''}
                                </div>
                                <span class="panel-actions">
                                    <button class="panel-expand" title="${chromeText('showAll')}" aria-label="${chromeText('showAll')}"
                                            @click="${(e: Event) => this.expandPanel(index, e)}">⤢</button>
                                    <button class="fold" title="${chromeText('fold')}" aria-label="${chromeText('fold')}" @click="${(e: Event) => { e.stopPropagation(); this.toggle(index) }}">⟨</button>
                                </span>
                            </div>
                            <div style="flex: 1; min-height: 0;">
                                <slot name="panel-${index}"></slot>
                            </div>
                        </div>
                    ` : html`
                        <div class="strip" role="button" tabindex="0" aria-expanded="false" title="${panel.title}" data-node-id="${panel.id ?? nothing}"
                             data-anchor="${this.panelAnchor(panel, index)}" @click="${() => this.toggle(index)}"
                             @keydown="${onActivate(() => this.toggle(index))}">
                            <button class="fold" tabindex="-1" aria-hidden="true">⟩</button>
                            <span>${panel.title}</span>
                            <!-- the folded panel's digest (FoldoutPanel.summary, the Redwood foldout-panel
                                 summary slot): what tells the user whether it is worth opening -->
                            <div class="strip-summary"><slot name="summary-${index}"></slot></div>
                        </div>
                    `)}
                </div>
            </div>
        `
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-foldout": MateuFoldout
    }
}
