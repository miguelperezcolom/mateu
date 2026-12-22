import React, { useEffect, useRef, useState } from 'react'
import { Button, Flash, Stack, Text, Token } from '@kit'
import { Blankslate, DataTable, Table } from '@kit'
import { interpolate } from '@rn/core/expressions'
import { rowOpenOf, rowPressOf } from '@rn/core/rowOpen'
import { isSelectedRow, rowOpens, withoutChildren } from '@rn/core/datasetTree'
import { groupRowCellText, type AggregatableColumn, type GroupRow } from '@rn/core/listingGroups'
import { flattenColumnGroups } from '@rn/renderer/columnGroups'
import { columnDefsOf, emptyMessageOf, firstRowAction, pagingOf, type ColDef } from '@rn/renderer/crudListing'
import { publishDragSelection } from '@infra/ui/dragAndDrop.ts'
import { useController } from '@mr/render/ViewHost'
import { ComponentRenderer } from './ComponentRenderer'
import { ROW_ACTION_TYPES, rowKeyOf, withoutRowKey, type Dict, type Row } from '@mr/listing/rows'
import { activeIn, filterTokens } from './listing/filters'
import { splitFilters } from '@rn/core/listingControls'
import { RowActions, useCellRenderer, type RowLook } from './listing/cells'
import { SummaryBand } from './listing/SummaryBand'
import { spanGroupingOf, spanRows } from '@rn/core/groupSpan'
import { rowTone, type ToneRule } from '@rn/core/toneRules'
import { summaryAtBottom, summaryLinesOf } from '@rn/core/listingSummary'
import { Cards, List, MasterDetail, TreeListing } from './listing/layouts'
import { DetailsTable } from './listing/DetailsTable'
import { defsByLine, splitDefs } from './listing/lines'
import { LinesCards } from './listing/LinesCards'
import { NARROW_SHELL, useMediaQuery } from '@mr/shell/layout'
import { useColumnPrefs } from './listing/ColumnChooser'
import { useListing } from '@mr/listing/useListing'
import { tableLookClasses } from './listing/geometry'
import { mayTakeFocusOnItsOwn, watchForInteraction } from '@infra/a11y/initialFocus.ts'
import { ListingActions } from './ListingToolbar'
import { ListingButtons, ListingBulkBar } from './ListingButtons'
import { asksForBulkBar, splitBulkToolbar } from '@rn/core/bulkBar'
import { SELECTION_CHANGED_EVENT } from '@infra/ui/selectionGate.ts'
import { ListingTable } from './ListingTable'
import { ListingPager, useLoadedRows } from './ListingPager'
import { ListingFrame } from './ListingFrame'
import { tx } from '@mr/i18n/texts'
import { crudViewHref, identifierFieldOf, rowNewTabHandlers, rowPressHref } from '@mr/shell/newTab'
import { pageOfRows, rowIdOf } from '@rn/core/collectionMemory'
import { rowPressOf as pressOf } from '@rn/core/rowOpen'
import { focusReturnedRow, restoreScrollAround, scrollOffsetAround, webCollectionKey, webCollections, RETURNED_ROW_CLASS } from './listing/collections'
import './listing/listing.css'
// a listing may put the focus in its search box only once the user has acted on the page
watchForInteraction()

export const aggregatable = (c: ColDef): AggregatableColumn => ({ id: c.fieldId, dataType: c.dataType, stereotype: c.stereotype, aggregate: c.aggregate || undefined })
const strOf = (v: unknown): string => (typeof v === 'string' ? v : '')

/** What the listing declares, read once per render. */
function listingModel(component: Dict, metadata: Dict, state: Dict, data?: unknown) {
  const columns = flattenColumnGroups((metadata['columns'] as Dict[] | undefined) ?? []) as { metadata?: Dict; id?: string }[]
  const columnMetas = columns.map((c) => (c.metadata ?? {}) as Dict)
  const rowOpen = rowOpenOf(metadata['rowRoute'], columnMetas)
  const layout = String(metadata['gridLayout'] ?? metadata['listingType'] ?? 'auto')
  return {
    id: String(component['id'] ?? 'crud'),
    title: interpolate(String(metadata['title'] ?? ''), { state, data }),
    subtitle: interpolate(String(metadata['subtitle'] ?? ''), { state, data }),
    searchable: metadata['searchable'] === true,
    /** the listing's own page size (a saved view keeps another one only when it differs) */
    pageSize: Number(metadata['pageSize']) > 0 ? Number(metadata['pageSize']) : undefined,
    columns,
    columnMetas,
    rowOpen,
    defs: columnDefsOf(columns as never, rowOpen),
    actionColumns: columnMetas.filter((cm) => ROW_ACTION_TYPES.has(String(cm['dataType'] ?? '')) && cm['id'] !== 'select'),
    // a selector listing (a lookup's dialog): its `select` column is how a row is chosen
    selector: columnMetas.some((cm) => cm['id'] === 'select'),
    // with `bulkBar` (§4) the actions that need a selection are drawn in the bulk bar, not the toolbar
    ...(() => {
      const split = splitBulkToolbar(((metadata['toolbar'] as Dict[] | undefined) ?? []).filter((b) => b?.['label']), asksForBulkBar(metadata))
      return { toolbar: split.toolbar, bulk: split.bulk }
    })(),
    selectable: metadata['rowsSelectionEnabled'] === true,
    filters: ((metadata['filters'] as Dict[] | undefined) ?? []).filter((f) => f?.['fieldId']),
    // groupDisplay "span" (core/groupSpan): no group heading rows — the parent's columns are drawn
    // once, on the group's first row
    groupBy: metadata['groupDisplay'] === 'span' ? '' : String(metadata['groupBy'] ?? ''),
    span: spanGroupingOf(metadata),
    rowToneWhen: (Array.isArray(metadata['rowToneWhen']) ? metadata['rowToneWhen'] : []) as ToneRule[],
    groupActions: ((metadata['groupActions'] as Dict[] | undefined) ?? []).filter(Boolean),
    // gridLayout auto means a table (a listing that wants another layout says so)
    layout: layout === 'card' ? 'cards' : layout,
    // @DragRows: rows travel to a DropZone (dragged, or — keyboard — the selection a zone offers to move)
    dragType: strOf(metadata['dragType']),
    detailPath: strOf(metadata['detailPath']),
    rowStatusField: strOf(metadata['rowStatusField']),
    header: (metadata['header'] as unknown[] | undefined) ?? [],
    footer: (metadata['footer'] as unknown[] | undefined) ?? [],
    preSearch: (metadata['preSearch'] as unknown[] | undefined) ?? [],
    // autoFocusOnSearchText: focused by code once the user has acted (never on a fresh load: the
    // first Tab must reach the skip link); searchOnEnter false: the search runs as the user types
    autoFocus: metadata['autoFocusOnSearchText'] === true,
    searchAsYouType: metadata['searchOnEnter'] === false,
    // infiniteScrolling: a "Show more" appends the next page instead of the pager
    infinite: metadata['infiniteScrolling'] === true,
    looks: tableLookClasses(metadata),
    // every row on one page (a collection-detail page's dataset): no pager
    allRowsVisible: metadata['allRowsVisible'] === true,
    // columns with no header at all: a navigation list or tree (the row is the link) — no column
    // headers, no column chooser
    navigation: columnMetas.length > 0 && columnMetas.every((cm) => !String(cm['label'] ?? '').trim()),
    contentHeight: strOf(metadata['contentHeight']),
  }
}
export type Model = ReturnType<typeof listingModel>
const NO_LOOK: RowLook = { tone: null, groupStart: false, blank: [] }
type Controller = ReturnType<typeof useController>

/**
 * A listing (Crud): its frame (ListingFrame) with the title, the toolbar (ListingToolbar: search box,
 * filters, saved views, the column chooser, the listing's actions), the rows (a table — ListingTable,
 * with @Details rows when it has them —, cards, a list, a master/detail or a tree, as the listing
 * declares), group headers and totals, and the pages (ListingPager). Those four pieces are what a
 * design system draws its own way (each its own file, overridden alone). The listing LOGIC is the React Native renderer's and the web renderer's,
 * imported in place — what a row opens, the columns, the paging, how search and filters are written
 * into the state, a REST source's rows, groups and aggregates, saved views and column choices
 * (the web's stores, so both renderers share them), the selection gate of a bulk action.
 */
export function CrudRenderer({ component, metadata, state, data }: { component: Dict; metadata: Dict; state: Dict; data?: unknown }) {
  const controller = useController()
  const m = listingModel(component, metadata, state, data)
  const listing = useListing({ id: m.id, metadata, state, data, filters: m.filters, columnMetas: m.columnMetas })
  // the web renderer's scope (the pathname) for the screen's own listing; a listing embedded in an
  // island or an overlay also names itself, so two on one page keep their own choices
  const scope = controller.windowless ? `${window.location.pathname}#${controller.currentServerSideType || controller.currentRoute}#${m.id}` : window.location.pathname
  const columnPrefs = useColumnPrefs(scope, m.defs)
  const defs = columnPrefs.visible
  const selection = useSelection(m, controller, metadata)
  const paging = pagingOf(listing.live)
  const bodyRef = useRef<HTMLDivElement>(null)
  const back = useReturn(m, controller, scope, paging.rows as Row[], bodyRef)
  const remember = (row: Row) => {
    const scopeOfRows = { state, data: (data ?? {}) as Dict }
    const current = String(controller.currentRoute ?? '')
    const routing = m.rowOpen?.kind === 'route' ? { template: m.rowOpen.template, scope: scopeOfRows, current } : null
    const labelField = (defs.find((c) => c.identifier) ?? null)?.fieldId ?? null
    webCollections.opened(webCollectionKey(controller.windowless, scope, m.id), {
      page: pageOfRows((paging.rows as Row[]).map(withoutRowKey), {
        page: paging.pageNumber,
        size: Number(controller.currentComponentState['size'] ?? 0) || paging.pageSize,
        total: paging.totalElements,
        routeOf: routing ? (r) => {
          const p = pressOf(m.rowOpen, r, scopeOfRows, current)
          return p?.kind === 'route' ? '/' + p.route.replace(/^\/+/, '') : null
        } : null,
        labelField,
      }),
      offset: scrollOffsetAround(bodyRef.current),
      openedId: rowIdOf(withoutRowKey(row)),
      replay: listing.replay(),
      routing,
      labelField,
    })
  }
  const opening = useRowOpening(m, controller, state, (data ?? {}) as Dict, remember, isTheView(controller, component))
  const { openRow, opensRow, rowHref } = opening
  const selectedRow = (row: Row) => opening.selectedRow(row) || back.isReturned(row)

  const loaded = useLoadedRows(m.infinite, paging)
  const dataRows = loaded.map((r, i) => ({ ...r, __mateuRowKey: rowKeyOf(r, i) }))
  const linkColumn = defs.find((c) => c.identifier) ?? defs.find((c) => !c.display) ?? defs[0]
  // each row's look: its tone and, on a span listing, whether it starts a group and what it blanks
  const spans = m.span ? spanRows(dataRows, m.span.groupBy, m.span.groupColumns) : null
  const looks = new Map<string, RowLook>(dataRows.map((r, i) => {
    const tone = m.rowToneWhen.length || m.rowStatusField ? rowTone({ rowToneWhen: m.rowToneWhen, rowStatusField: m.rowStatusField || null }, withoutRowKey(r)) : null
    const span = spans?.[i]
    return [String(r['__mateuRowKey']), { tone, groupStart: !!span?.start && i > 0, blank: span?.blank ?? [] }]
  }))
  // the summary band (§3): part of the search answer, so it follows the filters
  const summary = summaryLinesOf(listing.live, document.documentElement.lang || undefined)
  const summaryBand = summary.length > 0 && dataRows.length > 0 ? <SummaryBand lines={summary} bottom={summaryAtBottom(metadata)} /> : null
  const cellOf = useCellRenderer({
    linkColumn,
    editorOf: (fieldId) => m.columnMetas.find((cm) => String(cm['id'] ?? '') === fieldId) ?? {},
    opensRow,
    openRow,
    rowHref,
    dragType: m.dragType,
    selectedIds: selection.ids,
    rowLook: (row) => looks.get(String(row['__mateuRowKey'])) ?? NO_LOOK,
  })
  const titleId = `${m.id}-title`
  const searched = useSearched(listing.live, data)
  const showPreSearch = m.preSearch.length > 0 && !searched

  return (
    <>
      {m.header.map((h, i) => <ComponentRenderer key={`h${i}`} component={h} state={state} data={data} />)}
      <ListingFrame m={m} titleId={titleId} asPage={isTheView(controller, component)} data={data}
        actions={<ListingButtons m={m} state={state} selected={selection.rows} />}
        toolbar={<ListingActions m={m} listing={listing} scope={scope} columnPrefs={columnPrefs} state={state} selected={selection.rows} titleId={titleId} total={paging.totalElements} />}>
        <AppliedFilters m={m} listing={listing} />
        {m.bulk.length > 0 && <ListingBulkBar m={m} state={state} selected={selection.rows} onClear={selection.clear} />}
        {showPreSearch ? (
          <div style={{ gridArea: 'table' }}>{m.preSearch.map((p, i) => <ComponentRenderer key={`p${i}`} component={p} state={state} data={data} />)}</div>
        ) : (
          // one wrapper in the frame's table area: whatever the layout (table, cards, list…), the rows
          // keep the same distance from the toolbar above them
          // a Ctrl/⌘- or middle click anywhere on a navigable row (off its controls) opens its record in a new tab
          <div ref={bodyRef} className="mateu-listing-body" style={{ gridArea: 'table', minWidth: 0 }} {...rowNewTabHandlers()}>
            {summaryBand && !summaryAtBottom(metadata) && summaryBand}
            <ListingBody key={selection.epoch}
              m={m} metadata={metadata} state={state} data={data} defs={defs} rows={dataRows} live={listing.live}
              restError={listing.restError} cellOf={cellOf} linkColumn={linkColumn} titleId={titleId}
              openRow={openRow} opensRow={opensRow} rowHref={rowHref} selectedRow={selectedRow} sort={listing.initialSort} onSort={listing.sortBy} selection={selection} onMore={listing.toPage}
              clearConditions={listing.clearConditions}
            />
            {summaryBand && summaryAtBottom(metadata) && summaryBand}
          </div>
        )}
        <ListingPager m={m} paging={paging} loaded={dataRows.length} onPage={listing.toPage} onSize={listing.setPageSize} />
      </ListingFrame>
      {m.footer.map((f, i) => <ComponentRenderer key={`f${i}`} component={f} state={state} data={data} />)}
    </>
  )
}

/** What opening a row does: its rowRoute / link column, a selector's Select, else its first row action. */
function useRowOpening(m: Model, controller: Controller, state: Dict, data: Dict, remember: (row: Row) => void, isScreen: boolean) {
  const openRow = (row: Row) => {
    if (m.rowOpen) {
      // the template reads the listing's state and data (whose _routeParams is the `route` scope);
      // a relative one (`./${row.id}`) opens one level below the route on screen
      const p = rowPressOf(m.rowOpen, row, { state, data }, controller.currentRoute)
      // the listing remembers where it was, the row and its page (Back, and the record's prev / next)
      if (p && p.kind !== 'url') remember(row)
      if (p?.kind === 'url') { if (/^https?:/i.test(p.url)) window.open(p.url, '_blank', 'noopener') }
      else if (p?.kind === 'route') controller.session.openView({ label: '', route: p.route, consumedRoute: '', serverSideType: '' })
      // a tree node's view carries the row, not its subtree (the server reads its id)
      else if (p) void controller.runAction(p.actionId, withoutChildren(withoutRowKey(p.parameters)))
      return
    }
    if (m.selector) return void controller.runAction('action-on-row-select', { _clickedRow: withoutRowKey(row) })
    const fallback = firstRowAction(m.columns as never, row)
    if (fallback) void controller.runAction(fallback, { _clickedRow: withoutRowKey(row) })
  }
  // a navigable listing opens every row but a group node (`viewable: false`: it only unfolds)
  const opensRow = (row: Row) => (m.rowOpen ? rowOpens(m.rowOpen, row) : m.selector || !!firstRowAction(m.columns as never, row))
  // the row on screen that is the selected one: the page's `_selectedId` (a collection-detail page),
  // else — rows opened by rowRoute — the row whose route is the one on screen
  const selectedRow = (row: Row) => isSelectedRow(row, {
    selectedId: state['_selectedId'] ?? controller.currentComponentState['_selectedId'],
    open: m.rowOpen,
    scope: { state, data },
    currentRoute: controller.windowless ? String(controller.currentRoute ?? '') : window.location.pathname,
  })
  /**
   * The address a row opens (shell/newTab.ts — its identifier cell is an anchor with it: Ctrl/⌘-click,
   * a middle click, "Open link in new tab"): its rowRoute's, a whole http(s) URL's, or — a `view`
   * action on the listing that IS the screen (not one in a tab, an island or an overlay) — the record
   * route the server answers with (CrudNavigationAdjuster: the listing's route + '/' + the row's id;
   * none for a CRUD that edits in a drawer or an embedded listing — libs/mateu recordLink.ts).
   */
  const rowHref = (row: Row): string | undefined => {
    if (!opensRow(row) || !m.rowOpen) return undefined
    if (m.rowOpen.kind === 'route') return rowPressHref(rowPressOf(m.rowOpen, row, { state, data }, controller.currentRoute))
    if (m.rowOpen.actionId !== 'view' || !isScreen || controller.windowless) return undefined
    // the server-side component the listing belongs to: its triggers say whether it edits in a drawer
    const owner = (controller.rendered.component ?? {}) as Dict
    const ownerMeta = (owner['metadata'] ?? {}) as Dict
    const triggers = (owner['triggers'] ?? ownerMeta['triggers']) as { eventName?: string | null }[] | undefined
    const ownerRoute = strOf(owner['route']) || strOf(ownerMeta['route']) || null
    return crudViewHref(controller.currentRoute, { ...controller.currentComponentState, ...state }, withoutRowKey(row), { triggers, route: ownerRoute, idField: identifierFieldOf(m.columns as never) })
  }
  return { openRow, opensRow, selectedRow, rowHref }
}

/**
 * Back finds the listing as it was left: when this listing (its address with its query) was left by
 * opening a row, once its rows are in — the opened one among them, or after a moment — its scroll is
 * put back and the opened row focused and highlighted. Once per return (core/collectionMemory).
 */
function useReturn(m: Model, controller: Controller, scope: string, rows: Row[], bodyRef: React.RefObject<HTMLDivElement | null>) {
  // peeked at first (a host may render twice), consumed when restored
  const [key] = useState(() => webCollectionKey(controller.windowless, scope, m.id))
  const pending = useRef(webCollections.peekReturn(key))
  const [returnedId, setReturnedId] = useState<string | null>(null)
  const waited = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(waited.current), [])
  useEffect(() => {
    const r = pending.current
    if (!r || rows.length === 0) return
    const restore = () => {
      if (!pending.current) return
      pending.current = null
      clearTimeout(waited.current)
      const taken = webCollections.takeReturn(key)
      if (!taken) return
      const here = rows.some((row) => rowIdOf(withoutRowKey(row)) === taken.openedId)
      setReturnedId(here ? taken.openedId : null)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        restoreScrollAround(bodyRef.current, taken.offset)
        if (here) focusReturnedRow(bodyRef.current, taken.openedId)
      }))
    }
    // the rows of the page left (a link's search may answer after the first rows): the opened row
    // among them, else what arrives within a moment
    if (rows.some((row) => rowIdOf(withoutRowKey(row)) === r.openedId)) restore()
    else if (!waited.current) waited.current = setTimeout(restore, 1200)
  }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  // the highlight is the return's: the next rows (a search, a page) are not
  const firstRows = useRef<Row[] | null>(null)
  useEffect(() => {
    if (!returnedId) return
    if (firstRows.current === null) { firstRows.current = rows; return }
    if (rows !== firstRows.current) {
      setReturnedId(null)
      bodyRef.current?.querySelectorAll('.' + RETURNED_ROW_CLASS).forEach((el) => el.classList.remove(RETURNED_ROW_CLASS))
    }
  }, [rows, returnedId]) // eslint-disable-line react-hooks/exhaustive-deps
  return { isReturned: (row: Row) => !!returnedId && rowIdOf(withoutRowKey(row)) === returnedId }
}

/** Whether the listing IS the view (the route answered with the listing itself, no page around it). */
function isTheView(controller: Controller, component: Dict): boolean {
  if (controller.windowless) return false
  const root = controller.rendered.component as Dict | null | undefined
  if (!root) return false
  if (root === component) return true
  const kids = (root['children'] as Dict[] | undefined) ?? []
  return kids.length === 1 && (kids[0] === component || (!!component['id'] && kids[0]?.['id'] === component['id']))
}

/** Whether the listing has rows to show yet (a preSearch slot stands in for them until then). */
function useSearched(live: unknown, initial: unknown): boolean {
  const first = useRef(live)
  const [searched, setSearched] = useState(() => pagingOf(initial).rows.length > 0)
  useEffect(() => { if (live !== first.current) setSearched(true) }, [live])
  return searched
}

/**
 * The selection: written where the server reads it (`crud_selected_items`, `<id>_selected_items`),
 * published to a DropZone (@DragRows), and announced to the server when the listing listens to it
 * (`onRowSelectionChangedActionId`).
 */
function useSelection(m: Model, controller: Controller, metadata: Dict) {
  const [rows, setRows] = useState<Row[]>([])
  const ids = rows.map((r) => String(r['id'] ?? '')).filter(Boolean)
  const idsKey = ids.join('|')
  useEffect(() => { if (m.dragType) publishDragSelection(m.dragType, ids) }, [m.dragType, idsKey]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (m.dragType) publishDragSelection(m.dragType, []) }, [m.dragType])
  const listened = strOf(metadata['onRowSelectionChangedActionId'])
  const change = (next: Row[]) => {
    const clean = next.map(withoutRowKey)
    controller.currentComponentState['crud_selected_items'] = clean
    controller.currentComponentState[`${m.id}_selected_items`] = clean
    setRows(clean)
    // the page header draws this listing's toolbar too: its selection-gated buttons follow it
    if (typeof document !== 'undefined') document.dispatchEvent(new CustomEvent(SELECTION_CHANGED_EVENT))
    if (listened) void controller.runAction(listened)
  }
  // Clear selection (the bulk bar): the rows' own checkboxes start again empty
  const [epoch, setEpoch] = useState(0)
  const clear = () => { change([]); setEpoch((e) => e + 1) }
  return { rows, ids, change, clear, epoch, enabled: m.selectable || !!m.dragType || m.bulk.length > 0 }
}
type Selection = ReturnType<typeof useSelection>
export type Listing = ReturnType<typeof useListing>

/** The search box takes the focus once, after the page's own route focus — and only if the user has acted. */
export function useAutoFocus(on: boolean, ref: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    if (!on) return
    const id = requestAnimationFrame(() => requestAnimationFrame(() => {
      const input = ref.current
      const active = document.activeElement
      if (input?.isConnected && mayTakeFocusOnItsOwn() && !active?.classList.contains('mateu-skip-link')) input.focus({ preventScroll: true })
    }))
    return () => cancelAnimationFrame(id)
  }, [on]) // eslint-disable-line react-hooks/exhaustive-deps
}

export function useDebounced<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latest = useRef(fn)
  latest.current = fn
  useEffect(() => () => clearTimeout(timer.current), [])
  return (...args: A) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => latest.current(...args), ms)
  }
}

/** The applied filters as removable tokens, and Clear filters (which clears the quick filters too —
 *  those draw no token: their value is in their own field). */
function AppliedFilters({ m, listing }: { m: Model; listing: Listing }) {
  const { panel } = splitFilters(m.filters)
  if (activeIn(panel, listing.filterValues) === 0) return null
  return (
    <Stack direction="horizontal" gap="condensed" wrap="wrap" style={{ gridArea: 'filter', marginBottom: 'var(--base-size-8)' }}>
      {filterTokens(panel, listing.filterValues).map((t) => (
        <Token key={t.key} text={t.text} onRemove={() => listing.setFilters(t.without)} />
      ))}
      <Button variant="invisible" size="small" onClick={() => listing.setFilters({})}>{tx('clearFilters')}</Button>
    </Stack>
  )
}

export interface BodyProps {
  m: Model; metadata: Dict; state: Dict; data?: unknown; defs: ColDef[]; rows: Row[]; live: unknown; restError: string | null
  cellOf: (r: Row, c: ColDef) => React.ReactNode; linkColumn?: ColDef; titleId: string
  openRow: (r: Row) => void; opensRow: (r: Row) => boolean
  /** The address the row opens, when it has one (its identifier cell's anchor; shell/newTab.ts). */
  rowHref?: (r: Row) => string | undefined
  selectedRow?: (r: Row) => boolean; sort: unknown; onSort: (f: string, d: 'ASC' | 'DESC') => void; selection: Selection
  /** Loads that page (a design system that grows a table asks for the next one). */
  onMore: (page: number) => void
  /** Set while a search or filters narrow the listing: no rows then means no match, and this clears them. */
  clearConditions?: () => void
}

/** The rows, in the layout the listing declares. */
function ListingBody(p: BodyProps) {
  const { m, defs, rows, cellOf } = p
  const narrow = useMediaQuery(NARROW_SHELL)
  if (p.restError) return <Flash variant="danger" style={{ gridArea: 'table' }}>The rows could not be loaded: {p.restError}</Flash>
  if (rows.length === 0) {
    return (
      <div style={{ gridArea: 'table' }}>
        <Blankslate border>
          <Blankslate.Heading>{emptyMessageOf(p.live, p.metadata, tx(p.clearConditions ? 'nothingMatches' : 'noData'))}</Blankslate.Heading>
          {p.clearConditions && <Blankslate.PrimaryAction onClick={p.clearConditions}>{tx('clearSearchAndFilters')}</Blankslate.PrimaryAction>}
        </Blankslate>
      </div>
    )
  }
  const actionsOf = m.actionColumns.length > 0 ? (row: Row) => <RowActions row={row} actionColumns={m.actionColumns} /> : undefined
  // the layouts that are not a table show the columns line by line (@Line): line 1 first
  const metaOf = (fieldId: string) => m.columnMetas.find((cm) => String(cm['id'] ?? '') === fieldId)
  const ordered = m.layout === 'auto' || m.layout === 'table' ? defs : defsByLine(defs, metaOf)
  switch (m.layout) {
    case 'cards': return <Cards rows={rows} defs={ordered} cellOf={cellOf} />
    case 'list': return <List rows={rows} defs={ordered} onOpen={(r) => (p.opensRow(r) ? p.openRow(r) : undefined)} opens={p.opensRow} selected={p.selectedRow} label={m.title || m.subtitle || tx('rows')} />
    case 'masterDetail': return <MasterDetail rows={rows} defs={ordered} cellOf={cellOf} />
    case 'tree':
      return <TreeListing rows={rows} defs={ordered} label={m.title || m.subtitle || tx('rows')} onOpen={p.openRow} opens={p.opensRow} selected={p.selectedRow} selectLabel={m.selector ? tx('select') : undefined} />
    default:
      // a multi-line table (@Line) on a narrow screen: the card list from the same declaration
      if (narrow && !m.detailPath) {
        const split = splitDefs(defs, metaOf)
        if (split.multiLine) return <LinesCards rows={rows} first={split.first} extra={split.extra} cellOf={cellOf} metaOf={metaOf} actionsOf={actionsOf} />
      }
      if (m.detailPath) {
        return <DetailsTable rows={rows} defs={defs} metaOf={metaOf} detailPath={m.detailPath} cellOf={cellOf} actionsOf={actionsOf} labelledBy={m.title ? p.titleId : undefined} state={p.state} data={p.data} />
      }
      return <ListingTable {...p} actionsOf={actionsOf} />
  }
}

/** A group header row's label column cell: its text, and on the last column its @GroupAction buttons. */
export function GroupCell({ row, col, m, labelColumnId, lastColumnId }: { row: Row; col: ColDef; m: Model; labelColumnId?: string; lastColumnId?: string }) {
  const controller = useController()
  const groupBy = (row as unknown as GroupRow).__mateuGroupBy
  const groupColumn = m.columnMetas.find((cm) => String(cm['id'] ?? '') === groupBy)
  const t = groupRowCellText(row as never, aggregatable(col), labelColumnId, groupColumn ? String(groupColumn['label'] ?? '') : undefined)
  const group = (row as unknown as GroupRow).__mateuGroup as unknown as Dict
  const hidden = (group['hiddenActions'] as string[] | undefined) ?? []
  const actions = col.fieldId === lastColumnId ? m.groupActions.filter((a) => !hidden.includes(String(a['actionId'] ?? a['id'] ?? ''))) : []
  if (!actions.length) return t ? <Text weight="semibold">{t}</Text> : null
  return (
    <Stack direction="horizontal" gap="condensed" align="center" justify="end">
      {t && <Text weight="semibold">{t}</Text>}
      {actions.map((a, i) => (
        <Button key={i} size="small" variant="invisible" onClick={() => void controller.runAction(`action-on-row-${String(a['actionId'] ?? a['id'] ?? '')}`, { _groupValue: group['value'] })}>
          {String(a['label'] ?? a['caption'] ?? '')}
        </Button>
      ))}
    </Stack>
  )
}

