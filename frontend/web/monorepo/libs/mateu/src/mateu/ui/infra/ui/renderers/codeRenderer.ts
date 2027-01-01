import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent"
import Code from "@mateu/shared/apiClients/dtos/componentmetadata/Code"
import { html, nothing } from "lit"
import "@infra/ui/mateu-code.ts"

/** The text goes as it is: a `${…}` in the code is code, never a template of ours. */
export const renderCode = (component: ClientSideComponent) => {
    const metadata = component.metadata as Code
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
            style="${component.style ?? ''}" class="${component.cssClasses ?? ''}"
            slot="${component.slot ?? nothing}"></mateu-code>`
}
