import { css, html, nothing, TemplateResult } from "lit";
import { customElement, state } from 'lit/decorators.js';
import Dialog from "@mateu/shared/apiClients/dtos/componentmetadata/Dialog";
import { footerButtonsOf } from '@infra/ui/mateu-footer-actions.ts'
import { OVERLAY_CONTENT_STYLE } from '@infra/ui/overlayContent.ts'
import type Component from '@mateu/shared/apiClients/dtos/Component'
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import ComponentElement from "@infra/ui/ComponentElement.ts";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent.ts";
import UIFragment from "@mateu/shared/apiClients/dtos/UIFragment";
import { interpolateNested } from "@infra/ui/interpolation.ts";
import './mateu-event-interceptor.ts';
import { FocusTrap, tabbablesWithin, trapFocus } from '@infra/a11y/focusTrap.ts';
import { linkStyles } from "@infra/ui/linkStyles.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { hasOverlayInside } from '@infra/ui/overlayStack.ts'
import { dirtyGuard } from '@infra/ui/dirtyGuard.ts'
import { handleBoundOverlayAction } from '@infra/ui/boundOverlay.ts'

/*
 * Design-system-neutral modal dialog — a fixed backdrop + centered card (no `@vaadin`). Preserves
 * the open/close contract ComponentElement/ConnectedElement.closeModal rely on (`opened` state +
 * `close()`), and the mateu-event-interceptor wrappers for event routing. Was a vaadin-dialog.
 */
@customElement('mateu-dialog')
export class MateuDialog extends ComponentElement {

    @state()
    opened = true

    /** Set by close(): the overlay stays in the DOM through its exit transition but is no longer on
     *  the stack — a second CloseModal of the same answer closes the overlay under it. */
    closing = false

    /** How far a `draggable` dialog has been moved by its header, kept while it is open. */
    @state()
    dragOffset: { x: number, y: number } | null = null

    /** A `draggable` dialog moves with its header: a press on a control in it is not a drag. */
    private onHeaderPointerDown = (e: PointerEvent) => {
        const metadata = (this.component as ClientSideComponent | undefined)?.metadata as Dialog | undefined
        if (!metadata?.draggable || e.button !== 0) return
        const target = e.composedPath()[0] as Element | undefined
        if (target?.closest?.('button, a, input, select, textarea, [role="button"]')) return
        const start = { x: e.clientX, y: e.clientY }
        const from = this.dragOffset ?? { x: 0, y: 0 }
        const move = (ev: PointerEvent) => { this.dragOffset = { x: from.x + ev.clientX - start.x, y: from.y + ev.clientY - start.y } }
        const up = () => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        e.preventDefault()
    }

    /** Owns the focus while the dialog is open; see infra/a11y/focusTrap. */
    private focusTrap: FocusTrap | undefined

    /**
     * The USER closes the dialog (✕, Esc, the backdrop): when its form holds unsaved changes ask
     * first; "stay" keeps it open with what was typed. A close the server commands (CloseModal)
     * calls close() directly and never asks.
     */
    requestClose = () => {
        if (dirtyGuard.confirmDiscard(this, this.close)) this.close()
    }

    close = () => {
        this.closing = true
        this.opened = false
        dirtyGuard.release(this)
        // Release BEFORE the unmount, while the element the focus should return to is still
        // known and the dialog's own content still exists to be released from.
        this.releaseFocusTrap()
        // after the fade-out, unmount THROUGH the owner (splice from its children + owner
        // re-render) so Lit's bookkeeping stays sound and the dialog can reopen; only detach
        // manually when no declarative owner holds us (defensive fallback)
        setTimeout(() => {
            if (!this.removeSelfFromOwnerChildren()) {
                this.parentElement?.removeChild(this)
            }
        }, 500)
    }

    private onKeydown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && this.opened) { e.stopPropagation(); this.requestClose() }
    }

    // Esc pressed with the focus OUTSIDE the dialog (it has not moved in yet, or the user clicked
    // the page around it): still the topmost overlay, so it is the one Esc closes — before, the
    // drawer under it closed instead (see hasOverlayInside in mateu-drawer).
    private onDocumentKeydown = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !this.opened || hasOverlayInside(this)) return
        const root = this.getRootNode() as Document | ShadowRoot
        const overlays = Array.from(root.querySelectorAll('mateu-drawer, mateu-dialog'))
            .filter(o => (o as unknown as { opened?: boolean }).opened !== false)
        if (overlays[overlays.length - 1] === this) { e.stopPropagation(); this.requestClose() }
    }

    private boundStatePath(): string | undefined {
        return ((this.component as ClientSideComponent | undefined)?.metadata as Dialog | undefined)?.boundStatePath
    }

    // A bound dialog's Apply / Cancel never reach a server (boundOverlay.ts): its footer's buttons
    // arrive here, re-dispatched by the footer's interceptor.
    private onBoundAction = (e: Event) => {
        const actionId = (e as CustomEvent<{ actionId?: string }>).detail?.actionId
        const body = this.renderRoot.querySelector('.dialog-body')
        if (handleBoundOverlayAction(this, this.boundStatePath(), actionId, body)) {
            e.stopImmediatePropagation()
            e.preventDefault()
        }
    }

    // A bound dialog edits a COPY: a client-side form in it (no mateu-component of its own) keeps
    // its values here until Apply, instead of writing them, unprefixed, into the host as it types.
    private onBoundEdit = (e: Event) => {
        if (!this.boundStatePath()) return
        const detail = (e as CustomEvent<{ fieldId?: string, value?: unknown, seed?: boolean }>).detail
        if (!detail?.fieldId) return
        e.stopImmediatePropagation()
        this.state = { ...(this.state ?? {}), [detail.fieldId]: detail.value }
    }

    connectedCallback() {
        super.connectedCallback()
        this.addEventListener('keydown', this.onKeydown)
        document.addEventListener('keydown', this.onDocumentKeydown)
        const signal = this.connection.signal
        this.addEventListener('action-requested', this.onBoundAction, { signal })
        this.addEventListener('value-changed', this.onBoundEdit, { signal })
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        document.removeEventListener('keydown', this.onDocumentKeydown)
        this.bodySize?.disconnect()
        this.bodySize = undefined
        // torn down for good (not just moved by an owner re-render): its edits go with it
        setTimeout(() => { if (!this.isConnected) dirtyGuard.release(this) })
        // A dialog torn down without close() (an owner re-render, a navigation) must not leave
        // the trap installed.
        this.releaseFocusTrap()
    }

    /** Its content arrives and grows after the dialog itself has rendered (an embedded form, a wizard's step). */
    private bodySize: ResizeObserver | undefined

    /** A long body with nothing to focus in it (a text) takes the focus itself, so the keyboard can scroll it. */
    private watchBody() {
        const body = this.renderRoot.querySelector('.dialog-body') as HTMLElement | null
        if (!body || this.bodySize || typeof ResizeObserver === 'undefined') return
        this.bodySize = new ResizeObserver(() => {
            if (body.scrollHeight > body.clientHeight && tabbablesWithin(body).length === 0) body.tabIndex = 0
            else body.removeAttribute('tabindex')
        })
        this.bodySize.observe(body)
        for (const content of body.children) this.bodySize.observe(content)
    }

    private releaseFocusTrap() {
        this.focusTrap?.release()
        this.focusTrap = undefined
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
            const metadata = (this.component as ClientSideComponent).metadata as Dialog
            this.state = metadata.initialData
        }
        this.watchBody()
        // Take the focus once the dialog is actually rendered. A modeless dialog does not block
        // the page, so it does not take the focus either — it is a panel, not a modal.
        const panel = this.renderRoot.querySelector('[role="dialog"]') as HTMLElement | null
        const modeless = ((this.component as ClientSideComponent | undefined)?.metadata as Dialog | undefined)?.modeless
        if (this.opened && panel && !this.focusTrap && !modeless) {
            this.focusTrap = trapFocus(panel)
        } else if (this.focusTrap && this.opened) {
            // Content can change while open (a wizard step, a re-render): re-read the tab order.
            this.focusTrap.refresh()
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
        if (!this.opened) return html``
        const metadata = (this.component as ClientSideComponent).metadata as Dialog
        const title = interpolateNested(metadata.headerTitle, this.state, this.data, this.appState, this.appData)
        const hasHeader = !!(title || metadata.header || metadata.closeButtonOnHeader)

        // `top` / `left` place it (CSS lengths) instead of centring it; `resizable` gives it a
        // corner to pull; `draggable` moves it by its header (they were declared and did nothing)
        const placed = !!(metadata.top || metadata.left)
        const sizeStyle = [
            metadata.width ? `width:${metadata.width};` : 'min-width:min(90vw,28rem);',
            metadata.height ? `height:${metadata.height};` : '',
            placed ? `position:fixed;margin:0;top:${metadata.top || 'auto'};left:${metadata.left || 'auto'};` : '',
            metadata.resizable ? 'resize:both;min-width:16rem;min-height:8rem;' : '',
            this.dragOffset ? `translate:${this.dragOffset.x}px ${this.dragOffset.y}px;` : '',
        ].join('')

        return html`
            <div class="backdrop ${metadata.modeless ? 'modeless' : ''}"
                 @click="${(e: Event) => { if (!metadata.modeless && e.target === e.currentTarget) this.requestClose() }}">
                <div class="dialog ${metadata.noPadding ? 'no-padding' : ''} ${this.component?.cssClasses ?? ''}"
                     role="dialog"
                     aria-modal="${metadata.modeless ? 'false' : 'true'}"
                     aria-label="${title || 'Dialog'}"
                     style="${sizeStyle} ${this.component?.style ?? ''}">
                    ${hasHeader ? html`
                        <div class="dialog-header ${metadata.draggable ? 'draggable' : ''}" @pointerdown="${this.onHeaderPointerDown}">
                            <mateu-event-interceptor .target="${this}" style="flex:1; min-width:0;">
                                ${title ? html`<span class="dialog-title">${title}</span>` : nothing}
                                ${metadata.header ? renderComponent(this, metadata.header, this.baseUrl, this.state, this.data, this.appState, this.appData) : nothing}
                            </mateu-event-interceptor>
                            ${metadata.closeButtonOnHeader ? html`<button class="dialog-close" @click="${this.requestClose}" aria-label="${chromeText('close')}">✕</button>` : nothing}
                        </div>` : nothing}
                    ${metadata.content ? html`
                        <div class="dialog-body">
                            <mateu-event-interceptor .target="${this}" style="${OVERLAY_CONTENT_STYLE}">
                                ${renderComponent(this, metadata.content, this.baseUrl, this.state, this.data, this.appState, this.appData)}
                            </mateu-event-interceptor>
                        </div>` : nothing}
                    ${metadata.footer ? html`
                        <div class="dialog-footer">
                            <mateu-event-interceptor .target="${this}" style="width:100%;">
                                ${this.renderFooter(metadata.footer)}
                            </mateu-event-interceptor>
                        </div>` : nothing}
                </div>
            </div>
        `
    }

    static styles = [css`
        .backdrop {
            position: fixed; inset: 0; z-index: 1000;
            display: flex; align-items: center; justify-content: center;
            background: rgba(0,0,0,.35); padding: 1rem;
        }
        .backdrop.modeless { background: transparent; pointer-events: none; }
        .backdrop.modeless .dialog { pointer-events: all; }
        .dialog {
            max-width: 90vw; max-height: 90vh; overflow: hidden;
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
            border-radius: var(--lumo-border-radius-l, 12px);
            box-shadow: var(--lumo-box-shadow-xl, 0 12px 40px rgba(0,0,0,.3));
            display: flex; flex-direction: column;
        }
        .dialog-header, .dialog-footer { flex: none; }
        .dialog-header { display: flex; align-items: center; gap: .5rem; padding: 1rem 1.2rem .5rem; }
        .dialog-header.draggable { cursor: move; user-select: none; touch-action: none; }
        .dialog-title { font-size: var(--lumo-font-size-l, 1.25rem); font-weight: 600; }
        .dialog-close {
            flex: 0 0 auto; border: none; background: transparent; cursor: pointer;
            font-size: 1rem; color: var(--lumo-secondary-text-color, #667); padding: .25rem .4rem; border-radius: 4px;
        }
        .dialog-close:hover { background: var(--lumo-contrast-5pct, rgba(0,0,0,.05)); }
        /* Only the body scrolls: the header and the footer stay, and so do the buttons of the form
           in it (mateu-form / mateu-page read these). */
        .dialog-body {
            padding: .5rem 1.2rem; flex: 1 1 auto; min-height: 0; overflow: auto;
            --mateu-form-buttons-position: sticky;
            --mateu-form-buttons-background: var(--lumo-base-color, #fff);
            --mateu-form-buttons-margin-end: .5rem;
        }
        .dialog.no-padding .dialog-body { padding: 0; }
        .dialog-footer { padding: .5rem 1.2rem 1rem; display: flex; justify-content: flex-end; gap: .5rem; }
    `, linkStyles]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-dialog': MateuDialog
    }
}
