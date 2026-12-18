import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Tooltip from "@mateu/shared/apiClients/dtos/componentmetadata/Tooltip";
import { html, LitElement, nothing } from "lit";
import { ref } from "lit/directives/ref.js";
import "@vaadin/tooltip";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";

/**
 * Tooltip on Vaadin: a vaadin-tooltip on the wrapped component — it shows on hover AND on keyboard
 * focus, and describes the element that takes the focus (the core's native `title` did neither).
 * An icon-only button gets its accessible name from the tooltip text; a wrapped component that
 * cannot take focus (a badge, a text, an icon) is made a tab stop so the tooltip is reachable.
 */

// wrapped components that take keyboard focus themselves
const FOCUSABLE_WRAPPED = new Set(['Button', 'Anchor', 'Link', 'MenuBar', 'FormField'])
const FOCUSABLE = 'vaadin-button, button, [href], input, select, textarea, vaadin-text-field, vaadin-combo-box, vaadin-menu-bar, [tabindex]:not([tabindex="-1"])'

const tooltipIds = new WeakMap<object, string>()
let tooltipSeq = 0
const tooltipIdOf = (component: ClientSideComponent) => {
    if (component.id && component.id !== 'fieldId') return 'mateu-tooltip-' + component.id
    let id = tooltipIds.get(component)
    if (!id) { id = 'mateu-tooltip-' + (++tooltipSeq); tooltipIds.set(component, id) }
    return id
}

/** Once the wrapped content is in the DOM: the tooltip describes its focusable, and names an icon-only button. */
export const linkTooltip = (wrapper: HTMLElement, text: string) => {
    const tooltip = wrapper.querySelector(':scope > vaadin-tooltip') as (HTMLElement & { ariaTarget?: HTMLElement }) | null
    const focusable = wrapper.hasAttribute('tabindex') ? wrapper : wrapper.querySelector<HTMLElement>(FOCUSABLE)
    if (!focusable) return
    if (tooltip && tooltip.ariaTarget !== focusable) tooltip.ariaTarget = focusable
    const iconOnly = focusable.tagName === 'VAADIN-BUTTON' && !(focusable.textContent ?? '').trim()
    if (iconOnly && !focusable.hasAttribute('aria-label')) focusable.setAttribute('aria-label', text)
}

export const renderTooltip = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as Tooltip
    const text = metadata.text ?? ''
    const wrapped = renderComponent(container, metadata.wrapped, baseUrl, state, data, appState, appData)
    // no text, no tooltip: just the wrapped component
    if (!text.trim()) {
        return html`<span style="${component.style ?? nothing}" class="${component.cssClasses ?? nothing}" slot="${component.slot ?? nothing}">${wrapped}</span>`
    }
    const id = tooltipIdOf(component)
    const wrappedType = String((metadata.wrapped as ClientSideComponent | undefined)?.metadata?.type ?? '')
    const tabStop = !FOCUSABLE_WRAPPED.has(wrappedType)
    return html`<span id="${id}" class="mateu-tooltip ${component.cssClasses ?? ''}"
            style="display: inline-block; ${component.style ?? ''}" slot="${component.slot ?? nothing}"
            tabindex="${tabStop ? '0' : nothing}"
            ${ref(el => { if (el) queueMicrotask(() => linkTooltip(el as HTMLElement, text)) })}
        >${wrapped}<vaadin-tooltip for="${id}" text="${text}" position="top"></vaadin-tooltip></span>`
}
