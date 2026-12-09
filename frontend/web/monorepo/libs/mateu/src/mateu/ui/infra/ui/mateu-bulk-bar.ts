/**
 * The bulk bar (design/backoffice-components.md §4): "{n} selected · [actions] · Clear selection",
 * drawn just above the rows of a grid field or a listing and only while some rows are selected.
 * Its actions are action-tree nodes (actionTree.ts): their enablement, reason and confirmation see
 * the selection of THIS grid/listing (the owner hands the scope); a group is a menu button; what
 * does not fit goes into "More ▾" (actionBar.ts). The buttons are the renderer's own toolbar
 * buttons (`renderToolbarButton`) and menus (`renderActionMenu`), so a design system draws them.
 *
 * Accessibility: a `role="toolbar"` named "Actions on the selected rows"; ←/→ (Home/End) move
 * between its controls; the count is announced politely whenever it changes; "Clear selection"
 * hands the focus back to the owner (`returnFocus`), since the bar disappears with the selection.
 */
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit'
import { customElement, property } from 'lit/decorators.js'
import type Button from '@mateu/shared/apiClients/dtos/componentmetadata/Button'
import { actionState, type ActionNode, type ActionScope } from '@infra/ui/actionTree.ts'
import { ActionBarFit, elementOverflows, runActionItem } from '@infra/ui/actionBar.ts'
import { actionMenuTemplate } from '@infra/ui/mateu-action-menu.ts'
import { componentRenderer } from '@infra/ui/renderers/ComponentRenderer.ts'
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'
import { announce } from '@infra/a11y/announcer.ts'
import { bulkBarShown } from '@infra/ui/bulkBar.ts'

/** The controls of a bar, in order, that ←/→ move between. */
const FOCUSABLE = 'vaadin-button, vaadin-menu-bar, button, mateu-action-menu, [role="button"]'

@customElement('mateu-bulk-bar')
export class MateuBulkBar extends LitElement {
    /** The bulk actions (wire Buttons: a Button with `children` is a menu). */
    @property({ attribute: false }) buttons: Button[] = []
    /** What the actions' expressions see, `selection` = the owner's selected rows. */
    @property({ attribute: false }) scope: ActionScope = {}
    /** Runs a picked action: enabled, its `confirm` already answered (`confirmed`). */
    @property({ attribute: false }) press?: (button: Button, confirmed: boolean, from: HTMLElement, event?: Event) => void
    /** Empties the owner's selection. */
    @property({ attribute: false }) clear?: () => void
    /** Where the focus goes once "Clear selection" emptied the selection (the bar is gone then). */
    @property({ attribute: false }) returnFocus?: () => void
    /** A label template resolved against the owner's state (`${state.x}`). */
    @property({ attribute: false }) evalLabel: (raw: string) => string = raw => raw ?? ''

    private readonly fit = new ActionBarFit()
    private shown = 0
    private lastCount = 0
    private ro?: ResizeObserver

    private get count(): number {
        return Array.isArray(this.scope?.selection) ? (this.scope.selection as unknown[]).length : 0
    }

    connectedCallback() {
        super.connectedCallback()
        if (typeof ResizeObserver !== 'undefined') {
            this.ro = new ResizeObserver(() => { if (this.fit.reset()) this.requestUpdate() })
            this.ro.observe(this)
        }
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        this.ro?.disconnect()
    }

    protected willUpdate(changed: PropertyValues) {
        if (changed.has('buttons')) this.fit.reset()
    }

    protected updated() {
        const count = this.count
        if (count !== this.lastCount) {
            // the count is news only once the bar is (or was) there: no "0 selected" on a fresh page
            announce(chromeTextf('bulkSelected', { count }))
            this.lastCount = count
        }
        const bar = this.renderRoot.querySelector('.bar') as HTMLElement | null
        if (bar && this.fit.shrink(elementOverflows(bar, this), this.shown)) this.requestUpdate()
    }

    private run(button: Button, from: HTMLElement, event?: Event) {
        runActionItem(button as unknown as ActionNode, this.scope, confirmed => this.press?.(button, confirmed, from, event))
    }

    private onClear = () => {
        this.clear?.()
        this.returnFocus?.()
    }

    /** ←/→, Home/End move between the bar's controls (a toolbar's keyboard model). */
    private onKey = (e: KeyboardEvent) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
        const items = [...this.renderRoot.querySelectorAll<HTMLElement>(FOCUSABLE)]
            .filter(el => !el.closest('[role="menu"]'))
        if (!items.length) return
        const active = (this.renderRoot as ShadowRoot).activeElement as HTMLElement | null
        const at = items.findIndex(el => el === active || el.contains(active))
        if (at < 0) return
        // a menu bar handles its own arrows when open; ←/→ inside a closed one leaves it
        e.preventDefault()
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1
            : (at + (e.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length
        items[next]?.focus()
    }

    private renderButton(button: Button): TemplateResult | typeof nothing {
        const own = actionState(button as unknown as ActionNode, this.scope)
        if (!own.visible) return nothing
        if (button.children?.length) {
            return actionMenuTemplate({
                label: this.evalLabel(button.label), trigger: 'label', items: button.children as unknown as ActionNode[],
                scope: this.scope, theme: button.buttonStyle, testId: 'bulk-menu-' + (button.actionId || button.label || ''),
                pick: (node, confirmed, from) => this.press?.(node as unknown as Button, confirmed, from),
            })
        }
        const shown = own.enabled ? button : { ...button, disabled: true }
        const label = this.evalLabel(button.label)
        const custom = componentRenderer.get()?.renderToolbarButton?.(
            shown, label, (e?: Event) => this.run(button, (e?.currentTarget as HTMLElement) ?? this, e), { reason: own.reason })
        if (custom) return custom
        return html`<button class="bb-btn ${button.buttonStyle === 'primary' ? 'primary' : ''}"
                data-action-id="${button.id || button.actionId}"
                aria-disabled="${own.enabled ? nothing : 'true'}"
                aria-description="${own.reason ?? nothing}"
                title="${own.reason ?? nothing}"
                @click="${(e: Event) => this.run(button, e.currentTarget as HTMLElement, e)}"
        >${label}</button>`
    }

    private renderClear(): TemplateResult {
        const label = chromeText('bulkClearSelection')
        const custom = componentRenderer.get()?.renderToolbarButton?.(
            { id: 'bulk-clear-selection', buttonStyle: 'tertiary' }, label, () => this.onClear())
        return custom ?? html`<button class="bb-btn tertiary" data-action-id="bulk-clear-selection"
                @click="${this.onClear}">${label}</button>`
    }

    render() {
        const count = this.count
        const visible = this.buttons.filter(b => actionState(b as unknown as ActionNode, this.scope).visible)
        this.toggleAttribute('hidden', !bulkBarShown(count, visible.length))
        if (!bulkBarShown(count, visible.length)) {
            this.shown = 0
            return nothing
        }
        this.shown = visible.length
        const { inline, overflow } = this.fit.split(visible as unknown as ActionNode[], this.scope)
        return html`<div class="bar" role="toolbar" aria-label="${chromeText('bulkActionsName')}" @keydown="${this.onKey}">
            <span class="count">${chromeTextf('bulkSelected', { count })}</span>
            <span class="actions">
                ${(inline as unknown as Button[]).map(b => this.renderButton(b))}
                ${overflow.length ? actionMenuTemplate({
                    label: chromeText('more'), trigger: 'more', items: overflow, scope: this.scope, testId: 'bulk-more',
                    pick: (node, confirmed, from) => this.press?.(node as unknown as Button, confirmed, from),
                }) : nothing}
            </span>
            ${this.renderClear()}
        </div>`
    }

    static styles = css`
        :host { display: block; min-width: 0; }
        :host([hidden]) { display: none; }
        .bar {
            display: flex; flex-wrap: nowrap; align-items: center; gap: var(--lumo-space-s, .5rem);
            min-width: 0; box-sizing: border-box;
            padding: var(--lumo-space-xs, .25rem) var(--lumo-space-s, .5rem);
            margin-bottom: var(--lumo-space-xs, .25rem);
            background: var(--lumo-primary-color-10pct, rgba(22, 118, 243, .1));
            border-radius: var(--lumo-border-radius-m, 6px);
            color: var(--lumo-body-text-color, inherit);
            font-size: var(--lumo-font-size-s, .875rem);
        }
        .count { font-weight: 600; white-space: nowrap; flex: none; padding-inline-end: var(--lumo-space-xs, .25rem); }
        /* nothing shrinks: a bar that does not fit overflows (measured), and the rest goes into "More ▾" */
        .actions { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--lumo-space-s, .5rem); }
        .bar > *, .actions > * { flex: none; }
        .bar > :last-child { margin-inline-start: auto; }
        .bb-btn {
            font: inherit; font-weight: 500; cursor: pointer; white-space: nowrap;
            padding: .35em .8em; border-radius: var(--lumo-border-radius-m, 6px);
            border: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.2));
            background: var(--lumo-base-color, #fff); color: var(--lumo-primary-text-color, #1676f3);
        }
        .bb-btn.primary { background: var(--lumo-primary-color, #1676f3); color: var(--lumo-primary-contrast-color, #fff); border-color: transparent; }
        .bb-btn.tertiary { background: transparent; border-color: transparent; }
        .bb-btn[aria-disabled="true"] { opacity: .55; cursor: default; }
        .bb-btn:focus-visible { outline: 2px solid var(--lumo-primary-color, #1676f3); outline-offset: 2px; }
    `
}

declare global {
    interface HTMLElementTagNameMap { 'mateu-bulk-bar': MateuBulkBar }
}
