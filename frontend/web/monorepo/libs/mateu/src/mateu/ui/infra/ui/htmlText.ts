/**
 * A `Text` in a `div` (the default container, and what an authored definition without one means) is
 * HTML; in every other container it is plain text (docs: components/text). Only a text with markup
 * or an entity in it needs drawing as HTML — the rest looks the same either way. Whoever draws it as
 * HTML sanitizes it first (sanitizePolicy).
 */
const MARKUP = /<[a-z!/]|&(#\d+|#x[0-9a-f]+|[a-z]+);/i

export const isHtmlText = (container: unknown, text: string): boolean =>
    (container === undefined || container === null || container === '' || container === 'div') && MARKUP.test(text)
