import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import MatrixGrid from "@mateu/shared/apiClients/dtos/componentmetadata/MatrixGrid";
import { html, nothing } from "lit";
import { requireElement } from "@infra/ui/lazyElements.ts";

/**
 * The grid gets the HOST's state: its batch edits (`<id>_edits`) and selection (`<id>_selection`)
 * live there — so they survive re-renders, travel with the host's actions and clear when the
 * server's state stops carrying them — and its id names those keys.
 */
export const renderMatrixGrid = (component: ClientSideComponent, state?: Record<string, unknown>) => {
    requireElement('mateu-matrix-grid')
    return html`
    <mateu-matrix-grid
            .grid="${component.metadata as MatrixGrid}"
            .gridId="${component.id}"
            .state="${state}"
            style="${component.style??nothing}"
            class="${component.cssClasses??nothing}"
            slot="${component.slot??nothing}"
    ></mateu-matrix-grid>
`
}
