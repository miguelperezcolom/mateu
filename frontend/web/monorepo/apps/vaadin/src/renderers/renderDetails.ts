import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Details from "@mateu/shared/apiClients/dtos/componentmetadata/Details";
import { html, LitElement, nothing } from "lit";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";

/** Lumo keeps a summary on one line. */
export const WRAPPING_SUMMARY = 'white-space: normal; min-width: 0; max-width: 100%;'

/**
 * Vaadin adapter Details → vaadin-details (Lumo disclosure). Lives in apps/vaadin so the core stays
 * @vaadin-free; registered by VaadinComponentRenderer's override (the core renders a native <details>).
 */
export const renderDetails = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined, state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as Details

    return html`
        <vaadin-details
                ?opened="${metadata.opened}"
                style="${component.style}"
                class="${component.cssClasses}"
                slot="${component.slot??nothing}"
        >
            <!-- a long summary takes as many lines as it needs: on one it widened its whole pane -->
            <vaadin-details-summary slot="summary" style="${WRAPPING_SUMMARY}">
            <span style="min-width: 0; overflow-wrap: anywhere;">${renderComponent(container, metadata.summary, baseUrl, state, data, appState, appData)}</span>
            </vaadin-details-summary>
            ${renderComponent(container, metadata.content, baseUrl, state, data, appState, appData)}
        </vaadin-details>
            `
}
