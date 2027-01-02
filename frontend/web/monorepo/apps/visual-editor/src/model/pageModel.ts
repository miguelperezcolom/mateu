import { stringify } from 'yaml'
import { parseSpec } from './specYaml'
import {
    FieldOverride, InferredField, LayoutDelta, applyDelta, deltaBetween, readDelta, writeDelta,
} from './layoutDelta'
import { ProjectImage, isImageProp, previewImageSrc } from './projectImages'

/**
 * A single node of a Mateu page layout: a `type` plus arbitrary scalar props and an
 * optional `content` list of children (the wire convention — see the YAML page specs).
 */
export interface PageNode {
    type: string
    content?: PageNode[]
    // scalar props: label, text, actionId, id, dataType, stereotype, spacing, padding…
    [key: string]: unknown
}

/**
 * A parsed page: the `layout` tree plus the optional view model FQN (`viewModel:`, envelope form). `bare`
 * records whether the source file was a bare component tree (legacy, no envelope) so we can
 * serialize it back in the same shape.
 */
export interface PageDoc {
    modelView?: string
    layout: PageNode
    bare: boolean
    /**
     * The delta the file carried, when it was written as `layoutDelta:` rather than `layout:`.
     * Until the contract arrives there is nothing to apply it to, so `layout` stays a placeholder
     * and `hydrate` fills it in.
     */
    delta?: LayoutDelta
    /**
     * What inference produces for `modelView`, from the server's `__contract__`. Its presence is
     * what lets the editor save a delta at all: without it there is nothing to diff against, and
     * the only honest thing to write is a snapshot.
     */
    inferred?: InferredField[]
    /**
     * The view model a delta page is bound to through the ROUTE graph (routes.yaml), when the file
     * declares no `viewModel:` — what it was hydrated against. Never written to the file.
     */
    boundModel?: string
    /**
     * A PARTIAL authored as a top-level `content:` list of components (no single root) — a reusable
     * fragment, inlined wherever a `Partial ref` names it. For editing it is wrapped in a synthetic
     * `VerticalLayout` (a tree needs a root and the backend preview needs a `type`); {@link
     * serializePage} unwraps it back to the bare `content:` list so the authored shape is preserved
     * (a `VerticalLayout` would add a layout container the fragment never had). A partial authored as
     * a single bare component is just a `bare` doc — indistinguishable from, and edited like, a page
     * layout, which is exactly right.
     */
    fragment?: boolean
    /**
     * Page-level triggers (on-load / on-event / on-value-change → an action) declared next to the
     * layout. Authorable in classless YAML (a definition-only page can preload, react to an event…).
     */
    triggers?: PageTrigger[]
    /**
     * Other top-level envelope keys the editor does not model (e.g. `actions:`, `state:`) — kept
     * VERBATIM so a round-trip through the editor never drops the write half of a classless page.
     */
    rest?: Record<string, unknown>
    /**
     * The file did not load — invalid YAML or a recursive alias — and this is why. The doc is then a
     * read-only placeholder: the editor shows the error and refuses every edit, because writing its
     * empty layout back would replace the whole file (which the author can fix as text).
     */
    parseError?: string
    /** A rootless fragment's top-level keys other than `content` (kept verbatim on write). */
    fragmentRest?: Record<string, unknown>
}

/** A page-level trigger. Known fields are edited; `extra` preserves anything else on round-trip. */
export interface PageTrigger {
    type: string
    actionId?: string
    /** OnCustomEventTrigger. */
    eventName?: string
    /** OnValueChangeTrigger. */
    propertyName?: string
    extra: Record<string, unknown>
}

/** The trigger types the editor offers; the discriminator matches the backend's registered names. */
export const TRIGGER_TYPES = ['OnLoadTrigger', 'OnCustomEventTrigger', 'OnValueChangeTrigger'] as const

const TRIGGER_KNOWN = ['type', 'actionId', 'eventName', 'propertyName']

function toPageTrigger(raw: any): PageTrigger {
    return {
        type: typeof raw?.type === 'string' ? raw.type : 'OnLoadTrigger',
        actionId: raw?.actionId,
        eventName: raw?.eventName,
        propertyName: raw?.propertyName,
        extra: omit(raw && typeof raw === 'object' ? raw : {}, TRIGGER_KNOWN),
    }
}

export function pageTriggerToRaw(t: PageTrigger): Record<string, unknown> {
    const out: Record<string, unknown> = { type: t.type }
    if (t.actionId) out.actionId = t.actionId
    if (t.eventName) out.eventName = t.eventName
    if (t.propertyName) out.propertyName = t.propertyName
    return { ...out, ...t.extra }
}

function omit(obj: Record<string, unknown>, keys: string[]): Record<string, unknown> {
    const out: Record<string, unknown> = {}
    for (const k of Object.keys(obj)) if (!keys.includes(k)) out[k] = obj[k]
    return out
}

/** Split an envelope's triggers + the other non-layout keys (kept verbatim) off the root object. */
function envelopeExtras(root: any): { triggers?: PageTrigger[]; rest?: Record<string, unknown> } {
    const triggers = Array.isArray(root?.triggers) ? root.triggers.map(toPageTrigger) : undefined
    const rest = omit(root && typeof root === 'object' ? root : {}, ['viewModel', 'layout', 'layoutDelta', 'triggers'])
    return { triggers, rest: Object.keys(rest).length ? rest : undefined }
}

/** How this page will be written back — and, for a page with a model, what that costs. */
export type SaveShape =
    /** No model view: a `layout:` is the only truth there is, and nothing is being frozen. */
    | 'static'
    /** A delta over the inferred layout. Inference keeps running; the page keeps following its model. */
    | 'delta'
    /** A full snapshot of a page that HAS a model — this is what takes the screen out of inference. */
    | 'snapshot'

/**
 * One step of a {@link NodePath}: a NUMBER is a child index into the node's `content` list; a STRING
 * `"<key>.<index>"` is an index into another component list the node carries — a *slot* such as a
 * Listing's `columns`/`filters`/`toolbar`, a Form's `buttons`, a TabLayout's `tabs`. Slots are what
 * made most of a real page unreachable when paths could only follow `content`.
 */
export type PathSeg = number | string

/** A path is a list of steps into successive child lists (see {@link PathSeg}). `[]` = the root. */
export type NodePath = PathSeg[]

/** The slot step for child `index` of the list under `key` (e.g. `columns.2`). */
export function slotSeg(key: string, index: number): string {
    return `${key}.${index}`
}

/** Split a step into the list key it indexes (`content` for a number) and the index. */
export function splitSeg(seg: PathSeg): { key: string; index: number } {
    if (typeof seg === 'number') return { key: 'content', index: seg }
    const dot = seg.lastIndexOf('.')
    return { key: seg.slice(0, dot), index: Number(seg.slice(dot + 1)) }
}

/** The same kind of step (same list) at another index. */
export function withIndex(seg: PathSeg, index: number): PathSeg {
    return typeof seg === 'number' ? index : slotSeg(splitSeg(seg).key, index)
}

/** The list (content or a slot) under `key` on a node, or undefined when it holds none. */
export function listOf(node: PageNode | undefined, key: string): PageNode[] | undefined {
    const v = node?.[key]
    return Array.isArray(v) ? (v as PageNode[]) : undefined
}

/** The child a step leads to from `node`. */
export function childAt(node: PageNode | undefined, seg: PathSeg): PageNode | undefined {
    const { key, index } = splitSeg(seg)
    const child = listOf(node, key)?.[index]
    return child && typeof child === 'object' ? child : undefined
}

const RESERVED = new Set(['type', 'content'])

/** What the server reads at the root of a page file, beside its `layout:`. */
const PAGE_KEYS = ['$schema', 'actions', 'pageType']

/** Parse YAML page text into a PageDoc (envelope-aware, like YamlUidlLoader). */
export function parsePage(yaml: string): PageDoc {
    let root: unknown
    try {
        // An alias (`*x`) parses as the SAME object as its anchor: editing one use in the editor
        // would edit every use. Each position gets its own copy; on write, `writePreserving` puts
        // the alias back wherever the data still equals the anchor.
        root = unshared(parseSpec(yaml))
    } catch (e) {
        // Not blank and does not load: say so, and give nothing an edit could be written from.
        return {
            layout: { type: 'VerticalLayout', content: [] },
            bare: true,
            parseError: e instanceof Error ? e.message : String(e),
        }
    }
    if (root && typeof root === 'object' && 'layoutDelta' in (root as object)) {
        // A delta is not a tree: there is nothing to render until inference says what it applies
        // to. `hydrate` turns it into an editable layout once the contract arrives.
        return {
            modelView: (root as any).viewModel ?? undefined,
            layout: { type: 'FormLayout', content: [] },
            bare: false,
            delta: readDelta((root as any).layoutDelta),
            ...envelopeExtras(root),
        }
    }
    if (root && typeof root === 'object' && 'layout' in (root as object)) {
        return {
            modelView: (root as any).viewModel ?? undefined,
            layout: normalize((root as any).layout),
            bare: false,
            ...envelopeExtras(root),
        }
    }
    // An empty/blank/whitespace file is an EMPTY editable page (a droppable VerticalLayout), not a
    // text node — sending empty YAML to __preview__ makes the backend answer "Invalid or empty YAML".
    if (root == null || (typeof root === 'object' && Object.keys(root as object).length === 0)) {
        return { layout: { type: 'VerticalLayout', content: [] }, bare: true }
    }
    // A partial authored as a `content:` list (no top-level `type`): a rootless fragment. Wrap its
    // children in a synthetic VerticalLayout so it has a tree root + previews, remembering the shape.
    if (typeof root === 'object' && !('type' in (root as object)) && Array.isArray((root as any).content)) {
        const rest = omit(root as Record<string, unknown>, ['content'])
        return {
            layout: { type: 'VerticalLayout', content: (root as any).content.map(normalize) },
            bare: true,
            fragment: true,
            ...(Object.keys(rest).length ? { fragmentRest: rest } : {}),
        }
    }
    // The page's triggers sit on its root, next to its actions: read from there, written back there.
    const layout = normalize(root)
    const triggers = Array.isArray(layout.triggers) ? layout.triggers.map(toPageTrigger) : undefined
    if (triggers) delete layout.triggers
    return { layout, bare: true, ...(triggers ? { triggers } : {}) }
}

/**
 * Serialize a PageDoc back to YAML — as a `layoutDelta:` whenever the edits are expressible as one,
 * and as a `layout:` otherwise.
 *
 * This is the decision the whole feature turns on. Writing a `layout:` is not a formatting choice:
 * explicit always wins on the server, so a snapshot takes the screen out of inference for good and
 * a field added to the model afterwards silently never appears. A delta keeps the screen following
 * its model. So: prefer the delta, fall back to the snapshot only when the human did something a
 * delta cannot say, and let the caller tell them which happened (see {@link saveShape}).
 */
export function serializePage(doc: PageDoc): string {
    // A slot child rides as an array in the editor; restore its authored single-object shape on write.
    const layout = denormalizeSlots(doc.layout)
    if (doc.fragment) {
        // Unwrap the synthetic editing container back to the authored `content:` list, so the partial
        // stays a rootless fragment (inlined at the use site) rather than gaining a VerticalLayout.
        // Any other top-level key the fragment carried is written back verbatim.
        return stringify({ ...(doc.fragmentRest ?? {}), content: (layout.content ?? []) })
    }
    // A bare page (a single component, no envelope) serializes as just that component, its triggers
    // among its keys, as the server reads them. Only a view model needs the `layout:` envelope.
    const triggers = doc.triggers?.length ? { triggers: doc.triggers.map(pageTriggerToRaw) } : {}
    if (doc.bare && !doc.modelView && !doc.rest) return stringify({ ...layout, ...triggers })
    const envelope: Record<string, unknown> = {}
    if (doc.modelView) envelope.viewModel = doc.modelView
    // A delta not hydrated yet (no contract: the app is not running, or it never answered) has
    // nothing on the canvas it could be rebuilt from: it is written back exactly as it was read,
    // never as an empty `layout:` over it (GA review 2, N-3) — the editor refuses edits meanwhile.
    const delta = doc.delta && !doc.inferred ? doc.delta : expressibleDelta(doc)
    if (delta) {
        // An empty delta still writes the key: `layoutDelta: {}` says "a human looked and changed
        // nothing", which is different from a page that was never edited — and, unlike `layout:`,
        // it costs the screen nothing.
        envelope.layoutDelta = writeDelta(delta)
    } else {
        envelope.layout = layout
    }
    // The page's own keys are read at the root only: under `layout:` they would be there and do nothing.
    if (doc.bare) {
        for (const key of PAGE_KEYS) {
            if (layout[key] === undefined) continue
            envelope[key] = layout[key]
            delete layout[key]
        }
    }
    // The write half of a classless page: triggers first (editable), then everything else verbatim so
    // `actions:`/`state:`/… survive a round trip.
    Object.assign(envelope, triggers)
    if (doc.rest) Object.assign(envelope, doc.rest)
    return stringify(envelope)
}

/** What {@link serializePage} will write, and therefore what the edit costs. */
export function saveShape(doc: PageDoc): SaveShape {
    if (doc.delta && !doc.inferred) return 'delta'
    if (!(doc.modelView ?? doc.boundModel)) return 'static'
    return expressibleDelta(doc) ? 'delta' : 'snapshot'
}

/**
 * The delta equivalent to the current layout, or null when the layout says something a delta
 * cannot.
 *
 * A delta speaks about FIELDS: which ones, in what order, with which per-field tweaks. It cannot
 * say "wrap these two in a card inside a tab" — and that limit is not an omission, it is what makes
 * a delta survive a model change at all. So the moment the tree holds anything but a flat run of
 * known fields, the honest answer is a snapshot.
 */
function expressibleDelta(doc: PageDoc): LayoutDelta | null {
    if (!doc.inferred || !(doc.modelView ?? doc.boundModel)) return null
    const inferredIds = doc.inferred.map((f) => f.id)
    const root = doc.layout
    if (root.type !== 'FormLayout' && root.type !== 'VerticalLayout') return null
    if (scalarProps(root).some((k) => k !== 'id')) return null
    const children = root.content ?? []
    const desired: string[] = []
    const overrides: Record<string, FieldOverride> = {}
    for (const child of children) {
        if (child.type !== 'FormField') return null
        const id = typeof child.id === 'string' ? child.id : ''
        if (!inferredIds.includes(id) || desired.includes(id)) return null
        if (Array.isArray(child.content) && child.content.length) return null
        desired.push(id)
        const inferred = doc.inferred.find((f) => f.id === id)!
        const override: FieldOverride = {}
        if (typeof child.label === 'string' && child.label !== (inferred.label ?? '')) {
            override.label = child.label
        }
        if (typeof child.colspan === 'number') override.colspan = child.colspan
        // Any other authored prop is something a delta cannot carry.
        for (const key of scalarProps(child)) {
            if (!DELTA_PROPS.has(key)) return null
        }
        if (Object.keys(override).length) overrides[id] = override
    }
    return deltaBetween(inferredIds, desired, overrides)
}

/** The only per-field props a delta can carry; anything else forces a snapshot. */
const DELTA_PROPS = new Set(['id', 'label', 'colspan'])

/**
 * Fill in a doc's layout from the contract: apply the delta it carried, or — for a page that was
 * saved as a snapshot — just record what inference would have produced, so the next save can go
 * back to being a delta if the human's edits allow it.
 *
 * Called once the `__contract__` response arrives. A page whose model the server cannot resolve
 * keeps working exactly as before; it simply never gains the delta option.
 */
export function hydrate(doc: PageDoc, inferred: InferredField[], boundModel?: string): PageDoc {
    const hydrated: PageDoc = { ...doc, inferred, ...(boundModel && !doc.modelView ? { boundModel } : {}) }
    if (!doc.delta) return hydrated
    const ids = applyDelta(inferred.map((f) => f.id), doc.delta)
    hydrated.layout = {
        type: 'FormLayout',
        content: ids.map((id) => fieldNode(id, inferred, doc.delta!)),
    }
    return hydrated
}

function fieldNode(id: string, inferred: InferredField[], delta: LayoutDelta): PageNode {
    const from = inferred.find((f) => f.id === id)
    const override = delta.overrides[id] ?? {}
    const node: PageNode = { type: 'FormField', id }
    const label = override.label ?? from?.label
    if (label) node.label = label
    if (override.colspan) node.colspan = override.colspan
    return node
}

/**
 * A copy of parsed data in which no object is reached twice: every alias use becomes its own object.
 * Terminates because `parseSpec` refuses a recursive alias; the `yaml` library caps alias expansion.
 */
export function unshared<T>(value: T): T {
    if (Array.isArray(value)) return value.map(unshared) as T
    if (value && typeof value === 'object') {
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(value)) out[k] = unshared(v)
        return out as T
    }
    return value
}

/** A raw authored component as the editor holds it (its single children as 1-element lists). */
export const normalized = (node: unknown): PageNode => normalize(node)

function normalize(node: any): PageNode {
    if (!node || typeof node !== 'object') return { type: 'Text', text: String(node ?? '') }
    if (!node.type) node.type = 'VerticalLayout'
    return normalizeSlots(node) as PageNode
}

/**
 * A `Slotted` holds ONE child under `content` as a single object (schema `content: $ref Component`),
 * not the `content: [...]` array every other container uses. The whole path model — {@link nodeAt},
 * {@link isContainer}, the mutators, the outline — assumes an array, so a slot child was unreachable:
 * you could not select it, edit its props, or drop into an empty slot.
 *
 * Rather than teach every function a second child shape, we normalise a slot's single child into a
 * 1-element array on the way IN (here) and back to a single object on the way OUT
 * ({@link denormalizeSlots}), exactly as this file already wraps/unwraps a rootless partial. In the
 * editor a `Slotted` is then an ordinary array-container and everything works unchanged.
 *
 * Deep + in place (the tree is small); returns the same node for convenient chaining.
 */
function normalizeSlots(node: any): any {
    if (!node || typeof node !== 'object') return node
    if (SINGLE_CONTENT.has(node.type) && node.content != null && !Array.isArray(node.content)) {
        node.content = [node.content] // single child → 1-element array
    }
    // The other single-component props (a Card's title/header/footer, a Dialog's header…) become
    // 1-element slots the same way, so they show in Layers and select from the canvas.
    for (const key of SINGLE_SLOTS[node.type] ?? []) {
        const v = node[key]
        if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.type === 'string') node[key] = [v]
    }
    for (const key of Object.keys(node)) {
        const v = node[key]
        if (Array.isArray(v)) v.forEach((c) => { if (c && typeof c === 'object' && typeof c.type === 'string') normalizeSlots(c) })
    }
    return node
}

/**
 * The components whose `content` is ONE component (schema `content: $ref Component`), not a list.
 * The editor edits them as 1-element lists and writes them back as a single object. Pinned to the
 * generated schema by `pageModel.slots.test.ts`, so a new single-child component fails loudly.
 */
export const SINGLE_CONTENT = new Set([
    'AccordionPanel', 'BoardLayoutItem', 'Card', 'ConfirmDialog', 'Container', 'CustomField', 'DashboardPanel',
    'Details', 'Dialog', 'Drawer', 'FoldoutPanel', 'FullWidth', 'Popover', 'Scroller', 'Slotted', 'Tab',
])

/**
 * The inverse of {@link normalizeSlots} for serialization: a `Slotted`'s array `content` collapses
 * back to the authored single-object shape — empty → the key is dropped, one child → that child,
 * and (defensively — a slot holds one child) several → wrapped in a `VerticalLayout` so the value
 * stays a single Component. Returns a CLONE; the live doc keeps its array form for editing.
 */
function denormalizeSlots(node: any): any {
    if (!node || typeof node !== 'object') return node
    const out: any = { ...node }
    for (const key of Object.keys(out)) {
        const v = out[key]
        if (!Array.isArray(v)) continue
        out[key] = v.map((c) => (c && typeof c === 'object' && typeof c.type === 'string' ? denormalizeSlots(c) : c))
    }
    const singles = [...(SINGLE_CONTENT.has(out.type) ? ['content'] : []), ...(SINGLE_SLOTS[out.type] ?? [])]
    for (const key of singles) {
        if (!Array.isArray(out[key])) continue
        const children = out[key]
        if (children.length === 0) delete out[key]
        else if (children.length === 1) out[key] = children[0]
        else out[key] = { type: 'VerticalLayout', content: children }
    }
    return out
}

/**
 * The props OTHER than `content` that hold ONE component (schema `$ref Component`/`UserTrigger`): a
 * Card's title/header/media/footer, a Dialog's header/footer, a Details' summary… Edited as
 * 1-element slots (reachable in Layers and from the canvas), written back as a single object.
 * Pinned to the generated schema by `pageModel.slots.test.ts`.
 */
export const SINGLE_SLOTS: Record<string, string[]> = {
    ButtonGroup: ['primary'],
    Card: ['media', 'headerPrefix', 'header', 'title', 'subtitle', 'headerSuffix', 'footer'],
    ContentLink: ['componentSupplier', 'component'],
    ContextMenu: ['wrapped'],
    Details: ['summary'],
    Dialog: ['header', 'footer'],
    Drawer: ['header', 'footer'],
    FieldLink: ['component'],
    FoldoutLayout: ['overview'],
    FoldoutPanel: ['summary'],
    Form: ['avatar'],
    MasterDetailLayout: ['master', 'detail'],
    Menu: ['component'],
    MessageList: ['input'],
    MethodLink: ['component'],
    Popover: ['wrapped'],
    RouteLink: ['component'],
    RuleLink: ['component'],
    SplitLayout: ['master', 'detail'],
    Tooltip: ['wrapped'],
}

/** The node at `path`, or undefined if the path does not resolve. */
export function nodeAt(doc: PageDoc, path: NodePath): PageNode | undefined {
    let node: PageNode | undefined = doc.layout
    for (const seg of path) {
        node = childAt(node, seg)
        if (!node) return undefined
    }
    return node
}

/** The list holding the node at `path` and its index in it — undefined for the root / a dangling path. */
function holderOf(doc: PageDoc, path: NodePath): { list: PageNode[]; index: number; parentPath: NodePath } | undefined {
    if (path.length === 0) return undefined
    const parentPath = path.slice(0, -1)
    const parent = parentPath.length ? nodeAt(doc, parentPath) : doc.layout
    const { key, index } = splitSeg(path[path.length - 1])
    const list = listOf(parent, key)
    return list ? { list, index, parentPath } : undefined
}

/** The scalar (non-structural) property keys of a node, for the properties panel. */
export function scalarProps(node: PageNode): string[] {
    return Object.keys(node).filter((k) => !RESERVED.has(k))
}

/** The slot lists a node actually carries (component lists other than `content`), in authored order. */
export function presentSlots(node: PageNode): string[] {
    return Object.keys(node).filter((k) => k !== 'content' && Array.isArray(node[k])
        && (node[k] as unknown[]).every((c) => c && typeof c === 'object' && typeof (c as PageNode).type === 'string'))
}

/** Append `child` to the slot list `key` of the node at `parentPath` (creating the list). Returns its path. */
export function insertIntoSlot(doc: PageDoc, parentPath: NodePath, key: string, child: PageNode): NodePath {
    const parent = parentPath.length ? nodeAt(doc, parentPath) : doc.layout
    if (!parent) return parentPath
    if (key === 'content') {
        insertChild(parent, parent.content?.length ?? 0, child)
        return [...parentPath, parent.content!.length - 1]
    }
    const list = Array.isArray(parent[key]) ? (parent[key] as PageNode[]) : (parent[key] = [] as PageNode[])
    list.push(child)
    return [...parentPath, slotSeg(key, list.length - 1)]
}

/** The layouts with no `content:`: their children go in lists or sides of their own (see model/placing.ts). */
const NO_CONTENT = new Set(['TabLayout', 'AccordionLayout', 'DashboardLayout', 'FoldoutLayout', 'BoardLayout', 'SplitLayout', 'MasterDetailLayout'])

/** Whether a node type is a container that accepts children under `content`: also while empty when it
 *  holds a single child (a Card, a Tab, a Slotted), so an empty one stays a drop target. */
export function isContainer(node: PageNode): boolean {
    if (NO_CONTENT.has(node.type)) return false
    return node.type.endsWith('Layout') || SINGLE_CONTENT.has(node.type) || Array.isArray(node.content)
}

/** The ids the fields of a tree are bound to. */
export function boundIdsOf(node: PageNode, out = new Set<string>()): Set<string> {
    if (node.type === 'FormField' && typeof node.id === 'string') out.add(node.id)
    for (const v of Object.values(node)) {
        if (Array.isArray(v)) v.forEach((c) => { if (c && typeof c === 'object' && typeof c.type === 'string') boundIdsOf(c as PageNode, out) })
    }
    return out
}

// --- structural edits (return the mutated doc; the model is small, in-place is fine) ---

export function updateProp(node: PageNode, key: string, value: unknown): void {
    if (value === undefined || value === '') delete node[key]
    else node[key] = value
}

export function insertChild(parent: PageNode, index: number, child: PageNode): void {
    if (!parent.content) parent.content = []
    parent.content.splice(Math.max(0, Math.min(index, parent.content.length)), 0, child)
}

/** Insert `node` as a sibling right after `path` (or into the root when `path` is `[]`). */
export function insertAfter(doc: PageDoc, path: NodePath, node: PageNode): NodePath {
    if (path.length === 0) {
        insertChild(doc.layout, doc.layout.content?.length ?? 0, node)
        return [(doc.layout.content!.length - 1)]
    }
    const h = holderOf(doc, path)
    if (!h) return insertAfter(doc, [], node)
    const index = h.index + 1
    h.list.splice(Math.min(index, h.list.length), 0, node)
    return [...h.parentPath, withIndex(path[path.length - 1], index)]
}

export function removeAt(doc: PageDoc, path: NodePath): void {
    const h = holderOf(doc, path)
    h?.list.splice(h.index, 1)
}

/** True when `prefix` is `path` or an ancestor of it (used to forbid dropping a node into itself). */
export function isPrefix(prefix: NodePath, path: NodePath): boolean {
    return prefix.length <= path.length && prefix.every((v, i) => path[i] === v)
}

/** Insert `node` as child `index` of the node at `parentPath` (`[]` = the root layout). */
export function insertAt(doc: PageDoc, parentPath: NodePath, index: number, node: PageNode): NodePath {
    const parent = parentPath.length ? nodeAt(doc, parentPath) : doc.layout
    if (!parent) return parentPath
    insertChild(parent, index, node)
    return [...parentPath, index]
}

/**
 * Move the node at `from` to child `index` of `toParentPath`. Guards against dropping a node into
 * itself/its own subtree. Removing the source shifts the siblings after it down by one, so the
 * target path is adjusted for that shift — both a step of `toParentPath` that passes through the
 * source's parent AFTER it, and the final `index` when they share a parent. Returns the node's new
 * path, or null when the move is illegal.
 */
export function moveNode(doc: PageDoc, from: NodePath, toParentPath: NodePath, index: number): NodePath | null {
    if (from.length === 0) return null
    if (isPrefix(from, toParentPath)) return null // can't drop into self/descendant
    const node = nodeAt(doc, from)
    if (!node) return null
    const fromParent = from.slice(0, -1)
    // Drag & drop moves within/between `content` lists; a slot item is reordered with `reorder`.
    if (typeof from[from.length - 1] !== 'number') return null
    const fromIndex = from[from.length - 1] as number
    removeAt(doc, from)
    // The source's removal shifts everything after it in fromParent down by one. If toParentPath
    // descends through fromParent at a later position, that step is now off by one.
    const toParent = [...toParentPath]
    const step = toParent[fromParent.length]
    if (isPrefix(fromParent, toParent) && toParent.length > fromParent.length && typeof step === 'number' && step > fromIndex) {
        toParent[fromParent.length] = step - 1
    }
    const sameParent = fromParent.length === toParent.length && fromParent.every((v, i) => toParent[i] === v)
    let target = index
    if (sameParent && fromIndex < target) target -= 1
    return insertAt(doc, toParent, target, node)
}

/** Move the child at `path` by `delta` (+1 down / -1 up) within its parent. */
export function reorder(doc: PageDoc, path: NodePath, delta: number): NodePath {
    const h = holderOf(doc, path)
    if (!h) return path
    const to = h.index + delta
    if (to < 0 || to >= h.list.length) return path
    const [item] = h.list.splice(h.index, 1)
    h.list.splice(to, 0, item)
    return [...h.parentPath, withIndex(path[path.length - 1], to)]
}

// --- DOM tagging: encode a path into a synthetic wire id and back ---

/** The synthetic `id` we stamp on each node before preview so the rendered DOM is path-addressable. */
export function pathToId(path: NodePath): string {
    return 've-' + (path.length ? path.join('-') : 'root')
}

export function idToPath(id: string | null | undefined): NodePath | null {
    if (!id || !id.startsWith('ve-')) return null
    const body = id.slice(3)
    if (body === 'root') return []
    const path: NodePath = []
    for (const part of body.split('-')) {
        if (/^\d+$/.test(part)) path.push(Number(part))
        else if (/^[A-Za-z_$][\w$]*\.\d+$/.test(part)) path.push(part)
        else return null
    }
    return path
}

/**
 * A deep clone of the layout with a synthetic path-based `id` stamped on every node, ready to
 * send to `__preview__`. The renderer stamps `id="${component.id}"` on each DOM element, so a
 * click can be mapped straight back to a node path — no structural alignment guesswork.
 */
export function decorateForPreview(doc: PageDoc, images: readonly ProjectImage[] = []): string {
    const clone = structuredClone(doc.layout)
    // A bare page's root also carries the PAGE's `actions:`/`triggers:` (a Form template that saves
    // and cancels). The canvas paints the layout and runs nothing: with them the page would come
    // back wrapped in a behaviour component the canvas does not draw, and paint blank.
    if (doc.bare) delete clone.actions
    stamp(clone, [])
    // A project image (`/img/hero.jpg`) is served by the app, not by whatever renders the canvas:
    // show it from where the host serves it. The file keeps the authored URL.
    if (images.length) resolveImages(clone, images)
    // Single-child slots go back to their authored single-object shape: the backend deserializes a
    // Card/Tab `content` as ONE component.
    return stringify(onThePage(denormalizeSlots(clone)))
}

/** What opens over the page when it is drawn: over the editor too, whose buttons then answer to nobody. */
const OVERLAYS = new Set(['Dialog', 'ConfirmDialog', 'Drawer', 'CookieConsent', 'Notification'])

/** Overlays drawn where they are written, as a card with the same parts. Each part keeps its `ve-` id. */
function onThePage(node: any): any {
    if (!node || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(onThePage)
    const out: any = {}
    for (const [k, v] of Object.entries(node)) out[k] = v && typeof v === 'object' ? onThePage(v) : v
    // with no address it would load the editor itself, inside the editor
    if (out.type === 'MicroFrontend' && !out.baseUrl) {
        return { type: 'Card', id: out.id, title: { type: 'Text', text: 'Micro frontend' }, content: { type: 'Text', text: 'Set its baseUrl to see it here.' }, variants: ['outlined'] }
    }
    if (!OVERLAYS.has(out.type)) return out
    const text = (t: unknown) => (typeof t === 'string' && t ? { type: 'Text', text: t } : undefined)
    const buttons = [out.canCancel ? out.cancelText || 'Cancel' : undefined, out.confirmText].filter(Boolean)
        .map((label) => ({ type: 'Button', label }))
    const card: any = {
        type: 'Card',
        id: out.id,
        title: text(out.headerTitle ?? (typeof out.header === 'string' ? out.header : undefined) ?? out.title),
        subtitle: text(typeof out.subtitle === 'string' && out.subtitle ? out.subtitle : out.type.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()),
        header: typeof out.header === 'object' ? out.header : undefined,
        content: out.content ?? text(out.message ?? out.text),
        footer: out.footer ?? (buttons.length ? { type: 'HorizontalLayout', content: buttons } : undefined),
        variants: ['outlined'],
    }
    for (const k of Object.keys(card)) if (card[k] === undefined) delete card[k]
    return card
}

function resolveImages(node: PageNode, images: readonly ProjectImage[]): void {
    for (const key of Object.keys(node)) {
        const v = node[key]
        if (typeof v === 'string' && isImageProp(key)) {
            const src = previewImageSrc(images, v)
            if (src) node[key] = src
        } else if (Array.isArray(v)) {
            v.forEach((c) => { if (c && typeof c === 'object' && typeof (c as PageNode).type === 'string') resolveImages(c as PageNode, images) })
        }
    }
}

function stamp(node: PageNode, path: NodePath): void {
    // A column's or a filter's `id` IS its binding (the row field it reads, the state key it writes),
    // so a slot item of those kinds keeps it — it is selected from the Layers panel instead. A grid
    // column keeps it wherever it sits (a Grid lists its columns under `content`): stamped, it would
    // read a row field called `ve-0-0` and every cell of the preview would come out empty.
    const inSlot = typeof path[path.length - 1] === 'string'
    const keepsId = SEMANTIC_ID.has(node.type) && (inSlot || COLUMN_TYPES.has(node.type))
    if (!keepsId) node.id = pathToId(path)
    for (const key of presentSlots(node)) {
        (node[key] as PageNode[]).forEach((child, i) => stamp(child, [...path, slotSeg(key, i)]))
    }
    if (Array.isArray(node.content)) {
        // An empty `content: []` breaks the backend's polymorphic Component deserializer
        // ("END_ARRAY, expected … type id") — notably a Card whose content is a single Component,
        // not a list. Omit empty content so an empty container is valid and renders blank.
        if (node.content.length === 0) delete node.content
        else node.content.forEach((child, i) => stamp(child, [...path, i]))
    }
}

/** Components whose `id` is a data binding, not a DOM handle. */
const SEMANTIC_ID = new Set(['FormField', 'GridColumn', 'GridGroupColumn'])
const COLUMN_TYPES = new Set(['GridColumn', 'GridGroupColumn'])

/**
 * True while the page is a `layoutDelta:` whose fields have not arrived (no contract yet): there
 * is nothing on the canvas an edit could be written from (GA review 2, N-3).
 */
export function awaitsItsContract(doc: PageDoc | undefined): boolean {
    return !!doc && !!doc.delta && !doc.inferred
}
