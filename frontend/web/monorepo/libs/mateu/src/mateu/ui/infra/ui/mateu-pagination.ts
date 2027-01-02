import { customElement, property } from "lit/decorators.js";
import { css, html, LitElement, nothing } from "lit";
import { computePagination } from "./pagination";
import { chromeText, chromeTextf } from '@infra/ui/chromeTexts.ts'

@customElement('mateu-pagination')
export class MateuPagination extends LitElement {

    @property()
    totalElements = 0

    @property()
    pageSize = 100

    @property()
    pageNumber = 0

    /** The sizes the picker offers (listingControls.pageSizeOptions); none = no picker. */
    @property({ attribute: false })
    pageSizeOptions: number[] = []

    /** The size the listing asks for now (the picker's value); falls back to pageSize. */
    @property({ attribute: false })
    currentPageSize: number | undefined

    private pickSize(size: number) {
        this.dispatchEvent(new CustomEvent('page-size-changed', {
            bubbles: true,
            composed: true,
            detail: { size }
        }))
    }

    dispatch(page: number) {
        this.dispatchEvent(new CustomEvent('page-changed', {
            bubbles: true,
            composed: true,
            detail: { page }
        }))
    }

    render() {
        if (!this.totalElements) return nothing
        // pageNumber is 0-indexed internally; totalPages is undefined when the answer carries no
        // usable page size, and then the pager names the page without claiming a total.
        const { totalPages, currentPage, multiPage, isFirst, isLast } =
            computePagination(this.totalElements, this.pageSize, this.pageNumber)

        return html`
            <div class="bar">
                ${multiPage ? html`
                    <button class="nav" title="${chromeText('firstPage')}" aria-label="${chromeText('firstPage')}" ?disabled="${isFirst}"
                        @click="${() => this.dispatch(0)}" data-testid="page-first">«</button>
                    <button class="nav" title="${chromeText('previousPage')}" aria-label="${chromeText('previousPage')}" ?disabled="${isFirst}"
                        @click="${() => this.dispatch(currentPage - 1)}" data-testid="page-prev">‹</button>
                    <span class="page-indicator">Page ${currentPage + 1}${totalPages != undefined ? html` of ${totalPages}` : nothing}</span>
                    <button class="nav" title="${chromeText('nextPage')}" aria-label="${chromeText('nextPage')}" ?disabled="${isLast}"
                        @click="${() => this.dispatch(currentPage + 1)}" data-testid="page-next">›</button>
                    <button class="nav" title="${chromeText('lastPage')}" aria-label="${chromeText('lastPage')}" ?disabled="${isLast || totalPages == undefined}"
                        @click="${() => this.dispatch(totalPages! - 1)}" data-testid="page-last">»</button>
                    <span class="separator"></span>
                ` : nothing}
                <span class="total-count">${this.totalElements === 1 ? chromeText('paginationTotalOne') : chromeTextf('paginationTotal', { count: this.totalElements })}</span>
                ${this.renderSizePicker()}
                <slot></slot>
            </div>
        `
    }

    /** The page-size picker: shown once there are more rows than the smallest size it offers. */
    private renderSizePicker() {
        const options = this.pageSizeOptions ?? []
        if (!options.length || this.totalElements <= Math.min(...options)) return nothing
        const current = this.currentPageSize ?? this.pageSize
        // the server answers every row whatever size it is asked for: there is no size to choose
        if (current < this.totalElements && this.pageSize >= this.totalElements) return nothing
        return html`
            <label class="size-picker">
                <span>${chromeText('rowsPerPage')}</span>
                <select data-testid="page-size" aria-label="${chromeText('rowsPerPage')}"
                        @change="${(e: Event) => this.pickSize(Number((e.target as HTMLSelectElement).value))}">
                    ${options.map(size => html`<option value="${size}" ?selected="${size === current}">${size}</option>`)}
                </select>
            </label>
        `
    }

    static styles = css`
        :host {
            display: block;
            width: 100%;
            padding-block-start: var(--lumo-space-s, 0.5rem);
            box-sizing: border-box;
        }
        .bar {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: var(--lumo-space-s, 0.5rem);
        }
        /* tertiary icon button, DS-neutral */
        .nav {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            min-width: 2rem;
            height: 2rem;
            padding: 0 0.35rem;
            border: none;
            background: transparent;
            color: var(--lumo-primary-text-color, #1a73e8);
            font-size: 1.1rem;
            line-height: 1;
            border-radius: var(--lumo-border-radius-m, 6px);
            cursor: pointer;
        }
        .nav:hover:not(:disabled) { background: var(--lumo-contrast-5pct, rgba(0,0,0,.05)); }
        .nav:disabled { color: var(--lumo-disabled-text-color, #bbb); cursor: default; }
        .page-indicator {
            font-size: var(--lumo-font-size-s);
            color: var(--lumo-secondary-text-color);
            white-space: nowrap;
        }
        .total-count {
            font-size: var(--lumo-font-size-s);
            color: var(--lumo-secondary-text-color);
            white-space: nowrap;
        }
        .size-picker {
            display: inline-flex;
            align-items: center;
            gap: var(--lumo-space-xs, 0.25rem);
            margin-inline-start: auto;
            font-size: var(--lumo-font-size-s, 0.875rem);
            color: var(--lumo-secondary-text-color, #555);
            white-space: nowrap;
        }
        .size-picker select {
            font: inherit;
            color: var(--lumo-body-text-color, inherit);
            background: var(--lumo-contrast-5pct, rgba(0,0,0,.05));
            border: 1px solid var(--lumo-contrast-10pct, rgba(0,0,0,.1));
            border-radius: var(--lumo-border-radius-m, 6px);
            padding: 0.15rem 0.4rem;
            min-height: 1.75rem;
        }
        .separator {
            display: inline-block;
            width: 1px;
            height: 1.2rem;
            background-color: var(--lumo-contrast-20pct);
            align-self: center;
            margin: 0 4px;
        }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-pagination': MateuPagination
    }
}
