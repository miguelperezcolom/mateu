import { html, LitElement, nothing } from "lit";
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import MessageInput from "@mateu/shared/apiClients/dtos/componentmetadata/MessageInput";
import MessageList from "@mateu/shared/apiClients/dtos/componentmetadata/MessageList";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { filledMarkdown } from "@infra/ui/renderers/markdownRenderer.ts";
import '@infra/ui/mateu-conversation'

/** A list that says something only <mateu-conversation> draws: the design system's own list keeps the rest. */
export const isConversation = (metadata: MessageList | undefined): boolean =>
    !!metadata && (!!metadata.input || !!metadata.emptyText
        || !!metadata.items?.some(item => item.mine || item.writing || item.content?.length || item.actions?.length))

/** An input that says something only <mateu-message-box> has. */
export const isMessageBox = (metadata: MessageInput | undefined): boolean =>
    !!metadata && !!(metadata.attachments || metadata.busy || metadata.stopActionId || metadata.placeholder || metadata.text)

const saysHeight = (style: string | undefined) => /(^|;)\s*(block-size|height)\s*:/i.test(style ?? '')

export const renderConversation = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined,
                                   state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as MessageList
    // only what is being written takes the page's values: a message somebody wrote is what it says
    const items = (metadata.items ?? []).map(item => item.writing
        ? { ...item, text: filledMarkdown(item.text, { state, data, appState, appData }) ?? '' } : item)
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
