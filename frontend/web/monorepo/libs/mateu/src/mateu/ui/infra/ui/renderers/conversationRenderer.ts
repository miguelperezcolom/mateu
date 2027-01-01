import { html, LitElement, nothing } from "lit";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import MessageInput from "@mateu/shared/apiClients/dtos/componentmetadata/MessageInput";
import MessageList from "@mateu/shared/apiClients/dtos/componentmetadata/MessageList";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { isConversation, isMessageBox, saysHeight, shownMessages } from "@infra/ui/conversationModel.ts";
import '@infra/ui/mateu-conversation'

export { isConversation, isMessageBox }

export const renderConversation = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined,
                                   state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as MessageList
    const items = shownMessages(metadata.items as never, { state, data, appState, appData }) as NonNullable<MessageList['items']>
    const draw = (child: unknown) => renderComponent(container, child as never, baseUrl, state, data, appState, appData)
    return html`
        <mateu-conversation ?sized="${saysHeight(component.style)}" class="${component.cssClasses || nothing}" slot="${component.slot ?? nothing}"
                            style="${component.style || nothing}" .items="${items}" .input="${metadata.input}" .emptyText="${metadata.emptyText}">
            ${items.map((item, index) => html`
                ${item.content?.length ? html`<div slot="content-${index}" style="display: flex; flex-direction: column; gap: .75rem; min-width: 0;">${item.content.map(child => html`<div style="min-width: 0;">${draw(child)}</div>`)}</div>` : nothing}
                ${item.actions?.length ? html`<div slot="actions-${index}" style="display: flex; flex-wrap: wrap; align-items: center; gap: .25rem;">${item.actions.map(draw)}</div>` : nothing}`)}
        </mateu-conversation>`
}

export const renderMessageBox = (component: ClientSideComponent) => {
    const metadata = component.metadata as MessageInput
    return html`
        <mateu-message-box class="${component.cssClasses || nothing}" style="${component.style || nothing}" slot="${component.slot ?? nothing}"
                           .actionId="${metadata.actionId}" .stopActionId="${metadata.stopActionId}" .placeholder="${metadata.placeholder}"
                           .written="${metadata.text}" .attachments="${!!metadata.attachments}" .busy="${!!metadata.busy}"></mateu-message-box>`
}
