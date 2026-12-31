/**
 * Accessible names for the fields of a panel. The panels write a `<label>` right before its field
 * (`<label>title</label><input>`), which reads well but ties nothing: a screen reader announced
 * "edit text" for every property. Called from a panel's `updated()`, this gives each field the text
 * of the label before it. A field that already has a name keeps it.
 */
const FIELD = 'input, select, textarea, ve-select, ve-combo, ve-icon-picker, ve-image-picker'

const textOf = (label: Element) => {
    const own = [...label.childNodes].filter((n) => n.nodeType !== Node.COMMENT_NODE /* lit's markers */ && !(n instanceof Element && n.classList.contains('muted-inline')))
    return own.map((n) => n.textContent ?? '').join('').replace(/\s*\*\s*$/, '').replace(/\s+/g, ' ').trim()
}

const isNamed = (field: Element) => {
    const given = field.getAttribute('aria-label')
    return (!!given && given !== field.getAttribute(MARK)) || !!field.closest('label')
        || !!(field as HTMLInputElement).labels?.length
}

/** What we wrote last time: a reused element (lit keeps it for the next component) is named again. */
const MARK = 'data-ve-name'

export function nameControls(root: ParentNode): void {
    for (const label of root.querySelectorAll('label')) {
        if (label.htmlFor || label.querySelector(FIELD)) continue
        const next = label.nextElementSibling
        const field = next?.matches(FIELD) ? next : next?.matches('label') ? null : next?.querySelector(FIELD)
        const name = textOf(label)
        if (!field || !name || isNamed(field)) continue
        field.setAttribute('aria-label', name)
        field.setAttribute(MARK, name)
    }
}
