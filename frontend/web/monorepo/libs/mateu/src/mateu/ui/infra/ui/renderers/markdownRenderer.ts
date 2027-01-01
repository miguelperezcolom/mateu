import ClientSideComponent from "@mateu/shared/apiClients/dtos/ClientSideComponent";
import Markdown from "@mateu/shared/apiClients/dtos/componentmetadata/Markdown";
import { html, nothing } from "lit";
import { templateText } from "@infra/ui/interpolation.ts";
import { ComponentState, ComponentData } from "@infra/ui/renderers/types.ts";

const declaresMaxWidth = (style: string | undefined) => /(^|;)\s*max-(width|inline-size)\s*:/i.test(style ?? '')

const PLACEHOLDER = /\$\{\s*(state|data|appState|appData)((?:\.[A-Za-z_]\w*)+)\s*\}/g
/** Fenced blocks (an unfinished one too) and code spans: what they say is literal. */
const CODE = /(^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|(?![\s\S]))|(`+)(?!`)[\s\S]*?[^`]\3(?!`))/m

/**
 * The values of the page in its text: `${state.answer}`, as in a Text. Not in code, where a `${…}` is part
 * of what is shown; one that names nothing stays as it was written. A value is Markdown too.
 */
export const filledMarkdown = (text: string | undefined, scopes: Record<string, unknown>): string | undefined => {
    if (!text?.includes('${')) return text
    const fill = (part: string) => part.replace(PLACEHOLDER, (written, scope: string, path: string) => {
        const value = path.slice(1).split('.').reduce<unknown>((at, key) =>
            at !== null && typeof at === 'object' && Object.hasOwn(at, key) ? (at as Record<string, unknown>)[key] : undefined, scopes[scope])
        return value === undefined ? written : value === null ? '' : templateText(value)
    })
    let out = ''
    for (let rest = text; rest;) {
        const code = CODE.exec(rest)
        if (!code) return out + fill(rest)
        out += fill(rest.slice(0, code.index)) + code[0]
        rest = rest.slice(code.index + code[0].length)
    }
    return out
}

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