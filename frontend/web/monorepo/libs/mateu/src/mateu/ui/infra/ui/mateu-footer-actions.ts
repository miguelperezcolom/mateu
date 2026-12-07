/**
 * A dialog's or drawer's footer drawn as an action bar (design/backoffice-components.md §B4): when
 * the footer is a row of buttons, the buttons that do not fit go into "More ▾" — primaries keep
 * their place — instead of wrapping onto a second line or running off the panel. Any other footer
 * is not an action bar and the overlays keep rendering it as it is ({@link footerButtonsOf}).
 */
import { css, html, LitElement, nothing, PropertyValues } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import type Component from '@mateu/shared/apiClients/dtos/Component'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import type Button from '@mateu/shared/apiClients/dtos/componentmetadata/Button'
import { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { renderComponent } from '@infra/ui/renderers/renderComponent.ts'
import { pressButton } from '@infra/ui/renderers/buttonRenderer.ts'
import { ActionBarFit, actionScopeOf, elementOverflows } from '@infra/ui/actionBar.ts'
import { actionMenuTemplate } from '@infra/ui/mateu-action-menu.ts'
import { actionState, type ActionNode } from '@infra/ui/actionTree.ts'
import { chromeText } from '@infra/ui/chromeTexts.ts'

const isButton = (c: Component | undefined): c is ClientSideComponent =>
    !!c && c.type === ComponentType.ClientSide && (c as ClientSideComponent).metadata?.type === 'Button'

/** The buttons of a footer that is a row of buttons (two or more), else null. */
export const footerButtonsOf = (footer: Component | undefined): ClientSideComponent[] | null => {
    if (!footer || footer.type !== ComponentType.ClientSide) return null
    const row = footer as ClientSideComponent
    if (row.metadata?.type !== 'HorizontalLayout') return null
    const children = row.children ?? []
    return children.length >= 2 && children.every(isButton) ? children as ClientSideComponent[] : null
}

@customElement('mateu-footer-actions')
export class MateuFooterActions extends LitElement {
    @property({ attribute: false }) buttons: ClientSideComponent[] = []
    @property({ attribute: false }) baseUrl: string | undefined
    @property({ attribute: false }) state: Record<string, unknown> = {}
    @property({ attribute: false }) data: Record<string, unknown> = {}
    @property({ attribute: false }) appState: Record<string, unknown> = {}
    @property({ attribute: false }) appData: Record<string, unknown> = {}

    private readonly fit = new ActionBarFit()
    private shown = 0
    private ro?: ResizeObserver
    /** Watches the buttons themselves: they take their width only once their own elements upgrade
     *  and render, after this bar measured — so a bar that fitted when measured is measured again. */
    private itemsRo?: ResizeObserver

    connectedCallback() {
        super.connectedCallback()
        if (typeof ResizeObserver !== 'undefined') {
            this.ro = new ResizeObserver(() => { if (this.fit.reset()) this.requestUpdate() })
            this.ro.observe(this)
            this.itemsRo = new ResizeObserver(() => this.measure())
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.ro?.disconnect()
        this.itemsRo?.disconnect()
    }

    protected updated(changed: PropertyValues) {
        if (changed.has('buttons') && this.fit.reset()) {
            this.requestUpdate()
            return
        }
        const bar = this.renderRoot.querySelector('.bar') as HTMLElement | null
        if (bar && this.itemsRo) {
            this.itemsRo.disconnect()
            for (const item of bar.children) this.itemsRo.observe(item)
        }
        this.measure()
    }

    /** One slot fewer while the bar overflows (only ever shrinks; a wider panel resets it). */
    private measure() {
        const bar = this.renderRoot.querySelector('.bar') as HTMLElement | null
        if (bar && this.fit.shrink(elementOverflows(bar, this), this.shown)) this.requestUpdate()
    }

    render() {
        const scope = actionScopeOf(this)
        const nodes = this.buttons.map(b => b.metadata as unknown as ActionNode)
        const visible = this.buttons.filter((_, i) => actionState(nodes[i], scope).visible)
        this.shown = visible.length
        const { inline, overflow } = this.fit.split(visible.map(b => b.metadata as unknown as ActionNode), scope)
        const byNode = new Map(visible.map(b => [b.metadata as unknown, b]))
        return html`<div class="bar">
            ${inline.map(node => renderComponent(this, byNode.get(node)!, this.baseUrl, this.state, this.data, this.appState, this.appData))}
            ${overflow.length ? actionMenuTemplate({
                label: chromeText('more'), trigger: 'more', items: overflow, scope, testId: 'footer-more',
                pick: (node, confirmed) => pressButton(this, node as unknown as Button, confirmed),
            }) : nothing}
        </div>`
    }

    static styles = css`
        :host { display: block; min-width: 0; }
        .bar { display: flex; flex-wrap: nowrap; justify-content: flex-end; align-items: center; gap: var(--lumo-space-s, 0.5rem); min-width: 0; }
        /* items keep their own width: squeezed, a menu bar hides its "More" in its own overflow */
        .bar > * { flex: none; }
    `
}

declare global {
    interface HTMLElementTagNameMap { 'mateu-footer-actions': MateuFooterActions }
}
