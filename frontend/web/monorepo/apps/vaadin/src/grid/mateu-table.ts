import { customElement, property, query, state } from "lit/decorators.js";
import { gridThemeOf } from "./gridTheme.ts";
import { leaveToRoute } from '@infra/ui/rowRoute.ts'
import { rowClickTarget, rowOpenOf, RowOpen, RowOpenTarget } from '@infra/ui/rowOpen.ts'
import { emptyStateTemplate, noMatchesTemplate } from "@infra/ui/renderers/emptyStateRenderer.ts";
import { ifDefined } from "lit/directives/if-defined.js";
import { css, html, LitElement, nothing, PropertyValues, TemplateResult } from "lit";
import '@vaadin/horizontal-layout'
import '@vaadin/vertical-layout'
import '@vaadin/form-layout'
import '@vaadin/app-layout'
import '@vaadin/app-layout/vaadin-drawer-toggle'
import '@vaadin/tabs'
import '@vaadin/tabs/vaadin-tab'
import '@vaadin/text-field'
import '@vaadin/integer-field'
import '@vaadin/number-field'
import "@vaadin/menu-bar"
import "@vaadin/grid"
import "@vaadin/tooltip"
import '@vaadin/grid/vaadin-grid-sort-column.js';
import '@vaadin/grid/vaadin-grid-filter-column.js';
import '@vaadin/grid/vaadin-grid-selection-column.js';
import Table from "@mateu/shared/apiClients/dtos/componentmetadata/Table";
import Crud from "@mateu/shared/apiClients/dtos/componentmetadata/Crud";
import { splitForBulkBar } from "@infra/ui/bulkBar.ts";
import { dragMimeOf, publishDragSelection } from "@infra/ui/dragAndDrop.ts";
import { hasRowTones, rowTone } from "@infra/ui/toneRules.ts";
import { isSpanGrouping, spanRows, type SpanRow } from "@infra/ui/groupSpan.ts";
import { DENSITY_CHANGED_EVENT, isAppCompact } from "@infra/ui/density.ts";
import GridColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridColumn";
import GridGroupColumn from "@mateu/shared/apiClients/dtos/componentmetadata/GridGroupColumn.ts";
import { ComponentMetadataType } from "@mateu/shared/apiClients/dtos/ComponentMetadataType.ts";
import { ListingData } from "@mateu/shared/apiClients/dtos/ListingData.ts";
import { buildAggregateFooters, interleaveGroupRows, isGroupRow } from "@infra/ui/listingGroups.ts";
import {
    Grid,
    GridActiveItemChangedEvent,
    GridDataProvider,
    GridEventContext,
    GridSelectedItemsChangedEvent
} from "@vaadin/grid/all-imports";
import type { GridDataProviderParams, GridDataProviderCallback } from "@vaadin/grid/src/vaadin-grid-data-provider-mixin.js";
import { columnBodyRenderer, gridRowDetailsRenderer } from "@vaadin/grid/lit";
import { detailIndicatorColumn } from "./detailIndicatorColumn.ts";
import { webColumnLoads, loadedColumnsOf } from "@infra/ui/webColumnLoads.ts";
import { ACTION_SUCCEEDED_EVENT, columnsReadState, LISTING_RELOAD_EVENT, type CellView, type DeferredColumns, type LoadedColumnDef } from "@infra/ui/deferredColumns.ts";
import { badge } from "@infra/ui/badgeStyles.ts";
import { renderComponent } from "@infra/ui/renderers/renderComponent.ts";
import { columnRenderer, renderColumnOrGroup, sorterChanged } from "./renderColumn.ts";
import { linePairTitle, rowLines, splitLines } from "@infra/ui/listingLines.ts";
import { withDefaultColumnSizing } from "@infra/ui/columnSizing.ts";
import { endsPinned, withRowActionsPinnedToEnd } from "@infra/ui/rowActionColumns.ts";
import { interpolate } from "@infra/ui/interpolation.ts";
import { chromeText } from '@infra/ui/chromeTexts.ts'


type VaadinColumnLike = { path?: string, xcolumn?: GridColumn }

@customElement('mateu-table')
export class MateuTable extends LitElement {


    @property()
    id: string = ''

    @property()
    metadata: Table | undefined

    @property()
    baseUrl: string = ''

    @property()
    state: Record<string, any> = {}

    @property()
    data: Record<string, any> = {}

    @property()
    appState: Record<string, any> = {}

    @property()
    appData: Record<string, any> = {}

    @property()
    emptyStateMessage?: string

    /** The listing is as tall as its rows (one embedded in a record) instead of filling the window. */
    @property({ attribute: false })
    growsWithRows = false

    /** The table ends where its rows end; the height around it is only its limit. */
    @property({ attribute: false })
    fitsRows = false

    /** Set by the listing while a search or filters narrow it: no rows then means no match. */
    @property({ attribute: false })
    clearConditions?: () => void

    @state()
    detailsOpenedItems: any[] = []

    pagesRequested: number[] = []
    /** The rows there were when those pages were asked for. */
    private askedWith: unknown

    // ── cells that load after the rows (GridColumn.load, 3.5) ──
    private _deferred?: DeferredColumns
    private _deferredSignature?: string
    private _deferredRows?: unknown
    private _deferredPending?: [GridColumn[], unknown[] | undefined]
    private _deferredColumns: LoadedColumnDef[] = []

    /** What a loaded column's cell shows now (undefined: the column is not loaded). */
    deferredCell(row: Record<string, unknown>, columnId: string): CellView | undefined {
        return this._deferred?.has(columnId) ? this._deferred.cell(row, columnId) : undefined
    }

    retryDeferredCell(row: Record<string, unknown>, columnId: string): void {
        this._deferred?.retry(row, columnId)
    }

    reloadDeferred(): void {
        this._deferred?.userReload()
    }

    /** What the cells were last set up with: a table attached again (moved) sets them up again at once. */
    private _deferredLastArgs?: [GridColumn[], unknown[] | undefined]

    private syncDeferredColumns(columns: GridColumn[], rows: unknown[] | undefined): void {
        this._deferredLastArgs = [columns, rows]
        const loaded = loadedColumnsOf(columns)
        this._deferredColumns = loaded
        const signature = loaded.length ? JSON.stringify(loaded) : undefined
        if (signature !== this._deferredSignature) {
            this._deferred?.dispose()
            this._deferred = undefined
            this._deferredRows = undefined
            this._deferredSignature = signature
            if (signature) {
                this._deferred = webColumnLoads({
                    element: this,
                    listingId: this.id,
                    columns: loaded,
                    state: () => this.state,
                    data: () => this.data,
                    // one repaint for the cells that changed: the rows, selection and scroll stay
                    onChange: () => this.grid?.requestContentUpdate(),
                    reloadRows: () => this.dispatchEvent(new CustomEvent(LISTING_RELOAD_EVENT, { bubbles: true, composed: true })),
                    rowIdOf: (row, index) => String(row?.[this.identifierFieldName ?? '_rowNumber'] ?? row?.['_rowNumber'] ?? index),
                })
            }
        }
        if (this._deferred && rows !== this._deferredRows) {
            this._deferredRows = rows
            this._deferred.setRows(((rows ?? []) as Record<string, unknown>[]).filter(r => !isGroupRow(r)))
        }
    }

    // Re-measure guard: a vaadin-grid attached while its container has 0 height (which happens
    // while an app-shell/mediator re-mounts around it during SPA navigation) computes an item
    // container height of 0 and stays in empty-state — the rows are in the DOM but not laid out,
    // so the list looks blank until something forces a re-measure (e.g. running a search). We watch
    // the grid's own box and, when it transitions from 0 to a real height, force the virtualizer to
    // re-render. See the "grid shows no initial rows / edge-to-edge" report.
    private _resizeObserver?: ResizeObserver
    private _lastGridHeight = 0

    emptyArray = (array: any[]) => {
        if (!array) {
            return true
        }
        if (array.length == 0) {
            return true
        }
        return false
    }

    dataProvider: GridDataProvider<unknown> = (params: GridDataProviderParams<unknown>, callback: GridDataProviderCallback<unknown>) => {
        const page = this.data[this.id]?.page
        if (this.metadata?.infiniteScrolling && params.page > 0) {
            let satisfied = false
            if (page && page.content) {
                if (page.content.length >= (params.page + 1) * params.pageSize || page.content.length == page.totalElements) {
                    callback(page.content
                            .slice(params.page * params.pageSize, ((params.page + 1) * params.pageSize)),
                        page.totalElements)
                    satisfied = true
                    if (this.grid) {
                        this.grid.recalculateColumnWidths()
                    }
                }
            }
            if (!satisfied) {
                if (!this.pagesRequested.find(page => page == params.page)) {
                    this.pagesRequested.push(params.page)
                    this.dispatchEvent(new CustomEvent('fetch-more-elements', {
                        detail: {
                            params,
                            callback: () => {
                                if (this.data[this.id]?.page?.content) {
                                    callback(this.data[this.id].page.content
                                            .slice(params.page * params.pageSize, ((params.page + 1) * params.pageSize)),
                                        this.data[this.id].page.totalElements)
                                    if (this.grid) {
                                        this.grid.recalculateColumnWidths()
                                    }
                                }
                            }
                        },
                        bubbles: true,
                        composed: true
                    }))
                }
            }
        } else {
            const totalElements = this.metadata?.infiniteScrolling?page?.totalElements:page?.content?.length??0
            callback(page?.content??[], totalElements);
            if (this.grid) {
                this.grid.recalculateColumnWidths()
            }
        }
    }

    /** @DragRows: the dragged rows (the selection, or the row under the pointer) travel as their ids
     *  under the drag type's MIME type, which a mateu-drop-zone accepting that type reads. */
    private onRowsDragStart = (e: CustomEvent) => {
        const dragType = (this.metadata as Crud | undefined)?.dragType
        if (!dragType) return
        const idField = this.identifierFieldName ?? 'id'
        const rows = ((e.detail?.draggedItems ?? []) as any[]).filter((r) => !isGroupRow(r))
        e.detail.setDragData(dragMimeOf(dragType), JSON.stringify(rows.map((r) => r?.[idField]).filter((id) => id != null)))
        e.detail.setDraggedItemsCount?.(rows.length)
    }

    private get identifierFieldName(): string | undefined {
        const annotated = this.metadata?.columns?.find(col => (col.metadata as GridColumn)?.identifier)
        if (annotated) return (annotated.metadata as GridColumn)?.id
        const idCol = this.metadata?.columns?.find(col => (col.metadata as GridColumn)?.id === 'id')
        if (idCol) return 'id'
        return undefined
    }

    private _applyCellPartNameGenerator() {
        if (!this.grid) return
        const idField = this.identifierFieldName
        const selectedId = this.state?._selectedId ?? this.appState?._splitDetailId
        const crud = this.metadata as Crud | undefined
        const grouped = !!crud?.groupBy
        // @RowStatus / @ToneWhen on the row class: the rules + the row field that tone the whole row
        const toned = hasRowTones(crud)
        const spans = this.spans
        const lastOpened = this.lastOpenedId
        if ((idField && selectedId !== undefined) || grouped || toned || (idField && lastOpened !== undefined)) {
            this.grid.cellPartNameGenerator = (_col, model) => {
                const item = model.item as any
                if (isGroupRow(item)) return 'mateu-group-row'
                const parts = []
                if (idField && selectedId !== undefined && String(item[idField]) === String(selectedId)) parts.push('selected-row')
                if (idField && lastOpened !== undefined && String(item[idField]) === lastOpened) parts.push('mateu-last-opened')
                const tone = toned ? rowTone(crud, item) : null
                if (tone) parts.push('mateu-row-' + tone)
                // parent-span grouping: a group's first row (not the page's first) gets a stronger top rule
                if (spans && spans.get(item)?.start && item !== this.firstSpanRow) parts.push('mateu-group-start')
                return parts.join(' ')
            }
        } else {
            this.grid.cellPartNameGenerator = null
        }
    }

    /** Parent-span grouping (`groupDisplay: "span"`): per row of the page, whether it starts a group
     *  and which group columns it draws blank (groupSpan.ts); undefined when the listing does not span. */
    private spans?: WeakMap<object, SpanRow>
    private firstSpanRow?: object

    /** A cell of a group column on a row that does not start its group: drawn blank (the row keeps its data). */
    isSpanBlank = (row: unknown, columnId: string | undefined): boolean =>
        !!this.spans && !!columnId && !!row && typeof row === 'object' && !!this.spans.get(row as object)?.blank.includes(columnId)

    private computeSpans(rows: unknown[] | undefined) {
        const crud = this.metadata as Crud | undefined
        if (!isSpanGrouping(crud) || !rows) {
            this.spans = undefined
            this.firstSpanRow = undefined
            return
        }
        const spans = new WeakMap<object, SpanRow>()
        spanRows(rows, crud!.groupBy, crud!.groupColumns).forEach((span, index) => {
            const row = rows[index]
            if (row && typeof row === 'object') spans.set(row, span)
        })
        this.spans = spans
        this.firstSpanRow = rows[0] as object | undefined
    }

    private _onDensityChanged = () => this.requestUpdate()

    connectedCallback() {
        super.connectedCallback()
        document.addEventListener(DENSITY_CHANGED_EVENT, this._onDensityChanged)
        this.addEventListener('action-requested', this._onActionRequested)
        window.addEventListener(ACTION_SUCCEEDED_EVENT, this._onPageActionSucceeded)
        // Back on the listing finds its opened row through focusRow (collectionOpening.focusOpenedRow)
        this.setAttribute('data-mateu-focus-row', '')
        // attached again (moved in the page): its loaded cells again now, not at its next update
        if (this._deferredLastArgs && !this._deferred) {
            this.syncDeferredColumns(...this._deferredLastArgs)
            this.grid?.requestContentUpdate?.()
        }
    }

    /** The row the user opened before coming Back: marked, scrolled to and focused. */
    private lastOpenedId: string | undefined = undefined

    /**
     * Back on this table (navigation in depth §5): marks the row the user had opened, brings it into
     * view and puts the keyboard on it. False when the row is not (yet) among the rows drawn.
     */
    focusRow(id: string): boolean {
        const grid = this.grid
        const idField = this.identifierFieldName ?? 'id'
        const items = (grid?.items ?? []) as Record<string, unknown>[]
        const index = items.findIndex(item => !isGroupRow(item) && String(item?.[idField]) === id)
        if (!grid || index < 0) return false
        this.lastOpenedId = id
        this._applyCellPartNameGenerator()
        grid.requestContentUpdate?.()
        grid.scrollToIndex(index)
        requestAnimationFrame(() => {
            const rows = [...(grid.shadowRoot?.querySelectorAll('tr[part~="row"]') ?? [])] as (HTMLElement & { _item?: unknown })[]
            const row = rows.find(r => r._item === items[index])
            const cell = row?.querySelector('td[part~="body-cell"]') as HTMLElement | null
            cell?.focus({ preventScroll: true })
        })
        return true
    }

    disconnectedCallback() {
        super.disconnectedCallback()
        document.removeEventListener(DENSITY_CHANGED_EVENT, this._onDensityChanged)
        this.removeEventListener('action-requested', this._onActionRequested)
        window.removeEventListener(ACTION_SUCCEEDED_EVENT, this._onPageActionSucceeded)
        this._deferred?.dispose()
        this._deferred = undefined
        this._deferredSignature = undefined
        this._deferredRows = undefined
        this._resizeObserver?.disconnect()
        this._resizeObserver = undefined
        this.overflowObserver?.disconnect()
        this.overflowObserver = undefined
        this.overflowWatched = undefined
    }

    firstUpdated() {
        // Attach the re-measure guard once the grid exists. ResizeObserver fires an initial
        // callback, so a grid that boots at height 0 and gains height later is caught even without
        // a Lit property change (updated() would not run then).
        const grid = this.grid
        if (!grid || this._resizeObserver) return
        this._resizeObserver = new ResizeObserver(() => {
            const h = grid.offsetHeight
            // Only act on the 0 → visible transition: that is the stuck-empty case; steady-state
            // resizes are already handled by the grid's own layout.
            if (h > 0 && this._lastGridHeight === 0) {
                requestAnimationFrame(() => {
                    grid.recalculateColumnWidths()
                    grid.requestContentUpdate()
                    // notifyResize exists on older grid builds; harmless when absent.
                    ;(grid as unknown as { notifyResize?: () => void }).notifyResize?.()
                })
            }
            this._lastGridHeight = h
        })
        this._resizeObserver.observe(grid)
    }

    private _onActionRequested = (e: Event) => {
        const detail = (e as CustomEvent).detail
        const idField = this.identifierFieldName
        if (!idField || !detail.parameters || detail.actionId?.startsWith('action-on-row-')) return
        const rowId = detail.parameters[idField]
        if (rowId === undefined) return
        this.state._selectedId = String(rowId)
        this._applyCellPartNameGenerator()
        this.grid?.requestContentUpdate()
    }

    /** An action of the page succeeded: the loaded columns naming it in `reloadAfter` load again. */
    private _onPageActionSucceeded = (e: Event) => {
        const actionId = (e as CustomEvent<{ actionId?: string }>).detail?.actionId
        if (actionId) this._deferred?.actionSucceeded(actionId)
    }

    protected updated(_changedProperties: PropertyValues) {
        super.updated(_changedProperties);
        // a loaded column whose request reads the state: a state change asks for its cells again
        if (_changedProperties.has('state') && _changedProperties.get('state') !== undefined && this._deferred
            && columnsReadState(this._deferredColumns)) {
            this._deferred.stateChanged('server')
        }
        if (this._deferredPending) {
            const [columns, rows] = this._deferredPending
            this._deferredPending = undefined
            this.syncDeferredColumns(columns, rows)
        }
        this._applyCellPartNameGenerator()
        this.grid?.clearCache()
        // A grid re-attached during SPA navigation can keep stale physical rows (blank rows,
        // rows from the previous visit) until something forces the virtualizer to re-render.
        this.grid?.requestContentUpdate()
        this.grid?.recalculateColumnWidths()
        // a page asked for is asked again only once rows arrive: the listing's state changes with the
        // asking, and asking again on that redraw went round for ever
        const loaded = this.data?.[this.id]?.page?.content
        if (loaded !== this.askedWith) {
            this.askedWith = loaded
            this.pagesRequested = []
        }
        this.publishSelectionForDropZones()
        this.alignRowLines()
        this.watchHorizontalOverflow()
    }

    private overflowObserver?: MutationObserver
    private overflowWatched?: HTMLElement

    /** Columns wider than the table scroll sideways inside the grid, and an overlay scrollbar
     *  (macOS, touch) shows nothing until the user scrolls: the cut-off columns looked like the
     *  page running off its edge. The grid's own `overflow` attribute says which side has more;
     *  it is mirrored on the host so a fade marks that edge. */
    private watchHorizontalOverflow() {
        const grid = this.grid as HTMLElement | undefined
        if (!grid || this.overflowWatched === grid) return
        this.overflowObserver?.disconnect()
        this.overflowWatched = grid
        const sync = () => {
            const sides = (grid.getAttribute('overflow') ?? '').split(' ')
            this.toggleAttribute('data-overflow-end', sides.includes('end'))
            this.toggleAttribute('data-overflow-start', sides.includes('start'))
        }
        this.overflowObserver = new MutationObserver(sync)
        this.overflowObserver.observe(grid, { attributes: true, attributeFilter: ['overflow'] })
        sync()
    }

    /** Multi-line rows: the extra lines start under the first DATA column (after the selection
     *  checkbox / the @Details chevron), so they read as a sub-line of that row. Measured from the
     *  first data column's header cell; the grid lays its columns out a frame later. */
    private alignRowLines() {
        const grid = this.grid as (HTMLElement & { querySelectorAll: Element['querySelectorAll'] }) | undefined
        if (!grid?.hasAttribute('data-multiline')) return
        requestAnimationFrame(() => {
            const columns = Array.from(grid.querySelectorAll('vaadin-grid-column, vaadin-grid-column-group')) as any[]
            const first = columns.find(c => c.path || c.localName === 'vaadin-grid-column-group')
            const cell: HTMLElement | undefined = first?._headerCell ?? first?._cells?.[0]
            const offset = cell ? Math.max(0, cell.getBoundingClientRect().left - grid.getBoundingClientRect().left) : 0
            grid.style.setProperty('--mateu-row-lines-indent', `${Math.round(offset)}px`)
        })
    }

    /** @DragRows: the selected rows, published for the drop zones' "Move the selected rows here"
     *  button — the way to move them without dragging (WCAG 2.1.1, 2.5.7). */
    private publishSelectionForDropZones() {
        const dragType = (this.metadata as Crud | undefined)?.dragType
        if (!dragType) return
        const idField = this.identifierFieldName ?? 'id'
        const selected = ((this.state?.[this.id + '_selected_items'] ?? []) as any[]).filter((r) => !isGroupRow(r))
        publishDragSelection(dragType, selected.map((r) => r?.[idField]).filter((id) => id != null).map(String))
    }

    @query("vaadin-grid")
    grid?: Grid

    private tooltipGenerator = (context: GridEventContext<any>): string => {
        let text = '';

        const { column, item } = context;

        const gridColumn = this.metadata?.columns?.find(col => (col.metadata as GridColumn).id == column?.path)
        if (gridColumn?.metadata) {
            const tooltipPath = (gridColumn?.metadata as GridColumn).tooltipPath
            if (tooltipPath) {
                if (column && item) {
                    text = item[tooltipPath]
                }
            }
        }

        return text;
    };

    /** The flat column metas (group columns expanded), as the row-open rule reads them. */
    private get flatColumnMetas(): GridColumn[] {
        return (this.metadata?.columns ?? []).flatMap(c =>
            c.metadata?.type === ComponentMetadataType.GridGroupColumn
                ? ((c.metadata as GridGroupColumn).columns ?? []).map(cc => cc.metadata as GridColumn)
                : [c.metadata as GridColumn])
    }

    /**
     * How a row of this listing opens (rowRoute, or the `view` action its first column carries), or
     * undefined. Rows that expand their @Details on click keep that meaning: there the click is
     * "expand", and the record opens from its link.
     */
    private get rowOpen(): RowOpen | undefined {
        if (this.metadata?.detailPath && !this.metadata?.useButtonForDetail) return undefined
        return rowOpenOf({ rowRoute: this.metadata?.rowRoute, columns: this.flatColumnMetas })
    }

    /**
     * Whole-row click: anywhere on a navigable row opens the record — except the cells that have a
     * click of their own (selection checkbox, inline editors, buttons/links/menus/components, any
     * column with its own action). The rule lives in `rowOpen.ts`; this only finds the row and the
     * column the event landed on.
     *
     * <p>Resolved through the grid's `getEventContext`, the documented way to say which row a click
     * landed on. `activeItem` looked like the natural hook and is not: it stays null here, so an
     * `active-item-changed` listener never hears an ordinary click.
     */
    private rowOpenTargetOfEvent(event: Event): RowOpenTarget | undefined {
        const open = this.rowOpen
        if (!open) return undefined
        const grid = this.grid
        const ctx = grid?.getEventContext(event)
        if (!ctx?.item || isGroupRow(ctx.item)) return undefined
        const path = event.composedPath()
        let column: GridColumn | undefined
        if (ctx.section === 'body') {
            const vaadinColumn = ctx.column as (VaadinColumnLike | undefined)
            column = vaadinColumn?.xcolumn
                ?? (vaadinColumn?.path ? this.flatColumnMetas.find(c => c?.id === vaadinColumn.path) : undefined)
        } else if (ctx.section === 'details') {
            // multi-line rows: a click on an extra line is a click on the row, through the line's
            // own column (a line can be a button too); any other details content is not the row
            if (!path.some(el => (el as HTMLElement)?.classList?.contains('row-lines'))) return undefined
            const pair = path.find(el => (el as HTMLElement)?.dataset?.column) as HTMLElement | undefined
            column = pair ? this.flatColumnMetas.find(c => c?.id === pair.dataset.column) : { id: '' } as GridColumn
        } else {
            return undefined
        }
        return rowClickTarget({ open, row: ctx.item, column, path, stopAt: grid, state: this.state, data: this.data })
    }

    private openRow(target: RowOpenTarget) {
        if (target.kind === 'route') {
            // a row opened by its route leaves the screen: unsaved changes ask first (N-8)
            leaveToRoute(this, target.route)
            return
        }
        // the same action the row's link runs: the enclosing listing claims it, and
        // _onActionRequested marks the row as the one shown
        this.dispatchEvent(new CustomEvent('action-requested', {
            detail: { actionId: target.actionId, parameters: target.parameters },
            bubbles: true,
            composed: true,
        }))
    }

    private onGridClick = (event: MouseEvent) => {
        // a modified or non-primary click is the user asking for something else (new tab, multi
        // sort); a click that ends a text selection is the user copying, not opening
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        if ((window.getSelection?.()?.toString() ?? '') !== '') return
        const target = this.rowOpenTargetOfEvent(event)
        if (target) this.openRow(target)
    }

    /** Enter on a focused row (or a focused plain cell) opens it, like a click. A cell holding a
     *  control is entered by the grid itself (interaction mode) — that keydown arrives prevented. */
    private onGridKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || event.defaultPrevented || event.repeat) return
        if ((this.grid as unknown as { interacting?: boolean } | undefined)?.interacting) return
        const target = this.rowOpenTargetOfEvent(event)
        if (target) {
            event.preventDefault()
            this.openRow(target)
        }
    }


    /** A listing drawing its selection actions in a bulk bar selects rows for them (§4). */
    private selectsForBulkBar(): boolean {
        const crud = this.metadata as Crud | undefined
        return !!crud?.bulkBar && splitForBulkBar(crud.toolbar, true).bulk.length > 0
    }
    render():TemplateResult {

        const listing = this.data[this.id] as ListingData | undefined
        const page = listing?.page
        // Row grouping (metadata groupBy + per-group summaries in the data): interleave a marker
        // row wherever a new group starts. Markers are per-page, client-side only, and skipped by
        // selection / row click / inline editing (see the guards below and in columnRenderer).
        // The infinite-scrolling dataProvider path keeps plain rows (its page slicing is
        // index-based, so markers would shift the windows).
        // Parent-span grouping (groupDisplay "span") draws no heading rows: the rows stay flat and the
        // group columns are blanked on the rows that do not start a group (groupSpan.ts).
        const spanning = isSpanGrouping(this.metadata as Crud | undefined)
        const groupBy = spanning ? undefined : (this.metadata as Crud | undefined)?.groupBy
        const items = this.metadata?.infiniteScrolling ? undefined
            : (page?.content ? interleaveGroupRows(page.content, groupBy, listing?.groups) : page?.content)
        this.computeSpans(this.metadata?.infiniteScrolling ? undefined : page?.content)
        // Totals footer (columns carrying `aggregate` + whole-filtered-set totals in the data):
        // one footer text per aggregated column, "Total" (or the row count) on the first column.
        const flatColumnMetas: GridColumn[] = (this.metadata?.columns ?? []).flatMap(c =>
            c.metadata?.type === ComponentMetadataType.GridGroupColumn
                ? ((c.metadata as GridGroupColumn).columns ?? []).map(cc => cc.metadata as GridColumn)
                : [c.metadata as GridColumn])
        const footers = buildAggregateFooters(flatColumnMetas, listing, groupBy)
        // synced in updated(): asking for cells dispatches requests, never during a render
        this._deferredPending = [flatColumnMetas, this.metadata?.infiniteScrolling ? undefined : page?.content]
        // Multi-line rows (@Line → GridColumn.line): the line-1 columns are the grid's columns; the
        // others are drawn under each row, spanning it, in the row-details area — which is then
        // open for EVERY row. The @Details toggle keeps its own state (detailsOpenedItems) and its
        // content goes under the extra lines.
        const lines = splitLines(this.metadata?.columns ?? [], c =>
            c.metadata?.type === ComponentMetadataType.GridGroupColumn ? undefined : c.metadata as GridColumn)
        const multiLine = lines.extra.length > 0
        const extraLineColumns = lines.extra.flat().map(c => c.metadata as GridColumn)
        // columns that declare no width: compact ones fit their content, text ones share the rest
        // by weight (columnSizing.ts — the same rule as the Redwood renderer)
        // the trailing row-action columns are pinned to the end edge: on a wide listing they stay
        // visible instead of sitting past the horizontal scroll (rowActionColumns.ts)
        const gridColumns = withRowActionsPinnedToEnd(withDefaultColumnSizing(multiLine ? lines.first : (this.metadata?.columns ?? []), (items ?? page?.content ?? []) as unknown[]))
        const actionsPinned = endsPinned(gridColumns as { metadata?: GridColumn }[])
        // @Frozen (3.4): a data column frozen to the start makes the columns BEFORE it (the selection
        // checkbox, the detail chevron) frozen too — vaadin-grid freezes from the edge, and a frozen
        // column after a scrolling one would slide over it
        const startFrozen = (gridColumns as { metadata?: GridColumn }[]).some(c => !!c?.metadata?.frozen)
        const hasDetail = !!this.metadata?.detailPath
        const loadedRows: any[] = (items ?? page?.content ?? []) as any[]
        const gridDetailsOpened = multiLine ? loadedRows.filter(row => !isGroupRow(row)) : this.detailsOpenedItems
        const detailsRenderer = multiLine
            ? gridRowDetailsRenderer<any>((item) => isGroupRow(item) ? html`` : html`
                ${this.renderRowLines(item, extraLineColumns, hasDetail && !this.metadata?.useButtonForDetail)}
                ${hasDetail && this.isDetailOpen(item) ? this.renderRowDetail(item[this.metadata?.detailPath!]) : nothing}`,
                [extraLineColumns, this.detailsOpenedItems, this.state, this.data])
            : hasDetail ? gridRowDetailsRenderer<any>((item) => this.renderRowDetail(item[this.metadata?.detailPath!])) : undefined
        // a @Compact listing, or a whole app drawn compact (@App(density), the "Compact view" switch)
        const theme = gridThemeOf(this.metadata, isAppCompact())
        /*
        vaadinGridCellBackground: string
        vaadinGridCellPadding: string
*/
        const selectedItems = this.state[this.id + '_selected_items'] || []
        // a group marker row is not a record: no selection checkbox on it (.isItemSelectable, only
        // on grouped listings — the callback hides the grid's select-all as well)
        return html`
            <vaadin-grid
                    .items="${items}"
                    item-id-path="_rowNumber"
                    .selectedItems="${selectedItems}"
                    ?data-clickable-rows="${this.metadata?.detailPath && !this.metadata?.useButtonForDetail}"
                    ?data-multiline="${multiLine}"
                    ?all-rows-visible="${this.metadata?.allRowsVisible || this.growsWithRows || this.fitsRows}"
                    column-rendering="${this.metadata?.lazyColumnRendering?'lazy':nothing}"
                    ?column-reordering-allowed="${this.metadata?.columnReorderingAllowed}"
                    .dataProvider="${this.metadata?.infiniteScrolling ? this.dataProvider : undefined}"
                    page-size="${this.metadata?.pageSize}"
                    multi-sort-on-shift-click
                    .isItemSelectable=${groupBy ? (item: unknown) => !isGroupRow(item) : undefined}
                    @sorter-changed="${sorterChanged}"
                    ?rows-draggable="${!!(this.metadata as Crud | undefined)?.dragType}"
                    @grid-dragstart="${this.onRowsDragStart}"
                    @selected-items-changed="${(e: GridSelectedItemsChangedEvent<any>) => {
                        // group marker rows are presentation-only — never let them into the
                        // selection the server contract sees
                        const selectedValue = ((e.detail.value ?? []) as any[]).filter(it => !isGroupRow(it))
                        // the same rows again is no change: the grid notifies whenever it is handed a new
                        // array, and answering with yet another one (the filter above) re-rendered the
                        // listing, which handed the grid a new array… an endless loop that froze the tab
                        if (this.sameSelection(this.state[this.id + '_selected_items'] ?? [], selectedValue)) {
                            return
                        }
                        this.state[this.id + '_selected_items'] = selectedValue;
                        // the enclosing listing re-renders its toolbar (selection-gated actions)
                        this.dispatchEvent(new CustomEvent('mateu-selection-changed', { bubbles: true, composed: true }))
                        // multi-line rows: the extra lines (details area) mirror the row's selection
                        if (multiLine) this.grid?.requestContentUpdate()
                        if (this.metadata?.onRowSelectionChangedActionId) {
                            this.dispatchEvent(new CustomEvent('action-requested', {
                                detail: {
                                    actionId: this.metadata?.onRowSelectionChangedActionId
                                },
                                bubbles: true,
                                composed: true
                            }))
                        }
                    }}"
                    @active-item-changed="${ifDefined((this.metadata?.detailPath && !this.metadata?.useButtonForDetail)?(event: GridActiveItemChangedEvent<any>) => {
                        const row = event.detail.value
                        if (row && isGroupRow(row)) {
                            // clicks on group marker rows never open the row detail
                            return
                        }
                        this.detailsOpenedItems = row ? [row] : []
                    }:undefined)}"
                    ?data-opens-rows="${!!this.rowOpen}"
                    @click="${this.onGridClick}"
                    @keydown="${this.onGridKeyDown}"
                    .detailsOpenedItems="${gridDetailsOpened}"
                    ${ifDefined(detailsRenderer)}
                    theme="${theme}"
                    style="${this.metadata?.gridStyle}"
            >
                ${(this.metadata?.rowsSelectionEnabled || this.selectsForBulkBar())?html`
                    <vaadin-grid-selection-column ?frozen="${startFrozen}"></vaadin-grid-selection-column>
                `:nothing}
                ${this.metadata?.detailPath && !this.metadata?.useButtonForDetail ? detailIndicatorColumn(isGroupRow, multiLine ? this.isDetailOpen : undefined, startFrozen) : nothing}
                ${gridColumns.map(column => renderColumnOrGroup(column, this, this.baseUrl, this.state, this.data, this.appState, this.appData, footers))}
                ${this.metadata?.useButtonForDetail?html`
                    <vaadin-grid-column
                            width="44px"
                            flex-grow="0"
                            ?frozen-to-end="${actionsPinned}"
                            ${columnBodyRenderer<any>(
                                    (person, { detailsOpened: gridOpened }) => {
                                        const detailsOpened = multiLine ? this.isDetailOpen(person) : gridOpened
                                        return html`
              <vaadin-button
                theme="tertiary icon"
                title="${detailsOpened ? chromeText('collapse') : chromeText('expand')}"
                aria-label="${chromeText('toggleDetails')}"
                aria-expanded="${detailsOpened ? 'true' : 'false'}"
                @click="${() => {
                                        this.detailsOpenedItems = detailsOpened
                                                ? this.detailsOpenedItems.filter((p) => p !== person && !this.sameRow(p, person))
                                                : [...this.detailsOpenedItems, person];
                                    }}"
              >
                <vaadin-icon
                  .icon="${detailsOpened ? 'lumo:angle-down' : 'lumo:angle-right'}"
                ></vaadin-icon>
              </vaadin-button>
            `},
                                    [multiLine]
                            )}
                    ></vaadin-grid-column>
                `:nothing}
                <span slot="empty-state">${this.clearConditions
                    ? noMatchesTemplate(this.emptyStateMessage??this.metadata?.emptyStateMessage, this.clearConditions)
                    : emptyStateTemplate(this.emptyStateMessage??this.metadata?.emptyStateMessage)}</span>
                ${this.metadata?.columns?.find(column => (column.metadata as GridColumn).tooltipPath)?html`<vaadin-tooltip slot="tooltip" .generator="${this.tooltipGenerator}"></vaadin-tooltip>`:nothing}
            </vaadin-grid>
            ${actionsPinned ? nothing : html`<div class="scroll-cue" aria-hidden="true"></div>`}
            <slot></slot>
       `
    }

    /** Two selections holding the same rows, in any order. */
    private sameSelection(a: any[], b: any[]): boolean {
        return a.length === b.length && a.every(row => b.some(other => this.sameRow(row, other)))
    }

    private sameRow(a: any, b: any): boolean {
        if (a === b) return true
        return a?._rowNumber !== undefined && b?._rowNumber !== undefined && a._rowNumber === b._rowNumber
    }

    /** Whether the user opened this row's @Details (multi-line rows keep the grid's details area
     *  open for every row, so the grid's own detailsOpened cannot say it). */
    isDetailOpen = (row: any): boolean => this.detailsOpenedItems.some(opened => this.sameRow(opened, row))

    /**
     * The extra lines of a multi-line row (columns with `line` > 1): one line per line number, each
     * a run of «Label: value» pairs, secondary text, spanning the row. The value is drawn by the
     * same cell renderer as a column's (status badge, money, link, editor…).
     *
     * <p>A click on them is a click on the row: vaadin-grid does not make the details area the
     * active item, so the @Details toggle is wired here (row routes already resolve the item from
     * a details cell through getEventContext).
     */
    renderRowLines(item: any, columns: GridColumn[], togglesDetail: boolean) {
        // the pairs to draw (blank values skipped, a line with no pair dropped): the same rule in
        // every renderer (libs listingLines.rowLines, conformance/client/listing-lines.json)
        const lines = rowLines(columns, item, c => c as GridColumn, c => interpolate(c.label ?? c.id ?? '', this.state, this.data))
        if (lines.length === 0) return html``
        // the grid tints a selected row's body cells (and, through the details cell's background,
        // its extra lines). A record shown in a split view is not a grid selection: the lines carry
        // that tint themselves
        const selectedItems: any[] = this.state?.[this.id + '_selected_items'] ?? []
        const idField = this.identifierFieldName
        const shownId = this.state?._selectedId ?? this.appState?._splitDetailId
        const selected = !selectedItems.some(s => this.sameRow(s, item))
            && !!idField && shownId !== undefined && String(item?.[idField]) === String(shownId)
        return html`<div class="row-lines" ?data-selected="${selected}"
                         @click="${togglesDetail ? (e: MouseEvent) => {
                             const path = e.composedPath() as HTMLElement[]
                             if (path.some(el => el?.tagName && /^(A|BUTTON|INPUT|VAADIN-BUTTON|VAADIN-CHECKBOX)$/.test(el.tagName))) return
                             this.detailsOpenedItems = this.isDetailOpen(item) ? [] : [item]
                         } : nothing}">
            ${lines.map(line => html`<div class="row-line">
                ${line.map(pair => html`<span class="row-line-pair" data-column="${pair.id}" title="${linePairTitle(pair)}">
                    <span class="row-line-label">${pair.label}:</span>
                    <span class="row-line-value">${columnRenderer(item,
                            { item, index: 0, selected: false, detailsOpened: true, expanded: false, level: 0 } as any,
                            { path: pair.id, dataset: { dataType: pair.column.dataType ?? '', stereotype: pair.column.stereotype ?? '' } } as any,
                            pair.column, this, this.baseUrl, this.state, this.data, this.appState, this.appData)}</span>
                </span>`)}
            </div>`)}
        </div>`
    }

    /**
     * The row detail (a `@Details` field of the row). A component is rendered as one; a plain
     * value — a message, a JSON payload — is text, kept as written: line breaks and indentation
     * are the point of a payload, and a row's detail is where the long ones go.
     */
    renderRowDetail(value: any) {
        if (value === undefined || value === null || value === '') {
            return html``
        }
        if (typeof value === 'object' && value.type) {
            return html`${renderComponent(this, value, this.baseUrl, this.state, this.data, this.appState, this.appData)}`
        }
        const text = typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value)
        return html`<div class="row-detail">${text}</div>`
    }

    static styles = css`
        /* a number typed in a cell lines up with its header */
        [theme~="align-end"] > input { text-align: end; --_lumo-text-field-overflow-mask-image: none; -webkit-mask-image: none; mask-image: none; }
        ${badge}
        :host {
            position: relative;
        }
        /* A header lines up with its column's values: in an end-aligned (numeric, money) column the
           sort arrows go BEFORE the label, so the label ends where the values end (after it, the
           label sat left of right-aligned numbers). vaadin-grid writes the column's text-align on
           the cell's content inline. */
        vaadin-grid-cell-content[style*="text-align: end"] > vaadin-grid-sorter {
            flex-direction: row-reverse;
            gap: var(--lumo-space-xs, 0.25rem);
        }
        /* a phone: less air at the sides of each cell, so one more column is in view */
        @media (max-width: 600px) {
            vaadin-grid:not([theme~='compact']) { --vaadin-grid-cell-padding: var(--lumo-space-xs, 0.25rem) var(--lumo-space-s, 0.5rem); }
        }
        /* as tall as its rows, scrolling inside when the room left for the listing is less */
        :host([fits-rows]) vaadin-grid[all-rows-visible] {
            flex: 0 1 auto;
            min-height: 0;
            max-height: 100%;
        }
        /* the value that opens a row: it starts where its heading and the other values start, and a
           long one takes a second line before it is cut */
        vaadin-button.cell-link[theme] { /* as specific as the themes' own rule for a tertiary button */
            max-width: 100%;
            height: auto;
            margin: 0;
            padding: 0.125rem 0;
            text-align: start;
        }
        .cell-link::part(label) {
            display: -webkit-box;
            -webkit-box-orient: vertical;
            -webkit-line-clamp: 2;
            overflow: hidden;
            padding: 0;
            white-space: normal;
            overflow-wrap: anywhere;
            text-align: start;
        }

        .scroll-cue {
            position: absolute;
            inset-block: 0;
            inset-inline-end: 0;
            width: 1.5rem;
            pointer-events: none;
            opacity: 0;
            transition: opacity 0.15s;
            background: linear-gradient(to left, var(--lumo-shade-10pct, rgba(0, 0, 0, 0.08)), transparent);
            border-start-end-radius: inherit;
            border-end-end-radius: inherit;
        }
        :host([data-overflow-end]) .scroll-cue {
            opacity: 1;
        }
        vaadin-grid[data-clickable-rows]::part(row),
        vaadin-grid[data-opens-rows]::part(body-cell) {
            cursor: pointer;
        }
        .row-detail {
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            font-family: var(--lumo-font-family-monospace, monospace);
            font-size: var(--lumo-font-size-s);
            padding: var(--lumo-space-s) var(--lumo-space-m);
        }
        vaadin-grid[data-clickable-rows]::part(row):hover {
            background-color: var(--lumo-primary-color-10pct);
        }
        vaadin-grid::part(mateu-last-opened) {
            background-color: var(--lumo-primary-color-5pct, rgba(26,115,232,.06));
        }
        vaadin-grid::part(first-column-cell mateu-last-opened) {
            box-shadow: inset 3px 0 0 var(--lumo-primary-color, #1676f3);
        }
        vaadin-grid::part(selected-row) {
            background-color: var(--lumo-primary-color-10pct);
        }
        /* Multi-line rows (@Line): the lines of ONE row read as one block — the same rules in every
           renderer (libs listingLines.ts):
           - no rule between a row's own lines (the grid draws a top border on EVERY cell, the
             details cell included); the boundary is the next row's top border;
           - hover / selection / stripes tint the whole block (the details cell is not a body cell:
             it takes the row's tint layers, which it inherits, the way a body cell paints them);
           - lines 2+ are a muted, smaller sub-line starting under the first data column, with a
             rule on its left edge;
           - a value never overflows: it is cut with an ellipsis, the pair's title is its whole text. */
        vaadin-grid[data-multiline] {
            --vaadin-grid-row-hover-background-color: var(--mateu-row-hover-background, color-mix(in srgb, currentColor 4%, transparent));
        }
        vaadin-grid[data-multiline]::part(details-cell) {
            border-top-style: none;
            background-image: var(--_row-hover-background-image, none), var(--_row-selected-background-image, none),
                var(--_row-odd-background-image, none), var(--_cell-background-image, none);
        }
        vaadin-grid[data-multiline] vaadin-grid-cell-content:has(> .row-lines) {
            padding: 0;
        }
        .row-lines {
            display: flex;
            flex-direction: column;
            gap: 2px;
            margin-inline-start: var(--mateu-row-lines-indent, 0px);
            padding: 0 var(--lumo-space-m, var(--vaadin-padding-inline-container, 0.75rem)) var(--lumo-space-s, 0.5rem);
            padding-inline-start: var(--lumo-space-s, 0.5rem);
            border-inline-start: 2px solid var(--lumo-contrast-10pct, var(--vaadin-border-color, rgba(0, 0, 0, 0.1)));
            margin-block-end: var(--lumo-space-xs, 0.25rem);
            font-size: var(--lumo-font-size-s, 0.875em);
            line-height: 1.35;
            color: var(--lumo-secondary-text-color, var(--vaadin-text-color-secondary, #5f6b7a));
        }
        .row-lines[data-selected] {
            background-color: var(--lumo-primary-color-10pct, color-mix(in srgb, currentColor 8%, transparent));
        }
        /* The gaps are TYPOGRAPHIC (em), not layout spacing: a @Compact page shrinks every
           --lumo-space-* to a pixel or two, which glued «Label:value» together and packed the
           pairs into one run of text. */
        .row-line {
            display: flex;
            flex-wrap: wrap;
            column-gap: 1.5em;
            row-gap: 0;
            align-items: baseline;
            min-width: 0;
        }
        .row-line-pair {
            display: inline-flex;
            align-items: baseline;
            gap: 0.35em;
            min-width: 0;
            max-width: min(100%, 32rem);
            white-space: nowrap;
        }
        .row-line-label {
            white-space: nowrap;
            flex: none;
        }
        .row-line-value {
            display: block;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .row-line-value > span {
            display: inline !important;
        }
        /* @RowStatus tones: a light wash of the tone on every cell */
        vaadin-grid::part(mateu-row-success) { background-color: var(--lumo-success-color-10pct, rgba(43,160,90,.10)); }
        vaadin-grid::part(mateu-row-warning) { background-color: var(--mateu-warning-10pct, rgba(255,191,0,.14)); }
        vaadin-grid::part(mateu-row-danger) { background-color: var(--lumo-error-color-10pct, rgba(231,24,24,.10)); }
        vaadin-grid::part(mateu-row-info) { background-color: var(--lumo-primary-color-10pct, rgba(0,108,226,.10)); }
        vaadin-grid::part(mateu-row-neutral) { background-color: var(--lumo-contrast-5pct, rgba(0,0,0,.04)); }
        /* parent-span grouping: a stronger rule above each group's first row */
        vaadin-grid::part(mateu-group-start) {
            border-top: 2px solid var(--lumo-contrast-30pct, rgba(0, 0, 0, 0.3));
        }
        vaadin-grid::part(mateu-group-row) {
            background-color: var(--lumo-contrast-5pct, rgba(0, 0, 0, 0.04));
            font-weight: 600;
        }
  `
}

declare global {
    interface HTMLElementTagNameMap {
        'mateu-table': MateuTable
    }
}


