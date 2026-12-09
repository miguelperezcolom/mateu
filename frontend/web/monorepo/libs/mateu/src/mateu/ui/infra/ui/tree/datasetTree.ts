/**
 * A listing's rows as a dataset to navigate — flat or hierarchical, the same contract: rows, each
 * with its optional `children`. Pure on purpose: the DS-neutral tree of mateu-table-crud uses it, and
 * it is the reference every renderer's tree follows (WAI-ARIA treegrid keyboard pattern).
 */

export type TreeRow = Record<string, unknown> & { children?: TreeRow[] | null }

/** A row on screen: where it sits and what it holds. */
export interface VisibleNode {
    row: TreeRow
    key: string
    /** 1-based, as aria-level wants it. */
    level: number
    parentKey: string | undefined
    hasChildren: boolean
    expanded: boolean
}

/** Whether a row has a next level (records always serialize `children: []` — a leaf). */
export const hasChildren = (row: TreeRow | undefined | null): boolean =>
    Array.isArray(row?.children) && row!.children!.length > 0

/** A stable key for a row: its id when it has one, else its position. */
export const keyOf = (row: TreeRow, idField: string | undefined, path: string): string => {
    const id = idField ? row[idField] : undefined
    return id !== undefined && id !== null ? 'id:' + String(id) : 'pos:' + path
}

/** Every group's key — a tree opens fully expanded, like the vaadin-grid tree. */
export function allGroupKeys(rows: TreeRow[], idField: string | undefined, path = ''): string[] {
    const out: string[] = []
    rows.forEach((row, i) => {
        const p = path + '/' + i
        if (hasChildren(row)) {
            out.push(keyOf(row, idField, p))
            out.push(...allGroupKeys(row.children!, idField, p))
        }
    })
    return out
}

/** The rows on screen, in order: a collapsed group hides its descendants. */
export function visibleNodes(rows: TreeRow[], idField: string | undefined, collapsed: ReadonlySet<string>): VisibleNode[] {
    const out: VisibleNode[] = []
    const walk = (items: TreeRow[], level: number, parentKey: string | undefined, path: string) => {
        items.forEach((row, i) => {
            const p = path + '/' + i
            const key = keyOf(row, idField, p)
            const groups = hasChildren(row)
            const expanded = groups && !collapsed.has(key)
            out.push({ row, key, level, parentKey, hasChildren: groups, expanded })
            if (expanded) walk(row.children!, level + 1, key, p)
        })
    }
    walk(rows ?? [], 1, undefined, '')
    return out
}

/** The keys of the ancestors of the row whose id is `id` (to reveal a selected node). */
export function ancestorKeysOf(rows: TreeRow[], idField: string | undefined, id: string | undefined): string[] {
    if (!idField || id === undefined) return []
    const find = (items: TreeRow[], path: string, trail: string[]): string[] | undefined => {
        for (let i = 0; i < items.length; i++) {
            const row = items[i]
            const p = path + '/' + i
            if (String(row[idField]) === String(id)) return trail
            if (hasChildren(row)) {
                const found = find(row.children!, p, [...trail, keyOf(row, idField, p)])
                if (found) return found
            }
        }
        return undefined
    }
    return find(rows ?? [], '', []) ?? []
}

/** What a key press on a focused row does (the treegrid row pattern). */
export type TreeKeyEffect =
    | { kind: 'focus', key: string }
    | { kind: 'expand', key: string }
    | { kind: 'collapse', key: string }
    | { kind: 'open', key: string }
    | { kind: 'none' }

export function treeKeyEffect(nodes: VisibleNode[], focusedKey: string, key: string): TreeKeyEffect {
    const index = nodes.findIndex(n => n.key === focusedKey)
    if (index < 0) return nodes.length ? { kind: 'focus', key: nodes[0].key } : { kind: 'none' }
    const node = nodes[index]
    switch (key) {
        case 'ArrowDown':
            return index + 1 < nodes.length ? { kind: 'focus', key: nodes[index + 1].key } : { kind: 'none' }
        case 'ArrowUp':
            return index > 0 ? { kind: 'focus', key: nodes[index - 1].key } : { kind: 'none' }
        case 'Home':
            return { kind: 'focus', key: nodes[0].key }
        case 'End':
            return { kind: 'focus', key: nodes[nodes.length - 1].key }
        case 'ArrowRight':
            if (node.hasChildren && !node.expanded) return { kind: 'expand', key: node.key }
            if (node.hasChildren && index + 1 < nodes.length) return { kind: 'focus', key: nodes[index + 1].key }
            return { kind: 'none' }
        case 'ArrowLeft':
            if (node.hasChildren && node.expanded) return { kind: 'collapse', key: node.key }
            return node.parentKey ? { kind: 'focus', key: node.parentKey } : { kind: 'none' }
        case 'Enter':
            return { kind: 'open', key: node.key }
        default:
            return { kind: 'none' }
    }
}
