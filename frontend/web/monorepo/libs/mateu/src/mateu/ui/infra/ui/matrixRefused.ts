/**
 * The matrix grids on the page that can be holding a value their cell refuses (typed in a batch edit, not corrected
 * yet). An action the user asks for on the page around one waits: it would go without that value and look done.
 */
export interface RefusingGrid extends Element {
    /** True when it holds such a value: it shows why and takes the focus back to the cell. */
    holdsRefusedValue(): boolean
    /** Which cell holds it, and why it is refused. */
    refusedCell(): string
}

export const refusingGrids = new Set<RefusingGrid>()

/** The cell with a refused value of a grid inside `host` (its shadow roots included), and why; that grid takes the focus. */
export const refusedValueIn = (host: Element): string | undefined => {
    for (const grid of refusingGrids) {
        let node: Node | null = grid
        while (node && node !== host) node = node instanceof ShadowRoot ? node.host : node.parentNode
        if (node && grid.holdsRefusedValue()) return grid.refusedCell()
    }
    return undefined
}
