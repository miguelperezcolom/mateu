import { unknownTagsAsText } from '../shared/mateuLib.ts';

/** What only looks like a tag (`List<String>`) is text, and is shown: the web's rule, applied to whole
 *  tags only, so that the halves of a spliced one are still stripped. */
const looksLikeTagsAsText = (html: string): string =>
  html.replace(/<[A-Za-z][\w.@-]*(?:[ ,?[\]]+[\w.]+)*[?[\]]*>/g, (tag) => (unknownTagsAsText(tag) === tag ? tag : `&lt;${tag.slice(1, -1)}&gt;`));

/** Removes every tag, repeating until nothing changes: a single pass over `<scr<b>ipt>` leaves
 *  `<script>` behind (removing one tag can splice two halves into a new one). A stray `<` left
 *  after that is dropped too — a literal one arrives encoded as `&lt;`, decoded below. */
const stripTags = (s: string): string => {
  let previous: string;
  do {
    previous = s;
    s = s.replace(/<[^<>]*>/g, '');
  } while (s !== previous);
  return s.replace(/[<>]/g, '');
};

/** The marks go around the words, not around the spaces inside the tag (`** x**` is not bold). */
const marked = (mark: string, text: string): string => {
  const words = text.trim();
  return words ? text.replace(words, () => `${mark}${words}${mark}`) : text;
};

/** What the text says in Markdown's own signs (`a * b`, `[1]`) stays as it is written: escaped,
 *  outside tags and `<code>` (a code span is drawn verbatim). */
const literalText = (html: string): string => {
  let code = 0;
  return html.split(/(<[^<>]*>)/).map((part, i) => {
    if (i % 2) {
      if (/^<\s*code[\s>]/i.test(part)) code++;
      else if (/^<\/\s*code/i.test(part)) code--;
      return part;
    }
    return code > 0 ? part : part.replace(/[\\`*_[\]~]/g, '\\$&');
  }).join('');
};

/**
 * An HTML value (a rich-text field's, an html stereotype's) as the Markdown that draws the same
 * structure natively: headings, paragraphs, line breaks, bold/italic/code, lists, links and
 * blockquotes; every other tag is dropped (stripHtml's repeat-until-stable pass), so no markup
 * survives into the text. Rendered by MarkdownView.
 */
export function htmlToMarkdown(html: string): string {
  const md = literalText((html ?? '')
    // what is never read as text
    .replace(/<\s*(script|style)\b[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '')
    .replace(/\r?\n/g, ' '))
    .replace(/<\s*h([1-6])[^>]*>/gi, (_, n: string) => `\n\n${'#'.repeat(Number(n))} `)
    .replace(/<\/\s*h[1-6]\s*>/gi, '\n\n')
    .replace(/<\s*(strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/\s*\1\s*>/gi, (_, _tag, text: string) => marked('**', text))
    .replace(/<\s*(em|i)(?:\s[^>]*)?>([\s\S]*?)<\/\s*\1\s*>/gi, (_, _tag, text: string) => marked('*', text))
    .replace(/<\s*(s|strike|del)(\s[^>]*)?>/gi, '~~').replace(/<\/\s*(s|strike|del)\s*>/gi, '~~')
    .replace(/<\s*code[^>]*>/gi, '`').replace(/<\/\s*code\s*>/gi, '`')
    .replace(/<\s*a\s[^>]*href\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/\s*a\s*>/gi, (_, href: string, text: string) => `[${text}](${href.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/ /g, '%20')})`)
    .replace(/<\s*li[^>]*>/gi, '\n- ').replace(/<\/\s*li\s*>/gi, '')
    .replace(/<\/?\s*(ul|ol)[^>]*>/gi, '\n\n')
    .replace(/<\s*blockquote[^>]*>/gi, '\n\n\u0001 ').replace(/<\/\s*blockquote\s*>/gi, '\n\n')
    .replace(/<\s*br\s*\/?>/gi, '  \n')
    .replace(/<\s*\/?\s*(p|div)[^>]*>/gi, '\n\n');
  // the quote marker is parked: stripHtml drops every stray > (a literal one arrives as &gt;)
  return stripHtml(md).replace(/\u0001/g, '>').replace(/\n{3,}/g, '\n\n').trim();
}

export const stripHtml = (html: string): string =>
  stripTags(
    looksLikeTagsAsText(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• '),
  )
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (all, n: string) => {
      const code = n[0] === 'x' || n[0] === 'X' ? parseInt(n.slice(1), 16) : Number(n);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    // &amp; LAST: decoding it first turned a literal "&amp;lt;" into "<" (double unescaping)
    .replace(/&amp;/g, '&')
    .trim();
