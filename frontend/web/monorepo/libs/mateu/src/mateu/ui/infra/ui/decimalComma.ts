/**
 * A comma typed in a number input is its decimal mark. Chromium drops it without a sign as it is
 * typed (12,5 became 125) and Firefox refuses the number; written as the dot both take, 12,5 is 12.5.
 * One listener for the page: whatever draws the input (a form, a grid's editor, a filter).
 */
const onBeforeInput = (e: Event) => {
    if ((e as InputEvent).data !== ',' || e.defaultPrevented) return
    const [input, ...hosts] = e.composedPath()
    if (!(input instanceof HTMLInputElement) || input.type !== 'number') return
    // an integer takes neither mark
    if (hosts.some((h) => h instanceof Element && h.localName.endsWith('integer-field'))) return
    e.preventDefault()
    document.execCommand('insertText', false, '.')
}

/** Installs it once, however many times it is asked for. */
export const installDecimalComma = () => {
    if (typeof document !== 'undefined') document.addEventListener('beforeinput', onBeforeInput, true)
}
