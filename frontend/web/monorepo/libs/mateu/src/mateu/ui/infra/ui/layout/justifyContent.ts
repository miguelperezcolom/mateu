/**
 * A layout's `justification` (HorizontalLayout/VerticalLayout: START, CENTER, END, BETWEEN, AROUND,
 * EVENLY) as a CSS `justify-content` value. The renderers wrote the wire name as is, and
 * `justify-content: BETWEEN` is not CSS: the browser dropped it, so BETWEEN/AROUND/EVENLY were
 * ignored. A value that already reads as a CSS keyword (`space-between`, `center`) passes through;
 * anything else gives no declaration at all.
 */
const JUSTIFY_CONTENT: Record<string, string> = {
    START: 'flex-start',
    CENTER: 'center',
    END: 'flex-end',
    BETWEEN: 'space-between',
    AROUND: 'space-around',
    EVENLY: 'space-evenly',
}

export const justifyContentOf = (justification: unknown): string | undefined => {
    if (typeof justification !== 'string') return undefined
    const value = justification.trim()
    return JUSTIFY_CONTENT[value.toUpperCase()] ?? (/^[a-z-]+$/i.test(value) ? value.toLowerCase() : undefined)
}
