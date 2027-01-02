// Pure: shared by every renderer (conformance/client/markdown-values.json).
import { templateText } from './interpolation.ts'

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
