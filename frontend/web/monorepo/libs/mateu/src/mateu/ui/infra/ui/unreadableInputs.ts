/**
 * The inputs holding text that cannot be read as a value ("12.3.4" in an amount). The state keeps the
 * last value that could be, which is NOT what the field shows: until the text is corrected, an action
 * that saves the form is refused (mateu-component's checkValidations), like a broken validation.
 *
 * An input adds itself while that lasts and leaves when it is corrected or taken off the page. Its
 * `id` is the field's.
 */
const unreadable = new Map<HTMLElement, () => string>()

/** Bubbles from an input whose text became readable again: a refused form checks itself once more. */
export const INPUT_READABLE_EVENT = 'input-readable'

export const markUnreadable = (input: HTMLElement, message: () => string): void => { unreadable.set(input, message) }

export const markReadable = (input: HTMLElement): boolean => unreadable.delete(input)

/** The component whose state the input writes to: the nearest one above it, across shadow roots. */
const ownerOf = (input: HTMLElement): Element | null => {
    let node: Node | null = input
    while (node) {
        if ((node as Element).localName === 'mateu-component') return node as Element
        node = node instanceof ShadowRoot ? node.host : node.parentNode
    }
    return null
}

/** The unreadable inputs of `component`: field id → what to tell the user. */
export const unreadableInputsOf = (component: Element): Record<string, string> => {
    const found: Record<string, string> = {}
    for (const [input, message] of unreadable) if (ownerOf(input) === component) found[input.id] = message()
    return found
}
