import "@vaadin/button"
import "@vaadin/icon"
import "@vaadin/icons"
import { html, nothing, TemplateResult } from "lit"
import Button from "@mateu/shared/apiClients/dtos/componentmetadata/Button"
import { buttonTheme } from "@infra/ui/mateu-content-header"
import { chromeText } from '@infra/ui/chromeTexts.ts'
import type { ToolbarButtonExtra } from '@infra/ui/renderers/ComponentRenderer'
import "@vaadin/tooltip"

interface VButton { id?: string; actionId?: string; iconOnLeft?: string; iconOnRight?: string; disabled?: boolean }

/** Vaadin adapter toolbar button (mateu-content-header renderToolbarButton hook) — vaadin-button. */
export const renderVaadinToolbarButton = (button: unknown, label: string, onClick: (event?: Event) => void, extra?: ToolbarButtonExtra): TemplateResult => {
    const b = button as VButton
    // a disabled button says why: tooltip AND accessible description (it stays focusable, see the
    // accessibleDisabledButtons flag in vaadinElements.ts)
    const reason = b.disabled ? extra?.reason ?? undefined : undefined
    return html`
        <vaadin-button
                data-action-id="${b.id || b.actionId}"
                theme="${buttonTheme(button as Button) || nothing}"
                @click="${onClick}"
                ?disabled="${b.disabled}"
                aria-description="${reason ?? nothing}"
        >${b.iconOnLeft ? html`<vaadin-icon icon="${b.iconOnLeft}"></vaadin-icon>` : nothing}${label}${b.iconOnRight ? html`<vaadin-icon icon="${b.iconOnRight}"></vaadin-icon>` : nothing}${reason ? html`<vaadin-tooltip slot="tooltip" text="${reason}"></vaadin-tooltip>` : nothing}</vaadin-button>
    `
}

/** Vaadin adapter prev/next peer-object arrows (mateu-content-header renderPeerNav hook). */
export const renderVaadinPeerNav = (peerNav: { prevLabel?: string, prevRoute?: string, nextLabel?: string, nextRoute?: string }, navigate: (route: string) => void): TemplateResult => html`
    <div style="display: flex; gap: var(--lumo-space-xs, .25rem); align-items: center;" class="peer-nav">
        <vaadin-button theme="tertiary icon" class="peer-nav-prev" title="${peerNav.prevLabel ?? chromeText('previous')}" aria-label="${peerNav.prevLabel ?? chromeText('previous')}"
                ?disabled="${!peerNav.prevRoute}"
                @click="${() => { if (peerNav.prevRoute) navigate(peerNav.prevRoute) }}">
            <vaadin-icon icon="vaadin:angle-left"></vaadin-icon>
        </vaadin-button>
        <vaadin-button theme="tertiary icon" class="peer-nav-next" title="${peerNav.nextLabel ?? chromeText('next')}" aria-label="${peerNav.nextLabel ?? chromeText('next')}"
                ?disabled="${!peerNav.nextRoute}"
                @click="${() => { if (peerNav.nextRoute) navigate(peerNav.nextRoute) }}">
            <vaadin-icon icon="vaadin:angle-right"></vaadin-icon>
        </vaadin-button>
    </div>`
