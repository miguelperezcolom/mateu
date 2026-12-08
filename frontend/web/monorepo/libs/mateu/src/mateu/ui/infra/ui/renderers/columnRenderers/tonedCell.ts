import { html, nothing, type TemplateResult } from "lit";
import { icon } from "@infra/ui/renderers/neutralIcon.ts";
import type { CellIcon, Tone } from "@infra/ui/toneRules.ts";

/**
 * Listing cells by value and by rule (wave 1 §2), drawn with the design system's tokens (Lumo
 * names; the Aura bridge maps them): the text colour of a tone, an icon by value in its tone, and a
 * cell's content wrapped in its tone. What to draw is decided by toneRules.ts.
 */

/** The text colour a tone paints a cell's value in (the value stays readable: never colour alone). */
export const toneTextColor = (tone: Tone): string => {
    switch (tone) {
        case 'success': return 'var(--lumo-success-text-color, #18794e)' // design-token-ok: fallback
        case 'warning': return 'var(--lumo-warning-text-color, #8a5a00)' // design-token-ok: fallback
        case 'danger': return 'var(--lumo-error-text-color, #c4161c)' // design-token-ok: fallback
        case 'info': return 'var(--lumo-primary-text-color, #0b5cad)' // design-token-ok: fallback
        default: return 'var(--lumo-secondary-text-color, #5f6b7a)' // design-token-ok: fallback
    }
}

/** An icon by value: the icon in its tone, its label as accessible name and tooltip. */
export const renderValueIcon = (cell: CellIcon, withLabel = false): TemplateResult => html`
    <span class="mateu-value-icon" data-tone="${cell.tone ?? nothing}" title="${cell.label}"
          style="display: inline-flex; align-items: center; gap: 0.35em; max-width: 100%; overflow: hidden; color: ${cell.tone ? toneTextColor(cell.tone) : 'inherit'};">
        <span role="img" aria-label="${cell.label}" style="display: inline-flex;">${icon(cell.icon, 'width: var(--lumo-icon-size-s, 1.1em); height: var(--lumo-icon-size-s, 1.1em); flex-shrink: 0;')}</span>
        ${withLabel ? html`<span aria-hidden="true" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${cell.label}</span>` : nothing}
    </span>`

/** A cell's content drawn in its tone (display: contents keeps the cell's own layout). */
export const withCellTone = <T>(content: T, tone: Tone | null): T | TemplateResult =>
    tone ? html`<span class="mateu-cell-tone" data-tone="${tone}" style="display: contents; color: ${toneTextColor(tone)};">${content}</span>` : content
