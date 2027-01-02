/**
 * The colours of a piece of code (highlight.js, loaded when there is code on the screen). What comes back is
 * the text escaped by the library with its spans, and nothing else.
 */
type Highlighter = { getLanguage: (name: string) => unknown, highlight: (text: string, options: { language: string, ignoreIllegals: boolean }) => { value: string } }

let library: Promise<Highlighter | undefined> | undefined

const load = (): Promise<Highlighter | undefined> =>
    library ??= import('highlight.js/lib/common').then(m => m.default as unknown as Highlighter, () => {
        library = undefined // offline for a moment: the next one tries again
        return undefined
    })

/** Above this size the colours cost more than they help. */
const MOST_CHARACTERS = 500_000

/** The language a file is written in, by its name; undefined when nothing tells. */
export const languageOfFile = (fileName: string | undefined | null): string | undefined =>
    /\.([a-z0-9]+)$/i.exec(fileName ?? '')?.[1]?.toLowerCase()

/** The highlighted HTML, or undefined: no such language, too long, or the library did not load. */
export const highlighted = async (text: string, language: string | undefined | null): Promise<string | undefined> => {
    if (!language || text.length > MOST_CHARACTERS) return undefined
    const hljs = await load()
    if (!hljs?.getLanguage(language)) return undefined
    return hljs.highlight(text, { language, ignoreIllegals: true }).value
}

/** GitHub's light and dark palettes: both read at 4.5:1 on their backgrounds. */
export const CODE_COLORS = `
--mateu-code-text: #24292f; --mateu-code-background: #f6f8fa; --mateu-code-line: #d0d7de; --mateu-code-muted: #57606a; /* design-token-ok: syntax palette, checked at 4.5:1 */
--mateu-code-keyword: #cf222e; --mateu-code-string: #0a3069; --mateu-code-number: #0550ae; --mateu-code-title: #6639ba; --mateu-code-meta: #953800; /* design-token-ok: syntax palette, checked at 4.5:1 */
--mateu-code-added: #dafbe1; --mateu-code-removed: #ffebe9; /* design-token-ok: syntax palette, checked at 4.5:1 */`

export const CODE_COLORS_DARK = `
--mateu-code-text: #e6edf3; --mateu-code-background: #161b22; --mateu-code-line: #30363d; --mateu-code-muted: #9198a1; /* design-token-ok: syntax palette, checked at 4.5:1 */
--mateu-code-keyword: #ff7b72; --mateu-code-string: #a5d6ff; --mateu-code-number: #79c0ff; --mateu-code-title: #d2a8ff; --mateu-code-meta: #ffa657; /* design-token-ok: syntax palette, checked at 4.5:1 */
--mateu-code-added: #12361f; --mateu-code-removed: #4a1a1d; /* design-token-ok: syntax palette, checked at 4.5:1 */`

/** What each kind of token looks like, under `scope`. */
export const tokenStyles = (scope: string): string => `
${scope} :is(.hljs-comment, .hljs-quote) { color: var(--mateu-code-muted); font-style: italic; }
${scope} :is(.hljs-keyword, .hljs-literal, .hljs-selector-tag, .hljs-variable.language_) { color: var(--mateu-code-keyword); }
${scope} :is(.hljs-string, .hljs-regexp, .hljs-addition) { color: var(--mateu-code-string); }
${scope} :is(.hljs-number, .hljs-attr, .hljs-attribute, .hljs-symbol, .hljs-bullet, .hljs-type, .hljs-built_in, .hljs-title.class_) { color: var(--mateu-code-number); }
${scope} :is(.hljs-title, .hljs-section, .hljs-name, .hljs-selector-class, .hljs-selector-id) { color: var(--mateu-code-title); }
${scope} :is(.hljs-meta, .hljs-deletion, .hljs-template-variable) { color: var(--mateu-code-meta); }
${scope} .hljs-strong { font-weight: 600; }
${scope} .hljs-emphasis { font-style: italic; }
`

/** A light text around it means a dark page, whatever the design system calls its dark mode. */
export const isOnDark = (el: Element): boolean => {
    const [r, g, b] = (getComputedStyle(el).color.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number)
    return 0.299 * r + 0.587 * g + 0.114 * b > 140
}

/** Calls `follow` now and whenever the page may have changed its theme; returns how to stop. */
export const followTheme = (follow: () => void): (() => void) => {
    follow()
    if (typeof MutationObserver === 'undefined') return () => {}
    const watch = new MutationObserver(follow)
    for (const el of [document.documentElement, document.body]) watch.observe(el, { attributes: true })
    return () => watch.disconnect()
}
