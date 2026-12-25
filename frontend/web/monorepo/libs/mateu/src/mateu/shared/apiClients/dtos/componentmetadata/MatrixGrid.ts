import ComponentMetadata from "@mateu/shared/apiClients/dtos/ComponentMetadata";

/** How a cell is edited (wave 2): `integer` | `number` | `text`, bounded by min/max. */
export interface MatrixEditor { type?: string | null, min?: number | null, max?: number | null, step?: number | null }

export interface MatrixColumn {
    id: string, label?: string, group?: string | null, tone?: string | null
    /** A day already gone: greyed, never edited. */
    past?: boolean
    /** The column's editor wins over the row's. */
    editor?: MatrixEditor | null
}

export interface MatrixCell {
    value?: string, tone?: string | null, link?: boolean
    /** A second, independent state drawn as a RING in that tone (the fill is `tone`). */
    mark?: string | null
    /** A glyph token drawn before the value. */
    icon?: string | null
    tooltip?: string | null
    /** The cell does not exist (31 February): blank, never selected, never edited. */
    disabled?: boolean
    past?: boolean
    /** The value in each of the grid's layers, by layer id (3.4); `value` is the first layer's when absent. */
    values?: Record<string, string | null | undefined> | null
}

export interface MatrixRow {
    id: string, label?: string, cells?: MatrixCell[], editable?: boolean, emphasis?: boolean
    /** Nested sub-rows, drawn indented and shaded, folded by a toggle on the parent. */
    children?: MatrixRow[]
    /** Starts folded. */
    collapsed?: boolean
    editor?: MatrixEditor | null
    /** Values shown in the grid's attributeColumns and matched by the row filter. */
    attributes?: Record<string, string | null | undefined> | null
    /** Client-only, on a row drawn for a layer (`matrixLayers.layeredGrid`): the layer it shows. */
    layerId?: string
    /** Client-only, on a sub-row of an expanded row: the layer's label, the row's own label, whether it is the first. */
    layerLabel?: string
    rowLabel?: string
    layerFirst?: boolean
}

export interface MatrixSection {
    id: string, title?: string | null, collapsed?: boolean, rows?: MatrixRow[]
    /** Free text on the section's header line, after its title. */
    header?: string | null
}

/** A layer of the grid (3.4): one of the values each cell holds; the user picks the layers shown. */
export interface MatrixLayer { id: string, label?: string | null, editable?: boolean, hidden?: boolean, editor?: MatrixEditor | null }

export interface MatrixSelectionAction {
    actionId: string
    label?: string | null
    icon?: string | null
    /** Fixed parameters sent with `_selection`. */
    parameters?: Record<string, unknown> | null
    /** The menu it is an item of; absent for a button of its own. */
    group?: string | null
    /** The question asked before it runs; `{count}` in its message is the number of cells selected. */
    confirmation?: { title?: string | null, message?: string | null, confirmationText?: string | null, denialText?: string | null } | null
}
export interface MatrixToneRule { when: string, tone: string }
export interface MatrixLegendItem { label?: string | null, tone?: string | null, kind?: 'fill' | 'mark' | string | null }

export default interface MatrixGrid extends ComponentMetadata {
    rowHeaderLabel?: string | null
    columns?: MatrixColumn[]
    sections?: MatrixSection[]
    cellActionId?: string | null
    editActionId?: string | null
    /** `cell` | `range` | `rowRange`; absent = none. */
    selection?: string | null
    selectionActions?: MatrixSelectionAction[]
    selectionActionId?: string | null
    /** `batch` keeps the edits in the host state `<id>_edits`; absent = immediate. */
    editMode?: string | null
    toneRules?: MatrixToneRule[]
    legend?: MatrixLegendItem[]
    rowFilter?: boolean
    attributeColumns?: MatrixColumn[]
    addColumnActionId?: string | null
    addColumnLabel?: string | null
    /** The layers a cell's values are in (3.4). */
    layers?: MatrixLayer[]
    /** The action « / » run with `_direction` and `_windowStart` (3.4). */
    windowActionId?: string | null
    windowStart?: string | null
    windowLabel?: string | null
}
