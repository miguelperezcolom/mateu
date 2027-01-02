import { decimalMark, uiLocale } from '@infra/ui/moneyFormat.ts'

/**
 * A comma typed in a number input is its decimal mark. Chromium drops it without a sign as it is
 * typed (12,5 became 125) and Firefox refuses the number; written as the dot both take, 12,5 is 12.5.
 * Where the language groups with the comma (English), a second one or exactly three digits after it
 * say it was a thousands mark: 1,234 is 1234 there, as it always was.
 * One listener for the page: whatever draws the input (a form, a grid's editor, a filter).
 */
const withComma = new WeakSet<HTMLInputElement>()
const THOUSANDS = /^-?[1-9]\d{0,2}\.\d{3}$/

const numberInputOf = (e: Event): HTMLInputElement | undefined => {
    const [input, ...hosts] = e.composedPath()
    if (!(input instanceof HTMLInputElement) || input.type !== 'number') return undefined
    // an integer takes neither mark
    return hosts.some((h) => h instanceof Element && h.localName.endsWith('integer-field')) ? undefined : input
}

const ungroup = (input: HTMLInputElement) => {
    withComma.delete(input)
    input.value = input.value.replace('.', '')
    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }))
}

const onBeforeInput = (e: Event) => {
    if ((e as InputEvent).data !== ',' || e.defaultPrevented) return
    const input = numberInputOf(e)
    if (!input) return
    e.preventDefault()
    if (withComma.has(input) && input.value.includes('.')) {
        if (decimalMark(uiLocale()) !== ',' && THOUSANDS.test(input.value)) ungroup(input)
        return
    }
    withComma.add(input)
    // on the input: a focus that stays inside one shadow root never reaches the document
    input.addEventListener('blur', () => done(input), { once: true, capture: true })
    document.execCommand('insertText', false, '.')
}

/** The number is finished (Enter, Tab, the focus gone): before anybody reads it. */
const done = (input: HTMLInputElement) => {
    if (!withComma.has(input)) return
    if (decimalMark(uiLocale()) !== ',' && THOUSANDS.test(input.value)) ungroup(input)
    withComma.delete(input)
}

const onKeydown = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== 'Tab') return
    const input = numberInputOf(e)
    if (input) done(input)
}

/** Installs it once, however many times it is asked for. */
export const installDecimalComma = () => {
    if (typeof document === 'undefined') return
    document.addEventListener('beforeinput', onBeforeInput, true)
    document.addEventListener('keydown', onKeydown, true)
}
