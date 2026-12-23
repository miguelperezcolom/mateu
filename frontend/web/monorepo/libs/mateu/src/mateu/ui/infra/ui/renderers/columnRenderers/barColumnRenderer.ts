import { html, nothing } from "lit";
import { barGeometry, type BarTone } from "@infra/ui/barCell.ts";

/**
 * A `bar` cell (GridColumn dataType `bar`): a full-width track with the block at its offset — one
 * row's span on a shared axis (a trace's waterfall), a share, a progress — in the value's tone. Where
 * the block goes and what it says is barCell.ts (held to conformance/client/bar-cells.json); this
 * only draws it, with the design system's tokens (Lumo names; the Aura bridge maps them).
 */
export const barFill = (tone: BarTone | null): string => {
    switch (tone) {
        case 'success': return 'var(--lumo-success-color, #1f9d55)' // design-token-ok: fallback
        case 'warning': return 'var(--lumo-warning-color, #d48806)' // design-token-ok: fallback
        case 'danger': return 'var(--lumo-error-color, #d32f2f)' // design-token-ok: fallback
        case 'neutral': return 'var(--lumo-contrast-50pct, #8a94a3)' // design-token-ok: fallback
        default: return 'var(--lumo-primary-color, #1676f3)' // design-token-ok: fallback
    }
}

export const renderBarCell = (value: unknown) => {
    const bar = barGeometry(value)
    if (!bar) return nothing
    return html`<span class="mateu-bar-cell" role="img" aria-label="${bar.label}" title="${bar.label}" data-tone="${bar.tone ?? nothing}"
        style="position: relative; display: block; width: 100%; min-width: 4rem; height: 0.75rem; border-radius: var(--lumo-border-radius-s, 0.25rem); background: var(--lumo-contrast-10pct, rgba(0,0,0,.08));"
    ><span class="mateu-bar-block" style="position: absolute; top: 0; bottom: 0; left: ${bar.left}%; width: ${bar.width}%; min-width: 2px; border-radius: inherit; background: ${barFill(bar.tone)};"></span></span>`
}
