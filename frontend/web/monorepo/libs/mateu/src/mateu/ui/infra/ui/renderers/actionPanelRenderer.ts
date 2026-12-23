import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import ActionPanel from "@mateu/shared/apiClients/dtos/componentmetadata/ActionPanel";
import { html, nothing } from "lit";
import "@infra/ui/mateu-action-panel.ts";
import "@infra/ui/mateu-link-cloud.ts";

export const renderActionPanel = (component: ClientSideComponent) => (component.metadata as ActionPanel)?.inline
    ? renderLinkCloud(component)
    : html`
    <mateu-action-panel
            .panel="${component.metadata as ActionPanel}"
            style="${component.style??nothing}"
            class="${component.cssClasses??nothing}"
            slot="${component.slot??nothing}"
    ></mateu-action-panel>
`

/** An inline ActionPanel: the link cloud drawn in the page. */
const renderLinkCloud = (component: ClientSideComponent) => html`
    <mateu-link-cloud
            .panel="${component.metadata as ActionPanel}"
            style="${component.style??nothing}"
            class="${component.cssClasses??nothing}"
            slot="${component.slot??nothing}"
    ></mateu-link-cloud>
`
