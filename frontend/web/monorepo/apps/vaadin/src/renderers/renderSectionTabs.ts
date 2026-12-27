import { html, type TemplateResult } from "lit"
import { live } from "lit/directives/live.js"
import "@vaadin/tabs"

/**
 * A page's parts as tabs under its title (mateu-content-header's renderSectionTabs hook). The strip
 * stands in for the server's answer: what it shows as selected is always what the server says is.
 */
export const renderVaadinSectionTabs = (labels: string[], selected: number, onSelect: (index: number, event: Event) => void, ariaLabel: string): TemplateResult => html`
    <vaadin-tabs aria-label="${ariaLabel}" .selected="${live(selected)}"
                 @selected-changed="${(e: CustomEvent<{ value: number }>) => {
                     const index = e.detail.value
                     if (typeof index === 'number' && index >= 0 && index !== selected) onSelect(index, e)
                 }}">
        ${labels.map(label => html`<vaadin-tab>${label}</vaadin-tab>`)}
    </vaadin-tabs>`
