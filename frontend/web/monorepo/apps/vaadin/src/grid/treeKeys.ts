/**
 * The keys of a tree drawn with vaadin-grid, whose cells (not its rows) have the focus: on the tree's own
 * column Right opens a closed row and Left closes an open one, as in any tree; Enter does what the cell
 * offers (its button, its link) or, when it offers nothing, opens or closes the row. The rest stays the
 * grid's. To be listened to in the CAPTURE phase: the grid moves the focus when the event comes back.
 */
type TreeGrid = HTMLElement & {
    getEventContext?: (e: Event) => { item?: { children?: unknown[] }, expanded?: boolean, column?: Element } | undefined
    expandItem: (item: never) => void
    collapseItem: (item: never) => void
}

/** What a cell holds: the grid slots it into the cell it gives the focus to. */
const contentOf = (e: Event): Element | undefined => {
    const cell = e.composedPath().find(each => each instanceof HTMLTableCellElement) as HTMLTableCellElement | undefined
    return cell?.querySelector('slot')?.assignedElements()[0]
}

const onTreeKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft' && e.key !== 'Enter') return
    // a control inside the cell has the focus: the key is its own
    if (!(e.composedPath()[0] instanceof HTMLTableCellElement)) return
    const grid = e.currentTarget as TreeGrid
    const { item, expanded, column } = grid.getEventContext?.(e) ?? {}
    if (!item) return
    const opens = !!item.children?.length
    const inTree = column === grid.querySelector('vaadin-grid-tree-column, vaadin-grid-column')
    const rtl = getComputedStyle(grid).direction === 'rtl'
    const forward = e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')
    const offered = e.key === 'Enter' ? contentOf(e)?.querySelector<HTMLElement>('vaadin-button:not([disabled]), button:not([disabled]), a[href]') : undefined
    if (offered) offered.click()
    else if (inTree && opens && (e.key === 'Enter' || forward !== !!expanded)) {
        if (expanded) grid.collapseItem(item as never)
        else grid.expandItem(item as never)
    } else return
    e.preventDefault()
    e.stopPropagation()
}

export const treeKeys = { handleEvent: onTreeKey, capture: true }
