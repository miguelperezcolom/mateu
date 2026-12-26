import { css, html, LitElement, type TemplateResult } from 'lit'
import { chromeText } from '../../chromeTexts.ts'
import type { CellView } from '../../deferredColumns.ts'

/**
 * A cell of a column that loads after the rows (the Lit renderers: Vaadin, Aura). While it loads:
 * one skeleton line, shown only after 400 ms so a quick answer does not flicker, keeping the row's
 * height; failed: "—" with a Retry icon; refused: "—", "Not available." as its tooltip, no Retry;
 * stale: "—" with a Reload. The value goes through the column's own cell renderer.
 */
export function renderDeferredCell(view: CellView, renderValue: (value: unknown) => unknown,
    retry: () => void, reload: () => void): TemplateResult | unknown {
    if (view.kind === 'value') return renderValue(view.value)
    if (view.kind === 'loading') {
        return html`<mateu-cell-loading role="status" aria-busy="true" aria-label="${chromeText('cellLoading')}"></mateu-cell-loading>`
    }
    if (view.kind === 'refused') {
        return html`<span style="${MISSING_STYLE}" title="${chromeText('partNotAvailable')}">—</span>`
    }
    const stale = view.kind === 'stale'
    const label = stale ? chromeText('partStale') : chromeText('cellFailed')
    return html`<span style="${MISSING_STYLE}" title="${stale ? label : view.message}">—<button type="button"
        style="${RETRY_STYLE}" aria-label="${label}" title="${label}" data-testid="cell-retry"
        @click="${(e: Event) => { e.stopPropagation(); if (stale) reload(); else retry() }}">↻</button></span>`
}

/**
 * One skeleton line for a cell, drawn only after 400 ms (a quick answer never flickers), with its
 * own styles: grid cells live in the listing's shadow root, where page styles do not reach.
 */
export class MateuCellLoading extends LitElement {
    static styles = css`
        :host { display: block; width: 100%; opacity: 0; animation: appear 0s linear .4s forwards; }
        .bone { height: .9em; width: 70%; border-radius: var(--lumo-border-radius-s, 4px);
            background: linear-gradient(90deg, var(--lumo-contrast-10pct, rgba(0,0,0,.08)) 25%,
                var(--lumo-contrast-5pct, rgba(0,0,0,.04)) 37%, var(--lumo-contrast-10pct, rgba(0,0,0,.08)) 63%);
            background-size: 400% 100%; animation: shimmer 1.4s ease infinite; }
        @keyframes appear { to { opacity: 1; } }
        @keyframes shimmer { 0% { background-position: 100% 50%; } 100% { background-position: 0 50%; } }
        @media (prefers-reduced-motion: reduce) { .bone { animation: none; } }
    `
    render() {
        return html`<div class="bone" aria-hidden="true"></div>`
    }
}
if (typeof customElements !== 'undefined' && !customElements.get('mateu-cell-loading')) {
    customElements.define('mateu-cell-loading', MateuCellLoading)
}

const MISSING_STYLE = 'color: var(--lumo-secondary-text-color, #666); display: inline-flex; align-items: center; gap: .25rem;'
const RETRY_STYLE = 'border: none; background: none; cursor: pointer; padding: 0 .25rem; color: var(--lumo-primary-text-color, #0b5cad); font: inherit; line-height: 1;'
