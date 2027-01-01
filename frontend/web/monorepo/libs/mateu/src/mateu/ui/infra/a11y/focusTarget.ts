/**
 * The server's `Focus` command (`UICommand.focus("amount")`): moves the focus to a field — by its
 * field id — or to any component with that id, and brings it into view. What cannot take the focus
 * is only brought into view.
 *
 * The same answer usually draws the target, so it is looked for over a few frames; one that is in a
 * hidden tab or a collapsed panel is opened first (revealHiddenAncestors, as for a rejected field).
 */
import { revealHiddenAncestors } from './revealInvalid.ts'

const FOCUSABLE = 'input:not([type=hidden]):not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled]), a[href], [tabindex="0"], [contenteditable="true"]'

/** The element of `id` under `root`, across open shadow roots: a field's own element before a plain id. */
export const findTarget = (root: ParentNode | null | undefined, id: string): HTMLElement | null => {
    let byId: HTMLElement | null = null
    const walk = (node: ParentNode): HTMLElement | null => {
        for (const el of Array.from(node.querySelectorAll<HTMLElement>('*'))) {
            if (el.localName === 'mateu-field' && (el as HTMLElement & { field?: { fieldId?: string } }).field?.fieldId === id) return el
            if (!byId && el.id === id) byId = el
            const nested = el.shadowRoot && walk(el.shadowRoot)
            if (nested) return nested
        }
        return null
    }
    return root ? walk(root) ?? byId : null
}

/** What takes the focus inside `el`: the element itself, or the first control drawn in it. */
const controlOf = (el: HTMLElement): HTMLElement | null => {
    if (el.matches(FOCUSABLE)) return el
    for (const node of [el.shadowRoot, el] as (ParentNode | null)[]) {
        if (!node) continue
        for (const child of Array.from(node.querySelectorAll<HTMLElement>('*'))) {
            const hit = child.matches(FOCUSABLE) ? child : child.shadowRoot && controlOf(child)
            if (hit) return hit
        }
    }
    return null
}

const show = (el: HTMLElement) => {
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    controlOf(el)?.focus({ preventScroll: true })
}

/** `root` is asked for again on every try: the answer may still be replacing what is on screen. */
export const focusTarget = (root: () => ParentNode | null | undefined, id: string, tries = 30): void => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = findTarget(root(), id)
        if (!el) {
            if (tries > 0) focusTarget(root, id, tries - 1)
            return
        }
        if (revealHiddenAncestors(el) > 0) requestAnimationFrame(() => requestAnimationFrame(() => show(el)))
        else show(el)
    }))
}
