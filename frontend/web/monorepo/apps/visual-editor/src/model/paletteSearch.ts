import { ComponentSpec, createNode } from './componentSchema'
import { PageNode } from './pageModel'

/**
 * What the palette's search box understands. People look for "table", "dropdown" or "modal"; the
 * catalogue calls them Listing, a FormField with a stereotype, and Dialog. A search matches the
 * component's name, then these other names for it, then the kinds of field a FormField can be.
 */
const ALSO: Record<string, string> = {
    Listing: 'table grid datatable crud list search results',
    Grid: 'table datatable',
    VirtualList: 'table rows',
    TabLayout: 'tabs tabbed',
    Tab: 'tabs',
    Dialog: 'modal popup window',
    ConfirmDialog: 'modal popup alert question',
    Drawer: 'side panel sheet slide over',
    Notification: 'toast snackbar message alert',
    Notice: 'alert banner message warning info',
    CalloutCard: 'alert banner',
    Text: 'label paragraph heading title',
    Markdown: 'text paragraph',
    Anchor: 'link url',
    Button: 'action submit save',
    FormField: 'input textbox control',
    FormLayout: 'columns fields',
    Form: 'page fields save',
    HorizontalLayout: 'row flex columns',
    VerticalLayout: 'column stack flex',
    SplitLayout: 'panes resizable',
    MasterDetailLayout: 'list detail',
    AccordionLayout: 'collapse expand sections',
    Details: 'collapse expand disclosure',
    Badge: 'tag chip label status pill',
    Icon: 'glyph symbol',
    Image: 'picture photo',
    Avatar: 'user photo initials',
    Chart: 'graph bars lines pie plot',
    MetricCard: 'kpi number figure stat',
    ProgressBar: 'loading percentage',
    Breadcrumbs: 'path navigation',
    MenuBar: 'navigation dropdown',
    ContextMenu: 'right click',
    Tooltip: 'hint help',
    Map: 'location places markers',
    Gantt: 'timeline schedule project',
    Calendar: 'month agenda schedule events',
    Separator: 'divider line hr',
    EmptyState: 'nothing placeholder no data',
    Skeleton: 'loading placeholder',
    HeroSection: 'banner cover landing',
    Partial: 'include fragment reuse',
}

/** A kind of field: a FormField already set to it. */
export interface FieldKind {
    label: string
    words: string
    props: Record<string, unknown>
}

export const FIELD_KINDS: readonly FieldKind[] = [
    { label: 'Date', words: 'date day datepicker calendar', props: { dataType: 'date' } },
    { label: 'Date and time', words: 'date time datetime timestamp', props: { dataType: 'dateTime' } },
    { label: 'Time', words: 'time hour timepicker', props: { dataType: 'time' } },
    { label: 'Date range', words: 'date range from to period', props: { dataType: 'dateRange' } },
    { label: 'Number', words: 'number decimal numeric amount', props: { dataType: 'number' } },
    { label: 'Whole number', words: 'number integer numeric quantity', props: { dataType: 'integer' } },
    { label: 'Money', words: 'money currency amount price', props: { dataType: 'money' } },
    { label: 'Checkbox', words: 'checkbox check boolean yes no', props: { dataType: 'bool', stereotype: 'checkbox' } },
    { label: 'Switch', words: 'switch toggle boolean on off', props: { dataType: 'bool', stereotype: 'toggle' } },
    { label: 'Dropdown', words: 'dropdown select list options picker', props: { dataType: 'string', stereotype: 'select' } },
    { label: 'Combo box', words: 'combobox dropdown select autocomplete options', props: { dataType: 'string', stereotype: 'combobox' } },
    { label: 'Radio buttons', words: 'radio options choice', props: { dataType: 'string', stereotype: 'radio' } },
    { label: 'Long text', words: 'textarea multiline text notes comments', props: { dataType: 'string', stereotype: 'textarea' } },
    { label: 'Rich text', words: 'rich text editor wysiwyg html', props: { dataType: 'string', stereotype: 'richText' } },
    { label: 'Email', words: 'email mail', props: { dataType: 'string', stereotype: 'email' } },
    { label: 'Password', words: 'password secret', props: { dataType: 'string', stereotype: 'password' } },
    { label: 'File upload', words: 'upload file attachment document', props: { dataType: 'file', stereotype: 'fileUpload' } },
    { label: 'Slider', words: 'slider range', props: { dataType: 'integer', stereotype: 'slider' } },
    { label: 'Stars', words: 'stars rating score', props: { dataType: 'integer', stereotype: 'stars' } },
    { label: 'Colour', words: 'colour color picker', props: { dataType: 'string', stereotype: 'color' } },
]

const words = (text: string) => text.toLowerCase().split(/\s+/).filter(Boolean)
/** Each word typed must start one of the words (or be inside the name). */
const says = (haystack: string, query: string[]) => query.every((q) => words(haystack).some((w) => w.startsWith(q)))

/** The components a search finds: those named like it first, then those known by it. */
export function searchComponents(all: readonly ComponentSpec[], query: string): ComponentSpec[] {
    const q = words(query)
    if (!q.length) return [...all]
    const joined = q.join('')
    return all.filter((c) => c.name.toLowerCase().includes(joined) || says(ALSO[c.name] ?? '', q))
}

export function searchFieldKinds(query: string): FieldKind[] {
    const q = words(query)
    return q.length ? FIELD_KINDS.filter((k) => says(`${k.label} ${k.words}`, q)) : []
}

/** A new field of that kind, labelled after it. */
export function fieldOfKind(spec: ComponentSpec, kind: FieldKind): PageNode {
    return { ...createNode(spec), label: kind.label, ...kind.props }
}

/** For the tests: the components the other names are given to. */
export const ALSO_NAMED: readonly string[] = Object.keys(ALSO)
