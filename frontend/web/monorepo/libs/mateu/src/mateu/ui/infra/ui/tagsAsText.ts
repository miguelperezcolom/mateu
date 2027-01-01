// Pure: shared by every renderer that puts data into markup (conformance/client/tags-as-text.json).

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
