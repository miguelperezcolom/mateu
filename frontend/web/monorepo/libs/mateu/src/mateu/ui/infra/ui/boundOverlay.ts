/**
 * A dialog or drawer BOUND to its host's state (`Dialog.bind("roomRates")`, design A2: one edit
 * state across levels, one Save). It edits a COPY of a sub-tree of the host's state; the server
 * appends its footer's Cancel (`bound-cancel`) and Apply (`bound-apply`), and both are handled
 * here, never sent: the server has nothing to do until the host's own Save.
 *
 * - Apply: the overlay content's form state (its `_` keys left out) is written into the host's
 *   state as `${boundStatePath}-${key}` — the flattened keys the host's fields are bound to and the
 *   server merges over any nested map — the host is marked dirty and the overlay closes WITHOUT a
 *   close event (nothing was saved, nobody has to refresh).
 * - Cancel: the overlay closes, nothing changes.
 */

export const BOUND_APPLY = 'bound-apply'
export const BOUND_CANCEL = 'bound-cancel'

const OVERLAY_TAGS = new Set(['mateu-dialog', 'mateu-drawer'])

/** The host-state entries Apply writes: every non-`_` key of the overlay's state under the prefix. */
export function boundValuesOf(overlayState: Record<string, unknown> | undefined, boundStatePath: string): Record<string, unknown> {
    const values: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(overlayState ?? {})) {
        if (!key || key.startsWith('_')) continue
        values[`${boundStatePath}-${key}`] = value
    }
    return values
}

/** Child elements of `node`, its shadow root's included (the components render in shadow roots). */
function childrenOf(node: Element | ShadowRoot): Element[] {
    const kids = Array.from(node.children)
    const shadow = (node as Element).shadowRoot
    return shadow ? [...Array.from(shadow.children), ...kids] : kids
}

/**
 * The form the overlay edits: the shallowest mateu-component in its content (a ModelViewComponent /
 * ServerSideComponent content renders one), never one inside an overlay opened from it.
 */
export function contentComponentOf(overlay: Element, contentRoot?: Element | null): Element | undefined {
    const queue: Element[] = contentRoot ? [contentRoot] : childrenOf(overlay)
    while (queue.length) {
        const el = queue.shift()!
        if (el.localName === 'mateu-component') return el
        if (OVERLAY_TAGS.has(el.localName)) continue
        queue.push(...childrenOf(el))
    }
    return undefined
}

/** The mateu-component that owns the overlay (its Add fragment pushed it there), crossing shadow roots. */
export function hostComponentOf(overlay: Element): Element | undefined {
    let node: Node | null = overlay.parentNode
    while (node) {
        if (node instanceof ShadowRoot) {
            node = node.host
            continue
        }
        if ((node as Element).localName === 'mateu-component') return node as Element
        node = node.parentNode
    }
    return undefined
}

type BoundHost = Element & { applyBoundValues?: (values: Record<string, unknown>) => void }
type Overlay = Element & { state?: Record<string, unknown>, close: () => void }

/**
 * Handles the overlay's `bound-apply` / `bound-cancel` when it is bound. True when it did (the
 * caller stops the event: neither id may reach a server). `contentRoot` narrows the search for the
 * edited form to the overlay's content area (not its header or footer).
 */
export function handleBoundOverlayAction(overlay: Overlay, boundStatePath: string | undefined, actionId: string | undefined,
                                         contentRoot?: Element | null): boolean {
    if (!boundStatePath || (actionId !== BOUND_APPLY && actionId !== BOUND_CANCEL)) return false
    if (actionId === BOUND_APPLY) {
        // the form inside (its own mateu-component holds what was typed); a client-side content
        // has none — then the overlay's own state, which the drawer keeps from its fields' edits
        const content = contentComponentOf(overlay, contentRoot) as (Element & { state?: Record<string, unknown> }) | undefined
        const values = boundValuesOf(content?.state ?? overlay.state, boundStatePath)
        const host = hostComponentOf(overlay) as BoundHost | undefined
        host?.applyBoundValues?.(values)
    }
    overlay.close()
    return true
}
