import { css, html, LitElement, nothing } from 'lit'
import { customElement, state } from 'lit/decorators.js'
import '@vaadin/button'
import { chromeText } from '@infra/ui/chromeTexts.ts'

/**
 * Previous / next under a guided process (the GuidedProcessPage template): its steps are the tabs of
 * the strip before it, and on a phone the strip was the only way on, above a step already read to
 * its end. The first step has no previous and the last no next (that one ends with its own action).
 */
@customElement('mateu-step-nav')
export class MateuStepNav extends LitElement {

    @state() private selected = 0
    @state() private count = 0

    private tabs?: HTMLElement & { selected?: number | null }

    static styles = css`
        :host { display: flex; justify-content: space-between; gap: var(--lumo-space-m, 1rem); align-self: stretch; }
        .next { margin-inline-start: auto; }
        vaadin-button { min-height: 2.75rem; }
    `

    private follow = () => {
        this.selected = this.tabs?.selected ?? 0
        this.count = this.tabs?.querySelectorAll('vaadin-tab').length ?? 0
    }

    firstUpdated() {
        this.tabs = this.previousElementSibling?.querySelector('vaadin-tabs') ?? undefined
        this.tabs?.addEventListener('selected-changed', this.follow)
        this.tabs?.addEventListener('items-changed', this.follow)
        queueMicrotask(this.follow)
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.tabs?.removeEventListener('selected-changed', this.follow)
        this.tabs?.removeEventListener('items-changed', this.follow)
    }

    private go(by: number) {
        if (!this.tabs) return
        this.tabs.selected = this.selected + by
        // the new step is read from its start
        this.previousElementSibling?.scrollIntoView?.({ block: 'nearest' })
    }

    render() {
        return html`
            ${this.selected > 0 ? html`<vaadin-button class="previous" @click="${() => this.go(-1)}">${chromeText('previous')}</vaadin-button>` : nothing}
            ${this.selected < this.count - 1 ? html`<vaadin-button class="next" theme="primary" @click="${() => this.go(1)}">${chromeText('next')}</vaadin-button>` : nothing}`
    }
}

declare global {
    interface HTMLElementTagNameMap { 'mateu-step-nav': MateuStepNav }
}
