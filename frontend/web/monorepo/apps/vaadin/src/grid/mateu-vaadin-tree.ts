import { customElement, property, query, state } from "lit/decorators.js";
import { css, html, LitElement, nothing, PropertyValues, TemplateResult } from "lit";
import '@vaadin/button';
import '@vaadin/grid';
import '@vaadin/grid/vaadin-grid-column.js';
import '@vaadin/grid/vaadin-grid-tree-column.js';
import { columnBodyRenderer } from "@vaadin/grid/lit";
import { chromeText } from '@infra/ui/chromeTexts.ts'
import { rememberOpenedRow, takeOpenedRow } from '@infra/ui/tree/openedRowFocus.ts'

type Row = Record<string, unknown> & { children?: Row[] }

/**
 * Whether the event landed on a control of its own: the caret (expand/collapse) or a button. The
 * tree column's whole cell content IS a vaadin-grid-tree-toggle (the row's text is slotted into it),
 * so only its `toggle` part — the caret itself — counts; a click on the text opens the row.
 */
export function opensItsOwnThing(e: Event): boolean {
    return (e.composedPath?.() ?? []).some((n) => {
        const el = n as Element
        const tag = el?.tagName?.toLowerCase?.()
        if (tag === 'vaadin-button' || tag === 'button' || tag === 'a') return true
        return (el?.getAttribute?.('part') ?? '').split(/\s+/).includes('toggle')
    })
}

/**
 * Vaadin-flavoured crud `tree` layout (a Selector Listing with gridLayout=tree — e.g. a tree lookup
 * dialog). A real `vaadin-grid` with a `vaadin-grid-tree-column` (collapsible carets) whose Select /
 * View cells are `vaadin-button`s — the counterpart of the inline mateu-vaadin-tree-select and the
 * Vaadin override for the shared DS-neutral tree table (mateu-table-crud.renderTree). Clicks emit the
 * same `action-requested` events (`action-on-row-select` / `view`) the shared tree dispatches, so the
 * crud wire contract is unchanged. Nodes start expanded (matching the shared always-open tree) but
 * can be collapsed/expanded. The grid is a WAI-ARIA treegrid (arrows move, Right/Left expand and
 * collapse, Enter opens); the open row (`selectedId`) is the grid's selected item. A headless tree —
 * a navigation tree, e.g. the collection of a collection-detail page — shows no View cell: the row
 * is the link.
 */
@customElement('mateu-vaadin-tree')
export class MateuVaadinTree extends LitElement {

    @property({ attribute: false })
    rows: Row[] = []

    // Ordered columns; the first is the tree (expandable) column, `select` renders a Select button.
    @property({ attribute: false })
    columns: { id: string, label?: string }[] = []

    @property()
    idField: string | undefined

    @property({ type: Boolean })
    navigable = false

    @property()
    selectedId: string | undefined

    /** Opens a row (its rowRoute, else `view` with the row) — mateu-table-crud's rule. */
    @property({ attribute: false })
    open: ((row: unknown) => void) | undefined

    /** The tree's accessible name (the listing's title). */
    @property()
    label: string | undefined

    /** Where an opened row is remembered across the page painted again (openedRowFocus). */
    @property()
    focusScope: string | undefined

    @state()
    private expandedItems: Row[] = []

    @query('vaadin-grid')
    private _grid?: HTMLElement & { clearCache?: () => void }

    private _src?: Row[]
    private _normalized: Row[] = []
    private _expandedSrc?: Row[]

    /** vaadin-grid's item-has-children-path treats any non-null value as "has children" and an empty
     *  array is truthy — so leaves (records always serialize `children: []`) would show a stray caret.
     *  Normalize leaves to carry NO children. */
    private get normalized(): Row[] {
        if (this._src !== this.rows) {
            this._src = this.rows
            this._normalized = this.normalizeRows(this.rows ?? [])
        }
        return this._normalized
    }

    private normalizeRows(items: Row[]): Row[] {
        return (items ?? []).map(it => {
            const kids = Array.isArray(it.children) && it.children.length ? this.normalizeRows(it.children) : undefined
            return { ...it, children: kids }
        })
    }

    private collectGroups(items: Row[], acc: Row[] = []): Row[] {
        items.forEach(it => {
            if (it.children && it.children.length) {
                acc.push(it)
                this.collectGroups(it.children, acc)
            }
        })
        return acc
    }

    protected willUpdate() {
        // Start with every group expanded (mirrors the shared always-open tree); user can collapse.
        if (this._expandedSrc !== this.rows) {
            this._expandedSrc = this.rows
            this.expandedItems = this.collectGroups(this.normalized)
        }
    }

    protected updated(changed: PropertyValues) {
        // vaadin-grid caches the functional dataProvider's results; when the rows arrive (the crud
        // loads the tree async, but the dataProvider reference never changes) the grid must be told
        // to refetch, otherwise it keeps showing the initial empty page.
        if (changed.has('rows')) {
            this._grid?.clearCache?.()
            this.refocusOpenedRow()
        }
    }

    /**
     * Opening a row re-renders the page; the keyboard stays on the row it opened (openedRowFocus)
     * instead of falling back to the body.
     */
    private refocusOpenedRow() {
        if (!this.idField || !(this.rows ?? []).length) return
        const id = takeOpenedRow(this.scope)
        if (id === undefined) return
        const tryFocus = (attempt: number) => {
            const rows = Array.from(this._grid?.shadowRoot?.querySelectorAll('#items > tr') ?? []) as (HTMLElement & { _item?: Row })[]
            const row = rows.find(r => r._item && String(r._item[this.idField!]) === id)
            // the row's first cell: vaadin-grid's keyboard navigation starts from a focused cell
            // (Left from it moves to row focus, where Left/Right collapse/expand)
            if (row) ((row.firstElementChild as HTMLElement | null) ?? row).focus()
            else if (attempt < 20) requestAnimationFrame(() => tryFocus(attempt + 1))
        }
        requestAnimationFrame(() => tryFocus(0))
    }

    // The grid is also handed the root size: the rows arrive after the first dataProvider call, and
    // a grid still holding no rows and no `size` two seconds later warns "needs the total number of
    // items" (crawl: /components, /solar-system).
    private dataProvider = (
        params: { parentItem?: Row },
        callback: (items: Row[], size: number) => void,
    ) => {
        const items = params.parentItem ? (params.parentItem.children ?? []) : this.normalized
        callback(items, items.length)
    }

    /** The open row, among the normalized ones the grid holds (selection is by identity). */
    private selectedOf(items: Row[]): Row | undefined {
        if (!this.idField || this.selectedId === undefined || this.selectedId === null) return undefined
        for (const it of items) {
            if (String(it[this.idField]) === String(this.selectedId)) return it
            const inner = it.children ? this.selectedOf(it.children) : undefined
            if (inner) return inner
        }
        return undefined
    }

    private get scope(): string {
        return this.focusScope ?? (((globalThis as { location?: Location }).location?.pathname ?? '') + '#tree')
    }

    private openRow(item: Row) {
        if (item.viewable === false) return
        // the crud's open() remembers it itself (one scope for both)
        if (!this.open && this.idField && item[this.idField] !== undefined) rememberOpenedRow(this.scope, String(item[this.idField]))
        if (this.open) this.open(item)
        else this.dispatch('view', item)
    }

    private dispatch(actionId: string, parameters: unknown) {
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId, parameters },
            bubbles: true,
            composed: true,
        }))
    }

    /** The row an event landed on (`activeItem` stays null on an ordinary click). */
    private rowOf(e: Event): Row | undefined {
        const grid = this._grid as unknown as { getEventContext?: (e: Event) => { item?: Row } | undefined } | undefined
        return grid?.getEventContext?.(e)?.item
    }

    /**
     * The whole row opens the record (U1, like the table and the other renderers' trees): a click
     * anywhere on a navigable row — not on its caret, nor on one of its own buttons — runs `view`,
     * and so does Enter on a focused row. The View button stays for whoever looks for it.
     */
    private onRowClick = (e: MouseEvent) => {
        if (!this.navigable || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return
        if (opensItsOwnThing(e)) return
        const item = this.rowOf(e)
        if (!item) return
        if (item.viewable !== false) this.openRow(item)
        // a group that does not open: a click on it expands / collapses it
        else if (item.children?.length) this.toggle(item)
    }

    private toggle(item: Row) {
        this.expandedItems = this.expandedItems.includes(item)
            ? this.expandedItems.filter(i => i !== item)
            : [...this.expandedItems, item]
    }

    private onRowKey = (e: KeyboardEvent) => {
        if (!this.navigable || e.key !== 'Enter' || opensItsOwnThing(e)) return
        const item = this.rowOf(e)
        if (item && item.viewable !== false) {
            e.preventDefault()
            this.openRow(item)
        }
    }

    render(): TemplateResult {
        const cols = this.columns ?? []
        const treeCol = cols[0]
        const rest = cols.slice(1)
        const selected = this.selectedOf(this.normalized)
        const headed = cols.some(c => !!c.label)
        return html`
            <vaadin-grid
                    theme="compact no-row-borders"
                    class="${headed ? '' : 'headless'}"
                    aria-label="${this.label || nothing}"
                    .selectedItems="${selected ? [selected] : []}"
                    all-rows-visible
                    .size="${this.normalized.length}"
                    .dataProvider="${this.dataProvider}"
                    .itemHasChildrenPath="${'children'}"
                    .expandedItems="${this.expandedItems}"
                    @expanded-items-changed="${(e: CustomEvent) => { this.expandedItems = e.detail.value }}"
                    @click="${this.onRowClick}"
                    @keydown="${this.onRowKey}">
                ${treeCol ? html`
                    <vaadin-grid-tree-column path="${treeCol.id}" header="${treeCol.label ?? ''}"
                                             auto-width flex-grow="0"></vaadin-grid-tree-column>
                ` : nothing}
                ${rest.map(c => c.id === 'select'
                    ? html`<vaadin-grid-column header="${c.label ?? ''}" auto-width flex-grow="0" text-align="end"
                              ${columnBodyRenderer(
                                  (item: Row) => html`<vaadin-button theme="tertiary small"
                                          @click="${() => this.dispatch('action-on-row-select', { _clickedRow: item })}">${chromeText('select')}</vaadin-button>`,
                                  [])}></vaadin-grid-column>`
                    : html`<vaadin-grid-column path="${c.id}" header="${c.label ?? ''}"></vaadin-grid-column>`)}
                ${this.navigable && headed ? html`
                    <vaadin-grid-column auto-width flex-grow="0" text-align="end"
                          ${columnBodyRenderer(
                              (item: Row) => item?.viewable === false
                                  ? html``
                                  : html`<vaadin-button theme="tertiary small"
                                          @click="${() => this.openRow(item)}">${chromeText('view')}</vaadin-button>`,
                              [])}></vaadin-grid-column>
                ` : nothing}
            </vaadin-grid>
        `
    }

    static styles = css`
        :host {
            display: block;
            width: 100%;
        }
        vaadin-grid {
            max-height: min(60vh, 32rem);
            min-width: min(22rem, 100%);
        }
        /* a navigation tree (the collection of a collection-detail page) has no column headers */
        vaadin-grid.headless::part(header-cell) {
            display: none;
        }
    `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-vaadin-tree': MateuVaadinTree
    }
}
