/**
 * The parts of a page's tree that load after it (`load`, 3.5), read off the wire tree — shared by
 * every renderer (the Lit ones, the React ones on the React Native core, React Native itself): no
 * DOM, no Lit, no aliases; imports only deferredParts.ts / deferredPartsHost.ts types.
 */
import { intoKeys, type LoadDto } from './deferredParts.ts'
import type { PartDef } from './deferredPartsHost.ts'

type Json = Record<string, unknown>
type Node = Json & { id?: string, type?: string, load?: LoadDto | null, metadata?: Json, children?: unknown[] }

const CLIENT_SIDE = 'ClientSide'
const SERVER_SIDE = 'ServerSide'

/** What a part without an id shows (A16): it is never asked for. */
export const MISSING_PART_ID_TEXT = 'A part that loads later needs an id.'

/** Whether a node carries a load (present, not null, not empty). */
export const hasLoad = (node: unknown): boolean => {
    const load = (node as Node | null)?.load
    return !!load && typeof load === 'object' && Object.keys(load).length > 0
}

/** A part's id: the node's own, trimmed; null when it has none or a blank one (A16: `invalid_load`). */
export const partIdOf = (node: unknown): string | null => {
    const id = (node as Node | null)?.id
    return typeof id === 'string' && id.trim() ? id.trim() : null
}

/** A node with a load but no id: drawn as the part's error, never asked for (A16). */
export const lacksPartId = (node: unknown): boolean =>
    (node as Node | null)?.type === CLIENT_SIDE && hasLoad(node) && partIdOf(node) === null

const labelOf = (node: Node): string => {
    const m = node.metadata ?? {}
    for (const k of ['title', 'label', 'header', 'caption']) {
        const v = m[k]
        if (typeof v === 'string' && v.trim()) return v
    }
    return node.id ?? ''
}

/** Whether a part holds a field the user can edit (only those gate a save). */
const holdsEditableField = (node: unknown, seen = new Set<unknown>()): boolean => {
    if (!node || typeof node !== 'object' || seen.has(node)) return false
    seen.add(node)
    if (Array.isArray(node)) return node.some((n) => holdsEditableField(n, seen))
    const o = node as Json
    if (o['type'] === 'FormField' && typeof o['fieldId'] === 'string' && !o['readOnly']) return true
    return Object.values(o).some((v) => v && typeof v === 'object' && holdsEditableField(v, seen))
}

/** What a part with two of its id in one view shows (A16): neither is asked for. */
export const duplicatePartIdText = (id: string): string => `Two parts have the id ${id}.`

/** A part that can't be asked for (A16): no id, or an id two parts of the view share. */
export interface InvalidPart {
    /** null: it has none. */
    id: string | null
    label: string
    editable: boolean
    message: string
}

/** Every node with a load in a view's tree, down to (not into) the server-side components inside it. */
const loadNodesOf = (root: unknown): Node[] => {
    const out: Node[] = []
    const seen = new Set<unknown>()
    // the components in a node's metadata too (a Card's or a section's `content`, a `header`…):
    // Java draws a section's fields there, not in `children`
    const inMetadata = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(inMetadata)
        else if (isComponent(v)) visit(v as Node, false)
        else if (v && typeof v === 'object') Object.values(v as Json).forEach(inMetadata)
    }
    const visit = (node: Node | undefined, top: boolean) => {
        if (!node || typeof node !== 'object' || seen.has(node)) return
        seen.add(node)
        if (!top && node.type !== CLIENT_SIDE) return
        if (node.type === CLIENT_SIDE && hasLoad(node)) out.push(node)
        for (const v of Object.values(node.metadata ?? {})) inMetadata(v)
        for (const child of node.children ?? []) visit(child as Node, false)
    }
    visit(root as Node, true)
    return out
}

const idCounts = (nodes: readonly Node[]): Map<string, number> => {
    const counts = new Map<string, number>()
    for (const n of nodes) { const id = partIdOf(n); if (id) counts.set(id, (counts.get(id) ?? 0) + 1) }
    return counts
}

/** The ids of the fields the user can edit in a view (not inside the server-side components in it). */
const editableFieldIdsOf = (root: unknown): Set<string> => {
    const out = new Set<string>()
    const seen = new Set<unknown>()
    const visit = (v: unknown, top: boolean) => {
        if (!v || typeof v !== 'object' || seen.has(v)) return
        seen.add(v)
        if (Array.isArray(v)) { v.forEach((x) => visit(x, false)); return }
        const o = v as Json
        if (!top && o['type'] === SERVER_SIDE) return
        if (o['type'] === 'FormField' && typeof o['fieldId'] === 'string' && !o['readOnly']) out.add(o['fieldId'])
        Object.values(o).forEach((x) => visit(x, false))
    }
    visit(root, true)
    return out
}

/**
 * Whether a part's load can leave an editable field blank: it holds one, or it FILLS one (an
 * `into` key that is the id of an editable field anywhere in its view: a card whose load fills the
 * form's `name`). Only those gate a save.
 */
const fillsOrHoldsEditable = (node: Node, id: string | null, editable: ReadonlySet<string>): boolean =>
    holdsEditableField(node) || (!!node.load && intoKeys(node.load, id ?? '').some((k) => editable.has(k)))

/**
 * The parts with a `load` in a view's tree, down to (not into) the server-side components inside
 * it: those are views of their own, with their own parts. A part without an id, or whose id another
 * part of the view has too, is not one of them (A16): see {@link invalidPartsOf}.
 */
export function partsOf(root: unknown): PartDef[] {
    const nodes = loadNodesOf(root)
    const counts = idCounts(nodes)
    const editable = editableFieldIdsOf(root)
    return nodes.flatMap((node) => {
        const id = partIdOf(node)
        if (!id || counts.get(id)! > 1) return []
        return [{ id, load: node.load!, type: node.metadata?.['type'] as string | undefined,
            label: labelOf(node), editable: fillsOrHoldsEditable(node, id, editable) }]
    })
}

/** The parts of a view that can't be asked for (A16), each with the error it shows in its place. */
export function invalidPartsOf(root: unknown): InvalidPart[] {
    const nodes = loadNodesOf(root)
    const counts = idCounts(nodes)
    const editable = editableFieldIdsOf(root)
    return nodes.flatMap((node) => {
        const id = partIdOf(node)
        if (id && counts.get(id)! === 1) return []
        return [{ id, label: labelOf(node), editable: fillsOrHoldsEditable(node, id, editable),
            message: id ? duplicatePartIdText(id) : MISSING_PART_ID_TEXT }]
    })
}

/** A signature of a tree's parts: the controller is made again only when it changes. */
export const partsSignature = (defs: readonly PartDef[]): string => JSON.stringify(defs.map((d) => [d.id, d.load, d.editable]))

const isComponent = (v: unknown): boolean => !!v && typeof v === 'object' && 'type' in (v as Json)
    && ((v as Json)['type'] === CLIENT_SIDE || (v as Json)['type'] === SERVER_SIDE)

/** The state keys a node SHOWS, read off its OWN metadata (not its child components'). */
export function shownKeys(node: unknown): string[] {
    const m = ((node as Node | null)?.metadata ?? {}) as Json
    const out: string[] = []
    if (m['type'] === 'FormField' && typeof m['fieldId'] === 'string') out.push(m['fieldId'])
    const own = JSON.stringify(m, (k, v) => (k !== '' && isComponent(v) ? undefined : v))
    for (const match of own.matchAll(/\$\{\s*state\.([A-Za-z_$][A-Za-z0-9_$]*)/g)) out.push(match[1]!)
    return out
}

/** Whether a node shows one of these keys (it waits while its part loads). */
export const showsAny = (node: unknown, keys: ReadonlySet<string>): boolean => shownKeys(node).some((k) => keys.has(k))

/**
 * The first node, in drawing order, of a part's content that shows one of its keys (where a failed
 * part's error goes), or null when none does — then the content tells nothing of what waits, and
 * the whole part is its placeholder. Walks the children and the components in metadata; not into
 * a nested part (it has its own) nor a server-side component.
 */
export function firstValueNode(part: unknown, keys: ReadonlySet<string>): Json | null {
    const seen = new Set<unknown>()
    const visit = (node: unknown, top: boolean): Json | null => {
        if (!node || typeof node !== 'object' || seen.has(node)) return null
        seen.add(node)
        if (Array.isArray(node)) {
            for (const n of node) { const hit = visit(n, false); if (hit) return hit }
            return null
        }
        const o = node as Node
        if (isComponent(o)) {
            if (o.type === SERVER_SIDE || (!top && o.load)) return null
            if (!top && showsAny(o, keys)) return o
            for (const v of Object.values(o.metadata ?? {})) { const hit = visit(v, false); if (hit) return hit }
            return visit(o.children ?? [], false)
        }
        for (const v of Object.values(o)) { const hit = visit(v, false); if (hit) return hit }
        return null
    }
    return visit(part, true)
}
