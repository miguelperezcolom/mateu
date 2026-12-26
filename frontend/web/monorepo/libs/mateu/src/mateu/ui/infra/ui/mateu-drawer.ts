import { footerButtonsOf } from '@infra/ui/mateu-footer-actions.ts'
import { OVERLAY_CONTENT_STYLE } from '@infra/ui/overlayContent.ts'
import type Component from '@mateu/shared/apiClients/dtos/Component'
import {css, html, nothing, TemplateResult} from "lit";
import {customElement, state} from 'lit/decorators.js';
import Drawer from "@mateu/shared/apiClients/dtos/componentmetadata/Drawer";
import {renderComponent} from "@infra/ui/renderers/renderComponent.ts";
import ComponentElement from "@infra/ui/ComponentElement.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent.ts";
import UIFragment from "@mateu/shared/apiClients/dtos/UIFragment";
import { interpolateNested } from "@infra/ui/interpolation.ts";
import { FocusTrap, trapFocus } from "@infra/a11y/focusTrap.ts";
import { linkStyles } from "@infra/ui/linkStyles.ts";
import { safeNavigate } from '@infra/ui/safeNavigate.ts'
import { peerRouteLeavesApp } from './peerNavigation'
import { navigateLikeMenu } from './breadcrumbTrail'
import { navigateToRoute } from './rowRoute'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { hasOverlayInside } from '@infra/ui/overlayStack.ts'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import { handleBoundOverlayAction } from '@infra/ui/boundOverlay.ts'

@customElement('mateu-drawer')
export class MateuDrawer extends ComponentElement {

    // Starts closed and flips to open on the next frame so the slide-in transition runs.
    @state()
    opened = false

    /** Set by close(): the overlay stays in the DOM through its exit transition but is no longer on
     *  the stack — a second CloseModal of the same answer closes the overlay under it. */
    closing = false

    // How many times the user pressed Maximize — each step bumps the drawer one standard size up.
    @state()
    private maximizeSteps = 0

    // Bottom drawer: collapsed to its header strip (toggled by the handle when `collapsible`).
    @state()
    private collapsed = false

    // Guided Process Drawer: "current | total" step pager, fed live by the embedded wizard's
    // ProgressSteps (which bubbles a `mateu-guided-progress` event on every step change).
    @state()
    private guidedProgress?: { current: number; total: number; steps?: { id?: string; title?: string; status?: string }[] }

    // Whether the clickable pager's jump-to-step menu is open.
    @state()
    private pagerMenuOpen = false

    private onGuidedProgress = (e: Event) => {
        const detail = (e as CustomEvent<{ current: number; total: number; steps?: any[] }>).detail
        if (detail && detail.total > 0) this.guidedProgress = detail
    }

    // Jump the embedded guided process back to an already-visited step: dispatch `goToStep` from the
    // embedded mateu-component (the wizard claims it) with the step's field id. Only 'done' steps are
    // offered, so this never skips a step's validation forward.
    private jumpToStep(stepId?: string) {
        this.pagerMenuOpen = false
        if (!stepId) return
        const embedded = (this.renderRoot as ShadowRoot).querySelector('.content mateu-component')
            ?? (this.renderRoot as ShadowRoot).querySelector('mateu-component')
        embedded?.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: 'goToStep', parameters: { _stepId: stepId } },
            bubbles: true,
            composed: true,
        }))
    }

    // Standard Redwood drawer widths (s→m→l→xl). An explicit `width` overrides these.
    private static readonly SIZE_LADDER = ['s', 'm', 'l', 'xl'] as const
    private static readonly SIZE_WIDTHS: Record<string, string> = {
        s: '464px', m: '648px', l: '968px', xl: '90vw',
    }

    // The effective width: explicit `width` wins; otherwise the named `size` bumped up by any
    // Maximize presses; falls back to the CSS default when neither is set.
    private effectiveWidth(metadata: Drawer): string | undefined {
        if (metadata.width) return metadata.width
        if (!metadata.size) return undefined
        const ladder = MateuDrawer.SIZE_LADDER
        const start = Math.max(0, ladder.indexOf(metadata.size))
        const idx = Math.min(ladder.length - 1, start + this.maximizeSteps)
        return MateuDrawer.SIZE_WIDTHS[ladder[idx]]
    }

    private canMaximize(metadata: Drawer): boolean {
        if (!metadata.maximizable) return false
        const ladder = MateuDrawer.SIZE_LADDER
        const start = Math.max(0, ladder.indexOf(metadata.size ?? 'm'))
        return start + this.maximizeSteps < ladder.length - 1
    }

    firstUpdated() {
        requestAnimationFrame(() => this.opened = true)
        const metadata = (this.component as ClientSideComponent)?.metadata as Drawer | undefined
        if (metadata) requestAnimationFrame(() => this.applyLayoutInset(metadata))
    }

    /** Owns the focus while the drawer is open; see infra/a11y/focusTrap. */
    private focusTrap: FocusTrap | undefined

    private releaseFocusTrap() {
        this.focusTrap?.release()
        this.focusTrap = undefined
    }

    /**
     * The USER closes the drawer (✕, Esc, the backdrop): when its form holds unsaved changes
     * (a crud create/edit drawer the user typed in) ask first — "stay" keeps the drawer open with
     * what was typed. A close the server commands (CloseModal after a save) calls close() directly.
     */
    requestClose = () => {
        if (dirtyGuard.confirmDiscard(this, this.close)) this.close()
    }

    /** Leaves for another record (the peer arrows) — the same question as closing. */
    private peerNavigate(route: string | undefined) {
        if (!route || !dirtyGuard.confirmDiscard(this, () => this.peerNavigate(route))) return
        if (peerRouteLeavesApp(route)) {
            safeNavigate(route)
            return
        }
        // a place of this app: the page behind changes, so the drawer over it goes
        if (!navigateLikeMenu(route)) navigateToRoute(this, route)
        this.close()
    }

    close = () => {
        this.closing = true
        this.opened = false
        dirtyGuard.release(this)
        this.releaseLayoutInset()
        // Release BEFORE the unmount, while the element the focus should return to is still
        // known and the drawer's own content still exists to be released from.
        this.releaseFocusTrap()
        // after the slide-out transition, unmount THROUGH the owner (splice from its children
        // + owner re-render) so Lit's bookkeeping stays sound and the drawer can reopen; only
        // detach manually when no declarative owner holds us (defensive fallback)
        setTimeout(() => {
            if (!this.removeSelfFromOwnerChildren()) {
                this.parentElement?.removeChild(this)
            }
        }, 300)
    }

    // Layout (non-overlay) mode: push the app content aside by insetting the root <mateu-ui> on the
    // drawer's edge (self-contained, works on every shell — the drawer stays position:fixed in the
    // reserved gap). Cleared on close/disconnect so no residual inset survives the drawer.
    private _insetProp?: 'paddingRight' | 'paddingLeft' | 'paddingBottom'
    private applyLayoutInset(metadata: Drawer) {
        if (!metadata.layout) return
        const root = document.querySelector('mateu-ui') as HTMLElement | null
        if (!root) return
        const position = metadata.position ?? 'end'
        const size = position === 'bottom'
            ? 'var(--mateu-drawer-height, 50vh)'
            : (this.effectiveWidth(metadata) ?? '648px')
        this._insetProp = position === 'start' ? 'paddingLeft'
            : position === 'bottom' ? 'paddingBottom' : 'paddingRight'
        root.style.transition = 'padding .25s ease'
        root.style[this._insetProp] = size
    }
    private releaseLayoutInset() {
        if (!this._insetProp) return
        const root = document.querySelector('mateu-ui') as HTMLElement | null
        if (root) root.style[this._insetProp] = ''
        this._insetProp = undefined
    }

    applyFragment(fragment: UIFragment) {
        super.applyFragment(fragment)
        const millis = fragment.state?.['_closeAfterMillis'] as number | undefined
        if (millis) {
            setTimeout(() => this.close(), millis)
        }
    }

    updated(_changedProperties: any) {
        super.updated(_changedProperties);
        if (_changedProperties.has('component') && this.component) {
            const metadata = (this.component as ClientSideComponent).metadata as Drawer
            // Seed from initialData only when the SERVER sent a drawer (a new one, or the same id
            // re-sent with other values — save-and-next, an error banner): the owner re-binds
            // `.component` on each of its renders, and re-seeding then wiped what had been typed.
            const previous = (_changedProperties.get('component') as ClientSideComponent | undefined)
                ?.metadata as Drawer | undefined
            if (!previous || previous.initialData !== metadata.initialData) {
                // re-sent in place while holding unsaved changes (a refused save with its error
                // banner and the typed values): they stay unsaved through the form's reload. A
                // re-send with another record (save and next) comes with a MarkAsClean.
                if (previous) dirtyGuard.holdThroughReload(this)
                this.state = metadata.initialData
            }
        }
        // Take the focus once the panel is rendered. A modeless drawer sits alongside the page
        // rather than over it, so it neither blocks nor claims the focus; same for a layout
        // drawer, which reserves space instead of overlaying.
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Drawer | undefined
        // Located by its role rather than by a class name, so a restyle cannot silently detach
        // the focus trap from the panel it is meant to own.
        const panel = this.renderRoot.querySelector('[role="dialog"]') as HTMLElement | null
        const claimsFocus = this.opened && !!panel && !metadata?.modeless && !metadata?.layout
        if (claimsFocus && !this.focusTrap) {
            this.focusTrap = trapFocus(panel!)
        } else if (this.focusTrap && this.opened) {
            // Content changes while open (a wizard step, a re-render): re-read the tab order.
            this.focusTrap.refresh()
        }
    }

    connectedCallback() {
        super.connectedCallback()
        const signal = this.connection.signal
        document.addEventListener('keydown', this._escListener, { signal })
        // The embedded guided process (a wizard) bubbles its step position up to us (composed event).
        this.addEventListener('mateu-guided-progress', this.onGuidedProgress, { signal })
        // A client-side form in the drawer (the crud's create/edit drawer) has no mateu-component of
        // its own: its edits and its buttons go through the interceptors to the HOST component. Keep
        // the drawer's values here (seeded from initialData) and hand them to the host with each
        // action as its initiatorState, as a bubbling mateu-component does — or a save only carried
        // the fields the user had touched (no id: the record could not be found, nor rebuilt).
        this.addEventListener('value-changed', this.trackDrawerEdit, { signal })
        // registered BEFORE attachDrawerState: a bound drawer's Apply / Cancel stop here
        this.addEventListener('action-requested', this.onBoundAction, { signal })
        this.addEventListener('action-requested', this.attachDrawerState, { signal })
    }

    private boundStatePath(): string | undefined {
        return ((this.component as ClientSideComponent | undefined)?.metadata as Drawer | undefined)?.boundStatePath
    }

    // A bound drawer's Apply / Cancel never reach a server (boundOverlay.ts).
    private onBoundAction = (e: Event) => {
        const actionId = (e as CustomEvent<{ actionId?: string }>).detail?.actionId
        const content = this.renderRoot.querySelector('.content')
        if (handleBoundOverlayAction(this, this.boundStatePath(), actionId, content)) {
            e.stopImmediatePropagation()
            e.preventDefault()
        }
    }

    private trackDrawerEdit = (e: Event) => {
        const detail = (e as CustomEvent<{ fieldId?: string, value?: unknown }>).detail
        if (!detail?.fieldId) return
        this.state = { ...(this.state ?? {}), [detail.fieldId]: detail.value }
        // a bound drawer edits a COPY: its values reach the host on Apply, under its path
        if (this.boundStatePath()) e.stopImmediatePropagation()
    }

    private attachDrawerState = (e: Event) => {
        const detail = (e as CustomEvent<{ parameters?: Record<string, unknown> }>).detail
        if (!detail || typeof detail !== 'object') return
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Drawer | undefined
        if (!metadata?.initialData) return
        const parameters = { ...(detail.parameters ?? {}) }
        if (parameters['initiatorState']) return
        parameters['initiatorState'] = { ...(this.state ?? {}) }
        detail.parameters = parameters
    }

    disconnectedCallback() {
        // the listeners above go with this.connection (ConnectedElement.disconnectedCallback)
        this.releaseLayoutInset()
        // torn down for good (not just moved by an owner re-render): its edits go with it
        setTimeout(() => { if (!this.isConnected) dirtyGuard.release(this) })
        // A drawer torn down without close() (an owner re-render, a navigation) must not leave
        // the trap installed.
        this.releaseFocusTrap()
        super.disconnectedCallback()
    }

    // Esc closes only the topmost overlay in this drawer's root, so nested overlays unwind one
    // at a time instead of all at once.
    private _escListener = (e: KeyboardEvent) => {
        if (e.key !== 'Escape') {
            return
        }
        const root = this.getRootNode() as Document | ShadowRoot
        const overlays = root.querySelectorAll('mateu-drawer, mateu-dialog')
        // an overlay opened FROM this drawer (a dialog its form returned) lives in a shadow root
        // inside it, out of reach of the query above: with the focus anywhere but in that dialog,
        // Esc closed the drawer underneath and left the dialog open on top of nothing
        if (overlays[overlays.length - 1] === this && !hasOverlayInside(this)) {
            e.stopPropagation()
            this.requestClose()
        }
    }

    /** A footer that is a row of buttons is an action bar (overflow into "More"); anything else as it is. */
    private renderFooter(footer: Component) {
        const buttons = footerButtonsOf(footer)
        return buttons
            ? html`<mateu-footer-actions .buttons="${buttons}" .baseUrl="${this.baseUrl}" .state="${this.state ?? {}}" .data="${this.data ?? {}}" .appState="${this.appState ?? {}}" .appData="${this.appData ?? {}}"></mateu-footer-actions>`
            : renderComponent(this, footer, this.baseUrl, this.state, this.data, this.appState, this.appData)
    }

    render(): TemplateResult {

        const metadata = (this.component as ClientSideComponent).metadata as Drawer

        const position = metadata.position ?? 'end'
        const title = interpolateNested(
            metadata.headerTitle, this.state, this.data, this.appState, this.appData)
        const subtitle = interpolateNested(
            metadata.subtitle, this.state, this.data, this.appState, this.appData)
        const width = this.effectiveWidth(metadata)
        const peerNav = metadata.peerNav && (metadata.peerNav.prevRoute || metadata.peerNav.nextRoute)
            ? metadata.peerNav : undefined

        return html`
        ${metadata.modeless || metadata.layout ? nothing : html`
            <div class="backdrop ${this.opened ? 'open' : ''}" @click="${this.requestClose}"></div>
        `}
        <section
                class="panel ${position} ${this.opened ? 'open' : ''} ${this.collapsed ? 'collapsed' : ''} ${this.component?.cssClasses ?? ''}"
                role="dialog"
                aria-modal="${!metadata.modeless}"
                aria-label="${title ?? nothing}"
                style="${width && position !== 'bottom' ? `width: ${width};` : ''}${this.component?.style ?? ''}"
        >
            <header>
                ${title
                    ? html`<div class="titles"><h3>${title}</h3>${subtitle ? html`<span class="subtitle">${subtitle}</span>` : nothing}</div>`
                    : html`<span class="spacer"></span>`}
                ${this.guidedProgress && this.guidedProgress.total > 1 ? html`
                    <div class="guided-pager-wrap">
                        <button class="guided-pager" aria-haspopup="true" aria-expanded="${this.pagerMenuOpen}"
                                aria-label="${chromeTextf('stepOf', { current: this.guidedProgress.current, total: this.guidedProgress.total })}"
                                @click="${() => this.pagerMenuOpen = !this.pagerMenuOpen}">${this.guidedProgress.current} | ${this.guidedProgress.total}<span class="caret">▾</span></button>
                        ${this.pagerMenuOpen && this.guidedProgress.steps ? html`
                            <div class="guided-pager-menu">
                                ${this.guidedProgress.steps.map((s, i) => html`
                                    <button class="guided-pager-item ${s.status}" ?disabled="${s.status !== 'done'}"
                                            @click="${() => this.jumpToStep(s.id)}"><span class="pager-dot">${s.status === 'done' ? '✓' : i + 1}</span>${s.title ?? `Step ${i + 1}`}</button>
                                `)}
                            </div>
                        ` : nothing}
                    </div>
                ` : nothing}
                ${metadata.header ? html`
                    <mateu-event-interceptor .target="${this}">${renderComponent(this, metadata.header, this.baseUrl, this.state, this.data, this.appState, this.appData)}</mateu-event-interceptor>
                ` : nothing}
                ${peerNav ? html`
                    <button class="drawer-icon" aria-label="${peerNav.prevLabel ?? chromeText('previous')}" title="${peerNav.prevLabel ?? chromeText('previous')}"
                            ?disabled="${!peerNav.prevRoute}" @click="${() => this.peerNavigate(peerNav.prevRoute)}">‹</button>
                    <button class="drawer-icon" aria-label="${peerNav.nextLabel ?? chromeText('next')}" title="${peerNav.nextLabel ?? chromeText('next')}"
                            ?disabled="${!peerNav.nextRoute}" @click="${() => this.peerNavigate(peerNav.nextRoute)}">›</button>
                ` : nothing}
                ${metadata.collapsible ? html`
                    <button class="drawer-icon" aria-label="${this.collapsed ? chromeText('expand') : chromeText('collapse')}" title="${this.collapsed ? chromeText('expand') : chromeText('collapse')}"
                            @click="${() => this.collapsed = !this.collapsed}">${this.collapsed ? '▴' : '▾'}</button>
                ` : nothing}
                ${this.canMaximize(metadata) ? html`
                    <button class="drawer-icon" aria-label="${chromeText('maximize')}" title="${chromeText('maximize')}" @click="${() => this.maximizeSteps++}">⤢</button>
                ` : nothing}
                <button class="drawer-close" aria-label="${chromeText('close')}" @click="${this.requestClose}">✕</button>
            </header>
            ${this.collapsed ? nothing : html`
            <div class="content ${metadata.noPadding ? 'no-padding' : ''}">
                ${metadata.content ? html`
                    <mateu-event-interceptor .target="${this}" style="${OVERLAY_CONTENT_STYLE}">${renderComponent(this, metadata.content, this.baseUrl, this.state, this.data, this.appState, this.appData)}</mateu-event-interceptor>
                ` : nothing}
            </div>
            ${metadata.footer ? html`
                <footer>
                    <mateu-event-interceptor .target="${this}" style="width: 100%;">${this.renderFooter(metadata.footer)}</mateu-event-interceptor>
                </footer>
            ` : nothing}
            `}
        </section>
       `
    }

    static styles = [css`
        .drawer-close {
            border: none;
            background: transparent;
            cursor: pointer;
            font-size: 1rem;
            line-height: 1;
            padding: .35rem .5rem;
            border-radius: var(--lumo-border-radius-m, 6px);
            color: var(--lumo-secondary-text-color, #555);
        }
        .drawer-close:hover {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.05));
        }

        .backdrop {
            position: fixed;
            inset: 0;
            background: var(--mateu-drawer-backdrop, var(--lumo-shade-30pct, rgba(0, 0, 0, 0.35)));
            opacity: 0;
            transition: opacity 0.25s ease;
            z-index: 1000;
        }
        .backdrop.open {
            opacity: 1;
        }
        .panel {
            position: fixed;
            top: 0;
            bottom: 0;
            width: var(--mateu-drawer-width, 26rem);
            max-width: 92vw;
            background: var(--lumo-base-color, #fff);
            color: var(--lumo-body-text-color, #1a1a1a);
            box-shadow: var(--lumo-box-shadow-l, 0 8px 24px rgba(0, 0, 0, 0.25));
            display: flex;
            flex-direction: column;
            transition: transform 0.25s ease;
            z-index: 1001;
        }
        .panel.end {
            right: 0;
            transform: translateX(100%);
        }
        .panel.start {
            left: 0;
            transform: translateX(-100%);
        }
        .panel.open {
            transform: translateX(0);
        }
        /* Bottom drawer: docked at the bottom edge, full width, slides up (the Redwood
           "Bottom Drawer" template). Height defaults to half the viewport; collapsing (via the
           handle) shrinks it to the header strip. */
        .panel.bottom {
            top: auto;
            left: 0;
            right: 0;
            width: auto;
            max-width: 100vw;
            height: var(--mateu-drawer-height, 50vh);
            max-height: 90vh;
            transform: translateY(100%);
            border-top-left-radius: var(--lumo-border-radius-l, 12px);
            border-top-right-radius: var(--lumo-border-radius-l, 12px);
        }
        .panel.bottom.open {
            transform: translateY(0);
        }
        .panel.bottom.collapsed {
            height: auto;
        }
        header {
            display: flex;
            align-items: center;
            gap: var(--lumo-space-s, 0.5rem);
            padding: var(--mateu-drawer-header-padding, var(--lumo-space-s, 0.5rem) var(--lumo-space-m, 1rem));
            border-bottom: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.1));
        }
        header .titles {
            flex: 1;
            min-width: 0;
            display: flex;
            flex-direction: column;
        }
        header h3 {
            margin: 0;
            font-size: var(--lumo-font-size-l, 1.125rem);
            font-weight: 600;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        header .subtitle {
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-secondary-text-color, #6b7280);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        header .spacer {
            flex: 1;
        }
        .guided-pager-wrap {
            position: relative;
        }
        .guided-pager {
            display: inline-flex;
            align-items: center;
            gap: .15rem;
            font-size: var(--lumo-font-size-m, 1rem);
            font-weight: 300;
            letter-spacing: .1em;
            color: var(--lumo-secondary-text-color, #6b7280);
            white-space: nowrap;
            padding: .1rem .35rem;
            background: transparent;
            border: none;
            border-radius: var(--lumo-border-radius-m, 6px);
            cursor: pointer;
        }
        .guided-pager:hover {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.05));
        }
        .guided-pager .caret {
            font-size: .7em;
            letter-spacing: 0;
        }
        .guided-pager-menu {
            position: absolute;
            top: calc(100% + .25rem);
            right: 0;
            z-index: 10;
            min-width: 12rem;
            background: var(--lumo-base-color, #fff);
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            border-radius: var(--lumo-border-radius-m, 6px);
            box-shadow: var(--lumo-box-shadow-m, 0 4px 16px rgba(0,0,0,.16));
            padding: .25rem;
            display: flex;
            flex-direction: column;
        }
        .guided-pager-item {
            display: flex;
            align-items: center;
            gap: .5rem;
            padding: .4rem .5rem;
            border: none;
            background: transparent;
            border-radius: var(--lumo-border-radius-s, 4px);
            font-size: var(--lumo-font-size-s, .875rem);
            color: var(--lumo-body-text-color, #1a1a1a);
            text-align: left;
            cursor: pointer;
            letter-spacing: 0;
        }
        .guided-pager-item:hover:not(:disabled) {
            background: var(--lumo-primary-color-10pct, rgba(0,90,200,.1));
        }
        .guided-pager-item:disabled {
            color: var(--lumo-secondary-text-color, #5f6b7a);
            cursor: default;
        }
        .guided-pager-item .pager-dot {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 1.15rem;
            height: 1.15rem;
            border-radius: 50%;
            font-size: .7rem;
            background: var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            color: var(--lumo-secondary-text-color, #6b7280);
            flex: none;
        }
        .guided-pager-item.done .pager-dot {
            background: var(--lumo-primary-color, #0b57d0);
            color: var(--lumo-primary-contrast-color, #fff);
        }
        .drawer-icon {
            border: none;
            background: transparent;
            cursor: pointer;
            font-size: 1.1rem;
            line-height: 1;
            padding: .35rem .5rem;
            border-radius: var(--lumo-border-radius-m, 6px);
            color: var(--lumo-secondary-text-color, #555);
        }
        .drawer-icon:hover:not(:disabled) {
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.05));
        }
        .drawer-icon:disabled {
            opacity: .35;
            cursor: default;
        }
        .content {
            flex: 1;
            overflow: auto;
            padding: var(--mateu-drawer-content-padding, var(--lumo-space-m, 1rem));
        }
        .content.no-padding {
            padding: 0;
        }
        /* Footer holds the drawer's actions — right-aligned with a top divider, the standard
           (and RDS "Create and Edit - Drawer") footer treatment. The action row inside is a
           HorizontalLayout, so stretch it and push its buttons to the trailing edge. */
        footer {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: var(--lumo-space-s, 0.5rem);
            padding: var(--mateu-drawer-footer-padding, var(--lumo-space-s, 0.5rem) var(--lumo-space-m, 1rem));
            border-top: 1px solid var(--lumo-contrast-10pct, rgba(0, 0, 0, 0.1));
        }
        footer > * {
            display: flex;
            justify-content: flex-end;
        }
  `, linkStyles]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-drawer': MateuDrawer
    }
}
