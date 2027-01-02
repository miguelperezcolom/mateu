/**
 * DEFAULT column sizing of a listing — for the columns that declare no width. The same rule the
 * Redwood renderer applies (apps/redwood/poc/core/listing.mjs `columnSizingOf`):
 *
 *  - COMPACT columns fit their content and do not grow: identifiers, numbers, amounts, dates and
 *    times, booleans, statuses, enums (a column with value labels), row actions and buttons;
 *  - TEXT columns (string, primary, anything else) grow and share what is left, each by its
 *    `weight` (`weight: 2` grows twice as much); when they all weigh the same, each by what its
 *    values lack (`sizingByValues`), so that none is cut while another has room to spare;
 *  - a declared `width` or `flexGrow` wins, exactly as before (an explicit `autoWidth` keeps its
 *    meaning: start from the content, and grow unless `flexGrow: "0"` says otherwise).
 *  - when NO column grows, the compact ones share the width instead of leaving a gap.
 *
 * On vaadin-grid a compact column is `auto-width` (its content, measured) + `flex-grow` 0. A text
 * column is NOT measured: it starts from what its HEADER needs (`textColumnStartWidth`, never less
 * than 6rem, 8rem for a link: its name takes two lines) and grows by its weight — measured, one long value ("1. FACULTAD DE DERECHO.
 * UNIVERSIDAD AUTÓNOMA DE MADRID") made its column as wide as the value and pushed the last
 * columns off the card; now the text columns share the width and a long value ends in an ellipsis
 * with the whole value as its tooltip. The grid still scrolls (with its overflow fade) when even
 * the starting widths do not fit. (A YAML column arrives with autoWidth false: a text column used
 * to start at vaadin-grid's 100px and was cut — the header-based start is what fixes that now.)
 */
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn";

const COMPACT_DATA_TYPES = new Set(['integer', 'number', 'double', 'decimal', 'long', 'float', 'money', 'bool', 'boolean',
    'status', 'date', 'time', 'dateTime', 'dateRange', 'range', 'action', 'actionGroup', 'menu'])
const COMPACT_STEREOTYPES = new Set(['money', 'button', 'toggle', 'checkbox', 'badge', 'stars', 'color', 'numberRange', 'dateRange'])

type ColumnLike = Partial<Pick<GridColumn, 'label' | 'identifier' | 'dataType' | 'stereotype' | 'valueLabels' | 'width' | 'flexGrow' | 'weight' | 'autoWidth' | 'actionId'>>

/** Whether what a column's cells say is pressed: a link, or a value that runs an action. */
export const isLinkColumn = (c: ColumnLike | null | undefined): boolean => c?.stereotype === 'link' || !!c?.actionId

/** Whether a column FITS its content by default (instead of growing). */
export const isCompactColumn = (c: ColumnLike | null | undefined): boolean => {
    if (!c) return false
    if (c.identifier) return true
    if (c.dataType && COMPACT_DATA_TYPES.has(c.dataType)) return true
    if (c.stereotype && COMPACT_STEREOTYPES.has(c.stereotype)) return true
    return !!(c.valueLabels && Object.keys(c.valueLabels).length)
}

/** Whether the column declares its own sizing: a width (other than "auto") or a flexGrow. */
export const declaresSizing = (c: ColumnLike | null | undefined): boolean => {
    if (!c) return false
    const width = typeof c.width === 'string' ? c.width.trim() : c.width
    if (width && width !== 'auto') return true
    return c.flexGrow != null && String(c.flexGrow).trim() !== ''
}

/** The vaadin-grid sizing of ONE column that declares none: compact → fit, text → grow by weight. */
export const defaultSizingOf = <T extends ColumnLike>(c: T): T => {
    if (declaresSizing(c)) return c
    if (isCompactColumn(c)) return { ...c, autoWidth: true, flexGrow: '0' }
    const weight = typeof c.weight === 'number' && c.weight > 0 ? c.weight : 1
    return { ...c, autoWidth: false, width: textColumnStartWidth(c.label, isLinkColumn(c)), flexGrow: String(weight) }
}

/** Where a text column starts before it grows: its header (label + the sort control), at least
 *  6rem — the values do not count, a long one is cut with an ellipsis instead. A link names the
 *  row and is what is pressed: 8rem, room for a name in its two lines. */
export const textColumnStartWidth = (label: string | null | undefined, link = false): string => {
    const chars = Math.min(40, String(label ?? '').trim().length)
    // in rem, not ch: a header cell and a body cell have fonts of different sizes, and a width in ch
    // would put the header out of line with its column
    return `max(${link ? 8 : 6}rem, calc(${chars * 0.625}rem + 3rem))`
}

const headerRem = (label: string | null | undefined): number => Math.min(40, String(label ?? '').trim().length) * 0.625 + 3

/** What the values of a text column need to be read whole, in rem. A very long value asks for no
 *  more than a long name does: it does not take the room of the others. */
const valuesRem = (c: { id?: string }, rows: readonly unknown[]): number => {
    const longest = rows.reduce<number>((max, row) => {
        const cell = (row as Record<string, unknown> | null)?.[c.id ?? '']
        return typeof cell === 'string' || typeof cell === 'number' ? Math.max(max, String(cell).length) : max
    }, 0)
    return Math.min(40, longest) * 0.55 + 2
}

/** Where a text column starts and how much it grows, once its values are known: short values take
 *  what they need (never less than the header), and the rest goes to the ones that lack it. */
export const sizingByValues = (c: ColumnLike & { id?: string }, rows: readonly unknown[]): { start: number, grow: number } => {
    const needs = Math.ceil(valuesRem(c, rows) * 2) / 2
    const least = Math.max(headerRem(c.label), 5)
    const start = Math.max(least, Math.min(needs, isLinkColumn(c) ? 8 : 6))
    return { start, grow: Math.max(1, Math.ceil((needs - start) * 2)) }
}

/** A column edited in place is not measured: as wide as its editor, and never less than its header. */
export const editorColumnWidth = (editorRem: number, label: string | null | undefined): string => {
    const chars = Math.min(40, String(label ?? '').trim().length)
    return `max(${editorRem}rem, calc(${chars * 0.625}rem + 3rem))`
}

// a wire node's metadata: a GridColumn, or a GridGroupColumn with its own columns
type ColumnMeta = ColumnLike & { type?: string, columns?: ColumnNode[], [k: string]: unknown }
interface ColumnNode { metadata?: ColumnMeta }

const isGroup = (n: ColumnNode) => n?.metadata?.type === 'GridGroupColumn'

// one sized copy per wire node (and mode): a listing re-renders often, and a NEW column object on
// every render makes vaadin-grid's column renderers run again (and fail on a detached column)
const memo = new WeakMap<object, Map<string, ColumnNode>>()
const memoized = (n: ColumnNode, mode: string, make: () => ColumnNode): ColumnNode => {
    if (!n || typeof n !== 'object') return n
    let byMode = memo.get(n)
    if (!byMode) { byMode = new Map(); memo.set(n, byMode) }
    let out = byMode.get(mode)
    if (!out) { out = make(); byMode.set(mode, out) }
    return out
}

/**
 * The listing's columns (wire nodes: GridColumn or GridGroupColumn with its own columns) with the
 * default sizing applied to every leaf column that declares none. Returns new nodes (the same ones
 * for the same wire nodes); the wire's are untouched.
 */
// N is any wire node (ClientSideComponent…): its metadata is read as a column's, whatever it is typed as
export const withDefaultColumnSizing = <N extends object>(columns: N[], rows: readonly unknown[] = []): N[] => {
    const nodes = (columns ?? []) as ColumnNode[]
    const leaves = (ns: ColumnNode[]): (ColumnMeta | undefined)[] => ns.flatMap(n => isGroup(n) ? leaves(n.metadata?.columns ?? []) : [n?.metadata])
    const grows = (c: ColumnLike | undefined) => !!c && String(c.flexGrow ?? '1') !== '0'
    // nothing would grow: the compact DEFAULTS share the width (from their content), the declared stay
    const share = !leaves(nodes).some(c => c && grows(declaresSizing(c) ? c : defaultSizingOf(c)))
    const mode = share ? 'share' : 'size'
    // the server estimates a weight for every column, the same for every text: only when they differ
    // did somebody choose them
    const texts = leaves(nodes).filter(c => c && !declaresSizing(c) && !isCompactColumn(c))
    const weighted = new Set(texts.map(c => c?.weight ?? 1)).size > 1
    const sizeLeaf = (n: ColumnNode): ColumnNode => {
        const meta = n?.metadata
        if (!meta) return n
        const byValues = rows.length && !weighted && !share && !declaresSizing(meta) && !isCompactColumn(meta) ? sizingByValues(meta, rows) : undefined
        return memoized(n, mode + (byValues ? byValues.start + '/' + byValues.grow : ''), () => {
            if (byValues) return { ...n, metadata: { ...meta, autoWidth: false, width: byValues.start + 'rem', flexGrow: String(byValues.grow) } }
            const sized = defaultSizingOf(meta)
            return { ...n, metadata: share && !declaresSizing(meta) ? { ...sized, flexGrow: '1' } : sized }
        })
    }
    return nodes.map(n => isGroup(n)
        ? memoized(n, mode + (rows.length && !weighted ? (n.metadata?.columns ?? []).map(c => c.metadata ? Object.values(sizingByValues(c.metadata, rows)).join('/') : '').join() : ''), () => ({ ...n, metadata: { ...n.metadata, columns: (n.metadata?.columns ?? []).map(sizeLeaf) } }))
        : sizeLeaf(n)) as unknown as N[]
}
