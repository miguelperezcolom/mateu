import { css, html, LitElement, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";

/** Narrower than this there is no room for the two panes of a split layout. */
const NARROW = 720

/**
 * What folds the master of a split layout: where there is no room for both panes, the master
 * (`[data-split-master]`, which never moves in the DOM, so it keeps what it had) becomes a popover that
 * a button with its name opens over the page. Choosing something in it, Escape or a press outside close it.
 */
@customElement('mateu-split-fold')
export class MateuSplitFold extends LitElement {

    @property() label = ''
    @state() narrow = false
    @state() open = false

    private observer?: ResizeObserver
    private master?: HTMLElement
    private pressedAt = 0

    static styles = css`
        :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; box-sizing: border-box; }
        ::slotted(:not(style)) { flex: 1 1 auto; min-height: 0; }
        button {
            align-self: flex-start; display: inline-flex; align-items: center; gap: .5rem;
            min-height: 2.5rem; margin: 0 0 .5rem; padding: 0 .75rem; cursor: pointer;
            font: inherit; font-weight: 500; color: inherit; background: transparent;
            border: 1px solid var(--lumo-contrast-30pct, color-mix(in srgb, currentColor 35%, transparent));
            border-radius: var(--lumo-border-radius-m, 6px);
        }
        button:focus-visible { outline: 2px solid var(--lumo-primary-color, currentColor); outline-offset: 2px; }
    `

    connectedCallback() {
        super.connectedCallback()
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
        this.observer?.disconnect()
        this.release()
    }

    updated() {
        const master = this.querySelector<HTMLElement>('[data-split-master]') ?? undefined
        if (master !== this.master) {
            this.release()
            this.master = master
        }
        if (!master) return
        this.toggleAttribute('narrow', this.narrow)
        if (this.narrow && !master.hasAttribute('popover')) {
            master.setAttribute('popover', 'auto')
            master.setAttribute('role', 'dialog')
            master.setAttribute('aria-label', this.label)
            master.addEventListener('toggle', this.toggled)
            master.addEventListener('click', this.pressed, true)
            for (const type of LEAVES) master.addEventListener(type, this.chosen)
        } else if (!this.narrow) {
            this.release()
        }
    }

    private release() {
        const master = this.master
        if (!master) return
        for (const name of ['popover', 'role', 'aria-label']) master.removeAttribute(name)
        master.removeEventListener('toggle', this.toggled)
        master.removeEventListener('click', this.pressed, true)
        for (const type of LEAVES) master.removeEventListener(type, this.chosen)
        this.open = false
    }

    private toggled = (e: Event) => {
        if (e.target === this.master) this.open = (e as ToggleEvent).newState === 'open'
    }

    private pressed = () => { this.pressedAt = Date.now() }

    /** Something was chosen with a press; what a field asks for while typing leaves the panel open. */
    private chosen = () => {
        if (Date.now() - this.pressedAt < 400) this.master?.hidePopover?.()
    }

    private show = () => this.master?.togglePopover?.()

    render() {
        return html`${this.narrow ? html`
            <button type="button" aria-haspopup="dialog" aria-expanded="${this.open}" @click="${this.show}">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2 4h12M2 8h12M2 12h12"/></svg>
                ${this.label}
            </button>` : nothing}<slot></slot>`
    }
}

const LEAVES = ['action-requested', 'navigate-to-requested', 'navigation-requested', 'route-changed']

/** How the folded master looks. It goes beside it, in the same root. */
export const SPLIT_FOLD_CSS = `
[data-split-master][popover] {
    position: fixed; inset: 0 auto 0 0; margin: 0; padding: 1rem; border: 0; box-sizing: border-box;
    width: min(22rem, 88vw) !important; max-width: none; height: 100dvh; max-height: none; overflow: auto;
    color: inherit; background: var(--lumo-base-color, Canvas); box-shadow: 0 0 24px rgb(0 0 0 / .25); /* design-token-ok: overlay shadow and scrim, dark in both schemes */
}
[data-split-master][popover]::backdrop { background: rgb(0 0 0 / .4); } /* design-token-ok: overlay shadow and scrim, dark in both schemes */
mateu-split-fold:not([narrow]) [data-split-master] { padding-inline-end: 1rem; box-sizing: border-box; }
mateu-split-fold:not([narrow]) [data-split-detail] { padding-inline-start: 1rem; box-sizing: border-box; }
mateu-split-fold[narrow] vaadin-split-layout::part(splitter) { display: none; }
mateu-split-fold[narrow] [data-split-detail] { flex: 1 1 100% !important; }
`

declare global {
    interface HTMLElementTagNameMap { 'mateu-split-fold': MateuSplitFold }
}
