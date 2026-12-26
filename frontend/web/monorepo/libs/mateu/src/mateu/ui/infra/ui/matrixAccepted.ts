import type { SentStates } from './echo'

/**
 * What the server confirmed of a MatrixGrid's batch edits (`MatrixEdits.accepted(…)` in the answer of a save): the
 * values it accepted, by state key (`<gridId>_edits`, `<gridId>_edits_<layerId>`). Only a cell that still holds the
 * accepted value stops being pending: one edited again while the save was on its way is newer than what was saved.
 */
export const MATRIX_EDITS_ACCEPTED = 'MatrixEditsAccepted'

type Edits = Record<string, Record<string, unknown>>

const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** The edits left once the accepted ones are out; the same object when there is nothing to take out. */
export const withoutAccepted = (edits: unknown, accepted: unknown): unknown => {
    if (!isMap(edits) || !isMap(accepted)) return edits
    let left: Record<string, unknown> = edits
    for (const [rowId, columns] of Object.entries(accepted)) {
        for (const [columnId, value] of Object.entries(isMap(columns) ? columns : {})) {
            const row = left[rowId]
            if (!isMap(row) || !(columnId in row) || String(row[columnId] ?? '') !== String(value ?? '')) continue
            const { [columnId]: _, ...others } = row
            const { [rowId]: __, ...rows } = left
            left = Object.keys(others).length ? { ...left, [rowId]: others } : rows
        }
    }
    return left
}

interface Cell { value?: string | null, values?: Record<string, unknown> | null }
interface Row { id: string, cells?: (Cell | null | undefined)[] | null, children?: Row[] | null }
interface Grid { type?: string, columns?: { id: string }[] | null, layers?: { id: string }[] | null, sections?: { rows?: Row[] | null }[] | null }

/** The grid showing the accepted values as its own; the same object when none of them is on it. */
export const withAcceptedValues = <G extends Grid>(grid: G, gridId: string, accepted: Record<string, unknown>): G => {
    let touched = false
    const columns = grid.columns ?? []
    const layers = [undefined, ...(grid.layers ?? []).map((l) => l.id)]
        .map((id) => ({ id, edits: accepted[id === undefined ? `${gridId}_edits` : `${gridId}_edits_${id}`] as Edits | undefined }))
        .filter((l) => isMap(l.edits))
    if (!layers.length) return grid
    const visit = (row: Row): Row => {
        const cells = [...(row.cells ?? [])]
        for (const { id, edits } of layers) {
            for (const [columnId, value] of Object.entries(edits![row.id] ?? {})) {
                const c = columns.findIndex((column) => column.id === columnId)
                if (c < 0) continue
                const text = String(value ?? '')
                touched = true
                cells[c] = id === undefined ? { ...cells[c], value: text }
                    : { ...cells[c], values: { ...cells[c]?.values, [id]: text } }
            }
        }
        return { ...row, cells, ...(row.children ? { children: row.children.map(visit) } : {}) }
    }
    const sections = (grid.sections ?? []).map((s) => ({ ...s, rows: (s.rows ?? []).map(visit) }))
    return touched ? { ...grid, sections } : grid
}

/** Shows the accepted values in the matrix grids of a component tree (their metadata is replaced, not changed). */
export const showAcceptedValues = (tree: unknown, accepted: Record<string, unknown>): void => {
    const seen = new Set<unknown>()
    const visit = (node: unknown) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return
        seen.add(node)
        if (Array.isArray(node)) { node.forEach(visit); return }
        const o = node as { id?: string, metadata?: Grid }
        if (o.metadata?.type === 'MatrixGrid') {
            o.metadata = withAcceptedValues(o.metadata, o.id ?? 'matrix', accepted)
            return
        }
        Object.values(o).forEach(visit)
    }
    visit(tree)
}

interface Increment { commands?: { type?: string, data?: unknown }[], fragments?: { component?: unknown }[] }

/**
 * Hands what an answer accepted to the components whose state its request carried. To be called once the answer's
 * fragments are applied: one that brought the page again already shows what the server has now.
 */
export const applyAcceptedEdits = (increment: Increment | undefined, sent: SentStates | undefined): void => {
    for (const command of increment?.commands ?? []) {
        const edits = command?.type === MATRIX_EDITS_ACCEPTED ? (command.data as { edits?: unknown } | undefined)?.edits : undefined
        if (!isMap(edits)) continue
        const redrawn = !!increment?.fragments?.some((f) => !!f?.component)
        sent?.forEach((_, holder) =>
            (holder as { matrixEditsAccepted?: (edits: Record<string, unknown>, redrawn: boolean) => void }).matrixEditsAccepted?.(edits, redrawn))
    }
}
