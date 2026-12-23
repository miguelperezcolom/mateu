import { css, html, LitElement, nothing, type TemplateResult } from 'lit'
import { customElement, property, state } from 'lit/decorators.js'
import { menuEntries, type MenuEntry } from '@infra/ui/actionTree.ts'
import { runActionItem, type ActionMenuSpec } from '@infra/ui/actionBar.ts'
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts'
import { componentRenderer } from '@infra/ui/renderers/ComponentRenderer.ts'

/**
 * A menu button over an action tree, design-system neutral: what the page header's and a listing's
 * "More ▾" (and any surface's menu) draw when the renderer does not provide its own
 * (`ComponentRenderer.renderActionMenu` — the Vaadin adapter uses vaadin-menu-bar).
 *
 * WAI-ARIA APG menu button: the trigger has `aria-haspopup="menu"` + `aria-expanded`; Enter, Space
 * and ↓ open the menu on its first item, ↑ on its last; ↑/↓ move, Home/End jump, a letter jumps to
 * the next item starting with it, → opens a submenu and ← closes it, Escape closes and gives the
 * focus back to the trigger, Tab closes. A disabled item stays focusable (`aria-disabled`) and its
 * reason is its accessible description and tooltip.
 */
@customElement('mateu-action-menu')
export class MateuActionMenu extends LitElement {

    @property({ attribute: false })
    spec?: ActionMenuSpec

    @state()
    private open = false

    /** The open submenus, by the path of the item that opened each (`"2"`, `"2.0"`). */
    @state()
    private openSub = new Set<string>()

    private onDocClick = (e: Event) => {
        if (this.open && !e.composedPath().includes(this)) this.close(false)
    }

    connectedCallback() {
        super.connectedCallback()
        document.addEventListener('click', this.onDocClick)
    }

    disconnectedCallback() {
        document.removeEventListener('click', this.onDocClick)
        super.disconnectedCallback()
    }

    private get trigger(): HTMLElement | null {
        return this.renderRoot.querySelector('.trigger')
    }

    private async openAt(which: 'first' | 'last') {
        this.open = true
        await this.updateComplete
        const top = [...this.renderRoot.querySelectorAll<HTMLElement>('.menu > [role="menuitem"]')]
        ;(which === 'first' ? top[0] : top[top.length - 1])?.focus()
    }

    close(refocus = true) {
        this.open = false
        this.openSub = new Set()
        if (refocus) this.trigger?.focus()
    }

    private onTriggerKey = (e: KeyboardEvent) => {
        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            void this.openAt('first')
        } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            void this.openAt('last')
        }
    }

    /** The items of the list `el` belongs to (its own level only). */
    private siblings(el: HTMLElement): HTMLElement[] {
        const list = el.parentElement
        return list ? [...list.children].filter((c): c is HTMLElement => (c as HTMLElement).getAttribute?.('role') === 'menuitem') : []
    }

    private onMenuKey = (e: KeyboardEvent) => {
        const current = (this.renderRoot as ShadowRoot).activeElement as HTMLElement | null
        if (!current) return
        const items = this.siblings(current)
        const at = items.indexOf(current)
        const move = (i: number) => { e.preventDefault(); items[(i + items.length) % items.length]?.focus() }
        if (e.key === 'ArrowDown') move(at + 1)
        else if (e.key === 'ArrowUp') move(at - 1)
        else if (e.key === 'Home') move(0)
        else if (e.key === 'End') move(items.length - 1)
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.close() }
        else if (e.key === 'Tab') this.close(false)
        else if (e.key === 'ArrowRight' && current.dataset.path && current.getAttribute('aria-haspopup') === 'menu') {
            e.preventDefault()
            void this.toggleSub(current.dataset.path, true)
        } else if (e.key === 'ArrowLeft') {
            const parent = current.parentElement?.closest<HTMLElement>('[data-sub]')
            if (parent) {
                e.preventDefault()
                const path = parent.dataset.sub!
                void this.toggleSub(path, false)
                this.renderRoot.querySelector<HTMLElement>(`[data-path="${path}"]`)?.focus()
            }
        } else if (e.key.length === 1 && /\S/.test(e.key)) {
            const letter = e.key.toLowerCase()
            const order = [...items.slice(at + 1), ...items.slice(0, at + 1)]
            const hit = order.find(i => (i.textContent ?? '').trim().toLowerCase().startsWith(letter))
            if (hit) { e.preventDefault(); hit.focus() }
        }
    }

    private async toggleSub(path: string, open: boolean) {
        const next = new Set(this.openSub)
        if (open) next.add(path); else next.delete(path)
        this.openSub = next
        if (open) {
            await this.updateComplete
            this.renderRoot.querySelector<HTMLElement>(`[data-sub="${path}"] > [role="menuitem"]`)?.focus()
        }
    }

    private activate(entry: Extract<MenuEntry, { kind: 'item' }>, path: string) {
        if (entry.children?.length) {
            void this.toggleSub(path, !this.openSub.has(path))
            return
        }
        const spec = this.spec
        if (!spec) return
        if (!entry.enabled) {
            runActionItem(entry.node, spec.scope, () => {})
            return
        }
        this.close()
        runActionItem(entry.node, spec.scope, confirmed => spec.pick(entry.node, confirmed, this))
    }

    private renderEntries(entries: MenuEntry[], prefix: string): TemplateResult[] {
        return entries.map((entry, i) => {
            if (entry.kind === 'separator') return html`<hr role="separator">`
            if (entry.kind === 'heading') return html`<div class="heading" role="presentation">${entry.label}</div>`
            const path = prefix ? `${prefix}.${i}` : String(i)
            const sub = !!entry.children?.length
            const expanded = this.openSub.has(path)
            return html`
                <div role="menuitem" tabindex="-1" class="item ${entry.enabled ? '' : 'disabled'} ${entry.node?.populated ? 'populated' : ''}"
                     data-path="${path}"
                     data-action-id="${entry.actionId ?? nothing}"
                     aria-disabled="${entry.enabled ? nothing : 'true'}"
                     aria-description="${entry.reason ?? nothing}"
                     title="${entry.reason ?? nothing}"
                     aria-haspopup="${sub ? 'menu' : nothing}"
                     aria-expanded="${sub ? String(expanded) : nothing}"
                     @click="${(e: Event) => { e.stopPropagation(); this.activate(entry, path) }}"
                     @keydown="${(e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.activate(entry, path) } }}"
                >${entry.label}${sub ? html`<span aria-hidden="true" class="chevron">›</span>` : nothing}</div>
                ${sub && expanded ? html`<div role="menu" class="submenu" data-sub="${path}" aria-label="${entry.label}">${this.renderEntries(entry.children!, path)}</div>` : nothing}`
        })
    }

    render() {
        const spec = this.spec
        if (!spec) return nothing
        const entries = menuEntries(spec.items, spec.scope)
        if (!entries.length) return nothing
        const kebab = spec.trigger === 'kebab'
        return html`
            <button class="trigger ${kebab ? 'kebab' : ''}" type="button"
                    aria-haspopup="menu" aria-expanded="${this.open}"
                    aria-label="${spec.trigger === 'label' ? nothing : spec.label}"
                    title="${spec.trigger === 'label' ? nothing : spec.label}"
                    data-testid="${spec.testId ?? nothing}"
                    @click="${(e: Event) => { e.stopPropagation(); if (this.open) this.close(false); else void this.openAt('first') }}"
                    @keydown="${this.onTriggerKey}"
            >${kebab ? '⋮' : html`${spec.label} <span aria-hidden="true">▾</span>`}</button>
            ${this.open ? html`<div class="menu" role="menu" aria-label="${spec.label}" @keydown="${this.onMenuKey}">${this.renderEntries(entries, '')}</div>` : nothing}
        `
    }

    static styles = [activatableFocusStyles, css`
        :host { position: relative; display: inline-block; }
        .trigger {
            font: inherit; font-weight: 500; cursor: pointer;
            padding: .4rem .9rem; border-radius: var(--lumo-border-radius-m, 6px);
            border: 1px solid var(--lumo-contrast-30pct, rgba(0,0,0,.25));
            background: var(--lumo-base-color, #fff); color: var(--lumo-body-text-color, #1a1a1a);
        }
        .trigger.kebab { border-color: transparent; background: transparent; padding: .2rem .5rem; font-weight: 700; }
        .menu {
            position: absolute; right: 0; top: calc(100% + .25rem); z-index: 30; min-width: 13rem;
            display: flex; flex-direction: column; padding: .25rem;
            background: var(--lumo-base-color, #fff);
            border: 1px solid var(--lumo-contrast-20pct, rgba(0,0,0,.15));
            border-radius: var(--lumo-border-radius-m, 6px);
            box-shadow: var(--lumo-box-shadow-m, 0 4px 16px rgba(0,0,0,.18));
        }
        .submenu { display: flex; flex-direction: column; padding-inline-start: .75rem; }
        .item {
            display: flex; justify-content: space-between; gap: 1rem; white-space: nowrap; cursor: pointer;
            padding: .5rem .75rem; border-radius: var(--lumo-border-radius-s, 4px);
            color: var(--lumo-body-text-color, #1a1a1a);
        }
        .item:hover:not(.disabled), .item:focus { background: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); outline: none; }
        .item:focus-visible { outline: 2px solid var(--lumo-primary-color, #1676f3); outline-offset: -2px; }
        .item.disabled { opacity: .55; cursor: default; }
        .item.populated { font-weight: 600; }
        .heading {
            padding: .35rem .75rem 0; font-size: var(--lumo-font-size-xs, .75rem); font-weight: 600;
            text-transform: uppercase; letter-spacing: .04em; color: var(--lumo-secondary-text-color, #555);
        }
        hr { border: none; border-top: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1)); margin: .25rem 0; width: 100%; }
    `]
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-action-menu': MateuActionMenu
    }
}

/** A menu button over an action tree, drawn by the renderer when it provides one, else the neutral element. */
export const actionMenuTemplate = (spec: ActionMenuSpec): TemplateResult =>
    componentRenderer.get()?.renderActionMenu?.(spec) ?? html`<mateu-action-menu .spec="${spec}"></mateu-action-menu>`
