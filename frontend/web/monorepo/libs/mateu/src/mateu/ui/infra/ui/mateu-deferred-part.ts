import { html, LitElement, nothing, type PropertyValues } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import './mateu-skeleton.ts'
import { chromeText } from './chromeTexts.ts'
import type { PlaceholderPlan } from './deferredParts.ts'
import type { PartView } from './deferredPartsHost.ts'
import { paintInPlace } from './webPartLoads.ts'

/** Where a part's view lives: it tells its parts when some view changed. */
export interface PartViews {
    deferredPartView(id: string): PartView | undefined
    watchDeferredParts(changed: () => void): () => void
}

/**
 * A part that loads after the page (the Lit renderers). While it loads: its placeholder (the
 * skeleton of its shape, a spinner, or nothing), drawn only after 400 ms so a quick answer does not
 * flicker, keeping its space; loaded: its content (a reload keeps it, under a small spinner);
 * failed: "This part couldn't be loaded." with Retry; refused: "Not available."; stale: "This page
 * is out of date. Reload it." with Reload. `aria-busy` while it loads; the error is announced.
 *
 * Light DOM, so the content inside keeps dispatching the ordinary events. Tells `shown` once, when
 * it first comes into view (`on: shown`).
 */
@customElement('mateu-deferred-part')
export class MateuDeferredPart extends LitElement {
    @property({ attribute: false }) view: PartView | undefined
    /** The page holding it: the view is read from it, and it says when to draw again. */
    @property({ attribute: false }) views: PartViews | undefined
    @property({ attribute: false }) partId: string | undefined
    /** The part's own style: its placeholder and its error keep the part's size and frame. */
    @property({ attribute: false }) partStyle: string | undefined
    /** The state keys it fills: the nodes showing them are what waits (see paintInPlace). */
    @property({ attribute: false }) keys: string[] | undefined
    /**
     * Draw what is known in place — the title, the labels — with a skeleton only where the values
     * go, and the error under the title. Off when the author chose the placeholder (a spinner,
     * none, a skeleton of a given count): then the whole part is that placeholder.
     */
    @property({ attribute: false }) inPlace = false
    @property({ attribute: false }) plan: PlaceholderPlan | undefined
    @property({ attribute: false }) content: (() => unknown) | undefined
    /** A20: the line saying the form's changes aren't being saved because of this part (refused), when so. */
    @property({ attribute: false }) notSaving: (() => string | undefined) | undefined
    @property({ attribute: false }) retry: (() => void) | undefined
    @property({ attribute: false }) reload: (() => void) | undefined
    @property({ attribute: false }) shown: (() => void) | undefined

    private observer: IntersectionObserver | undefined
    private unwatch: (() => void) | undefined
    private wasShown = false

    protected createRenderRoot() {
        return this
    }

    connectedCallback() {
        super.connectedCallback()
        this.unwatch = this.views?.watchDeferredParts(() => this.requestUpdate())
        if (this.wasShown) return
        if (typeof IntersectionObserver === 'undefined') { this.tellShown(); return }
        this.observer = new IntersectionObserver((entries) => {
            if (entries.some((e) => e.isIntersecting)) this.tellShown()
        })
        this.observer.observe(this)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.unwatch?.()
        this.unwatch = undefined
        this.observer?.disconnect()
        this.observer = undefined
    }

    private tellShown() {
        this.wasShown = true
        this.observer?.disconnect()
        this.observer = undefined
        this.shown?.()
    }

    protected updated(changed: PropertyValues) {
        super.updated(changed)
        if (changed.has('views') && this.isConnected) {
            this.unwatch?.()
            this.unwatch = this.views?.watchDeferredParts(() => this.requestUpdate())
        }
        const view = this.current()
        const status = view?.status
        const busy = status === 'idle' || status === 'pending' || !!view?.reloading
        if (busy) this.setAttribute('aria-busy', 'true')
        else this.removeAttribute('aria-busy')
        this.dataset['partStatus'] = status ?? ''
    }

    private current(): PartView | undefined {
        return (this.partId && this.views?.deferredPartView(this.partId)) || this.view
    }

    render() {
        const view = this.current()
        if (!view || view.status === 'loaded') {
            return html`${view?.reloading ? html`<span class="mateu-part-reloading" role="status"
                aria-label="${chromeText('cellLoading')}" style="${RELOADING}"><span style="${SPIN}"></span></span>` : nothing}${this.content?.()}${STYLE}`
        }
        if (this.inPlace && this.content && view.status !== 'refused') {
            const mode = view.status === 'idle' || view.status === 'pending' ? 'loading' : 'failed'
            const drawn = paintInPlace(this.keys ?? [], mode, this.content, () => this.errorRow(view, true))
            // the content told what waits: drawn in place; else the whole-part placeholder below
            if (drawn.hits > 0) return html`${STYLE}${drawn.template}`
        }
        if (view.status === 'idle' || view.status === 'pending') {
            const plan = this.plan ?? { kind: 'skeleton', shape: 'text', count: 1 }
            if (plan.kind === 'none') return html`<div style="min-height: 1.5rem; ${this.partStyle ?? ''}"></div>`
            return html`${STYLE}<div class="mateu-part-wait" aria-hidden="true" style="${this.partStyle ?? nothing}">${plan.kind === 'spinner'
                ? html`<span style="${SPIN}"></span>`
                : html`<mateu-skeleton variant="${plan.shape}" count="${plan.count}"></mateu-skeleton>`}</div>`
        }
        if (view.status === 'refused') {
            const notSaving = this.notSaving?.()
            return html`<div class="mateu-part-missing" style="${MISSING}${this.partStyle ?? ''}">${chromeText('partNotAvailable')}</div>${notSaving
                ? html`<div class="mateu-part-not-saving" role="status" data-testid="part-not-saving" style="${NOT_SAVING}">${notSaving}</div>`
                : nothing}`
        }
        return html`<div style="${this.partStyle ?? nothing}">${this.errorRow(view)}</div>`
    }

    /** The part's error with Retry (failed) or Reload (stale). */
    private errorRow(view: PartView, inPlace = false) {
        const stale = view.status === 'stale'
        // in place, where the values go: the message, and Retry under it
        return html`<div class="mateu-part-error" role="alert" style="${inPlace ? IN_PLACE_ERROR : MISSING}" title="${view.message ?? nothing}">
            <span>${stale ? chromeText('partStale') : chromeText('partFailed')}</span>
            <button type="button" data-testid="${stale ? 'part-reload' : 'part-retry'}" style="${BUTTON}"
                @click="${(e: Event) => { e.stopPropagation(); if (stale) this.reload?.(); else this.retry?.() }}"
            >${stale ? chromeText('partReload') : chromeText('partRetry')}</button></div>`
    }
}

const NOT_SAVING = 'padding: .25rem 0; color: var(--lumo-error-text-color, #b3261e);'
const MISSING = 'display: flex; align-items: center; gap: .5rem; padding: .5rem 0; color: var(--lumo-secondary-text-color, #666);'
const IN_PLACE_ERROR = 'display: flex; flex-direction: column; align-items: flex-start; gap: .35rem; color: var(--lumo-secondary-text-color, #666);'
const BUTTON = 'border: 1px solid var(--lumo-contrast-20pct, #ccc); background: none; border-radius: var(--lumo-border-radius-m, 6px); padding: .15rem .6rem; cursor: pointer; color: var(--lumo-primary-text-color, #0b5cad); font: inherit;'
const RELOADING = 'position: absolute; inset-inline-end: .25rem; inset-block-start: .25rem;'
const SPIN = 'display: inline-block; width: .9rem; height: .9rem; border-radius: 50%; border: 2px solid var(--lumo-contrast-20pct, #ccc); border-top-color: var(--lumo-primary-color, #0b5cad); animation: mateu-part-spin .8s linear infinite;'
const STYLE = html`<style>
    mateu-deferred-part { display: block; position: relative; }
    mateu-deferred-part .mateu-part-wait { opacity: 0; animation: mateu-part-appear 0s linear .4s forwards; }
    @keyframes mateu-part-appear { to { opacity: 1; } }
    @keyframes mateu-part-spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { mateu-deferred-part * { animation-duration: 0s !important; } }
</style>`

declare global {
    interface HTMLElementTagNameMap {
        'mateu-deferred-part': MateuDeferredPart
    }
}
