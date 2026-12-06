/**
 * Reveals a control that a container keeps out of sight: before a rejected save focuses its first
 * invalid field, every tab strip on the way selects the tab holding it (nested strips included,
 * outermost first), and every collapsed panel holding it opens. Without it, a field in a hidden
 * sub-tab was found but could not take the focus, and the user saw only the toast
 * (design/backoffice-components.md A3).
 *
 * The walk goes up the COMPOSED tree (a slotted node's slot, a shadow root's host), because every
 * container renders its panels through shadow roots and slots.
 *
 * A container of our own takes part by implementing `mateuReveal(child)`: `child` is its direct
 * light-DOM child on the path to the control (a foldout opens the panel that child is).
 */

export interface Revealer {
    mateuReveal(child: Element): void
}

const isRevealer = (el: Element): el is Element & Revealer =>
    typeof (el as unknown as Partial<Revealer>).mateuReveal === 'function'

/** The composed parent: the slot a node is assigned to, else its parent, else its shadow host. */
const composedParent = (node: Node): Node | null => {
    const slot = (node as Element).assignedSlot
    if (slot) return slot
    if (node.parentNode) {
        const parent = node.parentNode
        return parent instanceof ShadowRoot ? parent.host : parent
    }
    return null
}

/** Selects, in a vaadin-tabsheet, the tab whose panel (`<div tab="id">`) is `panel`. */
const selectTabsheetPanel = (sheet: Element, panel: Element) => {
    const tabId = panel.getAttribute('tab')
    if (!tabId) return
    const tabs = Array.from(sheet.children).find(c => c.localName === 'vaadin-tabs') as (Element & { selected?: number }) | undefined
    if (!tabs) return
    const items = Array.from(tabs.children).filter(c => c.localName === 'vaadin-tab')
    const index = items.findIndex(t => t.id === tabId)
    if (index >= 0 && tabs.selected !== index) tabs.selected = index
}

/** Selects, in a mateu-adaptive-tabs, the tab whose content is `panel` (slot="panel-N"). */
const selectAdaptivePanel = (host: Element, panel: Element) => {
    const match = /^panel-(\d+)$/.exec(panel.getAttribute('slot') ?? '')
    if (!match) return
    const index = Number(match[1])
    const tabs = Array.from(host.children).find(c => c.getAttribute('slot') === 'tabs') as (Element & { selected?: number }) | undefined
    if (tabs && tabs.selected !== index) tabs.selected = index
}

/**
 * Opens every container that hides `control`, outermost first; returns how many it changed. Pure
 * DOM, synchronous: the caller waits a frame for the panels to show before focusing.
 */
export const revealHiddenAncestors = (control: Element): number => {
    // collect the path first (outermost first), so outer strips select before inner ones
    const steps: { container: Element; child: Element }[] = []
    let child: Node = control
    let parent = composedParent(control)
    while (parent) {
        if (parent instanceof Element && child instanceof Element) steps.push({ container: parent, child })
        child = parent
        parent = composedParent(parent)
    }
    let changed = 0
    for (const { container, child: inner } of steps.reverse()) {
        const name = container.localName
        if (name === 'vaadin-tabsheet' && inner.hasAttribute('tab')) {
            selectTabsheetPanel(container, inner)
            changed++
        } else if (name === 'mateu-adaptive-tabs') {
            selectAdaptivePanel(container, inner)
            changed++
        } else if ((name === 'vaadin-details' || name === 'vaadin-accordion-panel') && !(container as Element & { opened?: boolean }).opened) {
            ;(container as Element & { opened?: boolean }).opened = true
            changed++
        } else if (name === 'details' && !(container as HTMLDetailsElement).open) {
            ;(container as HTMLDetailsElement).open = true
            changed++
        } else if (isRevealer(container)) {
            container.mateuReveal(inner)
            changed++
        }
    }
    return changed
}
