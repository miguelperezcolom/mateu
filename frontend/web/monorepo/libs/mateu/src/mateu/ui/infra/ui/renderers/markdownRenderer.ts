import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Markdown from "@mateu/shared/apiClients/dtos/componentmetadata/Markdown";
import { html, nothing } from "lit";
import { filledMarkdown } from "@infra/ui/markdownFill.ts";

export { filledMarkdown }
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";

const declaresMaxWidth = (style: string | undefined) => /(^|;)\s*max-(width|inline-size)\s*:/i.test(style ?? '')

export const renderMarkdown = (component: ClientSideComponent, state?: ComponentState, data?: ComponentData,
                               appState?: ComponentState, appData?: ComponentData) => {
    const metadata = component.metadata as Markdown

    // The TEXT keeps a comfortable reading measure (~72ch, within the 45-75 chars/line guideline);
    // code blocks and tables take the whole width of what holds them (mateu-markdown's READING_STYLES).
    // It's a DEFAULT: a component that declares its own max-width (@Style) sets the width of all of it.
    const measure = declaresMaxWidth(component.style) ? 'none' : '72ch'
    return html`
        <mateu-markdown .content=${filledMarkdown(metadata.markdown, { state, data, appState, appData })}
                        style="display:block; min-width: 0; --mateu-markdown-measure: ${measure}; ${component.style ?? ''}" class="${component.cssClasses}"
                        slot="${component.slot??nothing}"></mateu-markdown>
            `
}