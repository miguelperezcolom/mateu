/**
 * <mateu-markdown> — design-system-neutral markdown element (renderer parity phase 2).
 *
 * Renders markdown with the same pipeline vaadin-markdown uses (marked → DOMPurify, with
 * Mateu's data policy — see sanitizePolicy.ts), into the component's LIGHT DOM so the host app's typography
 * applies unchanged. Under the Vaadin renderer the output is therefore pixel-equivalent to
 * vaadin-markdown; under any other renderer it inherits that design system's typography.
 *
 * A bare custom element (no Lit) so it renders identically whether the host tree uses shadow
 * or light DOM, and stays importable from node-based unit tests (same pattern as
 * <mateu-unsupported>). marked + dompurify are lazy-loaded to stay out of the initial bundle.
 */
import { dataHtmlPolicy, installDataHtmlHooks } from './sanitizePolicy'
import { announce } from '@infra/a11y/announcer.ts'
import { chromeText } from './chromeTexts'
import { CODE_COLORS, CODE_COLORS_DARK, followTheme, highlighted, isOnDark, tokenStyles } from './codeHighlight'

// HTMLElement does not exist under plain node (vitest); use a no-op base there so this module
// stays importable from unit tests. The element is only defined when customElements exists.
const Base = (typeof HTMLElement !== 'undefined' ? HTMLElement : class {}) as typeof HTMLElement

export class MateuMarkdown extends Base {

    static get observedAttributes() { return ['content'] }

    #content: string | undefined
    #renderSeq = 0

    get content(): string | undefined { return this.#content }

    set content(value: string | undefined) {
        this.#content = value
        void this.#render()
    }

    attributeChangedCallback(_name: string, _old: string | null, value: string | null) {
        this.content = value ?? undefined
    }

    connectedCallback() {
        this.style.display = 'block'
        void this.#render()
    }

    async #render() {
        if (!this.isConnected) {
            return
        }
        const content = this.#content ?? ''
        const seq = ++this.#renderSeq
        const [{ marked }, { default: DOMPurify }] = await Promise.all([
            import('marked'),
            import('dompurify'),
        ])
        // the content may have changed (or the element been re-rendered) while loading
        if (seq !== this.#renderSeq) {
            return
        }
        // html + svg profiles: agents answer with markdown that may embed images
        // (data: URIs included) and inline <svg> renders — e.g. a model diagram —
        // which must survive sanitization; custom elements only from the allow-list (a
        // `<mateu-ux baseurl=…>` in an answer must not boot a client against another origin).
        installDataHtmlHooks(DOMPurify as never)
        const html = codeLines(DOMPurify.sanitize(taskMarks(await marked.parse(content)), dataHtmlPolicy()) as unknown as string)
        this.innerHTML = this.hasAttribute('no-remote-images') ? withoutRemoteImages(html) : html
        scrollableCodeBlocks(this)
        copyableCodeBlocks(this)
        void colouredCodeBlocks(this).then(any => {
            this.#stopFollowing?.()
            this.#stopFollowing = any && this.isConnected ? followTheme(() => this.#noteDark()) : undefined
        })
        installStyles(this.getRootNode())
        this.#watchTables()
    }

    #stopFollowing: (() => void) | undefined

    #noteDark() {
        this.querySelectorAll('.mateu-md-coloured').forEach(block => block.toggleAttribute('data-dark', isOnDark(this)))
    }

    #tables: ResizeObserver | undefined

    #watchTables() {
        this.#tables?.disconnect()
        const wrappers = scrollableTables(this)
        if (!wrappers.length) return
        if (typeof ResizeObserver === 'undefined') return
        this.#tables = new ResizeObserver(() => wrappers.forEach(reachableWhenItScrolls))
        for (const wrapper of wrappers) {
            this.#tables.observe(wrapper)
            this.#tables.observe(wrapper.firstElementChild!)
        }
    }

    disconnectedCallback() {
        this.#stopFollowing?.()
        this.#tables?.disconnect()
    }
}

/**
 * The reading width is for text: past ~75 characters a line is hard to follow. A code block or a table
 * is not read that way, and capped with the text it scrolled inside a card with room to spare, so both
 * take the whole width; so does a line that is only code (a file's path), which would break mid-name. The renderer that wants a measure sets it (markdownRenderer.ts); a chat bubble
 * sets none.
 */
export const READING_STYLES = `
mateu-markdown { overflow-wrap: break-word; }
mateu-markdown > :not(pre, .mateu-md-code, .mateu-md-table, .mateu-md-code-line) { max-width: var(--mateu-markdown-measure, none); }
`

/**
 * The look of a Markdown table: an outline, a header that reads as one, a line between rows, and room
 * in the cells. Without it the browser centres the header over cells that start at the left and draws
 * no line at all. The colours are the theme's, or a tint of the text colour, so they follow light and
 * dark. `th` keeps the alignment a `:--:` row gives it (marked writes `align`).
 */
export const TABLE_STYLES = `
mateu-markdown .mateu-md-table {
    width: fit-content;
    max-width: 100%;
    overflow-x: auto;
    margin-block: 1em;
    border: 1px solid var(--lumo-contrast-20pct, color-mix(in srgb, currentColor 20%, transparent));
    border-radius: var(--lumo-border-radius-m, 4px);
}
mateu-markdown .mateu-md-table:focus-visible {
    outline: 2px solid var(--lumo-primary-color, currentColor);
    outline-offset: 2px;
}
mateu-markdown .mateu-md-table > table { border-collapse: collapse; font-size: inherit; }
mateu-markdown .mateu-md-table :is(th, td) { padding: .5em .75em; vertical-align: top; }
mateu-markdown .mateu-md-table :is(th, td):not([align]) { text-align: start; }
mateu-markdown .mateu-md-table th {
    font-weight: 600;
    white-space: nowrap;
    background: var(--lumo-contrast-5pct, color-mix(in srgb, currentColor 5%, transparent));
}
mateu-markdown .mateu-md-table tr + tr > *,
mateu-markdown .mateu-md-table thead + tbody > tr:first-child > * {
    border-top: 1px solid var(--lumo-contrast-10pct, color-mix(in srgb, currentColor 12%, transparent));
}
`

const styledRoots = new WeakSet<Node>()

/**
 * The styles, once per root: the markdown is light DOM of a host that usually sits in a shadow
 * root, out of reach of the document's style sheets.
 */
const installStyles = (root: Node): void => {
    if (styledRoots.has(root)) return
    styledRoots.add(root)
    const target = root as Document | ShadowRoot
    if ('adoptedStyleSheets' in target && typeof CSSStyleSheet !== 'undefined') {
        const sheet = new CSSStyleSheet()
        sheet.replaceSync(READING_STYLES + TABLE_STYLES + CODE_STYLES)
        target.adoptedStyleSheets = [...target.adoptedStyleSheets, sheet]
        return
    }
    const style = document.createElement('style')
    style.textContent = READING_STYLES + TABLE_STYLES + CODE_STYLES
    ;((target as Document).head ?? target).appendChild(style)
}

/** Marks the paragraphs that are nothing but one piece of code (sanitised HTML in and out). */
export const codeLines = (html: string): string =>
    html.replace(/<p>(<code>[^<]*<\/code>)<\/p>/g, '<p class="mateu-md-code-line">$1</p>')

/** A task list's boxes (`- [x] done`) as what they say: an input is not content, and the policy drops it. */
export const taskMarks = (html: string): string =>
    html.replace(/<input\b[^>]*\btype="checkbox"[^>]*>/g, (input) => /\bchecked\b/.test(input) ? '☑' : '☐')

/** Puts every table in a box of its own that scrolls sideways; returns the boxes. */
export const scrollableTables = (root: ParentNode): HTMLElement[] =>
    Array.from(root.querySelectorAll('table'))
        .filter((table) => !table.parentElement?.closest('table'))
        .map((table) => {
            const wrapper = document.createElement('div')
            wrapper.className = 'mateu-md-table'
            table.replaceWith(wrapper)
            wrapper.appendChild(table)
            return wrapper
        })

/**
 * A table wider than its place takes the focus, so the arrow keys can scroll it, and names itself with
 * its column headers. One that fits stays out of the tab order.
 */
export const reachableWhenItScrolls = (wrapper: HTMLElement): void => {
    if (wrapper.scrollWidth <= wrapper.clientWidth) {
        for (const name of ['tabindex', 'role', 'aria-label']) wrapper.removeAttribute(name)
        return
    }
    wrapper.tabIndex = 0
    const headers = Array.from(wrapper.querySelectorAll('th')).map((th) => th.textContent?.trim()).filter(Boolean)
    if (!headers.length) return
    wrapper.setAttribute('role', 'region')
    wrapper.setAttribute('aria-label', headers.join(', '))
}

/**
 * A code block scrolls sideways instead of running past the element: a long line used to be cut at
 * the edge of whatever held the markdown (the Explorer's Code tab, a card) with no way to read the
 * rest. Inline, because the markdown lives in the light DOM of hosts that may sit in a shadow root,
 * out of reach of a document style sheet. It takes the focus, so the arrow keys can scroll it
 * (axe scrollable-region-focusable).
 */
export const scrollableCodeBlocks = (root: ParentNode): void => {
    root.querySelectorAll('pre').forEach((pre) => {
        pre.style.overflowX = 'auto'
        pre.style.maxWidth = '100%'
        pre.tabIndex = 0
    })
}

/** A Copy button on every block, which copies what the block says. */
export const copyableCodeBlocks = (root: ParentNode): void => {
    root.querySelectorAll('pre').forEach((pre) => {
        const box = document.createElement('div')
        box.className = 'mateu-md-code'
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = chromeText('copy')
        button.addEventListener('click', async () => {
            const done = await navigator.clipboard?.writeText((pre.textContent ?? '').replace(/\n$/, '')).then(() => true, () => false)
            if (!done) return
            button.textContent = chromeText('copied')
            announce(chromeText('agentCodeCopied'))
            setTimeout(() => { button.textContent = chromeText('copy') }, 2000)
        })
        pre.replaceWith(box)
        box.append(pre, button)
    })
}

/** A fenced block that says its language gets its colours, once the highlighter is there. */
export const colouredCodeBlocks = async (root: ParentNode): Promise<boolean> => {
    const done = await Promise.all(Array.from(root.querySelectorAll<HTMLElement>('pre > code[class*="language-"]')).map(async (code) => {
        const language = /language-(\S+)/.exec(code.className)?.[1]
        const html = await highlighted(code.textContent ?? '', language)
        if (html === undefined) return false
        code.innerHTML = html // the library's own escaping: the text and its spans
        code.parentElement!.classList.add('mateu-md-coloured')
        return true
    }))
    return done.includes(true)
}

/** A coloured block looks like <mateu-code>. */
export const CODE_STYLES = `
mateu-markdown .mateu-md-code { position: relative; }
mateu-markdown .mateu-md-code > button {
    position: absolute; inset-block-start: .375rem; inset-inline-end: .5rem; opacity: 0; cursor: pointer;
    font: 500 .75rem/1.4 var(--lumo-font-family, system-ui, sans-serif); color: inherit; padding: .25rem .625rem;
    background: var(--lumo-base-color, Canvas); border: 1px solid var(--lumo-contrast-20pct, color-mix(in srgb, currentColor 20%, transparent)); border-radius: 6px;
}
mateu-markdown .mateu-md-code:is(:hover, :focus-within) > button { opacity: 1; }
@media (hover: none) { mateu-markdown .mateu-md-code > button { opacity: 1; } }
mateu-markdown .mateu-md-code > button:focus-visible { outline: 2px solid var(--lumo-primary-color, currentColor); outline-offset: 1px; }
mateu-markdown .mateu-md-coloured {
    ${CODE_COLORS}
    padding: .75rem 1rem;
    border: 1px solid var(--mateu-code-line);
    border-radius: var(--lumo-border-radius-m, 6px);
    color: var(--mateu-code-text);
    background: var(--mateu-code-background);
}
mateu-markdown .mateu-md-coloured > code { font: .8125rem/1.6 ui-monospace, Menlo, Consolas, monospace; color: inherit; background: none; padding: 0; }
mateu-markdown .mateu-md-coloured[data-dark] { ${CODE_COLORS_DARK} }
${tokenStyles('mateu-markdown .mateu-md-coloured')}`

/**
 * The HTML with every image that would be FETCHED (not a `data:` one) turned into its alt text (S13):
 * in an assistant's answer, text the model was steered into writing could name an image URL that
 * carries state values in its query — a request leaving the tab with no click. Redwood's chat does
 * the same. Inline `data:` images (a diagram the agent drew) fetch nothing and stay.
 */
export const withoutRemoteImages = (html: string): string => {
    if (typeof document === 'undefined') return html
    const template = document.createElement('template')
    template.innerHTML = html
    // not only <img> (GA review 2, N-6): media elements, <picture> sources, an SVG <image>/<use>/
    // <feImage>, the `background`/`poster`/`srcset` attributes and a `url(…)` in an inline style all
    // fetch with no click. The media go; a <picture> keeps its <img> (judged like any other).
    for (const el of Array.from(template.content.querySelectorAll('*'))) {
        const tag = el.localName.toLowerCase()
        if (REMOTE_MEDIA_TAGS.has(tag)) { el.remove(); continue }
        if (tag === 'picture') { el.replaceWith(...Array.from(el.childNodes)); continue }
        if (SVG_FETCHING_TAGS.has(tag) && el.namespaceURI === SVG_NS) {
            const href = (el.getAttribute('href') ?? el.getAttribute('xlink:href') ?? '').trim()
            if (!/^(data:|#)/i.test(href) || !href) { el.remove(); continue }
        }
        for (const attr of Array.from(el.attributes)) {
            const name = attr.name.toLowerCase()
            if (FETCHING_ATTRIBUTES.has(name)) el.removeAttribute(attr.name)
            else if (name === 'style' && /url\s*\(|image-set|@import|\\/i.test(attr.value)) el.removeAttribute(attr.name)
        }
    }
    template.content.querySelectorAll('img').forEach((img) => {
        const src = (img.getAttribute('src') ?? '').trim()
        if (/^data:/i.test(src)) return
        img.replaceWith(document.createTextNode(img.getAttribute('alt') ?? ''))
    })
    return template.innerHTML
}

const SVG_NS = 'http://www.w3.org/2000/svg'
/** Elements that fetch what they name and that a chat answer never needs. */
const REMOTE_MEDIA_TAGS = new Set(['video', 'audio', 'source', 'track', 'embed', 'object', 'iframe', 'frame', 'link', 'meta', 'base'])
/** SVG elements that fetch their `href` (a `data:` one or a local `#id` fetches nothing). */
const SVG_FETCHING_TAGS = new Set(['image', 'use', 'feimage', 'script'])
/** Attributes that make an element fetch (`srcset` included: it is dropped, so an img's own `src` decides). */
const FETCHING_ATTRIBUTES = new Set(['background', 'poster', 'srcset', 'lowsrc', 'dynsrc', 'longdesc', 'ping'])

if (typeof customElements !== 'undefined' && !customElements.get('mateu-markdown')) {
    customElements.define('mateu-markdown', MateuMarkdown)
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-markdown': MateuMarkdown
    }
}
