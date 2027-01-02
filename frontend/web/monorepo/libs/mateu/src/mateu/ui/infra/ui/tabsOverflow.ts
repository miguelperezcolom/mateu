/**
 * A row of tabs that does not fit scrolls sideways, and on a phone nothing said so: the row looked
 * cut. The strip is told on which side there is more (`data-more-start`, `data-more-end`), and its
 * styles draw a chevron there.
 */
const watched = new WeakSet<Element>()

export const markOverflow = (strip: HTMLElement) => {
    const room = strip.scrollWidth - strip.clientWidth
    // scrollLeft counts down from 0 in a right-to-left page
    const gone = Math.abs(strip.scrollLeft)
    strip.toggleAttribute('data-more-start', room > 1 && gone > 1)
    strip.toggleAttribute('data-more-end', room > 1 && gone < room - 1)
}

export const watchOverflow = (strip: HTMLElement | null | undefined) => {
    if (!strip) return
    if (!watched.has(strip)) {
        watched.add(strip)
        strip.addEventListener('scroll', () => markOverflow(strip), { passive: true })
        if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => markOverflow(strip)).observe(strip)
    }
    markOverflow(strip)
}
