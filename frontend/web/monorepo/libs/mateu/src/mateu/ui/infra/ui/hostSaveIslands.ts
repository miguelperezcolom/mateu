/**
 * One Save across levels (design A2/A5): islands inside a host that take part in the host's save
 * — a lazy LEVEL (`@Tab(load = ON_OPEN)`) and an orchestrator marked
 * `@Inline(participatesInHostSave = true)` — carry `_hostSave: <key>` in their state (the key is
 * the island field's dash path in the host's state). When the host runs a validated action (its
 * Save), their states travel with it as `componentState._islands = { <key>: <islandState> }`; the
 * server merges the levels into the host's state and saves the orchestrators first
 * (HostSaveIslands.java).
 *
 * An island is a wrapper mateu-component (the MEDIATOR shell the server sends, its initialData
 * carrying the marker) whose edits live in the form(s) it loaded inside it. The wrapper and the
 * components between it and that form are drawn from the HOST's state and carry it along, so only
 * the INNERMOST components' states are the island's own: those plus the wrapper's markers are what
 * is posted — never the host's keys. One that never loaded (a lazy tab never opened) has nothing
 * inside and is skipped: the host still carries its values.
 */

export const HOST_SAVE_MARKER = '_hostSave'
export const ISLANDS = '_islands'

type State = Record<string, unknown>
type WithState = Element & { state?: State }

const OVERLAY_TAGS = new Set(['mateu-dialog', 'mateu-drawer'])

/** Child elements of `node`, its shadow root's first (the components render in shadow roots). */
function childrenOf(node: Element): Element[] {
    const kids = Array.from(node.children)
    return node.shadowRoot ? [...Array.from(node.shadowRoot.children), ...kids] : kids
}

/** The island key a component's state names, if any. */
export function hostSaveKeyOf(state: State | undefined): string | undefined {
    const key = state?.[HOST_SAVE_MARKER]
    return typeof key === 'string' && key.trim() ? key : undefined
}

/** The wrapper's own keys an island posts: its markers (its other keys are the host's). */
export const ISLAND_MARKERS = [HOST_SAVE_MARKER, '_level', '_embeddedMediator']

/** An island's state: the wrapper's markers and the innermost components' states over them. */
export function islandStateOf(key: string, wrapperState: State | undefined, innerStates: (State | undefined)[]): State {
    const merged: State = {}
    for (const marker of ISLAND_MARKERS) {
        if (wrapperState && marker in wrapperState) merged[marker] = wrapperState[marker]
    }
    for (const inner of innerStates) Object.assign(merged, inner ?? {})
    merged[HOST_SAVE_MARKER] = key
    return merged
}

/** The component state with the islands under `_islands`; unchanged when there are none. */
export function withIslands(componentState: State, islands: Record<string, State>): State {
    if (Object.keys(islands).length === 0) return componentState
    return { ...componentState, [ISLANDS]: islands }
}

/** Every mateu-component below `root` in document order, not entering overlays nor `stopAt`. */
function componentsBelow(root: Element, stopAt?: (el: WithState) => boolean): WithState[] {
    const found: WithState[] = []
    const visit = (el: Element) => {
        for (const child of childrenOf(el)) {
            if (OVERLAY_TAGS.has(child.localName)) continue
            if (child.localName === 'mateu-component') {
                if (stopAt?.(child as WithState)) continue
                found.push(child as WithState)
            }
            visit(child)
        }
    }
    visit(root)
    return found
}

/**
 * The loaded islands inside `host` that take part in its save, keyed by `_hostSave`. Overlays are
 * not walked (a dialog's form is not part of the page's save); an island nested in another is
 * collected on its own and left out of its parent's state.
 */
export function collectHostSaveIslands(host: Element): Record<string, State> {
    const islands: Record<string, State> = {}
    for (const { key, wrapper, innermost } of hostSaveIslandsBelow(host)) {
        islands[key] = islandStateOf(key, wrapper.state, innermost.map(c => c.state))
    }
    return islands
}

/**
 * The components whose state a host's save posts (the walk of {@link collectHostSaveIslands}):
 * each island's wrapper and its innermost components. The parts that load after the page in them
 * gate the host's save (deferred parts, A9) — the same walk, so the two cannot differ.
 */
export function hostSaveIslandComponents(host: Element): Element[] {
    return hostSaveIslandsBelow(host).flatMap(({ wrapper, innermost }) => [wrapper as unknown as Element, ...innermost as unknown as Element[]])
}

function hostSaveIslandsBelow(host: Element): { key: string, wrapper: WithState, innermost: WithState[] }[] {
    const out: { key: string, wrapper: WithState, innermost: WithState[] }[] = []
    const seen = new Set<string>()
    for (const component of componentsBelow(host)) {
        const key = hostSaveKeyOf(component.state)
        if (!key || seen.has(key)) continue
        const isIsland = (el: WithState) => !!hostSaveKeyOf(el.state)
        const inner = componentsBelow(component, isIsland)
        if (inner.length === 0) continue
        seen.add(key)
        // the innermost ones: the outer layers (shell, ux…) only echo the host's state
        const innermost = inner.filter(c => componentsBelow(c, isIsland).length === 0)
        out.push({ key, wrapper: component, innermost })
    }
    return out
}
