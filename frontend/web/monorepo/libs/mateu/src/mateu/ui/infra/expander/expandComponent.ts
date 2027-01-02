// Phase 6 (coherence-plan #1) — the client-side expander: turn an AUTHORED fluent component node
// (as parsed from a definition JSON/YAML) into the WIRE component the renderer paints, IN THE
// BROWSER, with no backend. This is the TS twin of the server's ComponentMapper for the 100%
// declarative path (a route with a `definition`, no `viewModel`).
//
// The mapping the server performs, distilled from a captured golden (about.yaml → its increment):
//   authored  { "type": "VerticalLayout", "content": [ { "type": "Text", "text": "hi" } ] }
//   wire       { "type": "ClientSide",
//                "metadata": { "type": "VerticalLayout" },
//                "children": [ { "type": "ClientSide",
//                                "metadata": { "type": "Text", "text": "hi" },
//                                "children": [] } ] }
//
// Two rules:
//  1. Every node becomes a ClientSide wrapper: `{ type: "ClientSide", metadata: { type, ...fields },
//     children }`. The authored type + its own fields live in `metadata`; the ENVELOPE fields (the
//     ones declared on the wire `Component` interface — id/style/cssClasses/slot/sizing/…) sit on
//     the ClientSide node itself, as siblings of `metadata`.
//  2. A CONTAINER type lifts its `content`/`children` into wire `children` (each recursively
//     expanded). A leaf carries no children.
//
// DEFAULTS ARE NOT FILLED. The server writes per-type defaults (VerticalLayout `spacing:false`, Text
// `container:"div"`/`noMargins:false`); the renderer already defaults missing metadata, so the
// expander emits the mechanical mapping and relies on RENDER-parity (see
// design/phase6-client-side-expander.md, "golden strategy"). Reproducing every component's defaults
// would be a fourth copy of what the three backends already hold.

import { expandFormHeader } from './pageHeader.ts'
import { contentOf as templateContentOf, ownsHeader as templateOwnsHeader, templateMetadataOf } from './pageTemplates.ts'
import type Component from '@mateu/shared/apiClients/dtos/Component'
import type ClientSideComponent from '@mateu/shared/apiClients/dtos/ClientSideComponent'
import type { ComponentType } from '@mateu/shared/apiClients/dtos/ComponentType'
import { resolveComponent } from '../http/componentCatalogue.ts'
import { isNodeIdStamping } from '../ui/renderers/nodeIdStampFlag.ts'

// ComponentType.ClientSide as a value, without loading the enum module (see expandDefinition.ts).
const CLIENT_SIDE = 'ClientSide' as unknown as ComponentType

/** An authored fluent node: a `type` discriminator plus arbitrary type-specific fields, with child
 *  content under `content` or `children`. This is what `js-yaml`/`JSON.parse` yields from a
 *  definition file — deliberately loose, since the authored surface is the whole component catalog. */
export interface FluentNode {
    type: string
    // Children of a layout container (an array), OR the single content of a Card-family node (one
    // node). `children` is the array alias some fluent shapes use.
    content?: FluentNode | FluentNode[]
    children?: FluentNode[]
    [field: string]: unknown
}

// The fields that live on the wire `Component` envelope (siblings of `metadata`), NOT inside
// `metadata`. Mirrors the `Component` interface. Everything else an authored node declares is
// type-specific and belongs in `metadata`.
const ENVELOPE_FIELDS = new Set([
    'id',
    'style',
    'cssClasses',
    'slot',
    'initialData',
    'confirmOnNavigationIfDirty',
    'sizing',
])

// Authored types whose `content`/`children` are LIFTED into wire `children`. These are the plain
// layout containers, where a child is a child. Types that hold their content specially (Card under
// `metadata.content`, FormLayout's packed rows, sections, listings) are NOT here — they get
// dedicated handling in later increments, each pinned to its own golden. An unknown type is treated
// as a leaf (its authored fields go to metadata, no child lifting), which is safe: it renders
// whatever the renderer makes of the metadata, and never silently drops a child into the void
// because a stray `content` on a non-container also lands in metadata verbatim.
const CONTAINER_TYPES = new Set([
    // A page `type: Form` (title/subtitle/toolbar/buttons in metadata, its `content` as children) and
    // the FormLayout inside it — the read-only record page of a static UI. Pinned by the server wire
    // of a definition-only Form route (see expandForm.test.ts).
    'Form',
    'FormLayout',
    'VerticalLayout',
    'HorizontalLayout',
    'Div',
    // A custom component (coherence-plan #14) lifts its slotted `content` into wire children, exactly
    // like the server's CustomComponentMapper — its `name`/`props` stay in metadata. The rendering is
    // per-renderer (registerCustomComponent), but the expansion is the ordinary container mapping.
    'CustomComponent',
    // the responsive grid an Advanced create and edit page template lays its main/detail slots on
    // (ResponsiveGridMapper: its content as children, each carrying the named area it fills as `slot`)
    'ResponsiveGrid',
    // the pieces of a form and the plain groups of a page: each mapper lifts `content` (pinned, with
    // CHILDREN_KEY's and PAIRED_CHILDREN's, by template-containers.golden.json)
    'FormRow',
    'FormItem',
    'FormSection',
    'FormSubSection',
    'BoardLayoutRow',
    'CarouselLayout',
    'DropZone',
    'Container',
    'FullWidth',
    'Scroller',
])

// Component-valued metadata keys: the server's mapper EXPANDS each of them in place (one component,
// or a list of them) and keeps it in metadata — NOT lifted to wire children. Pinned by Java goldens:
// CardMapper (content + every header slot — CardDefinitionSyncTest, and the component `title` in
// TemplateComponentsDefinitionSyncTest) and FormMapper (`header`/`footer` lists, `avatar` — the
// latter golden too). A plain value in one of these keys (a string title) is left alone: Java cannot
// author one (the record field is a Component), and the renderer prints a string, so it forgives.
const METADATA_COMPONENT_KEYS: Record<string, string[]> = {
    Card: ['content', 'title', 'subtitle', 'footer', 'header', 'media', 'headerPrefix', 'headerSuffix'],
    Form: ['header', 'footer', 'avatar'],
    Details: ['summary', 'content'],
    Popover: ['content', 'wrapped'],
    Tooltip: ['wrapped'],
    ContextMenu: ['wrapped'],
    CustomField: ['content'],
}

// Types whose children the server's mapper lifts from a NAMED record component into the wire
// children (and drops from metadata): HeroSectionMapper (`content`), DashboardLayoutMapper (`items`),
// DashboardPanelMapper (its single `content`). Without them a browser-expanded welcome page lost its
// hero buttons and its tiles — the renderer reads children, and the authored key rode in metadata.
// Likewise ScoreboardMapper (`metrics`), TabLayoutMapper (`tabs`) and TabMapper (its single
// `content`) — pinned by TemplateComponentsDefinitionSyncTest.
const CHILDREN_KEY: Record<string, string> = {
    HeroSection: 'content',
    DashboardLayout: 'items',
    DashboardPanel: 'content',
    Scoreboard: 'metrics',
    TabLayout: 'tabs',
    Tab: 'content',
    // NoticeMapper lifts a notice's `content` (any components inside the tinted strip) the same way:
    // left in metadata, a statically bundled notice lost them (expandDisplayGallery.test.ts).
    Notice: 'content',
    AccordionLayout: 'panels',
    AccordionPanel: 'content',
    BoardLayout: 'rows',
    BoardLayoutItem: 'content',
}

/** Types whose two named slots are the first and second wire child, in this order. A split always
 *  has both (an empty slot travels as an empty Div); a master alone is a master with no detail. */
const PAIRED_CHILDREN: Record<string, { keys: [string, string], fill: boolean }> = {
    SplitLayout: { keys: ['master', 'detail'], fill: true },
    MasterDetailLayout: { keys: ['master', 'detail'], fill: false },
}

// Authored listing types → the wire `Crud` component. Pinned by the Java golden
// (ReadListingDefinitionSyncTest): a read-only listing (no proxy/secret actions) renders as a DIRECT
// ClientSide Crud (the ServerSide SeededYamlPage wrapper only appears with server-side actions).
// `columns` are ClientSide-wrapped GridColumns; `toolbar`/`filters` serialize as their own wire types
// (a Button is `{type:"Button"}`, not ClientSide-wrapped), so they pass through as authored and the
// renderer defaults them. Everything else (title/rowRoute/rowsSource/…) rides in metadata as data.
// Scope: read + navigate (rowRoute); proxy/secret actions need a backend.
const LISTING_TYPES = new Set(['Listing', 'Crudl', 'Crud'])

/** Map one authored fluent node to its wire component. Recurses into a container's children, or —
 *  for a Card-family type — into its single `content`, placed under `metadata.content`; a listing
 *  becomes a Crud with its columns/toolbar/filters expanded. */
export function expandComponent(authored: FluentNode): Component {
    // `note:` is the author's design intent (an authoring-only key, see uidl-schema.json): the server
    // ignores it, so the wire never carries it — and neither does a render made here.
    const { note, ...node } = authored as FluentNode & { note?: unknown }
    void note
    if (LISTING_TYPES.has(node.type)) return expandListing(node)
    if (node.type === 'FoldoutLayout') return expandFoldout(node)

    // A business-component reference (coherence-plan #13): resolve it against the shipped catalogue,
    // no backend. The catalogue entry is already a wire component, so it is returned as-is; an
    // unknown name is a graceful placeholder (matching the server's ComponentRef resolution).
    if (node.type === 'ComponentRef') {
        const resolved = resolveComponent(node.ref as string | undefined)
        if (resolved) return resolved
        return {
            type: CLIENT_SIDE,
            metadata: { type: 'Text', text: `Unknown business component: ${node.ref as string}` },
            children: [],
        } as unknown as ClientSideComponent
    }

    // A KPI on its own (not in a page header) travels as a Stat, which every renderer draws (KPIMapper)
    if (node.type === 'KPI') {
        const { title, text, tone, dataType, locale, ...rest } = node as FluentNode & Record<string, unknown>
        void tone
        void dataType
        void locale
        return expandComponent({ ...rest, type: 'Stat', label: title, value: text, spark: [] } as unknown as FluentNode)
    }

    // A ButtonGroup placed in content: the server's ButtonMapper.mapButtonGroupToDto sends it as a
    // content Button whose `children` are the group's buttons (the toolbar group's shape).
    if (node.type === 'ButtonGroup') {
        const envelope: Record<string, unknown> = {}
        for (const [key, value] of Object.entries(node)) if (key !== 'type' && ENVELOPE_FIELDS.has(key)) envelope[key] = value
        return { ...envelope, type: CLIENT_SIDE, metadata: expandButton(node), children: [] } as unknown as ClientSideComponent
    }

    // A Button placed in content (a hero's call to action, a layout's child) is ClientSide-wrapped
    // on the wire, but the server's ButtonMapper treats it exactly like a toolbar button: a RouteLink
    // `actionable` becomes the button's `route` (it NAVIGATES on the client) and a missing actionId
    // comes from the label. Without it a bundled "Browse products" button did nothing.
    const { type, content: authoredContent, children, ...fields } = (node.type === 'Button' ? expandButton(node) : node) as FluentNode
    // a page filling a design-system page template: its slots laid out like the server does
    // (PageTemplates), the template's own values kept on the Form metadata
    const content = type === 'Form' && fields.template ? templateContentOf(fields.template, authoredContent, fields as Record<string, unknown>) : authoredContent

    const envelope: Record<string, unknown> = {}
    const metadata: Record<string, unknown> = { type }
    for (const [key, value] of Object.entries(fields)) {
        if (ENVELOPE_FIELDS.has(key)) envelope[key] = value
        else if ((key === 'toolbar' || key === 'buttons') && Array.isArray(value)) {
            metadata[key] = (value as FluentNode[]).map(expandButton)
        } else metadata[key] = value
    }
    if (type === 'HorizontalLayout' && metadata.spacing === undefined) {
        // An authored ROW with no `spacing:` is spaced — the YAML default of every backend (Java
        // YamlUidlMapperFactory.spacedRowsByDefault, .NET YamlComponentBuilder, Python yaml_preview);
        // `spacing: false` keeps it off. A column keeps the record default (off).
        metadata.spacing = true
    }
    if (type === 'FormField') {
        // The authored key for a field's id is `id`; the wire calls it `fieldId` (and keeps `id` on
        // the node, as the server does). The two defaults the renderer cannot do without.
        if (fields.id !== undefined) metadata.fieldId = fields.id
        delete metadata.id
        metadata.label = metadata.label ?? '' // the renderers print it: a field with no label showed "undefined"
        metadata.dataType = metadata.dataType ?? 'string'
        metadata.stereotype = metadata.stereotype ?? 'regular'
        // WCAG 1.3.5 — Java's FieldMapper.autocompleteOf: the declared token, else `email` for an
        // editable email field
        const declared = typeof metadata.autocomplete === 'string' ? metadata.autocomplete.trim() : ''
        if (declared) metadata.autocomplete = declared
        else if (metadata.stereotype === 'email' && !metadata.readOnly) metadata.autocomplete = 'email'
        else delete metadata.autocomplete
    }
    if (type === 'Form') {
        // the page-header keys (overline, badges, kpis, recordSwitcher, banners, fabs…) as FormMapper
        // shapes them
        expandFormHeader(metadata)
        if ('template' in metadata) {
            const template = templateMetadataOf(metadata.template, fields.title)
            if (template) metadata.template = template
            else delete metadata.template
            // a template that draws the header (a welcome banner): no header, no toolbar of the form's
            if (template && templateOwnsHeader(fields.template)) {
                metadata.noHeader = true
                metadata.toolbar = []
            }
        }
    }
    if (type === 'HeroSection' && metadata.tone === 'auto') {
        // HeroSectionMapper: `auto` is the default look, so nothing travels
        delete metadata.tone
    }
    if (type === 'MatrixGrid') normalizeMatrix(metadata)
    // GridMapper keeps a grid's columns in `metadata.content` (each a ClientSide GridColumn or
    // GridGroupColumn), and GridGroupColumnMapper its grouped columns in `metadata.columns` — not
    // lifted to children. Without this a bundled Grid lost every column (content was dropped).
    if (type === 'Grid' && Array.isArray(content)) metadata.content = (content as FluentNode[]).map(expandColumn)
    if (type === 'GridGroupColumn' && Array.isArray(metadata.columns)) {
        metadata.columns = (metadata.columns as FluentNode[]).map(expandColumn)
    }

    // a grid field's columns are columns like a listing's (FieldMapper)
    if (type === 'FormField' && Array.isArray(metadata.columns)) {
        metadata.columns = (metadata.columns as FluentNode[]).map(expandColumn)
    }
    // lists the renderers walk without asking: the server always sends them
    if (type === 'Breadcrumbs') metadata.breadcrumbs = metadata.breadcrumbs ?? []
    if (type === 'VirtualList') {
        const page = metadata.page as { content?: unknown, totalElements?: number } | undefined
        metadata.page = { content: expandNested(page?.content) ?? [], totalElements: page?.totalElements ?? 0 }
    }
    if (type === 'ContextMenu') metadata.menu = contentMenu(metadata.menu)
    if (type === 'MenuBar') metadata.options = contentMenu(metadata.options)

    // CodeMapper: what each note holds is a component
    if (type === 'Code' && Array.isArray(metadata.notes)) {
        metadata.notes = (metadata.notes as Record<string, unknown>[]).map(note => 'content' in note ? { ...note, content: expandNested(note.content) } : note)
    }

    let kids: FluentNode[] = []
    if (PAIRED_CHILDREN[type]) {
        const { keys, fill } = PAIRED_CHILDREN[type]
        for (const key of keys) {
            const child = metadata[key]
            delete metadata[key]
            if (isAuthoredNode(child)) kids.push(child)
            else if (fill) kids.push({ type: 'Div', content: [] } as unknown as FluentNode)
        }
    } else if (CHILDREN_KEY[type]) {
        const key = CHILDREN_KEY[type]
        const c = key === 'content' ? content : (fields as Record<string, unknown>)[key]
        delete metadata[key]
        kids = c == null ? [] : (Array.isArray(c) ? c : [c]) as FluentNode[]
    } else if (CONTAINER_TYPES.has(type)) {
        // A plain layout container: content/children is an array of children, lifted to the wire.
        // Tolerate a single node authored without brackets.
        const c = content ?? children ?? []
        kids = Array.isArray(c) ? c : [c]
    }

    // Component-valued metadata keys are expanded in place (a Card's content and header slots, a
    // Form's header/footer/avatar).
    for (const key of METADATA_COMPONENT_KEYS[type] ?? []) {
        const expanded = expandNested(key === 'content' ? content : metadata[key])
        if (expanded !== undefined) metadata[key] = expanded
    }
    if (type === 'Form' && isWireNode(metadata.avatar)) {
        // FormMapper sizes the avatar with `.addStyle("width: 4rem;height: 4rem;")`, and
        // ClientSideComponentDto.addStyle appends after a `;` whatever the style was.
        const avatar = metadata.avatar as Record<string, unknown>
        avatar.style = (typeof avatar.style === 'string' ? avatar.style : '') + ';width: 4rem;height: 4rem;'
    }

    // Cast through `unknown`: the wire `Component` interface marks style/cssClasses/slot/… as
    // required, but the server itself omits them when unset (exclude_none) and the renderer defaults
    // them. The expander emits the same minimal shape (render-parity), so this is deliberate.
    return {
        ...envelope,
        type: CLIENT_SIDE,
        metadata,
        children: kids.map(expandComponent),
    } as unknown as ClientSideComponent
}

/** MatrixGridMapper's two normalisations: a section without an id gets `section<i>` (collapsing is
 *  keyed by it — two id-less sections folded together), and every row carries exactly one cell per
 *  column (padded with blanks, cut when long), so a short authored row does not shift the grid. */
function normalizeMatrix(metadata: Record<string, unknown>): void {
    const columnCount = Array.isArray(metadata.columns) ? metadata.columns.length : 0
    if (!Array.isArray(metadata.sections)) return
    metadata.sections = (metadata.sections as Record<string, unknown>[]).map((section, i) => ({
        ...section,
        id: typeof section.id === 'string' && section.id.trim() !== '' ? section.id : `section${i}`,
        rows: (Array.isArray(section.rows) ? section.rows as Record<string, unknown>[] : []).map((row) => {
            const cells = Array.isArray(row.cells) ? row.cells as Record<string, unknown>[] : []
            return {
                ...row,
                cells: Array.from({ length: columnCount }, (_, c) => {
                    const cell = cells[c]
                    return cell ? { ...cell, value: cell.value ?? '' } : { value: '', link: false }
                }),
            }
        }),
    }))
}

const isAuthoredNode = (v: unknown): v is FluentNode =>
    !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as { type?: unknown }).type === 'string'
const isWireNode = (v: unknown): boolean => !!v && typeof v === 'object' && !Array.isArray(v)

/** The options of a menu in the content of a page (ContextMenuMapper.buildMenu): an entry says what
 *  picking it does — a RouteLink its `route`, a MethodLink the `actionId` it runs. */
function contentMenu(value: unknown): Record<string, unknown>[] {
    if (!Array.isArray(value)) return []
    return (value as (FluentNode & Record<string, unknown>)[]).filter((o) => o && !o.hidden).map((o) => ({
        ...Object.fromEntries(['label', 'icon', 'description', 'className', 'itemData'].filter((k) => o[k] != null && o[k] !== '').map((k) => [k, o[k]])),
        ...(isAuthoredNode(o.component) ? { component: expandComponent(o.component) } : {}),
        path: o.path ?? toCamelCase(String(o.label ?? '')),
        visible: true,
        selected: Boolean(o.selected),
        disabled: Boolean(o.disabled),
        ...(o.type === 'RouteLink' && o.route ? { route: o.route } : {}),
        ...(o.type === 'MethodLink' && o.methodName ? { actionId: o.methodName } : {}),
        submenus: o.type === 'Menu' ? contentMenu(o.submenu) : [], // i18n-ok: a wire type, not text
        separator: o.type === 'MenuSeparator',
    }))
}

/** A component-valued key: one authored node, or a list of them, expanded in place. `undefined`
 *  when there is nothing to expand (absent, or a plain value such as a string title). */
function expandNested(value: unknown): unknown {
    if (isAuthoredNode(value)) return expandComponent(value)
    if (Array.isArray(value)) return value.map((v) => isAuthoredNode(v) ? expandComponent(v) : v)
    return undefined
}

/**
 * A FoldoutLayout, as FoldoutLayoutMapper builds it: the `overview` becomes a child in slot
 * `overview`; each panel contributes a header INFO to `metadata.panels` (title/subtitle/icon/open/
 * width — `open` is a primitive there, so false when unset) and its `content` becomes a child in
 * slot `panel-<index>` (the index of the PANEL, so a panel with no content leaves a gap, as on the
 * server); `badges` travel as their texts. Pinned by TemplateComponentsDefinitionSyncTest.
 */
function expandFoldout(node: FluentNode): Component {
    const { type, content, children, overview, panels, badges, ...fields } = node
    void content
    void children
    const envelope: Record<string, unknown> = {}
    const metadata: Record<string, unknown> = { type }
    for (const [key, value] of Object.entries(fields)) {
        if (ENVELOPE_FIELDS.has(key)) envelope[key] = value
        else metadata[key] = value
    }
    const kids: Component[] = []
    if (isAuthoredNode(overview)) kids.push({ ...expandComponent(overview), slot: 'overview' } as Component)
    const panelList = (Array.isArray(panels) ? panels : []) as FluentNode[]
    metadata.panels = panelList.map((panel, i) => {
        if (isAuthoredNode(panel.content)) {
            kids.push({ ...expandComponent(panel.content), slot: 'panel-' + i } as Component)
        }
        // what the FOLDED panel shows under its title (FoldoutPanel.summary) — slot summary-<index>
        if (isAuthoredNode(panel.summary)) {
            kids.push({ ...expandComponent(panel.summary), slot: 'summary-' + i } as Component)
        }
        return Object.fromEntries(Object.entries({
            title: panel.title,
            subtitle: panel.subtitle,
            icon: panel.icon,
            open: Boolean(panel.open),
            width: panel.width,
            // no `open:` authored = the author did not decide: open while it fits (the server's
            // YAML default, YamlUidlMapperFactory); absent on the wire otherwise (NON_NULL)
            autoOpen: panel.autoOpen === true || (panel.autoOpen === undefined && panel.open === undefined) ? true : undefined,
            // the editor selects a panel from the canvas by its node id (editor preview only)
            id: isNodeIdStamping() && typeof panel.id === 'string' ? panel.id : undefined,
        }).filter(([, v]) => v !== undefined))
    })
    if (Array.isArray(badges)) {
        metadata.badges = (badges as { text?: unknown }[])
            .map((b) => b?.text)
            .filter((t): t is string => typeof t === 'string' && t.trim() !== '')
    }
    return {
        ...envelope,
        type: CLIENT_SIDE,
        metadata,
        children: kids,
    } as unknown as ClientSideComponent
}

/**
 * Expand a listing definition (`type: Listing`/`Crudl`) into the wire `Crud` ClientSide component —
 * the shape the server produces for a read-only listing (ReadListingDefinitionSyncTest). The node
 * carries `id: "crud"` and `sizing: "fill"` (as the server does); `columns`/`toolbar`/`filters` hold
 * child components and are each expanded; `crudlType` defaults to `"table"`; everything else
 * (title/rowRoute/rowsSource/…) rides in metadata as data. A GridColumn keeps its `id` in metadata
 * (the column key the grid reads) as well as on the node, matching the golden.
 */
function expandListing(node: FluentNode): Component {
    const { type, content, children, ...fields } = node
    void type
    void content
    void children

    const envelope: Record<string, unknown> = { id: 'crud', sizing: 'fill' }
    const metadata: Record<string, unknown> = {
        type: 'Crud',
        crudlType: (fields.crudlType as string) ?? (fields.listingType as string) ?? 'table',
        // LOAD-BEARING defaults (the explicit-defaults table of the render-parity rule): the server
        // always sends them, and the renderer does not default them — with no pageSize a REST
        // listing painted every row EMPTY and no pager. Values from the fluent Listing's accessors.
        pageSize: 10,
        searchOnEnter: true,
        autoFocusOnSearchText: true,
        filtersLayout: 'auto',
        gridLayout: 'auto',
    }
    for (const [key, value] of Object.entries(fields)) {
        if (key === 'crudlType' || key === 'listingType') continue
        if (ENVELOPE_FIELDS.has(key)) envelope[key] = value
        else if (key === 'columns' && Array.isArray(value)) {
            metadata[key] = (value as FluentNode[]).map(expandColumn)
        } else if (key === 'toolbar' && Array.isArray(value)) {
            metadata[key] = (value as FluentNode[]).map(expandButton)
        } else if (key === 'filters' && Array.isArray(value)) {
            metadata[key] = (value as FluentNode[]).map(expandFilter)
        } else if (key === 'preSearch' && Array.isArray(value)) {
            // the smart filter search's pre-search content: components, expanded in place (CrudlMapper)
            if (value.length > 0) metadata[key] = (value as FluentNode[]).map(expandComponent)
        } else if (key === 'rowToneWhen') {
            const rules = toneRulesOf(value)
            if (rules) metadata[key] = rules
        } else if (key === 'groupDisplay' || key === 'groupColumns' || key === 'summaryPosition') {
            continue // CrudlMapper's wire names, below
        } else metadata[key] = value // filters/rowsSource/title/rowRoute pass through
    }
    // parent-span grouping and the summary band position, as CrudlMapper sends them: "span" with the
    // parent's columns (declared, else the group column alone); "bottom"; absent otherwise
    if (typeof fields.groupDisplay === 'string' && fields.groupDisplay.trim().toUpperCase() === 'SPAN') {
        metadata.groupDisplay = 'span'
        const declared = Array.isArray(fields.groupColumns) ? (fields.groupColumns as unknown[]).map(String) : []
        metadata.groupColumns = declared.length > 0 ? declared
            : typeof fields.groupBy === 'string' ? [fields.groupBy] : []
    }
    if (typeof fields.summaryPosition === 'string' && fields.summaryPosition.trim().toUpperCase() === 'BOTTOM') {
        metadata.summaryPosition = 'bottom'
    }

    return {
        ...envelope,
        type: CLIENT_SIDE,
        metadata,
        children: [],
    } as unknown as ClientSideComponent
}

/** Expand a listing column into a ClientSide GridColumn. Its `id` is kept in metadata (the column
 *  key the grid reads) as well as on the node envelope, matching the server golden. */
function expandColumn(node: FluentNode): Component {
    const wire = expandComponent(node) as unknown as {
        id?: unknown
        metadata?: Record<string, unknown>
    }
    if (node.id !== undefined && wire.metadata) wire.metadata.id = node.id
    if (wire.metadata) {
        // icons by value and tone rules, as GridColumnMapper sends them: blank tone/label dropped,
        // an empty map / no valid rule → absent
        if ('icons' in wire.metadata) {
            const icons = iconsOf(wire.metadata.icons)
            if (icons) wire.metadata.icons = icons
            else delete wire.metadata.icons
        }
        if ('toneWhen' in wire.metadata) {
            const rules = toneRulesOf(wire.metadata.toneWhen)
            if (rules) wire.metadata.toneWhen = rules
            else delete wire.metadata.toneWhen
        }
    }
    return wire as unknown as Component
}

const trimmedOrNull = (v: unknown): string | null =>
    typeof v === 'string' && v.trim() !== '' ? v.trim() : null

/** Tone rules on the wire (GridColumnMapper.mapToneRules): blank expressions/tones dropped, none → undefined. */
function toneRulesOf(value: unknown): { expression: string, tone: string }[] | undefined {
    if (!Array.isArray(value)) return undefined
    const rules = value.flatMap((rule) => {
        const expression = trimmedOrNull((rule as Record<string, unknown> | null)?.expression)
        const tone = trimmedOrNull((rule as Record<string, unknown> | null)?.tone)
        return expression && tone ? [{ expression, tone }] : []
    })
    return rules.length > 0 ? rules : undefined
}

/** `icons:` (value → {icon, tone, label}) on the wire: tone/label absent when blank, empty → undefined. */
function iconsOf(value: unknown): Record<string, Record<string, string>> | undefined {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
    const out: Record<string, Record<string, string>> = {}
    for (const [key, spec] of Object.entries(value as Record<string, unknown>)) {
        const s = (spec ?? {}) as Record<string, unknown>
        const entry: Record<string, string> = { icon: String(s.icon ?? '') }
        const tone = trimmedOrNull(s.tone)
        const label = trimmedOrNull(s.label)
        if (tone) entry.tone = tone
        if (label) entry.label = label
        out[key] = entry
    }
    return Object.keys(out).length > 0 ? out : undefined
}

/** camelCase of a label — the server's Humanizer.toCamelCase, for an action id nobody declared. */
const toCamelCase = (label: string): string => {
    const words = label.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(/\s+/).filter(Boolean)
    return words.map((w, i) => i === 0
        ? w.charAt(0).toLowerCase() + w.slice(1)
        : w.charAt(0).toUpperCase() + w.slice(1)).join('')
}

/**
 * An authored toolbar/footer Button → its wire shape, as the server's ButtonMapper does it: a
 * Button whose `actionable` is a RouteLink NAVIGATES on the client, so the link's route becomes the
 * button's `route` (and, with no `actionId`, gets one from its label); a button with neither is
 * INERT (no action id). A Button is not
 * ClientSide-wrapped on the wire. Anything else passes through as authored.
 */
export function expandButton(node: FluentNode): Record<string, unknown> {
    if (node?.type === 'ButtonGroup') {
        // FormMapper/ButtonMapper: a group is a Button carrying the group's buttons as `children`
        const group = node as FluentNode & { label?: string, iconOnLeft?: string, iconOnRight?: string,
            separatorBefore?: boolean, buttons?: FluentNode[], primary?: FluentNode }
        const children = (group.buttons ?? []).map(expandButton)
        // a group with a primary is a SPLIT button: the primary itself, `split`, the rest as children
        if (group.primary) {
            const out: Record<string, unknown> = { ...expandButton(group.primary), children, split: true }
            if (group.separatorBefore) out.separatorBefore = true
            return out
        }
        const out: Record<string, unknown> = { type: 'Button', children }
        for (const key of ['label', 'iconOnLeft', 'iconOnRight', 'separatorBefore'] as const) {
            if (group[key] !== undefined) out[key] = group[key]
        }
        return out
    }
    if (!node || node.type !== 'Button') return node as unknown as Record<string, unknown>
    const { actionable, ...button } = node as FluentNode & { actionable?: { type?: string, route?: string } }
    const out: Record<string, unknown> = { ...button }
    if (actionable?.type === 'RouteLink' && actionable.route) out.route = actionable.route
    // A button that declares neither an actionId nor an actionable is INERT: no action id (Java's
    // YamlUidlMapperFactory.InertButton — the label's echo was dispatched and refused with a 403).
    // A route button keeps the one derived from its label, as the server's resolvedActionId does.
    if (!out.actionId && actionable && typeof out.label === 'string') out.actionId = toCamelCase(out.label)
    if (!out.actionId) delete out.actionId
    return out
}

/** A listing filter is a FormField on the wire too: `id` → `fieldId`, with the type defaults. */
function expandFilter(node: FluentNode): Record<string, unknown> {
    if (!node || node.type !== 'FormField') return node as unknown as Record<string, unknown>
    const { id, ...rest } = node
    return { ...rest, fieldId: (rest as Record<string, unknown>).fieldId ?? id, dataType: rest.dataType ?? 'string',
        stereotype: rest.stereotype ?? 'regular' }
}
