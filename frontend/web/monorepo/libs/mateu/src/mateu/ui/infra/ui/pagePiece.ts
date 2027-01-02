/**
 * Whether a listing is one piece of its page: something stands above or below it in the page's
 * content (a hotel's photos and texts around its rooms). It then takes the height of its rows and
 * the page scrolls; a box of its own there was a scroll inside a scroll, on a phone most of all.
 * A listing alone on its page keeps filling the window, and so does a pane of a split.
 */
export const isPieceOfPage = (listing: Element): boolean => {
    let node: Element | null = listing
    let shares = false
    while (node && node.tagName !== 'MATEU-UX') {
        const parent: Element | null = node.parentElement
        if (parent && /SPLIT|MASTER-DETAIL/.test(parent.tagName)) return false
        const stacks = !!parent && (parent.tagName === 'MATEU-FORM' || parent.tagName === 'VAADIN-VERTICAL-LAYOUT'
            || parent.classList.contains('m-vl'))
        if (stacks && [...parent!.children].some(other => other !== node && isContent(other))) shares = true
        const root = node.getRootNode()
        node = parent ?? (root instanceof ShadowRoot ? root.host : null)
    }
    return shares
}

/** Something the user sees there: not a stylesheet, a button's slot or what opens over the page. */
const isContent = (el: Element): boolean =>
    !el.hasAttribute('slot') && !/^(STYLE|SCRIPT|TEMPLATE|SLOT)$|DIALOG|DRAWER|NOTIFICATION|FAB|SHORTCUT/.test(el.tagName)
