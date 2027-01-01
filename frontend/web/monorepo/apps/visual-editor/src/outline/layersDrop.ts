import { NodePath, PageDoc, isContainer, isPrefix, nodeAt, splitSeg } from '../model/pageModel'

/** Where a row dragged in Layers would land: beside the row it is over, or inside it. */
export interface LayersDrop {
    where: 'before' | 'after' | 'inside'
    /** The container and position, as the canvas says them (`node-moved`); absent within a slot. */
    to?: { parentPath: NodePath; index: number }
    /** Within a slot (a toolbar, the tabs…): how many places the item moves. */
    delta?: number
}

/**
 * The drop of `from` on the row at `over`, `at` being how far down that row the pointer is (0–1).
 * The rules are the canvas's: into a container's content or beside one of its children, never into
 * itself. A part of a component (a toolbar button, a tab) only changes its place among its own.
 * Null where it cannot land, or where it already is.
 */
export function layersDrop(doc: PageDoc, from: NodePath, over: NodePath, at: number): LayersDrop | null {
    if (!from.length || isPrefix(from, over)) return null
    const last = over[over.length - 1]
    const parentPath = over.slice(0, -1)
    const moved = splitSeg(from[from.length - 1])
    const sameParent = from.length === over.length && isPrefix(from.slice(0, -1), over)

    if (typeof from[from.length - 1] !== 'number') {
        const target = over.length ? splitSeg(last) : undefined
        if (!sameParent || target?.key !== moved.key) return null
        const where = at < 0.5 ? 'before' : 'after'
        const index = target.index + (where === 'after' ? 1 : 0)
        const delta = (index > moved.index ? index - 1 : index) - moved.index
        return delta ? { where, delta } : null
    }

    const node = nodeAt(doc, over)
    if (!node) return null
    const beside = typeof last === 'number'
    if (isContainer(node) && (!beside || (at >= 0.3 && at <= 0.7))) {
        const count = node.content?.length ?? 0
        const isLastChild = from.length === over.length + 1 && isPrefix(over, from) && moved.index === count - 1
        return isLastChild ? null : { where: 'inside', to: { parentPath: over, index: count } }
    }
    if (!beside) return null
    const where = at < 0.5 ? 'before' : 'after'
    const index = last + (where === 'after' ? 1 : 0)
    if (sameParent && (index === moved.index || index === moved.index + 1)) return null
    return { where, to: { parentPath, index } }
}
