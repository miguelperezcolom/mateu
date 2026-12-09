/**
 * The BULK BAR of a grid field or a listing (design/backoffice-components.md §4): the actions on
 * the selected rows, drawn above the rows only while some are selected — "{n} selected · [actions]
 * · Clear selection". The pure part: which actions go into it, whether it shows, the state once the
 * selection is cleared, and the page toolbar a listing that asks for one leaves behind. The rules
 * of each action (enabled, why not, confirm, overflow) are actionTree.ts' — never a copy of them.
 */
import type { ActionNode } from '@infra/ui/actionTree.ts'

/** Whether an action needs a selection: it says so, or its `enabledWhen` reads `selectionCount`;
 *  a group, when every item in it does. */
export const needsSelection = (node: ActionNode): boolean => {
    if (node.rowsSelectedRequired) return true
    if (node.enabledWhen && /\bselectionCount\b/.test(node.enabledWhen)) return true
    return !!node.children?.length && node.children.every(needsSelection)
}

/**
 * A listing's toolbar split for its bulk bar: with `bulkBar` on, the actions that need a selection
 * go to the bar and the rest stay in the toolbar; with it off, nothing moves.
 */
export const splitForBulkBar = <B extends ActionNode>(toolbar: B[] | undefined, bulkBar: boolean | undefined): { toolbar: B[]; bulk: B[] } => {
    const all = toolbar ?? []
    if (!bulkBar) return { toolbar: all, bulk: [] }
    return { toolbar: all.filter(b => !needsSelection(b)), bulk: all.filter(needsSelection) }
}

/** The bar shows while at least one row is selected (and it has something to offer). */
export const bulkBarShown = (selectionCount: number, actions: number): boolean => selectionCount > 0 && actions > 0

/** The state with the selection under `keys` emptied (a new object, and the given one emptied in place; the others keep their values). */
export const withSelectionCleared = <S extends Record<string, unknown>>(state: S | undefined, keys: string[]): S => {
    // the state object a listing holds is SHARED with its table and its owner (the grid writes the
    // selection into it in place): it is emptied there too, or the owner's next render hands the
    // old selection back and "Clear selection" does nothing (Vaadin)
    if (state) for (const key of keys) if (key in state) (state as Record<string, unknown>)[key] = []
    const next = { ...(state ?? {}) } as Record<string, unknown>
    for (const key of keys) next[key] = []
    return next as S
}

interface PageLike {
    metadata?: { toolbar?: ActionNode[] } & Record<string, unknown>
    children?: Array<{ metadata?: { type?: string; bulkBar?: boolean; toolbar?: ActionNode[] } }>
}

/**
 * The page header's metadata when the page holds a listing that draws its selection actions in a
 * bulk bar: those actions (the listing's, which a routed listing's page header repeats) leave the
 * header — they are in the bar. Anything else: the metadata as it is (same object).
 */
export const pageHeaderWithoutBulkActions = <M extends { toolbar?: ActionNode[] }>(metadata: M | undefined, page: PageLike | undefined): M | undefined => {
    if (!metadata?.toolbar?.length) return metadata
    const moved = new Set<string>()
    for (const child of page?.children ?? []) {
        const m = child?.metadata
        if (m?.type !== 'Crud' || !m.bulkBar) continue
        for (const b of m.toolbar ?? []) if (needsSelection(b) && b.actionId) moved.add(b.actionId)
    }
    if (!moved.size) return metadata
    const toolbar = metadata.toolbar.filter(b => !(b.actionId && moved.has(b.actionId)))
    return toolbar.length === metadata.toolbar.length ? metadata : { ...metadata, toolbar }
}
