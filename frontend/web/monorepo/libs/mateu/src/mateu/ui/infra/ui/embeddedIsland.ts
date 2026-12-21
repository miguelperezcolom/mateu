/**
 * A list embedded in a record (a `@Subresource`, or any orchestrator a page holds as a field) is one
 * piece of that page: the page already says where it is and moves to the record before or after, and
 * the list shares the window with whatever else its tab holds. What follows from that — no trail and
 * no side arrows of its own, a height that follows its rows — asks here.
 */

/** The server's mark on the wrapper of an embedded orchestrator, in its route and its initial data. */
const EMBEDDED_MARKER = '_embeddedMediator'

type Marked = { route?: string | null, initialData?: Record<string, unknown> | null } | undefined

/** Whether the element is drawn inside an embedded orchestrator, however many shadow roots up. */
export const isInsideEmbeddedIsland = (element: Element | null | undefined): boolean => {
    let node: Element | null | undefined = element
    while (node) {
        const component = (node as unknown as { component?: Marked }).component
        if (component && ((component.route ?? '').includes(EMBEDDED_MARKER) || component.initialData?.[EMBEDDED_MARKER])) return true
        const root = node.getRootNode?.()
        node = node.parentElement ?? (root instanceof ShadowRoot ? root.host : null)
    }
    return false
}

/** The page size a listing among these components declares, for the first search a component runs itself. */
export const declaredPageSizeOf = (component: unknown, depth = 0): number | undefined => {
    if (!component || typeof component !== 'object' || depth > 12) return undefined
    const { metadata, children } = component as { metadata?: { type?: string, pageSize?: number, content?: unknown }, children?: unknown[] }
    if (metadata?.type === 'Crud') return metadata.pageSize && metadata.pageSize > 0 ? metadata.pageSize : undefined
    for (const child of [...(children ?? []), metadata?.content]) {
        const size = declaredPageSizeOf(child, depth + 1)
        if (size) return size
    }
    return undefined
}
