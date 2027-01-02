/**
 * What is open in a fluent tree Grid. vaadin-grid tells rows apart by identity unless it is given a
 * path: an answer that brings the rows again would close every branch the user opened. Rows are told
 * apart by their `id`, else by where they are and what they say. With `expanded`, a branch opens the
 * first time it is seen; what the user closes stays closed.
 */
type Row = Record<string, unknown> & { children?: unknown }

export type ExpandableGrid = HTMLElement & {
    expandedItems: unknown[]
    itemIdPath?: string | null
}

export const TREE_KEY = '__mateuKey'

const rowsOf = (value: unknown): Row[] => (Array.isArray(value) ? value.filter(r => r && typeof r === 'object') : [])

const said = (row: Row) => {
    const first = Object.entries(row).find(([k, v]) => k !== 'children' && (typeof v === 'string' || typeof v === 'number'))
    return first ? String(first[1]) : ''
}

/** Gives every row its key, without it travelling back with the row (it is not enumerable). */
export const keyTreeRows = (rows: unknown, parent = ''): Row[] => {
    const seen = new Map<string, number>()
    return rowsOf(rows).map(row => {
        let own = row.id !== undefined && row.id !== null ? `#${String(row.id)}` : said(row)
        const times = seen.get(own) ?? 0
        seen.set(own, times + 1)
        if (times) own += `~${times}`
        const key = `${parent}/${own}`
        if (!Object.prototype.hasOwnProperty.call(row, TREE_KEY)) {
            Object.defineProperty(row, TREE_KEY, { value: key, writable: true, enumerable: false })
        }
        keyTreeRows(row.children, key)
        return row
    })
}

const branches = (rows: unknown, out: Row[] = []): Row[] => {
    for (const row of rowsOf(rows)) {
        if (rowsOf(row.children).length) {
            out.push(row)
            branches(row.children, out)
        }
    }
    return out
}

const opened = new WeakMap<ExpandableGrid, Set<string>>()

/** Opens the branches this grid has not seen yet (a tree declared `expanded`). */
export const openNewBranches = (grid: ExpandableGrid, rows: unknown) => {
    const seen = opened.get(grid) ?? new Set<string>()
    opened.set(grid, seen)
    const fresh = branches(rows).filter(row => !seen.has(String((row as Record<string, unknown>)[TREE_KEY])))
    if (!fresh.length) return
    fresh.forEach(row => seen.add(String((row as Record<string, unknown>)[TREE_KEY])))
    grid.expandedItems = [...(grid.expandedItems ?? []), ...fresh]
}
