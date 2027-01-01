import { useEffect, useState } from 'react'
import { interpolate, interpolateUrl, routeScopeOf } from '@rn/core/expressions'
import { routeQueryOf } from '@rn/core/componentContext'
import { fetchExternalJson, getByPath, mapItemsToRows } from '@rn/core/restFetch'
import { restListingPage } from '@rn/core/restListing'
import { rowRouteFields } from '@rn/core/rowOpen'
import { applySearchToState, normalizeCrudData } from '@rn/renderer/crudListing'
import { carriesListingRows, ownListingData } from '@rn/core/datasetTree'
import { conditionsOf, defaultView, layoutOf, loadSavedViews, reconcileView, savedViewsLoaded, type ListingLayout } from '@infra/savedViewsStore.ts'
import { writeColumnPrefs } from '@infra/columnPrefsStore.ts'
import { conditionKeysOf, hasConditions } from '@infra/ui/listingConditions.ts'
import { tx } from '@mr/i18n/texts'
import { useController } from '@mr/render/ViewHost'
import { filterKeysOf, listingStateFromUrl, writeListingUrl } from '@mr/listing/listingUrl'
import { effectivePageSize } from '@rn/core/listingControls'
import type { Dict, Row } from '@mr/listing/rows'
import { pageReplayOf } from '@rn/core/collectionPages'
import type { PageReplay } from '@rn/core/collectionMemory'
import { activeGridLayoutOf, gridLayoutChoicesOf, gridLayoutOfView, gridLayoutScope, readGridLayout, writeGridLayout } from '@mr/listing/gridLayout'

type Controller = ReturnType<typeof useController>

/** What a top-level listing opens with: the URL's ask, else (nothing in the URL) its starred saved view. */
function openingStateOf(ownsUrl: boolean, filterKeys: string[], columns: string[] = [], listingId = 'crud') {
  if (!ownsUrl) return { fromUrl: null, fromView: null, layout: null }
  const fromUrl = listingStateFromUrl(window.location.search, filterKeys)
  if (fromUrl || window.location.search) return { fromUrl, fromView: null, layout: null }
  const view = defaultView(window.location.pathname)
  const keys = new Set(['searchText', ...filterKeys])
  const values = Object.fromEntries(Object.entries(view?.values ?? {}).filter(([k, v]) => keys.has(k) && v !== undefined && v !== null && v !== ''))
  // and its layout: the columns are written for the route now (the chooser reads them next)
  const layout = view ? layoutOf(reconcileView(view, [...keys], columns.length ? columns : undefined).values) : null
  if (layout && (layout.columnOrder?.length || layout.hiddenColumns?.length)) {
    writeColumnPrefs(window.location.pathname, { order: layout.columnOrder ?? [], hidden: layout.hiddenColumns ?? [] })
  }
  // and its result view (the listing reads it next, and draws it when it still offers it)
  if (layout?.gridLayout) writeGridLayout(gridLayoutScope(listingId), layout.gridLayout)
  const laidOut = layout && (layout.sort?.length || layout.pageSize) ? layout : null
  return { fromUrl: null, fromView: Object.keys(values).length ? values : null, layout: laidOut }
}

/** A view's sort and page size, into the listing's state (none = the listing's default). */
function applyLayout(controller: Controller, layout: ListingLayout | null, defaultPageSize: unknown) {
  if (layout?.sort?.length) controller.currentComponentState['sort'] = layout.sort.map((x) => ({ field: x.fieldId, direction: x.direction, fieldId: x.fieldId }))
  else delete controller.currentComponentState['sort']
  const size = layout?.pageSize ?? (Number(defaultPageSize) > 0 ? Number(defaultPageSize) : undefined)
  if (size) controller.currentComponentState['size'] = size
  controller.currentComponentState['page'] = 0
}

/**
 * The result view the user picked (`gridLayouts`): the remembered choice when the listing still offers
 * it, else the wire's `gridLayout`. Switching re-draws the rows already here (no request) and is
 * remembered per listing (`mateu-grid-layouts`, scope `${pathname}#${listingId}`).
 */
function useGridLayout(id: string, metadata: Dict) {
  const choices = gridLayoutChoicesOf(metadata)
  const scope = gridLayoutScope(id)
  const [remembered, setRemembered] = useState(() => readGridLayout(scope))
  const active = activeGridLayoutOf(choices, remembered)
  const choose = (layout: string) => {
    if (!choices.offered.includes(layout)) return
    writeGridLayout(scope, layout, choices.wireDefault)
    setRemembered(layout)
  }
  return { ...choices, active, choose }
}
export type GridLayoutState = ReturnType<typeof useGridLayout>

// per controller: screen (route) → listing id → the page state the listing first appeared on
const FIRST_SEEN = new WeakMap<object, { route: string; byListing: Map<string, Dict> }>()
function firstPageState(controller: Controller, listingId: string, now: Dict): Dict {
  const route = String(controller.currentRoute ?? '')
  let seen = FIRST_SEEN.get(controller)
  if (!seen || seen.route !== route) {
    seen = { route, byListing: new Map() }
    FIRST_SEEN.set(controller, seen)
  }
  const kept = seen.byListing.get(listingId)
  if (kept) return kept
  seen.byListing.set(listingId, now)
  return now
}

/**
 * A REST source (`rowsSource`): rows fetched in the browser (or through the server's proxy), paged
 * in memory — or by the server when the source names a totalPath.
 */
function useRestRows(controller: Controller, args: {
  id: string; metadata: Dict; state: Dict; columnIds: string[]; filters: Dict[]; setLive: (d: unknown) => void
  /** the `route` scope of the view the listing is on (its data's _routeParams) */
  route: Dict
}) {
  const { id, metadata, state, columnIds, filters, setLive, route } = args
  const rowsSource = metadata['rowsSource'] as Dict | undefined
  const sources = controller.session.sources
  const resolved = rowsSource ? (sources.resolve(rowsSource) as Dict) : undefined
  const restTotalPath = rowsSource ? sources.serverTotalPath(rowsSource) : undefined
  const restPageSize = Number(metadata['pageSize'] ?? 0) || 0
  if (rowsSource && restTotalPath && restPageSize > 0) controller.currentComponentState['size'] ??= restPageSize
  // The page state a source sees is the one the listing APPEARED on (kept per screen, as the web
  // renderer's listing element keeps it — it is not recreated when the page's answer re-renders the
  // view); its own keys (search, page, size, sort, filters) are always the live ones.
  const ownKeys = ['searchText', 'page', 'size', 'sort', ...filterKeysOf(filters)]
  const pageState = firstPageState(controller, id, { ...state, ...controller.currentComponentState })
  const restState = () => {
    const live = controller.currentComponentState
    return { ...pageState, ...Object.fromEntries(ownKeys.filter((k) => k in live).map((k) => [k, live[k]])) }
  }
  const restResolve = (t: unknown): string => interpolate(String(t ?? ''), { state: restState(), route, appState: controller.session.appState })
  // What asks for another page of rows is the LISTING's own state — its search, page, size, sort and
  // filters — never the page around it: a record page's state also holds the record (route `data:`),
  // and a source reading `${state.type}` as its filter refetched with the record's type the moment the
  // record arrived (a collection-detail list showed one body). The url is still interpolated over the
  // whole state when it is fetched, so a nested listing reading the record (`${state.id}`) works.
  const own = controller.currentComponentState
  const listingKey = rowsSource ? JSON.stringify(ownKeys.map((k) => own[k] ?? null)) : ''
  const [restRows, setRestRows] = useState<Row[]>([])
  const [restRequest, setRestRequest] = useState(0)
  const [restError, setRestError] = useState<string | null>(null)
  const showRestPage = (rows: Row[]) => setLive({
    page: restListingPage(rows, { columnIds, filters: filters as never, state: controller.currentComponentState, pageSize: restPageSize }),
  })
  const refresh = () => (restTotalPath ? setRestRequest((n) => n + 1) : showRestPage(restRows))
  useEffect(() => {
    if (!rowsSource || !resolved) return
    let cancelled = false
    setRestError(null)
    const json = sources.viaProxy(rowsSource)
      ? controller.fetchViaProxy('rows', id)
      : fetchExternalJson(rowsSource, restResolve, (t) => interpolateUrl(String(t ?? ''), { state: restState(), route, appState: controller.session.appState }), sources)
    json.then((j) => {
      if (cancelled) return
      const rows = mapItemsToRows(j, resolved['itemsPath'] as string | undefined, columnIds, (f) => sources.pathOfField(rowsSource, f)) as Row[]
      setRestRows(rows)
      if (!restTotalPath) return showRestPage(rows)
      const total = Number(getByPath(j, restTotalPath))
      setLive({ page: {
        content: rows,
        totalElements: Number.isFinite(total) ? total : rows.length,
        pageSize: restPageSize || rows.length || 1,
        pageNumber: Number(controller.currentComponentState['page'] ?? 0) || 0,
      } })
    }).catch((e: unknown) => { if (!cancelled) setRestError(e instanceof Error ? e.message : String(e)) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listingKey, restRequest, JSON.stringify(route)])
  /** How this listing asks for another page, as it would now (a record's prev / next across pages). */
  const replay = (search: () => PageReplay): PageReplay => (rowsSource
    ? pageReplayOf({
      listingId: id,
      rowsSource,
      viaProxy: sources.viaProxy(rowsSource),
      totalPath: restTotalPath ?? null,
      pageSize: restPageSize,
      restState: restState(),
      route,
      columnIds,
      filters,
      search: controller.requestShapeOf('search'),
      restfetch: controller.requestShapeOf('__restfetch__'),
    })
    : search())
  return { rest: !!rowsSource, restError, refresh, replay }
}

/**
 * A listing's rows and how they are asked for: the data the server pushed (or a REST source's),
 * the search text, the filters, the page and the sort — written into the component state with the
 * crud's keys, then a `search` (or the REST rows again); a top-level listing mirrors them in the URL.
 */
export function useListing({ id, metadata, state, data, filters, columnMetas }: {
  id: string; metadata: Dict; state: Dict; data?: unknown; filters: Dict[]; columnMetas: Dict[]
}) {
  const controller = useController()
  const ownsUrl = !controller.windowless
  const filterKeys = filterKeysOf(filters)
  const columnKeys = columnMetas.map((cm) => String(cm['id'] ?? '')).filter(Boolean)
  const [opening] = useState(() => openingStateOf(ownsUrl, filterKeys, columnKeys, id))
  const gridLayout = useGridLayout(id, metadata)
  const fromUrl = opening.fromUrl
  // the listing's own rows in the page's data (`data[<id>]` — a collection-detail page pushes them),
  // else the data as it came; a re-render that carries this listing's rows again brings fresh ones
  // (the page answered a search of its own, a selection)
  const [live, setLive] = useState<unknown>(() => normalizeCrudData(ownListingData(data, id)))
  useEffect(() => {
    if (carriesListingRows(data, id)) setLive(normalizeCrudData(ownListingData(data, id)))
  }, [data, id])
  const [searchText, setSearchText] = useState(
    fromUrl?.searchText ?? String(opening.fromView?.['searchText'] ?? controller.currentComponentState['searchText'] ?? ''),
  )
  // a filter the route, the URL or the starred view names starts set
  const [filterValues, setFilterValues] = useState<Dict>(() => {
    const query = routeQueryOf(controller.currentRoute)
    const fromRoute = Object.fromEntries(filters.filter((f) => query[String(f['fieldId'])] !== undefined).map((f) => [String(f['fieldId']), query[String(f['fieldId'])]]))
    const { searchText: _s, ...viewFilters } = opening.fromView ?? {}
    return { ...fromRoute, ...viewFilters, ...(fromUrl?.filters ?? {}) }
  })
  useEffect(() => {
    const onData = (d: unknown) => setLive(normalizeCrudData(d))
    controller.registerDataHandler(id, onData)
    controller.registerDataHandler('crud', onData)
  }, [controller, id])

  const columnIds = [...new Set([
    ...columnMetas.map((cm) => String(cm['id'] ?? '')),
    ...columnMetas.flatMap((cm) => ['captionPath', 'leadingPath', 'tooltipPath', 'labelPath'].map((k) => cm[k])),
    ...rowRouteFields(metadata['rowRoute']),
    ...(typeof metadata['detailPath'] === 'string' ? [metadata['detailPath']] : []),
  ].filter((f): f is string => typeof f === 'string' && !!f))]
  const { rest, restError, refresh, replay: replayOf } = useRestRows(controller, { id, metadata, state, columnIds, filters, setLive, route: routeScopeOf({ data }) as Dict })

  const runSearch = (replaceUrl = false) => {
    // an infinite listing keeps no page in the address: its rows grow where they are
    const inUrl = metadata['infiniteScrolling'] === true ? { ...controller.currentComponentState, page: 0 } : controller.currentComponentState
    if (ownsUrl) writeListingUrl(inUrl, filterKeys, replaceUrl, metadata['pageSize'])
    if (rest) return refresh()
    void controller.runAction('search')
  }
  const seed = () => { if (!rest) controller.seedSearchState() }
  // a link (or the starred view) that asked for a search, filters, a page or a sort: applied once, on arrival
  useEffect(() => {
    if (!fromUrl && !opening.fromView && !opening.layout) return
    seed()
    if (opening.layout) applyLayout(controller, opening.layout, metadata['pageSize'])
    applySearchToState(controller.currentComponentState, searchText, filterValues)
    if (fromUrl?.page && metadata['infiniteScrolling'] !== true) controller.currentComponentState['page'] = fromUrl.page
    // the URL's size wins over the declared default (conformance/client/listing-controls.json)
    if (fromUrl?.size) controller.currentComponentState['size'] = effectivePageSize({ url: fromUrl.size, declared: metadata['pageSize'] })
    if (fromUrl?.sort) controller.currentComponentState['sort'] = fromUrl.sort
    runSearch(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // initialPage: a listing that opens on another page than the first (a link's page still wins)
  useEffect(() => {
    const initialPage = Number(metadata['initialPage'] ?? 0) || 0
    if (initialPage <= 0 || fromUrl?.page || controller.currentComponentState['page']) return
    seed()
    controller.currentComponentState['page'] = initialPage
    runSearch(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const search = (values: Dict = filterValues, text: string = searchText) => {
    seed()
    applySearchToState(controller.currentComponentState, text, values)
    runSearch()
  }
  /** One filter's value, without searching (a quick filter: its Search button runs the search). */
  const setFilterValue = (key: string, value: unknown) => {
    const blank = value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0)
    setFilterValues((v) => {
      const next = { ...v }
      if (blank) delete next[key]
      else next[key] = value
      return next
    })
    if (blank) delete controller.currentComponentState[key]
  }
  /** The user's pick in the size picker: wins over the declared default; back to the first page. */
  const setPageSize = (size: number) => {
    seed()
    controller.currentComponentState['size'] = effectivePageSize({ asked: size, declared: metadata['pageSize'] })
    controller.currentComponentState['page'] = 0
    runSearch()
  }
  const setFilters = (values: Dict) => {
    for (const k of Object.keys(filterValues)) if (!(k in values)) delete controller.currentComponentState[k]
    setFilterValues(values)
    search(values)
  }
  /**
   * Clears the search and every filter, then searches again — defined only while something narrows
   * the listing (a search with no hits, as opposed to an empty store: libs/mateu listingConditions).
   */
  const clearConditions = hasConditions(filters, controller.currentComponentState) ? () => {
    for (const k of conditionKeysOf(filters)) delete controller.currentComponentState[k]
    setSearchText('')
    setFilterValues({})
    search({}, '')
  } : undefined
  // views kept on the SERVER are not known on the first opening: once they arrive, a starred view
  // still applies if nothing was set meanwhile (one more search)
  useEffect(() => {
    if (!ownsUrl || window.location.search || savedViewsLoaded(window.location.pathname)) return
    let gone = false
    void loadSavedViews(window.location.pathname).then(() => {
      if (gone || controller.currentComponentState['searchText'] || filterKeys.some((k) => controller.currentComponentState[k] != null)) return
      const late = defaultView(window.location.pathname)
      if (late) applyView(late.values as Dict, false)
    })
    return () => { gone = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  /** A saved view: its search text and filters, replacing what is applied. A condition the listing
   *  no longer has (a filter renamed or removed since) is dropped, and the user is told. */
  const applyView = (viewValues: Dict, named: string | false = '', columns?: { update: (p: { hidden: string[]; order: string[] } | undefined) => void }) => {
    const { values: reconciled, dropped } = reconcileView({ name: named || '', values: viewValues }, ['searchText', ...filterKeys], columnKeys.length ? columnKeys : undefined)
    if (dropped.length && named !== false) {
      controller.session?.notify?.(null, tx('savedViewStale', { name: named, fields: dropped.join(', ') }), 'warning' as never)
    }
    // the view's layout replaces the current one: sort, page size, columns
    const layout = layoutOf(reconciled)
    seed()
    applyLayout(controller, layout, metadata['pageSize'])
    if (columns) columns.update(layout.columnOrder?.length || layout.hiddenColumns?.length ? { order: layout.columnOrder ?? [], hidden: layout.hiddenColumns ?? [] } : undefined)
    // and its result view, when the listing offers it (none = the default; one not offered is dropped)
    const viewLayout = gridLayoutOfView(gridLayout, layout.gridLayout)
    if (viewLayout) gridLayout.choose(viewLayout)
    const values = conditionsOf(reconciled)
    const { searchText: text, ...rest } = values
    const t = typeof text === 'string' ? text : ''
    setSearchText(t)
    for (const k of Object.keys(filterValues)) if (!(k in rest)) delete controller.currentComponentState[k]
    setFilterValues(rest)
    search(rest, t)
  }
  const toPage = (pageIndex: number) => {
    seed()
    controller.currentComponentState['page'] = pageIndex
    runSearch()
  }
  const sortBy = (field: string, direction: 'ASC' | 'DESC') => {
    seed()
    controller.currentComponentState['sort'] = [{ field, direction: direction === 'ASC' ? 'ascending' : 'descending', fieldId: field }]
    controller.currentComponentState['page'] = 0
    runSearch()
  }
  /** How to ask this listing for another page: its REST source, or its view's server `search`. */
  const replay = (): PageReplay => replayOf(() => pageReplayOf({
    listingId: id, pageSize: Number(metadata['pageSize'] ?? 0) || 0, restState: {}, columnIds,
    search: controller.requestShapeOf('search'),
  }))
  return {
    replay,
    gridLayout,
    live, restError, searchText, setSearchText, filterValues, setFilters, setFilterValue, clearConditions, setPageSize, applyView, search, toPage, sortBy,
    initialSort: controller.currentComponentState['sort'] ?? fromUrl?.sort,
    pageSize: controller.currentComponentState['size'],
  }
}
