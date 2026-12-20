/** The wire's look flags of a grid or a listing table (GridDto, CrudlDto). */
export interface GridLook {
    wrapCellContent?: boolean
    compact?: boolean
    noBorder?: boolean
    noRowBorder?: boolean
    columnBorders?: boolean
    rowStripes?: boolean
}

/**
 * The vaadin-grid `theme` for a grid's look flags: wrap-cell-content, compact, no-border,
 * no-row-borders, column-borders, row-stripes (Lumo's grid variants). `appCompact`: the whole app is
 * drawn compact (@App(density), the "Compact view" switch). Empty when no flag is set.
 */
export const gridThemeOf = (look: GridLook | undefined, appCompact = false): string => [
    look?.wrapCellContent ? 'wrap-cell-content' : '',
    look?.compact || appCompact ? 'compact' : '',
    look?.noBorder ? 'no-border' : '',
    look?.noRowBorder ? 'no-row-borders' : '',
    look?.columnBorders ? 'column-borders' : '',
    look?.rowStripes ? 'row-stripes' : '',
].filter(Boolean).join(' ')
