/**
 * What the page behind a route looked like the last time: a listing or a form. The first load of a
 * route has nothing on screen and the server has not said yet what comes, so the placeholder takes
 * the shape seen before; a route never seen gets a neutral one.
 *
 * Only that one word is kept, under a hash of the route: neither the page's values nor the route
 * (which may carry an id or a name) can be read from the browser's storage.
 */
export type PageShape = 'listing' | 'form'

const KEY = 'mateu-page-shapes'
const MAX_ENTRIES = 100

type Node = { metadata?: { type?: string }, children?: unknown } | null | undefined

/** The first listing or field found in the page's tree says what it is; neither → undefined. */
export const shapeOf = (component: unknown): PageShape | undefined => {
    const node = component as Node
    if (!node || typeof node !== 'object') return undefined
    const type = node.metadata?.type
    if (type === 'Crud') return 'listing'
    if (type === 'FormField') return 'form'
    // a container's content travels among its children or in a slot of its metadata (a card's `content`)
    const slots = Object.values(node.metadata ?? {}).flat().filter((v) => !!v && typeof v === 'object' && 'metadata' in v)
    for (const child of [...slots, ...(Array.isArray(node.children) ? node.children : [])]) {
        const shape = shapeOf(child)
        if (shape) return shape
    }
    return undefined
}

const hashOf = (text: string): string => {
    let h = 0x811c9dc5
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
    return (h >>> 0).toString(36)
}

const read = (): [string, PageShape][] => {
    try {
        const stored = JSON.parse(localStorage.getItem(KEY) ?? '[]')
        return Array.isArray(stored) ? stored : []
    } catch {
        return []
    }
}

export const shapeSeenAt = (key: string): PageShape | undefined => {
    const h = hashOf(key)
    const shape = read().find((e) => Array.isArray(e) && e[0] === h)?.[1]
    return shape === 'listing' || shape === 'form' ? shape : undefined
}

export const rememberShape = (key: string, component: unknown): void => {
    const shape = shapeOf(component)
    if (shape === shapeSeenAt(key)) return
    const h = hashOf(key)
    const others = read().filter((e) => Array.isArray(e) && e[0] !== h)
    try {
        localStorage.setItem(KEY, JSON.stringify(shape ? [[h, shape], ...others].slice(0, MAX_ENTRIES) : others))
    } catch { /* unavailable or full: the neutral placeholder does */ }
}
