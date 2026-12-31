import { ComponentSpec, createNode } from './componentSchema'
import {
    NodePath, PageDoc, PageNode, SINGLE_SLOTS, boundIdsOf, insertIntoSlot, listOf, nodeAt, normalized,
} from './pageModel'
import { hasSample, thumbnailSample } from './thumbnailSamples'

/**
 * Where a component goes when it is added INTO another. A TabLayout has no `content:`: it has `tabs`,
 * each one a Tab. Written under `content:` the component was in the file and nowhere on the screen.
 */
const PARTS_OF: Record<string, { list: string; part: string; seed?: Record<string, unknown> }> = {
    TabLayout: { list: 'tabs', part: 'Tab', seed: { label: 'Tab' } },
    AccordionLayout: { list: 'panels', part: 'AccordionPanel', seed: { label: 'Panel' } },
    DashboardLayout: { list: 'items', part: 'DashboardPanel' },
    FoldoutLayout: { list: 'panels', part: 'FoldoutPanel', seed: { title: 'Panel', open: true } },
    BoardLayout: { list: 'rows', part: 'BoardLayoutRow' },
}
/** Two places, one component each: the first free one. */
const SIDES_OF: Record<string, string[]> = { SplitLayout: SINGLE_SLOTS.SplitLayout, MasterDetailLayout: SINGLE_SLOTS.MasterDetailLayout }

export function hasPlaces(node: PageNode | undefined): boolean {
    return !!node && (node.type in PARTS_OF || node.type in SIDES_OF)
}

/** Add `child` to the parts or sides of the node at `at`. Returns the child's path. */
export function placeInside(doc: PageDoc, at: NodePath, child: PageNode): NodePath {
    const parent = at.length ? nodeAt(doc, at)! : doc.layout
    const parts = PARTS_OF[parent.type]
    if (parts) {
        if (child.type === parts.part) return insertIntoSlot(doc, at, parts.list, child)
        const n = (listOf(parent, parts.list)?.length ?? 0) + 1
        const named = Object.fromEntries(Object.entries(parts.seed ?? {}).map(([k, v]) => [k, typeof v === 'string' ? `${v} ${n}` : v]))
        const part = insertIntoSlot(doc, at, parts.list, { type: parts.part, ...named, content: [] })
        return insertIntoSlot(doc, part, 'content', child)
    }
    const sides = SIDES_OF[parent.type]
    return insertIntoSlot(doc, at, sides.find((s) => !listOf(parent, s)?.length) ?? sides[sides.length - 1], child)
}

/**
 * What the palette does not offer, though the catalogue has it: parts that only exist inside their
 * parent (added from the parent's Properties), a menu's entries, triggers, page templates and the app
 * shell (each has its own editor), and what draws nothing by itself.
 */
const NOT_OFFERED = new Set([
    'AccordionPanel', 'Tab', 'BoardLayoutRow', 'BoardLayoutItem', 'DashboardPanel', 'FoldoutPanel', 'FormItem', 'GridColumn', 'GridGroupColumn', 'Slotted',
    'ContentLink', 'FieldLink', 'MethodLink', 'RouteLink', 'RuleLink', 'RemoteMenu', 'Menu', 'MenuSeparator', 'ActionSection', 'Directory',
    'AppShell', 'EmbeddedView', 'ContentSlot', 'KPI', 'VirtualList',
])

export function isOffered(type: string): boolean {
    return !NOT_OFFERED.has(type) && !/(Trigger|[a-z]Page)$/.test(type)
}

/** Empty on purpose: they are there to be filled, or a sample would only be in the way. */
const PLAIN = new Set([
    'VerticalLayout', 'HorizontalLayout', 'FormLayout', 'FormRow', 'FormSection', 'FormSubSection', 'ResponsiveGrid', 'Div', 'Container', 'FullWidth',
    'Scroller', 'Form', 'FormField', 'Button', 'Text', 'Image',
    // pictured inside something else
    'ButtonGroup', 'Separator',
])

/** An empty section with no title draws nothing: it comes with one. */
const TITLED: Record<string, string> = { FormSection: 'Section', FormSubSection: 'Subsection' }

/** A component as the palette adds it: with a small sample in it, so it shows on the canvas as on its card. */
export function newNode(spec: ComponentSpec): PageNode {
    if (spec.name in TITLED) return { ...createNode(spec), title: TITLED[spec.name] }
    return PLAIN.has(spec.name) || !hasSample(spec.name) ? createNode(spec) : normalized(thumbnailSample(spec))
}

/** Two fields with one id edit the same value: a new field takes an id of its own. */
export function withFreeIds(doc: PageDoc, node: PageNode): PageNode {
    const taken = boundIdsOf(doc.layout)
    const visit = (n: PageNode) => {
        if (n.type === 'FormField' && typeof n.id === 'string') {
            const base = n.id
            for (let i = 2; taken.has(n.id as string); i++) n.id = `${base}${i}`
            taken.add(n.id as string)
        }
        for (const v of Object.values(n)) if (Array.isArray(v)) v.forEach((c) => { if (c && typeof c === 'object' && typeof c.type === 'string') visit(c as PageNode) })
    }
    visit(node)
    return node
}
