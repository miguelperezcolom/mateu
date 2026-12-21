import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Popover from "@mateu/shared/apiClients/dtos/componentmetadata/Popover";
import { html, LitElement, nothing } from "lit";
import { popoverRenderer } from "@vaadin/popover/lit"
import "@vaadin/popover";
import { chromeText } from "@infra/ui/chromeTexts.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";

// One id per popover, stable across re-renders: the old fixed "show-notifications" id made every
// popover on a page open the first one's content.
const popoverIds = new WeakMap<object, string>()
let popoverSeq = 0
const popoverIdOf = (component: ClientSideComponent) => {
    if (component.id && component.id !== 'fieldId') return 'mateu-popover-' + component.id
    let id = popoverIds.get(component)
    if (!id) { id = 'mateu-popover-' + (++popoverSeq); popoverIds.set(component, id) }
    return id
}

// wrapped components that take keyboard focus themselves: their popover trigger needs no tabindex
const FOCUSABLE_WRAPPED = new Set(['Button', 'Anchor', 'Link', 'MenuBar', 'FormField'])
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"]), vaadin-button, vaadin-menu-bar'

/** What takes focus for the popover's trigger: the wrapper itself when it has a tabindex, else its first focusable. */
const triggerFocusOf = (trigger: HTMLElement | null | undefined): HTMLElement | null =>
    !trigger ? null : trigger.hasAttribute('tabindex') ? trigger : trigger.querySelector<HTMLElement>(FOCUSABLE)

/**
 * After the popover closed (Esc, a click outside), focus goes back to its trigger: vaadin-popover
 * restores it to the wrapper div, which a wrapped button leaves unfocusable — focus fell to <body>.
 */
const returnFocusToTrigger = (e: Event) => {
    const popover = e.currentTarget as HTMLElement & { target?: HTMLElement }
    setTimeout(() => {
        // the focus is lost (on <body>) or still on the closed popover, which is about to drop it
        const path: Element[] = []
        for (let a: Element | null | undefined = document.activeElement; a; a = a.shadowRoot?.activeElement) path.push(a)
        const lost = path.length === 0 || path[0] === document.body || path.includes(popover)
        if (lost) triggerFocusOf(popover.target)?.focus()
    })
}

/** A non-focusable trigger (badge, icon, text) opens its click popover from the keyboard too. */
const openOnKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    if (e.target !== e.currentTarget) return
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).click()
}

export const renderPopover = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as Popover
    const id = popoverIdOf(component)
    // trigger = hover: read-only details (a rate breakdown) open on hover AND focus (keyboard),
    // non-modal; the default click popover stays modal
    const hover = metadata.trigger === 'hover'
    // a click trigger that cannot take focus itself (a badge, an icon, a text) is made a button
    // (an icon has no text of its own to name that button)
    const wrappedType = String((metadata.wrapped as ClientSideComponent | undefined)?.metadata?.type ?? '')
    const keyboardTrigger = !hover && !FOCUSABLE_WRAPPED.has(wrappedType)
    return html`
        <div id="${id}" slot="${component.slot??nothing}" tabindex="${hover || keyboardTrigger ? '0' : nothing}"
             role="${keyboardTrigger ? 'button' : nothing}" aria-haspopup="${keyboardTrigger ? 'dialog' : nothing}"
             aria-label="${keyboardTrigger && wrappedType === 'Icon' ? chromeText('popoverDetails') : nothing}"
             @keydown="${keyboardTrigger ? openOnKey : nothing}"
             style="${hover ? 'display: inline-block; cursor: help; text-decoration: underline dotted; text-underline-offset: 3px;' : nothing}">${renderComponent(container, metadata.wrapped, baseUrl, state, data, appState, appData)}</div>
        <vaadin-popover
                for="${id}"
                .trigger="${hover ? ['hover', 'focus'] : ['click']}"
                theme="${hover ? 'arrow' : 'arrow no-padding'}"
                ?modal="${!hover}"
                @closed="${returnFocusToTrigger}"
                accessible-name="${chromeText('popoverDetails')}"
                content-width="300px"
                position="bottom"
                ${popoverRenderer(() => html`${renderComponent(container, metadata.content, baseUrl, state, data, appState, appData)}`, [])}
                style="${component.style}" class="${component.cssClasses}"
        ></vaadin-popover>
    `
}
