import { css, html, LitElement, nothing, PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { registerSplit, splitMoveOf } from '@infra/ui/splitRecord.ts'

/** Narrower than this there is no room for the list and the record side by side. */
const NARROW = 720

/**
 * The two panes of a `@SplitCrud`: the list (`[data-split-list-pane]`) and the record
 * (`slot="detail"`). Where there is no room for both (a phone) it shows one at a time: the list, and
 * once a row is chosen (`record`) its record with a button back. The list never leaves the DOM, so it
 * keeps what it had, and what was scrolled is put back where it was.
 */
@customElement('mateu-split-stack')
export class MateuSplitStack extends LitElement {

    /** A record is open (not the "select one row" placeholder). */
    @property({ type: Boolean }) record = false
    @state() narrow = false
    /** The list's route: a back/forward that stays on it changes only the record's pane. */
    @property() listRoute = ''

    private observer?: ResizeObserver
    private unregister?: () => void
    /** What was scrolled, from the list out, when the list was last used. */
    private scrolled: { element: Element, top: number }[] = []

    static styles = css`
        :host([narrow]) { flex-direction: column; height: auto; }
        :host([narrow][record]) ::slotted([data-split-list-pane]) { display: none; }
        :host([narrow]:not([record])) ::slotted([slot="detail"]) { display: none; }
        button {
            align-self: flex-start; display: inline-flex; align-items: center; gap: .5rem; flex-shrink: 0;
            min-height: 2.75rem; margin: 0 0 .25rem; padding: 0 .75rem; cursor: pointer;
            font: inherit; font-weight: 500; color: inherit; background: transparent; border: 0;
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        button:focus-visible { outline: 2px solid var(--lumo-primary-color, currentColor); outline-offset: 2px; }
    `

    connectedCallback() {
        super.connectedCallback()
        this.addEventListener('click', this.remember, true)
        this.addEventListener('keydown', this.remember, true)
        this.unregister = registerSplit((from, to) => {
            const record = splitMoveOf(from, to, this.listRoute)
            if (record === undefined) return false
            this.dispatchEvent(new CustomEvent('split-moved', { detail: { route: record } }))
            return true
        })
        if (typeof ResizeObserver === 'undefined') return
        this.observer = new ResizeObserver(entries => {
            const width = entries[entries.length - 1].contentRect.width
            // A hidden tab measures 0: that says nothing about the room there is.
            if (width > 0) this.narrow = width < NARROW
        })
        this.observer.observe(this)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.removeEventListener('click', this.remember, true)
        this.removeEventListener('keydown', this.remember, true)
        this.observer?.disconnect()
        this.unregister?.()
    }

    private remember = (e: Event) => {
        if (!this.narrow || this.record) return
        const path = e.composedPath().filter((n): n is Element => n instanceof Element)
        if (document.scrollingElement) path.push(document.scrollingElement)
        this.scrolled = [...new Set(path)].filter(n => n.scrollTop > 0).map(element => ({ element, top: element.scrollTop }))
    }

    updated(changed: PropertyValues) {
        this.toggleAttribute('narrow', this.narrow)
        this.toggleAttribute('record', this.record)
        if (!this.narrow || !changed.has('record') || changed.get('record') === undefined) return
        if (this.record) {
            // the record is read from its top, wherever the list was
            for (const { element } of this.scrolled) if (element.contains(this)) element.scrollTop = 0
        } else {
            const back = this.scrolled
            const restore = () => { for (const { element, top } of back) element.scrollTop = top }
            restore()
            requestAnimationFrame(restore)
        }
    }

    private back = () => this.dispatchEvent(new CustomEvent('split-back'))

    render() {
        return html`${this.narrow && this.record ? html`
            <button type="button" @click="${this.back}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>
                ${chromeText('back')}
            </button>` : nothing}<slot></slot><slot name="detail"></slot>`
    }
}

declare global {
    interface HTMLElementTagNameMap { 'mateu-split-stack': MateuSplitStack }
}
