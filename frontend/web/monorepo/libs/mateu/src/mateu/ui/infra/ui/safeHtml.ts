import DOMPurify from 'dompurify'
import { unsafeHTML } from 'lit/directives/unsafe-html.js'
import { dataHtmlPolicy, installDataHtmlHooks } from './sanitizePolicy'

const TAGS = new Set(('a abbr acronym address article aside audio b base bdi bdo big blink blockquote body br button canvas caption center '
    + 'cite code col colgroup content data datalist dd del details dfn dialog dir div dl dt element em embed fieldset figcaption figure font '
    + 'footer form frame frameset h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark '
    + 'marquee math menu menuitem meta meter nav nobr noframes noscript object ol optgroup option output p param picture plaintext pre '
    + 'progress q rp rt ruby s samp script search section select shadow slot small source spacer span strike strong style sub summary sup '
    + 'svg table tbody td template textarea tfoot th thead time title tr track tt u ul var video wbr xmp').split(' '))

/**
 * What only looks like markup is text: `List<String>`, `a <b2>`, `<jane@mirador.test>`. A browser takes
 * any `<name` for a tag and the unknown ones vanished from the screen with their contents intact around
 * them. Custom elements keep going to the policy, and so does everything when there is a drawing in it
 * (its tags are SVG's).
 */
export const unknownTagsAsText = (html: string): string =>
    /<(svg|math)\b/i.test(html) ? html
        : html.replace(/<(?=\/?([a-z][^\s/>]*))/gi, (open, name: string) =>
            TAGS.has(name.toLowerCase()) || (name.includes('-') && /^[a-z][a-z0-9-]*$/i.test(name)) ? open : '&lt;')

/**
 * Sanitizes an HTML string that may carry DATA (an interpolated title, a text, a cell or field
 * value) before it is rendered as markup: scripts, event-handler attributes (`onerror`, …),
 * `javascript:` URLs and the like are stripped; plain markup (`<b>`, `<i>`, `<a href>`, `<br>`,
 * inline svg, …) is kept. Custom elements pass only from an allow-list (`<vaadin-icon icon="…">`)
 * and form controls never do — see {@link dataHtmlPolicy}, shared with `mateu-markdown`.
 */
export const sanitizeHtml = (html: string): string => {
    installDataHtmlHooks(DOMPurify as never)
    return DOMPurify.sanitize(unknownTagsAsText(html), dataHtmlPolicy()) as unknown as string
}

/**
 * `unsafeHTML` with the input sanitized first (see {@link sanitizeHtml}). Use it for every HTML
 * sink whose content is (or may contain) data. null/undefined render nothing, like `unsafeHTML`.
 */
export const safeHtml = (html: string | null | undefined) =>
    unsafeHTML(html == null ? html : sanitizeHtml(String(html)))
