import { html, LitElement, nothing } from "lit"
import { repeat } from "lit/directives/repeat.js"
import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent"
import Code from "@mateu/shared/apiClients/dtos/componentmetadata/Code"
import { noteKeys } from "@infra/ui/codeText.ts"
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts"
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts"
import "@infra/ui/mateu-code.ts"

/**
 * The text goes as it is: a `${…}` in the code is code, never a template of ours. What the notes hold is the
 * page's, each in a slot with a name of its own, so a field being written in one is not drawn again with the code.
 */
export const renderCode = (container: LitElement, component: ClientSideComponent, baseUrl: string | undefined,
                           state: ComponentState, data: ComponentData, appState: ComponentState, appData: ComponentData) => {
    const metadata = component.metadata as Code
    const notes = noteKeys(metadata.notes ?? [])
    return html`<mateu-code
            id="${component.id ?? nothing}"
            .code="${metadata.code ?? ''}"
            .language="${metadata.language}"
            .fileName="${metadata.fileName}"
            .previous="${metadata.before ?? undefined}"
            .lineNumbers="${metadata.lineNumbers === true}"
            .firstLine="${metadata.firstLine ?? 1}"
            ?wrapLines="${metadata.wrapLines === true}"
            .lineActionId="${metadata.lineActionId}"
            .sideBySide="${metadata.sideBySide === true}"
            .notes="${notes.map(({ key, line, endLine, side, drawn }) => ({ key, line, endLine, side, drawn }))}"
            style="${component.style ?? ''}" class="${component.cssClasses ?? ''}"
            slot="${component.slot ?? nothing}">${repeat(notes.filter(note => note.drawn), note => note.key, note => html`<div
                slot="${note.key}">${renderComponent(container, note.content as never, baseUrl, state, data, appState, appData)}</div>`)}</mateu-code>`
}
