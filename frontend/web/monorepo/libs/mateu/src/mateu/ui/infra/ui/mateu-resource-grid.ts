import { css, html, LitElement, nothing, PropertyValues } from "lit";
import { customElement, property, state } from 'lit/decorators.js';
import ResourceItem from "@mateu/shared/apiClients/dtos/componentmetadata/ResourceItem";
import { chipStyles } from "@infra/ui/uxShared.ts";
import { onActivate } from '@infra/a11y/activate.ts';
import { PickRevert } from './pickRevert'
import { activatableFocusStyles } from '@infra/a11y/focusStyles.ts';

/**
 * Availability/selection grid (e.g. room picker): cards with a big title, muted subtitle, a status
 * chip and an optional colored note. Disabled cards are dimmed and unclickable; the recommended one
 * gets an accent border and a floating mini-tag; clicking an enabled card selects it locally
 * (seeded from the wire `selected` flags) and dispatches the component actionId with the item id.
 * Up to `columns` columns (fewer where a card would be too narrow to read), as many as fit otherwise. DS-neutral, dark-mode aware.
 */
@customElement('mateu-resource-grid')
export class MateuResourceGrid extends LitElement {

    @property() actionId: string | undefined
    @property({ type: Number }) columns = 0
    @property() recommendedLabel: string | undefined
    @property({ type: Array }) items: ResourceItem[] = []

    @state() private selectedId: string | undefined
    private readonly pick = new PickRevert(this)

    static styles = [chipStyles, activatableFocusStyles, css`
        /* explicit line-height: inside a form field wrapper the inherited one is the 44px
           field height, which blows up every text row */
        :host { display: block; width: 100%; line-height: var(--lumo-line-height-m, 1.4); }
        .grid { display: grid; gap: .7rem; }
        .cell {
            position: relative;
            display: flex; flex-direction: column; align-items: flex-start; gap: .15rem;
            padding: .55rem .7rem; cursor: pointer;
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            border-radius: var(--lumo-border-radius-l, 12px);
            background: var(--lumo-base-color, transparent);
            transition: border-color .15s ease, background .15s ease;
            min-width: 0;
        }
        .cell:hover { border-color: var(--lumo-contrast-30pct, rgba(0,0,0,.25)); }
        .cell.disabled { opacity: .5; cursor: default; pointer-events: none; }
        .cell.recommended { border-color: var(--lumo-primary-color, #1a73e8); }
        .cell.selected {
            border-color: var(--lumo-primary-color, #1a73e8);
            background: var(--lumo-primary-color-10pct, rgba(26,115,232,.08));
        }
        /* a status chip's tint laid over the selected card's tint fell under 4.5:1 for its ink
           (axe, /resource-grid-demo, 2026-11-08): on the selected card the chip sits on the page's
           own surface */
        .cell.selected .chip { background-color: var(--lumo-base-color, #fff); }
        .tag {
            position: absolute; top: -.55rem; left: .6rem;
            font-size: .55rem; font-weight: 600; letter-spacing: .04em;
            line-height: 1.5;
            padding: 0 .4rem; border-radius: 999px;
            background: var(--lumo-primary-color, #1a73e8);
            color: var(--lumo-primary-contrast-color, #fff);
            white-space: nowrap;
        }
        .title {
            font-size: var(--lumo-font-size-m, 1rem); font-weight: 700;
            color: var(--lumo-body-text-color, #111);
            max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .subtitle {
            font-size: var(--lumo-font-size-xs, .75rem); color: var(--lumo-secondary-text-color, #888);
            max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .note {
            display: flex; align-items: center; gap: .3rem;
            font-size: var(--lumo-font-size-xs, .75rem);
            max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .note .dot { width: .45rem; height: .45rem; border-radius: 50%; flex: 0 0 auto; background: currentColor; }
        .note, .note.normal { color: var(--lumo-primary-text-color, #1a73e8); }
        .note.success { color: var(--lumo-success-text-color, #1a7f37); }
        .note.warning { color: var(--lumo-warning-text-color, #b45309); }
        .note.error { color: var(--lumo-error-text-color, #c5221f); }
        .note.contrast { color: var(--lumo-contrast-80pct, #333); }
    `]

    protected willUpdate(changed: PropertyValues) {
        if (changed.has('items')) {
            this.selectedId = this.items.find(item => item.selected)?.id
        }
    }

    private select(item: ResourceItem) {
        if (item.disabled) return
        const before = this.selectedId
        this.selectedId = item.id
        if (!this.actionId) return
        this.pick.picking(this.actionId, () => { this.selectedId = before })
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: this.actionId, parameters: { _item: item.id } },
            bubbles: true,
            composed: true
        }))
    }

    render() {
        const gridStyle = this.columns > 0
            ? `grid-template-columns: repeat(auto-fill, minmax(max(min(7.5rem, 100%), (100% - ${this.columns - 1} * .7rem) / ${this.columns}), 1fr));`
            // (two on a phone, where 11rem left one card per row)
            : 'grid-template-columns: repeat(auto-fill, minmax(min(11rem, max(8.5rem, (100% - .7rem) / 2)), 1fr));'
        return html`
            <div class="grid" style="${gridStyle}">
                ${this.items.map(item => html`
                    <div role="button" tabindex="${item.disabled ? -1 : 0}" aria-disabled="${item.disabled ? 'true' : nothing}" aria-pressed="${item.id === this.selectedId ? 'true' : 'false'}" class="cell ${item.disabled ? 'disabled' : ''} ${item.recommended ? 'recommended' : ''} ${item.id === this.selectedId ? 'selected' : ''}"
                         @click="${() => this.select(item)}" @keydown="${onActivate(() => this.select(item))}">
                        ${item.recommended ? html`<span class="tag">${this.recommendedLabel || 'Recommended'}</span>` : nothing}
                        <span class="title">${item.title}</span>
                        ${item.subtitle ? html`<span class="subtitle">${item.subtitle}</span>` : nothing}
                        ${item.statusLabel ? html`<span class="chip ${item.statusColor ?? ''}">${item.statusLabel}</span>` : nothing}
                        ${item.note ? html`<span class="note ${item.noteColor ?? ''}"><span class="dot"></span>${item.note}</span>` : nothing}
                    </div>
                `)}
            </div>
        `
    }
}

declare global {
    interface HTMLElementTagNameMap {
        "mateu-resource-grid": MateuResourceGrid
    }
}
