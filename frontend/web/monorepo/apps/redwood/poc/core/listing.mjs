import { BAR_CELL_SUFFIX, barCellOf, barCellRows } from './barCell.mjs'
import { mateuBundleResolver } from '../vendor/bundleResolver.mjs'
import { textPx, withSlack } from './textWidth.mjs'
import { applyColumnPrefs, chosenGridLayout, gridLayoutScope, listingScope, offeredGridLayouts, readGridLayout } from '../prefs.mjs'
import { walkWithinSurface, findPageLevel } from './tree.mjs'
import { dragMimeOf } from './atoms.mjs'
import { actionMenuChoiceOf, actionMenuItemsOf, actionState, bulkBarOf, flatActionLeavesOf, isSelectionAction, menuEntries, selectionOf, selectionRuleOf } from '../actionTree.mjs'
import { buttonRouteOf, clearUiValues, heldAppScope, columnPrefsReader, islandContentOf, interpolate, isExternalRoute, rowRouteOf, dataProviderFactory, uiValueOf } from './content.mjs'
import { iconClassOf, safeHref, treeDisclosureOf } from './display.mjs'
import { stableHashOf } from './overviews.mjs'
import { currentRoutePathOf, sameScreenRoute, urlOfRoute } from '../mount.mjs'
import { optionsOf } from './rowEditor.mjs'
import { aggregateFootersOf, groupedRows, toneRows } from './boards.mjs'
import { chromeText, chromeLanguage, dateConverterOptions, moneyText, temporalText } from '../i18n.mjs'
import { cellIconOf, cellIconToneClassOf, cellToneClassOf, cellToneOf, groupSpanMarksOf, isSpanGrouping, rowToneByRulesOf, summaryBandOf } from './cellRules.mjs'
import { appDensity } from '../density.mjs'
import { defaultPageSizeOf, effectivePageSize, pageSizeOfUrlValue, pageSizeOptionsOf, pageSizeUrlParamOf, pickListingPageSize, pickedListingPageSize, foldedFiltersOf, quickFiltersSplitOf, quickFilterValuesOf, withoutQuickFilterValues } from '../listingControls.mjs'
// Part of the Redwood core (reduceContexts.mjs re-exports every piece): listings: the table, paging, sort, selection, filters and the smart search bar.

/** RENDER helper: first node of the SURFACE with the given metadata.type. It never crosses into
 *  an island (a ServerSide below the root): an island is another surface, with its own context —
 *  crossing made the Explorer's example islands claim the host page (their Page taken for the
 *  host's header and toolbar, their NotFound / Foldout / TaskQueue for the whole page). */
export function findByType(tree, type) {
  let found = null
  const walk = (node, isRoot) => {
    if (found || !node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach((x) => walk(x, false)); return }
    if (!isRoot && node.type === 'ServerSide') return
    if (node.metadata && node.metadata.type === type) { found = node; return }
    for (const v of Object.values(node)) {
      if (v && typeof v === 'object') walk(v, false)
    }
  }
  walk(tree, true)
  return found
}

/** First node of the SURFACE (without crossing islands) that satisfies `test`; null if none. */
export function findFirst(tree, test) {
  let found = null
  walkWithinSurface(tree, (n) => { if (!found && test(n)) found = n })
  return found
}

// ── NESTED LISTINGS: a Listing inside a page template's content ─────────────────────────────────
//
// A page that DECLARES a template (YAML `template:`) lays its content out in the template's slots,
// and a Listing among that content (a general overview's «launches from here», a multimedia page's
// gallery section, a welcome's featured cards, a collection detail's works) is PART of that content,
// as on Vaadin — not the page's own listing. Taken for the page listing it was hoisted out of its
// slot: painted on top with its search bar (and the page painted again below it), or not at all.
// Only the templates whose listing IS the page (a hero search's results, a data management page's
// table, a collection detail's collection slot) keep the listing branch.

/** The templates whose listing is the PAGE's own (the listing branch, or the slot holding it). */
const PAGE_LISTING_TEMPLATES = { HeroSearchPage: true, DataManagementPage: true, CollectionDetailPage: true }

/** The template a page DECLARES (`template:` on its Form, served wrapped in its ServerSide), or ''. */
function declaredTemplateTypeOf(tree) {
  let node = tree
  while (node && node.type === 'ServerSide' && (node.children || []).length === 1) node = node.children[0]
  const md = node && node.metadata
  return md && md.type === 'Form' && md.template && md.template.type ? String(md.template.type) : ''
}

/** Whether a page's template holds its listings as CONTENT (nested listings) rather than as the page. */
export function templateNestsListings(tree) {
  const type = declaredTemplateTypeOf(tree)
  return !!type && !PAGE_LISTING_TEMPLATES[type]
}

/** Every Listing (Crud) of the surface, in document order (not crossing into another surface). */
function cruds(tree) {
  const out = []
  walkWithinSurface(tree, (n) => { if (n && n.metadata && n.metadata.type === 'Crud') out.push(n) })
  return out
}

/** The PAGE's own listing — the one the listing branch paints: the first Listing of a page without a
 *  template; the collection slot's on a collection detail; none on a template that nests them. */
export function pageListingNodeOf(tree) {
  const all = cruds(tree)
  if (!all.length) return null
  const type = declaredTemplateTypeOf(tree)
  // the CollectionDetail archetype's collection: the one listing of the page, though it sits in the
  // form's card (its list slot) — the same listing a page owns, drawn in the template's collection area
  if (!type) {
    const collection = collectionListingNodeOf(tree)
    if (collection) return collection
  }
  // without a template, the page's listing is one the PAGE owns: one inside a card or a tab is that
  // part's content (an Explorer example's listing took the whole entry page over)
  if (!type) return all.find((n) => findPageLevel(tree, (x) => x === n)) || null
  if (!PAGE_LISTING_TEMPLATES[type]) return null
  if (type === 'CollectionDetailPage') {
    const list = findFirst(tree, (n) => n && n.id === 'collection-detail-list')
    return (list && cruds(list)[0]) || null
  }
  return all[0]
}

/** The CollectionDetail archetype's grid (its list + detail slots) and the id of its collection
 *  listing, whose rows travel in the page's data under that id (CollectionDetail.java). */
export const COLLECTION_DETAIL_GRID_ID = 'collection-detail'
export const COLLECTION_LISTING_ID = 'collection'

/** The CollectionDetail archetype's collection — the Listing `collection` in its `collection-detail`
 *  grid — or null: the navigation through its dataset, flat (gridLayout list) or a tree. */
export function collectionListingNodeOf(tree) {
  const grid = findFirst(tree, (n) => n && n.id === COLLECTION_DETAIL_GRID_ID)
  if (!grid) return null
  return findFirst(grid, (n) => n && n.id === COLLECTION_LISTING_ID && n.metadata && n.metadata.type === 'Crud') || null
}

/** The columns of a flat collection as a LIST ITEM: one column, with the caption as the title's second
 *  line and the status beside it. As columns of their own the caption was cut off by the collection's
 *  narrow pane and the badge was out of sight. */
export function collectionListColumns(columns) {
  const mdOf = (c) => c.metadata || c
  const [first, ...rest] = columns
  if (!first || mdOf(first).dataType === 'status') return columns
  const caption = rest.find((c) => mdOf(c).id === 'caption')
  const badge = rest.find((c) => mdOf(c).dataType === 'status')
  if (!caption && !badge) return columns
  const primary = { ...mdOf(first), stereotype: 'primary', ...(caption ? { captionPath: mdOf(caption).id } : {}), ...(badge ? { badgeColumn: mdOf(badge) } : {}) }
  return [first.metadata ? { ...first, metadata: primary } : primary, ...rest.filter((c) => c !== caption && c !== badge)]
}

/** Where a listing's search answer is: `data.crud` (a listing's search), or — the CollectionDetail
 *  archetype's collection — `data.collection`, which the page itself carries (no search to run). */
export function listingDataOf(ctx, crudNode) {
  const data = (ctx && ctx.data) || {}
  const node = crudNode === undefined ? (ctx && ctx.tree ? pageListingNodeOf(ctx.tree) : null) : crudNode
  if (node && node.id === COLLECTION_LISTING_ID && !(data.crud && data.crud.page) && data[COLLECTION_LISTING_ID]) {
    return data[COLLECTION_LISTING_ID]
  }
  return data.crud
}

/** The listings painted IN the content of a templated page (they read their rows from a source). */
export function nestedListingNodesOf(tree) {
  const own = pageListingNodeOf(tree)
  const ownKey = own ? nestedListingKeyOf(own) : null
  return cruds(tree).filter((n) => n !== own && n.metadata.rowsSource && (!ownKey || nestedListingKeyOf(n) !== ownKey))
}

/** A nested listing's key — where its rows are kept (ctx.data[key]) and the suffix of the action that
 *  loads them. From what it IS (its source, columns, title), not its position: the slots are projected
 *  from sub-trees, where the page's document order is not known. */
export function nestedListingKeyOf(node) {
  const md = (node && node.metadata) || {}
  const columns = leafColumnsOf(md.columns || []).map((c) => (c && (c.metadata ? c.metadata.id || c.id : c.id)) || '')
  // the component's own id tells two IDENTICAL listings apart (same source, columns and title: they
  // shared rows and selection); a generated UUID is left out, it may change between loads
  const id = node && typeof node.id === 'string' && node.id && !UUID.test(node.id) ? node.id : ''
  return 'nestedListing-' + stableHashOf(JSON.stringify([md.rowsSource || null, columns, md.title || '', md.rowRoute || '', id]))
}

/** The parameter a nested listing's toolbar button carries to name its listing (never sent). */
export const NESTED_LISTING_PARAM = '__mateuNestedListing'

/** The OnLoad action that loads a nested listing's rows (answered in the browser, restSources.mjs). */
export const NESTED_LISTING_ACTION = '__nestedlisting__:'

/** The load actions of a context's nested listings. */
export function nestedListingTriggersOf(ctx) {
  const tree = ctx && ctx.tree
  if (!tree) return []
  return nestedListingNodesOf(tree).map((n) => NESTED_LISTING_ACTION + nestedListingKeyOf(n))
}

/**
 * A nested listing as an ATOM of the content it sits in: its rows (ctx.data[key], once loaded) as
 * picture cards (`gridLayout: cards`) or as a table; a row with a `rowRoute` opens it (a card is an
 * action card that navigates, a table row's first column a link). Its first page only: no search
 * bar, filters or pager — those belong to a page's own listing.
 */
/** The mount-relative route the browser is on (what a `./` row route resolves under). */
function routeOnScreen() {
  return typeof location !== 'undefined' ? currentRoutePathOf(location) : ''
}

/** A listing's scopes for its rowRoute, without the listings' own pages (rows travel in the row). */
function rowRouteScopeOf(ctx) {
  const data = {}
  for (const [k, v] of Object.entries((ctx && ctx.data) || {})) {
    if (!(v && typeof v === 'object' && 'page' in v)) data[k] = v
  }
  return { state: (ctx && ctx.state) || {}, data }
}

/**
 * Where a click on `row` of a projected listing goes ('' = nowhere): its rowRoute against the row,
 * the listing's scopes and the route on screen. What the row-click chain calls.
 */
export function rowRouteTargetOf(listing, row) {
  if (!listing || !listing.rowRoute) return ''
  return rowRouteOf(listing.rowRoute, row, listing.rowRouteScope || {}, routeOnScreen())
}

export function nestedListingAtomOf(node, ctx) {
  const md = (node && node.metadata) || {}
  const key = nestedListingKeyOf(node)
  const state = (ctx && ctx.state) || {}
  const loaded = ctx && ctx.data ? ctx.data[key] : null
  const page = (loaded && loaded.page) || {}
  const columns = leafColumnsOf(md.columns || []).map((c) => ({ ...(c.metadata || c), id: (c.metadata && c.metadata.id) || c.id }))
    .filter((c) => c.id && c.dataType !== 'actionGroup')
  const rows = labelCellRows(page.content || [], columns)
  const text = (v) => (v == null ? '' : typeof v === 'object' ? String(v.value ?? v.message ?? v.label ?? '') : String(v))
  const imageCol = columns.find((c) => c.stereotype === 'image')
  const titleCol = columns.find((c) => c.identifier && c !== imageCol) || columns.find((c) => c !== imageCol)
  const cellOf = (row, c) => text(labelColumn(c, rows) ? row[c.id + LABEL_CELL_SUFFIX] : row[c.id])
  const asCards = md.gridLayout === 'cards' || !!md.showCards
  // a relative rowRoute (`./${row.id}`) opens one level below the route on screen
  const routeOf = (row) => rowRouteOf(md.rowRoute, row, { state, data: (ctx && ctx.data) || {} }, routeOnScreen())
  // a listing with row selection (a bulk toolbar action: "Delete selected") marks its rows like the
  // page's own listing does: the table's selection column, or a box on each card
  const selectable = !!(md.rowsSelectionEnabled || md.multipleRowSelectionEnabled)
  const marked = selectable ? nestedSelectionOf(key) : null
  const checkedOf = (rowKey) => (marked && (marked.all ? !(marked.except || []).map(String).includes(rowKey)
    : marked.keys.map(String).includes(rowKey)) ? ['selected'] : [])
  const cards = asCards ? rows.map((row, i) => ({
    selectable,
    nestedKey: key,
    rowKey: String(row._rowNumber != null ? row._rowNumber : i),
    checked: checkedOf(String(row._rowNumber != null ? row._rowNumber : i)),
    key: String(row._rowNumber != null ? row._rowNumber : i),
    image: imageCol ? text(row[imageCol.id]) : '',
    title: titleCol ? cellOf(row, titleCol) : '',
    lines: columns.filter((c) => c !== imageCol && c !== titleCol)
      .map((c) => ({ label: c.label || c.id, value: cellOf(row, c) }))
      .filter((l) => l.value !== ''),
    route: routeOf(row),
  })) : []
  const tableRows = asCards ? [] : rows.map((row, i) => {
    const route = routeOf(row)
    // a route that is a whole URL is a plain link to it, in a new tab
    const external = !!route && isExternalRoute(route)
    return { ...row, __key: String(row._rowNumber != null ? row._rowNumber : i),
      __href: external ? safeHref(route) : route ? urlOfRoute(route.charAt(0) === '/' ? route : '/' + route) : '',
      __target: external ? '_blank' : '', __rel: external ? 'noopener noreferrer' : '' }
  })
  const tableColumns = asCards ? [] : columns.map((c, i) => {
    const field = labelColumn(c, rows) ? c.id + LABEL_CELL_SUFFIX : c.id
    // its first page only, as it came: no sorting (a header arrow that sorted nothing)
    const def = { headerText: c.label || c.id, field, id: c.id, sortable: 'disabled' }
    if (c.stereotype === 'image') def.template = 'cellNestedImage'
    else if (md.rowRoute && c === titleCol) def.template = 'cellNestedLink'
    return def
  })
  const nestedScope = { state, data: {}, ...heldAppScope(), selection: selectionOf(state, key) }
  const toolbar = flatActionLeavesOf((md.toolbar || []).map((b) => (b && b.metadata) || b), nestedScope)
    .filter((b) => b && b.actionId)
    .map((b) => ({
      actionId: String(b.actionId),
      label: interpolate(String(b.label || b.actionId), state),
      chroming: b.buttonStyle === 'primary' ? 'callToAction' : 'outlined',
      disabled: !actionState({ ...b, rowsSelectedRequired: false }, nestedScope).enabled,
      // names its listing, so two nested listings with the same toolbar id each send their own
      // selection (withNestedSelection); stripped before the request leaves
      parameters: { [NESTED_LISTING_PARAM]: key },
      route: '',
      surfaceId: '',
      fromNested: false,
    }))
  return {
    isNestedListing: true,
    nestedKey: key,
    title: interpolate(String(md.title || ''), state),
    asCards,
    asTable: !asCards,
    cards,
    columns: tableColumns,
    rows: tableRows,
    toolbar,
    hasToolbar: toolbar.length > 0,
    selectionMode: selectable && !asCards ? { row: 'multiple' } : { row: 'none' },
    selectable,
    adp: !asCards && dataProviderFactory ? dataProviderFactory(tableRows) : null,
    loaded: !!loaded,
    isEmpty: !!loaded && rows.length === 0,
    emptyText: listingEmptyMessageOf(loaded, md),
  }
}

/**
 * What an empty listing says: the message the search answer carries next to its page
 * (`data[<crud id>].emptyStateMessage`, the server's ListingData), else the listing's own
 * metadata, else the default. Reading the metadata alone, a Listing returning
 * `new ListingData<>(page, "Pick a warehouse")` kept showing "No data".
 */
export function listingEmptyMessageOf(loaded, md) {
  return ownEmptyMessageOf(loaded, md) || chromeText('noData')
}

/** The empty message the listing itself gives (its answer's, else its metadata's); '' when none. */
function ownEmptyMessageOf(loaded, md) {
  const own = loaded && typeof loaded.emptyStateMessage === 'string' ? loaded.emptyStateMessage.trim() : ''
  if (own) return loaded.emptyStateMessage
  return (md && md.emptyStateMessage) || ''
}

/**
 * The empty state of the listing for the conditions applied: with a search text or a filter set,
 * no rows means nothing MATCHES, and the state offers to clear them (its primary action); without
 * any, the store is empty and it keeps its text. The listing's own message wins in both.
 */
export function listingEmptyStateOf(listing, filterValues, searchText) {
  const l = listing || {}
  const narrowed = !!listingQueryOf(filterValues, searchText)
  return {
    text: narrowed && !l.ownEmptyMessage ? chromeText('nothingMatches') : l.emptyStateMessage || '',
    action: narrowed ? { label: chromeText('clearSearchAndFilters') } : null,
  }
}

/** Projection of the LISTING (Crud component): columns + rows (from the data axis) + search.
 *  null if the context contains no Crud. Rows arrive through the 'search' action
 *  (OnLoad trigger) as a data-only fragment: data.crud.page.content. */
/**
 * The host's listing ready to paint. `allColumns` are all those on the wire (the columns
 * dialog starts from them) and `columns` the ones painted, with the user's preferences applied
 * (prefs.mjs: hidden ones out, in their order) — read by columnPrefsReader (localStorage per route).
 */
export function listingOf(ctx, opts = {}) {
  const listing = listingBaseOf(ctx, opts)
  if (!listing) return listing
  const prefs = columnPrefsReader ? columnPrefsReader() : null
  // PRE-SEARCH content (Listing.preSearch / SmartSearchPage.preSearchContent → CrudlDto.preSearch,
  // the smart-filter-search `dashboard` slot): until the first search answers, those components
  // stand IN PLACE of the results — the table (and its empty state) is hidden and the blocks go
  // where the listing's header blocks go. oj-sp's own dashboard slot is a side column counted at
  // mount, not a stand-in that leaves, so the projection does it.
  const preSearch = listingPreSearchBlocksOf(ctx)
  const header = listingHeaderBlocksOf(ctx)
  return { ...listing, allColumns: listing.columns, columns: finishColumnSizing(applyColumnPrefs(listing.columns, prefs), listing.fitColumns),
    headerBlocks: preSearch ? header.concat(preSearch) : header,
    showPreSearch: !!preSearch,
    // the card grid shows unless the pre-search blocks stand in for the results (like the table)
    showCards: listing.cardLayout && !preSearch,
    phoneItems: listing.phoneItems && !preSearch,
    listLayout: listing.listLayout && !preSearch,
    ...(preSearch ? {
      tableClass: listing.tableClass + ' oj-helper-hidden',
      paging: { ...listing.paging, visible: false, shown: false },
    } : {}),
  }
}

/**
 * Whether a plain click on a row of this listing opens its record (the crud's `view` action). Only
 * when the listing says so: its first column carries the `view` action (`navigable`, which the
 * server leaves out for `@NotNavigable` and for listings without a way into a record). A listing
 * that does not — a status board you select rows on, a report — keeps the click for itself, like
 * the web renderer, instead of asking the server for a record page it did not offer.
 */
export function rowClickOpensRecord(listing) {
  return !listing || listing.navigable !== false
}

/**
 * Whole-row click (decision U1, the same rule as libs/mateu rowOpen.ts): a navigable row opens its
 * record wherever it is clicked, EXCEPT on the cells that have a click of their own — inline
 * editors, buttons, links, menus, action groups, components, any column with its own actionId (not
 * the row-open `view`). Those columns carry NO_OPEN_CELL_CLASS on their cells (oj-table column
 * className), and a click inside one never opens the row.
 */
export const NO_OPEN_CELL_CLASS = 'mateu-cell-noopen'
/** On a listing's table that draws no column header (a collection whose columns name nothing). */
export const NO_HEADER_CLASS = 'mateu-table-no-header'
/** On a listing's table when a row click opens something: only then the rows show the hand cursor. */
export const ROWS_OPEN_CLASS = 'mateu-rows-open'
const DISPLAY_DATA_TYPES = ['action', 'actionGroup', 'menu', 'component', 'link', 'button']
const DISPLAY_STEREOTYPES = ['button', 'link', 'html']
export function isDisplayColumn(c) {
  if (!c) return true
  if (c.editable) return true
  if (c.dataType && DISPLAY_DATA_TYPES.indexOf(c.dataType) >= 0) return true
  if (c.stereotype && DISPLAY_STEREOTYPES.indexOf(c.stereotype) >= 0) return true
  if (c.actionId && c.actionId !== 'view') return true
  return false
}

/**
 * Row actions stay on screen (mirror of libs/mateu rowActionColumns.ts): a column whose cells are
 * the row's own actions — action / action group / menu columns, a button column, a column with its
 * own action other than the row-open `view` — and the number of them, counted from the end, that
 * are frozen to the table's end edge. Only the trailing run; a column frozen to the start stops it;
 * a listing made only of actions pins nothing.
 */
export function isRowActionColumn(c) {
  if (!c || c.type === 'GridGroupColumn' || c.editable) return false
  if (c.dataType === 'action' || c.dataType === 'actionGroup' || c.dataType === 'menu') return true
  if (c.stereotype === 'button') return c.actionId !== 'view'
  return !!c.actionId && c.actionId !== 'view'
}
export function trailingRowActionColumnCount(columns) {
  let count = 0
  for (let i = columns.length - 1; i >= 0; i--) {
    if (!isRowActionColumn(columns[i]) || columns[i].frozen) break
    count++
  }
  return count === columns.length ? 0 : count
}

/** What a click inside the table must never turn into a row open: a control (button, link,
 *  input, the selection checkbox, an editor) or a cell of a display column. */
export const ROW_CLICK_EXCLUDED = '.' + NO_OPEN_CELL_CLASS + ', [data-method], oj-button, oj-c-button, button, a, input, select, textarea, label, '
  + 'oj-selector, oj-c-selector, oj-checkboxset, [role="checkbox"], [role="button"], [role="link"], [role="menuitem"], '
  + 'oj-input-text, oj-input-number, oj-switch, oj-select-single, oj-c-select-single, oj-menu-button, oj-c-menu-button'

// ── inline editing: the row a committed cell sends (R-3) ──────────────────────────────────────
// The cell editors are one-way bound and update-row answers no fragments, so the listing's rows
// keep the values the server first sent: built from them, the SECOND edit of a row sent the first
// edited cell's OLD value and the store reverted it. What was committed is kept here per row key,
// with the row it was committed over: while the listing still shows that row, the commits ride
// along; once it shows another (a search brought the saved values, or another row) they are
// dropped — the server's row is then the truth.
const committedEdits = new Map()
const committedRowKeyOf = (row) => (row && row._rowNumber !== undefined ? String(row._rowNumber) : null)
const sameCommittedRow = (a, b) => { try { return JSON.stringify(a) === JSON.stringify(b) } catch { return false } }

/** The whole row an inline edit of `field` to `value` sends as `_editedRow`: the listing's row,
 *  plus every cell committed earlier on it, plus this one. Records this commit. */
export function editedRowOf(rowData, field, value) {
  const key = committedRowKeyOf(rowData)
  const kept = key != null ? committedEdits.get(key) : undefined
  const earlier = kept && sameCommittedRow(kept.base, rowData) ? kept.patch : {}
  const patch = { ...earlier, [field]: value }
  if (key != null) committedEdits.set(key, { base: { ...rowData }, patch })
  return { ...rowData, ...patch }
}

/** The value a cell shows as committed (the listing's own, or a commit riding along). */
export function committedCellValueOf(rowData, field) {
  const key = committedRowKeyOf(rowData)
  const kept = key != null ? committedEdits.get(key) : undefined
  if (kept && sameCommittedRow(kept.base, rowData) && field in kept.patch) return kept.patch[field]
  return rowData ? rowData[field] : undefined
}

/** A listing (re)loaded or a commit failed: what was kept is no longer known to be the server's. */
export function forgetEditedRows() { committedEdits.clear() }

/** Whether a row action that started on `origin` (the original event target) is the ROW's — a
 *  click on a plain cell — rather than a control's or a display column's. `row` is the element
 *  that IS the row when it is itself a control (a listing card is an oj-action-card, role=button):
 *  only a control INSIDE it keeps the click for itself, not the card or what wraps it. */
export function rowActionIsRows(origin, row) {
  if (!origin || typeof origin.closest !== 'function') return true
  const control = origin.closest(ROW_CLICK_EXCLUDED)
  if (!control) return true
  return !!row && (control === row || (typeof control.contains === 'function' && control.contains(row)))
}

/** Whether the listing has had a search answered: the server's page arrives in ctx.data.crud. */
export function listingSearchedOf(ctx) {
  const crud = listingDataOf(ctx)
  return !!(crud && crud.page)
}

/** The pre-search blocks while no search has answered yet; null otherwise (or when none). */
export function listingPreSearchBlocksOf(ctx) {
  const crudNode = ctx && ctx.tree ? pageListingNodeOf(ctx.tree) : null
  const pre = crudNode && crudNode.metadata && Array.isArray(crudNode.metadata.preSearch) ? crudNode.metadata.preSearch : []
  if (!pre.length || listingSearchedOf(ctx)) return null
  // kind island: as host content the first EmptyState is the page's own one, and skipped
  const blocks = islandContentOf({ ...ctx, kind: 'island', tree: { type: 'ClientSide', id: '_listingPreSearch', metadata: { type: 'VerticalLayout' }, children: pre } }) || []
  const out = blocks.map((b) => ({ ...b, blockClass: b.colClass || 'oj-flex-item oj-sm-12', preSearch: true }))
  return out.length ? out : null
}

/** The HEADER components of the listing page (HeaderSupplier → Page.metadata.header)
 *  as atom blocks: the listing has no content of its own to put them in. */
/** The siblings that precede the first node of `type` in its parent (none when it is the root or
 *  inside a Page — a Page's own header is metadata.header). */
function siblingsBefore(tree, type) {
  let out = []
  const walk = (n) => {
    if (!n || typeof n !== 'object') return false
    const kids = n.children || []
    const i = kids.findIndex((k) => k && k.metadata && k.metadata.type === type)
    if (i >= 0) {
      if (!(n.metadata && n.metadata.type === 'Page')) out = kids.slice(0, i)
      return true
    }
    return kids.some(walk)
  }
  walk(tree)
  return out
}

export function listingHeaderBlocksOf(ctx) {
  const pageNode = ctx && ctx.tree ? findByType(ctx.tree, 'Page') : null
  const declared = pageNode && pageNode.metadata && Array.isArray(pageNode.metadata.header) ? pageNode.metadata.header : []
  // …and what a composed page puts BEFORE its listing (the HeroSearch hero): the listing page
  // paints only the table, so it was lost. The SmartSearchPage intro line is the subtitle instead.
  const before = ctx && ctx.tree ? siblingsBefore(ctx.tree, 'Crud')
    .filter((n) => !(n.id === 'page-subtitle' && n.metadata && n.metadata.type === 'Text')) : []
  const header = [...declared, ...before]
  if (!header.length) return []
  const blocks = islandContentOf({ ...ctx, tree: { type: 'ClientSide', id: '_listingHeader', metadata: { type: 'VerticalLayout' }, children: header } }) || []
  return blocks.map((b) => ({ ...b, blockClass: b.colClass || 'oj-flex-item oj-sm-12' }))
}

export function listingBaseOf(ctx, opts = {}) {
  const crudNode = ctx && ctx.tree ? pageListingNodeOf(ctx.tree) : null
  if (!crudNode) return null
  // column groups flattened to their leaf columns (leafColumnsOf): from here on a listing only
  // ever sees plain columns
  const md = { ...crudNode.metadata, columns: leafColumnsOf(crudNode.metadata.columns) }
  // USER-SWITCHABLE RESULT VIEWS (CrudlDto.gridLayouts): the layout the user chose (remembered per
  // route + listing, prefs.mjs) is the one drawn — the same rows re-projected, no round trip
  const gridLayoutSwitcher = gridLayoutSwitcherOf(md, crudNode.id, opts)
  if (gridLayoutSwitcher) md.gridLayout = gridLayoutSwitcher.value
  const loaded = listingDataOf(ctx, crudNode)
  // the CollectionDetail archetype's collection: navigation through a dataset, not a work table — no
  // column header when no column names itself, no views/columns tools, its counter above the rows
  const collection = !declaredTemplateTypeOf(ctx.tree) && collectionListingNodeOf(ctx.tree) === crudNode
  if (collection && md.gridLayout === 'list') md.columns = collectionListColumns(md.columns)
  const headerless = collection && (md.columns || []).every((col) => !String((col.metadata || col).label || '').trim())
  const page = ((loaded || {}).page) || {}
  // MULTI-LINE ROWS (@Line → GridColumn.line): the line-1 columns are the table's
  // (header, sort, widths); the rest are painted BELOW each row, full width, as secondary
  // «Label: value» pairs — see rowLinesOf / the cellLines template
  const lines = rowLinesSplit(md.columns || [])
  const tableColumns = lines.extra.length ? lines.first : (md.columns || [])
  // what each cell PAINTS (labels, badges, clipped/abbreviated text), before group rows are
  // interleaved: the content a compact column is sized to (columnSizingOf)
  // TREE (gridLayout: tree): the rows nest under `children`; the table draws them flattened, each
  // level indented under its parent, its first column carrying the disclosure. Every row starts
  // open, like Vaadin's tree; what is closed is client state (no round trip)
  const tree = md.gridLayout === 'tree'
  // the collection's own search field (the archetype's `search`, a debounced filterCollection) is a new
  // search too: the tree opens again, or a branch closed before could hide the match
  if (collection && tree) openTreeRowsOnNewSearch(String((ctx.state || {}).search || ''), null)
  const content = withCurrentRow(tree ? treeRowsOf(page.content || [], tableColumns, TREE_KEY + (crudNode.id || 'crud') + ':') : keyedRows(page.content || []),
    currentRowTestOf(ctx, crudNode, md))
  // CELLS BY VALUE AND BY RULE (GridColumn.icons / toneWhen): <id>__toneCell, or a status badge in
  // the rule's tone — evaluated against the row AS IT ARRIVED (content), see cellRuleRows
  const cellRows = cellRuleRows(rowActionCellRows(labelCellRows(clipCellRows(primaryCellRows(uuidCellRows(barCellRows(statusBadgeRows(content, md.columns || []), md.columns || []), md.columns || []), md.columns || []), md.columns || []), md.columns || []), md.columns || []),
    content, tableColumns)
  // SPAN GROUPING (groupDisplay "span"): no heading rows; the parent's columns (groupColumns) are
  // drawn once, on the group's first row — the others read a blank <id>__spanCell (spanCellRows)
  const span = !tree && isSpanGrouping(md) ? groupSpanMarksOf(content, md.groupBy, md.groupColumns) : null
  const spanColumns = new Set(span ? (md.groupColumns || []).map(String) : [])
  const spanFields = {}
  const footers = aggregateFootersOf(md, loaded) || {}
  // the columns sized by the DEFAULT rule (they declare no width/flexGrow): id → their compact
  // width (fit) — finishColumnSizing lets them grow when no other column does
  const fitColumns = {}
  const defaultSized = []
  const sizings = {}
  const cellFields = {}
  const columns = tableColumns.map((col, colIndex) => {
    const c = col.metadata || col
    const def = { headerText: headerless ? '' : (c.label || c.id), field: c.id }
    // editable cell → editor template per type (always visible, commit per cell:
    // the contract is update-row + parameters._editedRow; fixtures/real/update-row.json)
    if (c.editable && c.editorType) {
      def.template = c.editorType === 'boolean' ? 'cellEditBoolean'
        : (c.editorType === 'integer' || c.editorType === 'number') ? 'cellEditNumber'
          : 'cellEditText'
    }
    // per-row ACTIONS (ColumnActionGroup): buttons that dispatch
    // action-on-row-<method> with the row's id (Listing.handleActionOnRow)
    if (c.dataType === 'actionGroup') {
      def.template = 'cellRowActions'
      // the cell reads its projection (rowActionCellRows: enablement, reasons, a ⋮ menu)
      def.field = c.id + ROW_ACTIONS_CELL_SUFFIX
      def.headerText = ''
      def.sortable = 'disabled'
    }
    // the column key = the wire id: ojSort returns it and it is what the server
    // sorts by (the cell may read another field, e.g. the abbreviated UUID)
    def.id = c.id
    // totals footer (@Aggregate): the footerTotal template reads totals[columnKey]
    if (aggregateFootersOf(md, loaded)) def.footerTemplate = 'footerTotal'
    // STATUS as a badge (@Status): the cell value is {type, message} — the badge's JET
    // class is precomputed on the rows (statusBadgeRows, CSP without ternaries)
    if (c.dataType === 'status') {
      def.template = 'cellStatusBadge'
    }
    // a BAR (Bar: a trace's waterfall, a share, a progress): a block on a track at its offset, in
    // its tone — {label, cls, style} precomputed on the rows (barCellRows, CSP)
    if (c.dataType === 'bar') {
      def.field = c.id + BAR_CELL_SUFFIX
      def.template = 'cellBar'
      def.sortable = 'disabled'
    }
    // ICON BY VALUE / CELL TONE BY RULE (GridColumn.icons / toneWhen): the cell reads
    // <id>__toneCell (cellRuleRows) — a status column keeps its badge (in the rule's tone) unless it
    // draws icons
    if (toneCellColumn(c) && (!def.template || (def.template === 'cellStatusBadge' && hasCellIcons(c)))) {
      def.field = c.id + TONE_CELL_SUFFIX
      def.template = 'cellToned'
    }
    // PRIMARY COLUMN (@PrimaryColumn: stereotype 'primary'): image before the title
    // (leadingPath, e.g. the guest's flag) and a caption line below (captionPath) —
    // row fields that are not columns. Precomputed per row in primaryCellRows (CSP).
    if (!def.template && c.stereotype === 'primary') {
      def.field = c.id + PRIMARY_CELL_SUFFIX
      def.template = 'cellPrimary'
    }
    // Abbreviated UUID: a text column whose values are UUIDs is painted "…-<last block>"
    // with the whole UUID in the tooltip. The row does NOT change: the cell reads a separate field,
    // precomputed in uuidCellRows (VB CSP: the template cannot trim the text).
    if (!def.template && uuidColumnIds(content, md.columns || []).indexOf(c.id) >= 0) {
      def.field = c.id + UUID_CELL_SUFFIX
      def.template = 'cellUuid'
    }
    // the tree column (the first one) reads its text and draws the disclosure (treeRowsOf); a tree
    // has no order of its own to change: a flat sort would tear children from their parents
    const treeColumn = tree && colIndex === 0 && !def.template && def.field === c.id
    if (treeColumn) {
      def.field = c.id + TREE_CELL_SUFFIX
      def.template = 'cellTreeToggle'
    }
    // a tree has no order of its own to change; a collection is in the dataset's order
    if (tree || collection) def.sortable = 'disabled'
    const align = alignOf(c)
    // a number typed in its cell lines up with its header too
    if (align && def.template === 'cellEditNumber') {
      def.className = 'oj-helper-text-align-' + align + ' mateu-cell-' + align
      def.headerClassName = 'oj-helper-text-align-' + align
    }
    if (align && (!def.template || def.template === 'cellToned')) {
      def.className = 'oj-helper-text-align-' + align
      def.headerClassName = 'oj-helper-text-align-' + align
      def.footerClassName = 'oj-helper-text-align-' + align
    }
    if (!def.template && clipColumn(c)) {
      def.field = c.id + CLIP_CELL_SUFFIX
      def.template = 'cellClip'
    }
    // an enum is read by its label («In house», not IN_HOUSE): the cell reads <id>__labelCell
    if (!def.template && labelColumn(c, content)) {
      def.field = c.id + LABEL_CELL_SUFFIX
    }
    // column WIDTH. A DECLARED width (@ColumnWidth: width + flexGrow "0" + tooltipPath on the
    // wire, the same contract Vaadin's gridRenderer applies) wins: oj-table fixes that width; with
    // flexGrow 0 the column does not grow (min = max = width) and its text is clipped with an
    // ellipsis, whole in the tooltip (tooltipPath). A column that declares none is sized by the
    // DEFAULT rule (columnSizingOf): compact types fit their content, text columns share the rest.
    // (after the cell's field is final: it is what the content is read from)
    const sizing = columnSizingOf(c, cellRows, def.field, footers[c.id])
    Object.assign(def, sizing.def)
    // the cell's text is measured without what the disclosure adds before it
    if (treeColumn && sizing.kind !== 'declared') {
      const extra = treeCellExtraPx(cellRows)
      if (sizing.kind === 'fit') { sizing.px += extra; def.width = sizing.px + 'px' } else def.minWidth = (sizing.px + extra) + 'px'
    }
    sizings[c.id] = { ...sizing, def: { ...sizing.def, ...(def.minWidth ? { minWidth: def.minWidth } : {}) } }
    cellFields[c.id] = def.field
    if (sizing.kind !== 'declared') defaultSized.push(c.id)
    if (sizing.kind === 'fit') fitColumns[c.id] = sizing.px
    // WHOLE-ROW CLICK: a cell with its own click (editor, buttons, link, menu, component,
    // column with its own action) carries the class mateuRowClicked respects — see isDisplayColumn
    if (isDisplayColumn(c)) def.className = (def.className ? def.className + ' ' : '') + NO_OPEN_CELL_CLASS
    // a parent column of a span grouping reads its blankable copy (an editor is never blanked)
    if (spanColumns.has(String(c.id)) && !c.editable && !treeColumn) {
      spanFields[c.id] = def.field
      def.field = c.id + SPAN_CELL_SUFFIX
    }
    // a column the wire freezes keeps its edge (GridColumn.frozen / frozenToEnd)
    if (c.dataType === 'actionGroup') def.className += ' mateu-actions-cell'
    if (c.frozen) def.frozenEdge = 'start'
    else if (c.frozenToEnd) def.frozenEdge = 'end'
    return def
  })
  // ROW ACTIONS STAY ON SCREEN: the trailing row-action columns are frozen to the end edge, so on
  // a wide listing they are not past the horizontal scroll (libs/mateu rowActionColumns.ts, same
  // rule). Not with extra lines: their column is the last one.
  const pinnedActions = lines.extra.length ? 0 : trailingRowActionColumnCount(tableColumns.map((col) => col.metadata || col))
  pinnedActions && columns.forEach((def, i) => { if (i >= columns.length - pinnedActions) def.frozenEdge = 'end' })
  if (lines.extra.length) columns.push(ROW_LINES_COLUMN)
  const navigable = (md.columns || []).some((col, i) => i === 0 && (col.metadata || col).actionId === 'view')
  // a click on a row DOES something (mateuRowClicked): it opens its route, its record or its detail.
  // Only then does the row invite the click (the hand cursor, ROWS_OPEN_CLASS); a plain list does not
  // gridLayout = masterDetail with no way into a record of its own (no rowRoute, not navigable):
  // the clicked row's fields open BESIDE the list, like the web renderer's detail pane — here
  // Spectra's end drawer (a full-screen sheet on a phone, i.e. stacked), see masterDetailOf
  const masterDetail = md.gridLayout === 'masterDetail' && !md.rowRoute && !navigable
  const rowsOpen = !!md.rowRoute || navigable || !!md.detailPath || masterDetail
  const tableClass = (lines.extra.length ? 'oj-sm-12 mateu-multiline-table mateu-lines-' + Math.min(lines.extra.length, 4)
    : 'oj-sm-12') + (rowsOpen ? ' ' + ROWS_OPEN_CLASS : '') + (headerless ? ' ' + NO_HEADER_CLASS : '')
  // PAGE SIZE (listingControls.mjs): the user's pick > the declared default (CrudlDto.pageSize) >
  // the size the answer was served at > 10
  const pageSize = effectivePageSize({ asked: pickedListingPageSize(), declared: md.pageSize, served: page.pageSize })
  // QUICK FILTERS (mainFilter): inline fields above the table, out of the smart search's panel
  const filterSplit = quickFiltersSplitOf(foldedFiltersOf(filtersOf(ctx)))
  // rowToneWhen (the first rule that holds) wins over @RowStatus — evaluated on the rows as they
  // arrived; span grouping draws no heading rows (groupedRows sees no groupBy) and marks each
  // group's first row (_groupStart: its stronger top rule, tables.mjs)
  const listingRows = groupedRows(spanCellRows(ruleToneRows(rowLinesRows(cellRows, lines.extra), content, md), span, spanFields),
    span ? { ...md, groupBy: null } : md, loaded)
  // a BULK BAR (CrudlDto.bulkBar, design/backoffice-components.md §4): the toolbar actions that need
  // checked rows leave the header for a toolbar over the table, shown while rows are checked
  const bulkActions = md.bulkBar ? (md.toolbar || []).filter(isSelectionAction) : []
  const selecting = !!(md.rowsSelectionEnabled || bulkActions.length)
  const state0 = (ctx && ctx.state) || {}
  const phoneItems = listItemsOnPhone(md, { tree: !!tree, collection, totals: aggregateFootersOf(md, loaded) }) || (md.gridLayout === 'list' && !tree && !collection)
  return {
    // PAGINATION: the page the server sent (Page: pageNumber/pageSize/totalElements) →
    // table footer with the range and the controls; precomputed (VB CSP)
    // infinite scrolling: no pager; the next page is added on reaching the end (runMateuSearch)
    infinite: !!md.infiniteScrolling,
    moreRows: listingNextRows(md, page) != null,
    moreLabel: chromeText('showMore'),
    paging: md.infiniteScrolling
      ? { ...listingPagingOf(page, pageSize, opts.lang), visible: false, shown: false }
      : withPageSizePicker(listingPagingOf(page, pageSize, opts.lang), pageSize, md.pageSize, opts.lang),
    title: interpolate(String(md.title || ''), (ctx && ctx.state) || {}, { data: (ctx && ctx.data) || {} }),
    subtitle: interpolate(String(md.subtitle || ''), (ctx && ctx.state) || {}, { data: (ctx && ctx.data) || {} }),
    // the collection's counter («5 hotels»), painted above its rows (the listing page shows its
    // title in the page header instead); the listing tools (views, columns) only on a work listing
    counter: collection ? interpolate(String(md.subtitle || md.title || ''), (ctx && ctx.state) || {}, { data: (ctx && ctx.data) || {} }) : '',
    noTools: collection,
    // @RowRoute / Listing.rowRoute: a row OPENS a route (a record's master) — see rowRouteOf
    rowRoute: md.rowRoute || '',
    // what the template reads besides the row: the listing's state and data (whose _routeParams
    // is the `route` scope) — the chain resolves it against the route on screen (rowRouteTargetOf)
    rowRouteScope: md.rowRoute ? rowRouteScopeOf(ctx) : null,
    // what a remembered collection keeps of its rows (collectionMemory.mjs): the listing's id and its
    // identifier column (the label of each row in the automatic previous / next)
    listingId: crudNode.id || '',
    identifierField: ((md.columns || []).map((col) => col.metadata || col).find((col) => col && col.identifier) || {}).id || '',
    searchable: !!md.searchable,
    pageSize,
    // the listing's own default (the URL names a size only when it differs from it)
    declaredPageSize: md.pageSize > 0 ? md.pageSize : 0,
    servedPageSize: page.pageSize > 0 ? page.pageSize : 0,
    emptyStateMessage: listingEmptyMessageOf(loaded, md),
    ownEmptyMessage: ownEmptyMessageOf(loaded, md),
    columns: finishColumnSizing(columns, fitColumns),
    fitColumns,
    // what each column needs, for the width the table really has (columnFit.mjs, bound in
    // listing-body.html); not with extra lines (their column is not one of data)
    columnFit: defaultSized.length && !lines.extra.length ? columnFitOf(tableColumns.map((col) => col.metadata || col), sizings, cellRows, cellFields) : null,
    defaultSizedColumns: defaultSized,
    // oj-table `layout`: 'fixed' sizes the columns by our widths/weights (and fills the width);
    // a table whose every column declares its width keeps JET's default, 'contents', as before
    tableLayout: defaultSized.length ? 'fixed' : 'contents',
    // gridLayout = cards: a responsive grid of CARDS instead of the table (the web renderer's
    // card grid) — the cards are precomputed per row (VB CSP); see listingCardsOf
    cardLayout: isCardLayout(md),
    // the view switcher (oj-buttonset-one in the listing tools) — null when there is no choice
    gridLayoutSwitcher,
    // gridLayout = list: the rows as LIST ITEMS (the phone's list items, at every width)
    listLayout: md.gridLayout === 'list' && !tree && !collection,
    // the table's rows as list items at phone width (the page shows one or the other by mateuNarrow)
    phoneItems,
    cards: isCardLayout(md) || phoneItems ? listingCardsOf(statusBadgeRows(page.content || [], md.columns || []), md.columns || []) : [],
    // number of extra lines (0 = normal listing) and the table class that makes room for them
    // (PRECOMPUTED: VB CSP)
    extraLines: lines.extra.length,
    tableClass,
    // Redwood table density: the compact 'grid' is for WORK tables —
    // it switches on when the crud is inline-editable (@InlineEditing marks the columns
    // as editable on the wire); a lookup listing stays at 'list' (airy).
    // PRECOMPUTED (VB CSP).
    // And a @Compact listing (CrudlDto.compact) asks for the same work density: 'grid'
    // rows instead of the airy 'list' ones.
    // And the APP-WIDE compact density (@App(density) / the user's "Compact view", density.mjs) too;
    // baseDisplay = the listing's own, what the switch goes back to (the table's data-base-display).
    display: appDensity() !== 'default' || md.compact === true || (md.columns || []).some((col) => (col.metadata || col).editable) ? 'grid' : 'list',
    baseDisplay: md.compact === true || (md.columns || []).some((col) => (col.metadata || col).editable) ? 'grid' : 'list',
    // WORK table: a row click does NOT navigate (cells are edited in place)
    editable: (md.columns || []).some((col) => (col.metadata || col).editable),
    // the accessible NAME of an in-cell editor = its column header (the cellEdit* templates read it)
    editorLabels: Object.fromEntries((md.columns || []).map((col) => col.metadata || col)
      .filter((c) => c.editable).map((c) => [c.id, c.label || c.id])),
    // row DETAIL (@Details on the row): the field that is not a column and opens when the
    // row is clicked. A NAVIGABLE row (first column with actionId 'view') still opens the record:
    // the detail is for lookup listings, where the click had no other destination.
    detailPath: md.detailPath || null,
    navigable,
    masterDetail,
    // row SELECTION (Listing.rowsSelectionEnabled): checkboxes in the table, and the toolbar
    // actions receive the checked rows in crud_selected_items — the same contract as Vaadin
    // (HttpRequest.getSelectedRows reads it from the componentState). The mode is PRECOMPUTED (VB CSP).
    rowsSelectionEnabled: selecting,
    selectionMode: { row: selecting ? 'multiple' : 'none' },
    bulkBar: bulkActions.length ? bulkBarOf(bulkActions, {
      scope: { state: state0, data: (ctx && ctx.data) || {}, ...heldAppScope(), selection: [] },
      rows: listingRows.filter((r) => r && r._rowNumber != null).map(rowAsArrived), forTable: 'mateuTable', lang: opts.lang,
      label: (t) => interpolate(String(t || ''), state0, { data: (ctx && ctx.data) || {} }),
    }) : null,
    // the actions that make no sense without a selection (Action.rowsSelectedRequired: Delete…)
    // (the declared actions of the ServerSide host, not the buttons)
    // + the toolbar buttons that carry the guard THEMSELVES (Button.rowsSelectedRequired, every
    // @ListToolbarButton): the id the button fires and that of the advertised action do not always match
    selectionRequired: ((ctx.tree && ctx.tree.actions) || [])
      .filter((a) => a.rowsSelectedRequired).map((a) => a.id)
      .concat((md.toolbar || []).filter((b) => b && b.rowsSelectedRequired).map((b) => b.actionId)),
    // @RowStatus: each row carries its tone (_tone) — tables.mjs paints it on the oj-table's tr;
    // @GroupBy: interleaved group rows (value (n) + subtotals), presentation only
    rows: listingRows,
    // @Aggregate: the totals of the filtered set, per column (oj-table footer)
    totals: aggregateFootersOf(md, loaded),
    hasTotals: !!aggregateFootersOf(md, loaded),
    // the SUMMARY BAND (ListingData.summary): part of the search answer, so it follows the filters
    // and is gone when a search returns none; above the table, or below with summaryPosition bottom
    ...summaryProjectionOf(loaded, md, opts.lang),
    rowStatusField: md.rowStatusField || '',
    // @DragRows: rows are dragged (JET oj-table dnd) with this MIME type — dnd.mjs
    dragType: md.dragType || '',
    dragTypes: md.dragType ? [dragMimeOf(md.dragType)] : [],
    // the property the server sorts each column by (GridColumn.sortingProperty or its id)
    sortFields: Object.fromEntries((md.columns || []).map((col) => col.metadata || col)
      .map((c) => [c.id, c.sortingProperty || c.id])),
    total: page.totalElements == null ? null : page.totalElements,
    isEmpty: (page.content || []).length === 0,
    // a toolbar Button whose actionable is a RouteLink ("New character" → people/new) NAVIGATES, like
    // a content button (content.mjs buttonOf) and the web: its actionId is only the label's echo and
    // the server has nothing behind it (strict mode answers 403). An unresolved route disables it.
    // Spectra's collection header lays out a FLAT list with its own overflow: a group brings its
    // visible leaves (actionTree.mjs flatActionLeavesOf); a hidden one (visibleWhen) is not drawn; an
    // enabledWhen is re-read with every selection change (selectionRuleOf → listSecondaryForSelection)
    toolbar: listingToolbarOf(bulkActions.length ? { ...md, toolbar: (md.toolbar || []).filter((b) => !bulkActions.includes(b)) } : md, ctx),
    // QUICK selector of the listing: option filters (e.g. an enum in Filters, like
    // the View of the bookings listing) → oj-sp-filter-chip chips next to the smart search;
    // the filters travel as select FormFields in the metadata (sometimes in the mediator,
    // not in the Crud node — the whole tree is searched)
    filters: filterSplit.panel,
    // the QUICK filters (FormFieldDto.mainFilter): their descriptors and the inputs drawn inline
    // above the table (a range = two inputs), with one Search button — listingControls.mjs
    quickFilterDescriptors: filterSplit.inline,
    quickFilters: quickFilterInputsOf(filterSplit.inline, opts.lang),
    hasQuickFilters: filterSplit.inline.length > 0,
    quickFiltersLabel: chromeText('quickFilters', null, chromeLanguage(opts.lang)),
  }
}

/**
 * The main listing's toolbar as its collection header shows it: the visible leaves (a group stands
 * for its buttons, a split for its primary then the rest), a RouteLink button NAVIGATING (like a
 * content button and the web: its actionId is only the label's echo, the server has nothing behind
 * it — strict mode answers 403; an unresolved route disables it), disabled when the server or its
 * enabledWhen says so — an enabledWhen carries its rule, re-read when the selection changes.
 */
export function listingToolbarOf(md, ctx) {
  const state = (ctx && ctx.state) || {}
  const scope = { state, data: (ctx && ctx.data) || {}, ...heldAppScope(), selection: selectionOf(state, md && md.id) }
  return flatActionLeavesOf((md && md.toolbar) || [], scope).map((b) => {
    const route = b.route ? buttonRouteOf(b.route, state) : null
    // the selection is the header's (listSecondaryForSelection): not decided here
    const st = actionState({ ...b, rowsSelectedRequired: false, enabledWhen: undefined }, scope)
    return {
      actionId: b.actionId,
      label: b.label,
      chroming: b.buttonStyle === 'primary' ? 'callToAction' : 'outlined',
      disabled: !st.enabled || (!!b.route && route == null),
      ...(b.rowsSelectedRequired ? { rowsSelectedRequired: true } : {}),
      ...(selectionRuleOf(b, scope) || {}),
      ...(route ? { route } : {}),
    }
  })
}

/** The pager with its page-size picker (listingControls.mjs pageSizeOptionsOf): the options as
 *  oj-select-one wants them and whether the footer shows at all — also with a single page, as long
 *  as another size could show more (or fewer) rows, or the user picked one. */
export function withPageSizePicker(paging, size, declared, lang) {
  const options = pageSizeOptionsOf({ declared, current: size })
  const smallest = options.length ? options[0] : size
  const sizePicker = options.length > 1 && (paging.visible || size !== defaultPageSizeOf(declared)
    || (paging.total != null && paging.total > smallest))
  return {
    ...paging,
    sizeValue: size,
    sizeOptions: options.map((n) => ({ value: n, label: String(n) })),
    sizePicker,
    sizeLabel: chromeText('rowsPerPage', null, chromeLanguage(lang)),
    shown: paging.visible || sizePicker,
  }
}

/** The size a search asks for, for the listing projected before (the pick may have changed since). */
export function listingSearchSizeOf(listing) {
  const l = listing || {}
  return effectivePageSize({ asked: pickedListingPageSize(), declared: l.declaredPageSize, served: l.servedPageSize })
}

/**
 * The inline inputs of the quick filters: one per filter, two for a range (`<id>_from`/`<id>_to`).
 * Each names the state key it writes (`key`) and the widget it is (precomputed flags: VB CSP).
 */
export function quickFilterInputsOf(descriptors, lang) {
  const l = chromeLanguage(lang)
  const input = (f, key, label, kind) => ({
    fieldId: f.fieldId,
    key,
    // `caption`, not `label`: the page's field-widget checks read `label-hint="[[ $current.data.label ]]"` as a form field
    caption: label,
    quickText: kind === 'text',
    quickNumber: kind === 'number',
    quickDate: kind === 'date',
    quickDateTime: kind === 'datetime-local',
    quickSelect: kind === 'select',
    quickMulti: kind === 'multi',
    options: kind === 'select' && f.isBool
      ? [{ value: 'true', label: chromeText('yes', null, l) }, { value: 'false', label: chromeText('no', null, l) }]
      : (f.options || []).map((o) => ({ value: String(o.value), label: o.label })),
  })
  return (descriptors || []).flatMap((f) => {
    if (f.isRange) {
      const kind = f.inputType === 'text' ? 'text' : f.inputType
      return [input(f, f.fromKey, f.label + ' · ' + chromeText('rangeFrom', null, l), kind),
        input(f, f.toKey, f.label + ' · ' + chromeText('rangeTo', null, l), kind)]
    }
    if (f.isMulti) return [input(f, f.fieldId, f.label, 'multi')]
    if (f.isOptions || f.isBool) return [input(f, f.fieldId, f.label, 'select')]
    return [input(f, f.fieldId, f.label, f.inputType === 'number' ? 'number' : 'text')]
  })
}

/** What a quick input shows for the applied values: a multi-select's list, a number as a number
 *  (the URL brings strings), the rest as it is; null when unset. */
export function quickFilterValueOf(values, input) {
  const v = (values || {})[input && input.key]
  if (isBlank(v)) return input && input.quickMulti ? [] : null
  if (input.quickMulti) return multiValuesOf(v)
  if (input.quickNumber) {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  if (input.quickSelect) return String(v)
  return v
}

/** The filter values after a quick input changed: a blank value leaves the map. */
export function withQuickFilterEdit(values, key, value) {
  const out = Object.assign({}, values || {})
  if (!key) return out
  if (isBlank(value)) delete out[key]
  else out[key] = Array.isArray(value) ? value.map(String) : value
  return out
}

/** Every filter of a listing, quick ones included (saved views, the quick views of Ask Oracle). */
export function allListingFiltersOf(listing) {
  const l = listing || {}
  return (l.filters || []).concat(l.quickFilterDescriptors || [])
}

/**
 * The filter values after the smart search's chips changed (filterStateOfSmartFilters → `state`):
 * the panel's values come from the chips, the quick filters' are KEPT (they draw no chip) — unless
 * the bar was cleared all at once (two or more conditions before, none after: its clear-all), which
 * clears the quick filters too.
 */
export function filterValuesAfterSmartChange(listing, previousValues, previousText, state, chipCount) {
  const l = listing || {}
  const quick = l.quickFilterDescriptors || []
  const before = smartFilterValueOf(l.filters || [], previousValues || {}, previousText || '').length
    + Object.keys(quickFilterValuesOf(previousValues, quick)).length
  const clearedAll = before >= 2 && !chipCount
  const values = Object.assign({}, (state && state.values) || {})
  return clearedAll ? withoutQuickFilterValues(values, quick) : Object.assign(values, quickFilterValuesOf(previousValues, quick))
}

// the footer texts, from the interface catalogue (i18n.mjs)
export function pagingLangOf(lang) {
  const l = chromeLanguage(lang)
  const t = (key) => chromeText(key, null, l)
  return { of: t('pagingOf'), page: t('pagingPage'), first: t('pagingFirst'), prev: t('pagingPrev'), next: t('pagingNext'), last: t('pagingLast') }
}

/**
 * The listing's PAGINATION, from the Page the server sends (pageNumber/pageSize/totalElements) →
 * what the table footer paints: "11–20 of 57", "Page 2 of 6" and which buttons are active.
 * With no known total (a Listing that does not count) there is a "next" while the page comes full.
 * `visible` = there is more than one page (a short listing has no footer).
 */
export function listingPagingOf(page, fallbackSize, lang) {
  const p = page || {}
  const t = pagingLangOf(lang)
  const size = p.pageSize > 0 ? p.pageSize : (fallbackSize > 0 ? fallbackSize : 20)
  const number = p.pageNumber > 0 ? p.pageNumber : 0
  const shown = (p.content || []).length
  const total = p.totalElements == null || p.totalElements < 0 ? null : p.totalElements
  const pageCount = total == null ? null : Math.max(1, Math.ceil(total / size))
  const from = shown === 0 ? 0 : number * size + 1
  const to = number * size + shown
  const hasPrev = number > 0
  const hasNext = total == null ? shown >= size : (number + 1) * size < total
  return {
    pageNumber: number,
    pageSize: size,
    total,
    pageCount,
    lastPage: pageCount == null ? null : pageCount - 1,
    hasPrev,
    hasNext,
    hasLast: hasNext && pageCount != null,
    // the disabled flags already negated (VB CSP: the template does not evaluate "!")
    prevDisabled: !hasPrev,
    nextDisabled: !hasNext,
    lastDisabled: !(hasNext && pageCount != null),
    visible: hasPrev || hasNext,
    rangeText: total == null ? `${from}–${to}` : `${from}–${to} ${t.of} ${total}`,
    pageText: pageCount == null ? `${t.page} ${number + 1}` : `${t.page} ${number + 1} ${t.of} ${pageCount}`,
    labels: { first: t.first, prev: t.prev, next: t.next, last: t.last },
  }
}

/** The page an infinite listing asks for at the end of its rows, or null (every row is there). */
export function listingNextRows(md, page) {
  const p = page || {}
  return mateuBundleResolver.nextRowsPage({ infiniteScrolling: !!(md && md.infiniteScrolling),
    pageNumber: p.pageNumber || 0, loaded: (p.content || []).length, totalElements: p.totalElements || 0 })
}

/** An infinite listing's next answer, under the rows already there (the registry just reduced). */
export function appendListingRows(before, after, hostId = '__root__') {
  const previous = listingDataOf((before.contexts || {})[hostId])
  const next = listingDataOf((after.contexts || {})[hostId])
  if (!previous || !previous.page || !next || !next.page || next === previous) return after
  // only the page that follows: a refresh or a new search replaces what is there
  if ((next.page.pageNumber || 0) !== (previous.page.pageNumber || 0) + 1) return after
  next.page = { ...next.page, content: (previous.page.content || []).concat(next.page.content || []) }
  return after
}

/**
 * The page a footer button leads to: 'first' | 'prev' | 'next' | 'last' over the current
 * paging → page number, or null if the button leads nowhere.
 */
export function targetPageOf(paging, which) {
  if (!paging) return null
  if (which === 'first') return paging.hasPrev ? 0 : null
  if (which === 'prev') return paging.hasPrev ? paging.pageNumber - 1 : null
  if (which === 'next') return paging.hasNext ? paging.pageNumber + 1 : null
  // an infinite listing's «Show more» (its pager is not shown)
  if (which === 'more') return paging.hasNext ? paging.pageNumber + 1 : null
  if (which === 'last') return paging.hasLast ? paging.lastPage : null
  const n = Number(which)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/**
 * The componentState of a listing search: the host state + the text, the page, the
 * size, the sort and the applied filters (the chips; a range takes two keys) — what
 * SearchActionHandler reads. Paging or re-sorting keeps text and filters; the sort travels as a
 * [{field, direction}] list and only if there is one.
 */
export function listingSearchStateOf(hostState, opts = {}) {
  const state = Object.assign({}, hostState || {}, {
    searchText: opts.searchText == null ? '' : opts.searchText,
    page: opts.page > 0 ? opts.page : 0,
    size: opts.size > 0 ? opts.size : effectivePageSize({}),
  })
  const applied = opts.filters || {}
  for (const key of Object.keys(applied)) state[key] = applied[key]
  if (opts.sort && opts.sort.length) state.sort = opts.sort.map((s) => ({ field: s.field, direction: s.direction }))
  else delete state.sort
  return state
}

/**
 * The sort requested by the oj-table header (ojSort: detail.header = the column key,
 * detail.direction 'ascending'|'descending') → [{field, direction}] in the server's
 * vocabulary (io.mateu.uidl.data.Sort). The key is the wire id (listingOf sets it); if the
 * cell's field arrives (e.g. the abbreviated UUID), the suffix is stripped.
 */
export function listingSortOf(detail, sortFields) {
  if (!detail || !detail.header) return []
  const key = String(detail.header).replace(new RegExp('(' + UUID_CELL_SUFFIX + '|' + PRIMARY_CELL_SUFFIX + '|' + CLIP_CELL_SUFFIX + '|' + LABEL_CELL_SUFFIX + ')$'), '')
  const field = (sortFields && sortFields[key]) || key
  const direction = detail.direction === 'descending' ? 'descending' : 'ascending'
  return [{ field, direction }]
}

/**
 * The table selection, in a form that survives a refresh: oj-table's KeySet
 * (`detail.value.row` of ojSelectedChanged) → { all, keys, except }. A "select all" is
 * an addAll KeySet: all except the unchecked ones, not a list of keys.
 */
export function selectionOfKeySet(keySet) {
  if (!keySet) return { all: false, keys: [], except: [] }
  if (typeof keySet.isAddAll === 'function' && keySet.isAddAll()) {
    const deleted = typeof keySet.deletedValues === 'function' ? Array.from(keySet.deletedValues()) : []
    return { all: true, keys: [], except: deleted }
  }
  const values = typeof keySet.values === 'function' ? Array.from(keySet.values()) : []
  return { all: false, keys: values, except: [] }
}

/**
 * Unchecks every row of the listing's oj-table, for a listing refreshed IN PLACE (a delete, its
 * Undo, a row action: the search a bus event runs). The table keys its rows by position
 * (_rowNumber) and keeps its selection across a data change, so the row that moved into a deleted
 * one's place showed checked — and was what the next Delete sent — and the restored row came back
 * checked after the Undo. Returns whether something was checked.
 */
export function clearTableSelection(table) {
  const current = table && table.selected
  const row = current && current.row
  if (!row || typeof row.clear !== 'function') return false
  const was = selectionOfKeySet(row)
  if (!was.all && !was.keys.length) return false
  table.selected = Object.assign({}, current, { row: row.clear() })
  return true
}

/**
 * Whether each row is where it was. The table's selection goes by position and an answer numbers its rows again: a delete in
 * Python, .NET or TypeScript answers with the rows left (Java's runs a search after it), the row that moved up showed
 * checked and the next Delete took it. When this is false nothing may stay checked. A row with no id is told by its values.
 */
export function sameRowsInPlace(rows, before) {
  const told = (list) => (list || []).map((r) => JSON.stringify([r._rowNumber, r.id ?? rowAsArrived(r)]))
  const was = told(before)
  const now = told(rows)
  return was.length === now.length && now.every((row, i) => row === was[i])
}

/** The checked rows, resolved against the CURRENT rows by their key (_rowNumber). What is
 *  sent is the row as it arrived: the precomputed badge of the @Status columns does not travel. */
export function selectedRowsOf(rows, selection) {
  if (!selection) return []
  const picked = selection.all
    ? (rows || []).filter((r) => selection.except.indexOf(r._rowNumber) < 0)
    : (rows || []).filter((r) => selection.keys.indexOf(r._rowNumber) >= 0)
  return picked.map(rowAsArrived)
}

/**
 * The detail pane of a `gridLayout = masterDetail` listing for its clicked row: the row's title
 * (its first column) and every visible column as a label/value pair — what the web renderer's pane
 * shows. Values are read as the cells paint them (an enum's label, a status' message).
 */
export function masterDetailOf(listing, row) {
  const cols = (listing?.allColumns || listing?.columns || []).filter((c) => c?.id && c.headerText)
  const objectText = (v) => {
    if (v.message !== undefined) return v.message
    return v.label !== undefined ? v.label : JSON.stringify(v)
  }
  const valueOf = (c) => {
    let v = row?.[c.id + LABEL_CELL_SUFFIX]
    if (v === undefined || v === null) v = row?.[c.id]
    if (v && typeof v === 'object' && !Array.isArray(v)) v = objectText(v)
    if (Array.isArray(v)) v = v.map((x) => (x && typeof x === 'object' ? x.label || x.message || '' : x)).join(', ')
    return v === undefined || v === null ? '' : String(v)
  }
  const fields = cols.map((c) => ({ label: String(c.headerText), value: valueOf(c) }))
  return { title: fields.length ? fields[0].value : '', text: '', fields }
}

/** A table row as the server sent it: without the cells precomputed for the templates (the
 *  abbreviated UUID, the clipped text, an enum's label) and with a plain status word back in place
 *  of its badge — what a row click ("view") and a selection hand back to the server. */
export function rowAsArrived(row) {
  if (!row || typeof row !== 'object') return row
  const out = {}
  for (const key of Object.keys(row)) {
    const value = row[key]
    if (key.endsWith(UUID_CELL_SUFFIX) || key.endsWith(CLIP_CELL_SUFFIX) || key.endsWith(LABEL_CELL_SUFFIX) || key.endsWith(ROW_ACTIONS_CELL_SUFFIX)) {
      continue
    }
    if (value && typeof value === 'object' && !Array.isArray(value) && 'badgeClass' in value) {
      const { badgeClass, ...rest } = value
      out[key] = rest.plain ? (rest.raw !== undefined ? rest.raw : rest.message) : rest
    } else {
      out[key] = value
    }
  }
  return out
}

/** The componentState of a host action of a listing with selection: it carries the checked
 *  rows in crud_selected_items, like Vaadin. Without a listing or without a selection, untouched. */
export function withListingSelection(componentState, listing, rows, selection) {
  if (!listing || !listing.rowsSelectionEnabled) return componentState
  return Object.assign({}, componentState, { crud_selected_items: selectedRowsOf(rows, selection) })
}

// The marked rows of each listing NESTED in a page's content, by its key (the oj-table's
// selection, written by the nestedListingSelected chain). A nested listing's rows are not the
// page's listing, so they have no place in mateuListingSelection.
const nestedSelections = new Map()
// …and the table each was marked on: a list painted again (its rows reloaded) is a new table with
// nothing marked, and the marks go by row number — kept, they would point at other rows
const nestedSelectionTables = new Map()
const nestedSelectionOf = (key) => {
  const table = nestedSelectionTables.get(String(key))
  if (table && table.isConnected === false) clearNestedSelection(key)
  return nestedSelections.get(String(key))
}

/** What is marked on a nested listing: oj-table's KeySet (`detail.value.row`), kept as a selection. */
export function setNestedSelection(key, keySet, table) {
  if (!key) return
  // a table leaving the page says it has nothing marked: not the one on screen now
  if (table && table.isConnected === false) return
  if (table) nestedSelectionTables.set(String(key), table)
  const selection = selectionOfKeySet(keySet)
  if (selection.all || selection.keys.length) nestedSelections.set(String(key), selection)
  else nestedSelections.delete(String(key))
}

/** The box of a nested listing's card ticked or cleared (nestedCardSelected). */
export function toggleNestedSelection(key, rowKey, on) {
  if (!key) return
  const before = nestedSelectionOf(key) || { all: false, keys: [], except: [] }
  const selection = toggleSelectionKey(before, Number.isNaN(Number(rowKey)) ? rowKey : Number(rowKey), on)
  if (selection.all || selection.keys.length) nestedSelections.set(String(key), selection)
  else nestedSelections.delete(String(key))
}

/** Whether rows are marked on a nested listing or a list in a tab (its key: the island's id). */
export function hasNestedSelection(key) {
  const selection = nestedSelectionOf(key)
  return !!selection && (selection.all || selection.keys.length > 0)
}

/** Turns the buttons of a list that need marked rows (data-needs-rows: Delete) on with the first
 *  marked row and off with the last, as on Vaadin: a selection does not paint the page again. */
export function gateNestedToolbar(table, key) {
  const box = table && table.parentElement
  if (!box || typeof box.querySelectorAll !== 'function') return
  const on = hasNestedSelection(key)
  for (const b of box.querySelectorAll('.mateu-nested-toolbar [data-needs-rows]')) b.disabled = !on
}

const ROW_INTERACTIVE = 'a, button, input, select, textarea, oj-button, oj-menu-button, oj-selector, .oj-selector, [role="checkbox"], [role="button"], [role="link"]'
const ROW_LINK = '.mateu-grid-action-link, a[href]'

/** A row of a list in the page's content opened by a click (or Enter) on any of its cells, as on
 *  Vaadin: the row's own link is followed. A click on a link, a button or the selection box is
 *  left to them (true when the row was opened here). */
export function openRowByItsLink(event) {
  const detail = (event && event.detail) || {}
  const original = detail.originalEvent || null
  const target = (original && original.target) || null
  if (!target || typeof target.closest !== 'function') return false
  if (target.closest(ROW_INTERACTIVE)) return false
  const row = target.closest('tr')
  const link = row && typeof row.querySelector === 'function' ? row.querySelector(ROW_LINK) : null
  if (!link || typeof link.click !== 'function') return false
  link.click()
  return true
}

/** Forgets what was marked on a nested listing (its rows were reloaded). */
export function clearNestedSelection(key) {
  nestedSelections.delete(String(key))
  nestedSelectionTables.delete(String(key))
}

/**
 * The componentState of an action of a SURFACE that is a list of its own (a crud in a tab): its
 * marked rows as crud_selected_items. A surface with no list on screen is left as it is.
 */
export function withSurfaceSelection(componentState, ctx, surfaceId) {
  const crud = findByType(ctx && ctx.tree, 'Crud')
  if (!crud) return componentState
  const rows = ((((ctx.data || {}).crud || {}).page) || {}).content || []
  return Object.assign({}, componentState, { crud_selected_items: selectedRowsOf(rows, nestedSelectionOf(surfaceId)) })
}

/** Does this action of a list in a tab need rows, with none marked? (`rowsSelectedRequired`, on the
 *  declared action or on the button itself.) */
export function surfaceNeedsRows(ctx, surfaceId, actionId) {
  const crud = findByType(ctx && ctx.tree, 'Crud')
  if (!crud || !actionId) return false
  const required = ((ctx.tree && ctx.tree.actions) || []).some((a) => a && a.id === actionId && a.rowsSelectedRequired)
    || flatActionLeavesOf((crud.metadata && crud.metadata.toolbar) || [], { state: ctx.state || {}, data: {} })
      .some((b) => b.actionId === actionId && b.rowsSelectedRequired)
  return required && !withSurfaceSelection({}, ctx, surfaceId).crud_selected_items.length
}

/**
 * The componentState of an action declared on a NESTED listing's toolbar (a bulk "Delete
 * selected"): its marked rows as crud_selected_items, as Vaadin sends them. Any other action, or
 * a page with no such listing, leaves the state untouched.
 */
export function withNestedSelection(componentState, host, actionId, nestedKey) {
  const tree = host && host.tree
  if (!tree || !actionId) return componentState
  const declares = (n) => ((n.metadata && n.metadata.toolbar) || [])
    .some((b) => ((b && b.metadata) || b || {}).actionId === actionId)
  const nested = nestedListingNodesOf(tree)
  // the listing whose toolbar was pressed (its button names it); without a name, the first that declares it
  const owner = (nestedKey && nested.find((n) => nestedListingKeyOf(n) === nestedKey && declares(n))) || nested.find(declares)
  if (!owner) return componentState
  const key = nestedListingKeyOf(owner)
  const rows = (((host.data || {})[key] || {}).page || {}).content || []
  return Object.assign({}, componentState, { crud_selected_items: selectedRowsOf(rows, nestedSelectionOf(key)) })
}

// rows with @Status columns: the {type, message} value gets stamped with the JET badge
// class (Redwood, system) — the cell template cannot map (CSP without ternaries)
export const STATUS_BADGE = {
  SUCCESS: 'oj-badge oj-badge-success oj-badge-subtle',
  WARNING: 'oj-badge oj-badge-warning oj-badge-subtle',
  DANGER: 'oj-badge oj-badge-danger oj-badge-subtle',
  INFO: 'oj-badge oj-badge-info oj-badge-subtle',
  NONE: 'oj-badge oj-badge-neutral oj-badge-subtle',
}
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const UUID_CELL_SUFFIX = '__uuidCell'

/** The projected row-actions cell of an actionGroup column (rowActionCellRows), beside the raw value. */
export const ROW_ACTIONS_CELL_SUFFIX = '__actionsCell'

/** «Notes» with its related records: «Notes (3)», capped «(25+)» (the action panel's rule). */
export const countedLabelOf = (label, count) =>
  typeof count === 'number' && count > 0 ? label + ' (' + (count > 25 ? '25+' : count) + ')' : label

/** A ColumnAction (row data: methodNameInCrud, label, disabled, disabledReason, confirm, section,
 *  separatorBefore, children, count, populated) as an action-tree node: its method is its actionId.
 *  Its count of related records goes into the label and implies `populated` (drawn in bold). */
const rowActionNodeOf = (a) => ({
  label: countedLabelOf((a && (a.label || a.methodNameInCrud)) || '', a && a.count),
  populated: !!(a && (a.populated || (typeof a.count === 'number' && a.count > 0))),
  actionId: a && a.methodNameInCrud ? String(a.methodNameInCrud) : undefined,
  disabled: !!(a && a.disabled),
  disabledReason: a && a.disabledReason,
  confirm: a && a.confirm,
  section: a && a.section,
  separatorBefore: !!(a && a.separatorBefore),
  children: a && Array.isArray(a.children) ? a.children.filter(Boolean).map(rowActionNodeOf) : undefined,
})

/**
 * A row's actions (ColumnActionGroup) as its cell draws them: a single one is a borderless button,
 * disabled with its reason (tooltip and accessible description) and its question (`confirm`); two or
 * more, or an action tree (a submenu, a section, a separator), are ONE JET menu button (⋮) with the
 * menu model (actionTree.mjs) — a row of outlined buttons made the rows taller, took the width of the
 * data and repeated itself on every line. An action that must stay in sight has a column of its own. Enablement stays the
 * server's, per row (`disabled`); the texts may name the row (`${state.code}`).
 */
export function rowActionsCellOf(group, row) {
  const actions = ((group && group.actions) || []).filter(Boolean)
  const nodes = actions.map(rowActionNodeOf)
  const scope = { state: row || {} }
  const asMenu = actions.length > 1 || actions.some((a) => (Array.isArray(a.children) && a.children.length) || (a.section && String(a.section).trim()) || a.separatorBefore)
  return {
    asMenu,
    asButtons: !asMenu,
    moreLabel: chromeText('moreActions'),
    actions: asMenu ? [] : nodes.map((n) => {
      const st = actionState(n, scope)
      const a = { methodNameInCrud: n.actionId || '', label: n.label, disabled: !st.enabled, reason: st.reason || '', confirm: st.confirm || '' }
      // populated (a row action with related records) draws bold; absent otherwise, so the row's shape is unchanged
      if (n.populated) a.labelClass = 'mateu-action-populated'
      return a
    }),
    menuItems: asMenu ? actionMenuItemsOf(menuEntries(nodes, scope), (e) => (e.node && e.node.actionId ? { kind: 'rowAction', methodName: e.node.actionId } : null)) : [],
  }
}

/** Rows whose actionGroup cells carry their projection (rowActionsCellOf) under ROW_ACTIONS_CELL_SUFFIX. */
export function rowActionCellRows(rows, columns) {
  const ids = (columns || []).map((col) => col.metadata || col).filter((c) => c && c.dataType === 'actionGroup').map((c) => c.id)
  if (!ids.length) return rows
  return (rows || []).map((row) => {
    if (!row || typeof row !== 'object') return row
    const out = { ...row }
    for (const id of ids) out[id + ROW_ACTIONS_CELL_SUFFIX] = rowActionsCellOf(row[id], row)
    return out
  })
}

/** What a pick in a row's ⋮ menu runs: the row action's method and its question, or null. */
export function rowActionChoiceOf(rows, rowKey, columnId, value) {
  const row = (rows || []).find((r) => r && String(r._rowNumber) === String(rowKey))
  const cell = row && columnId ? row[columnId + ROW_ACTIONS_CELL_SUFFIX] : null
  const pick = cell ? actionMenuChoiceOf(cell.menuItems, value) : null
  return pick && pick.kind === 'rowAction' ? { methodName: pick.methodName, confirm: pick.confirm || '', rowId: row.id == null ? '' : String(row.id) } : null
}

/** "…-<last block>" of a canonical UUID; any other value, as is. */
export function abbreviateUuid(value) {
  return typeof value === 'string' && UUID.test(value)
    ? '…-' + value.substring(value.lastIndexOf('-') + 1)
    : value
}

// the TEXT columns (no template of their own, not editable) with some value that is a whole UUID
export function uuidColumnIds(rows, columns) {
  return columns
    .map((col) => col.metadata || col)
    .filter((c) => !c.editable && (!c.dataType || c.dataType === 'string'))
    .filter((c) => rows.some((row) => typeof row[c.id] === 'string' && UUID.test(row[c.id])))
    .map((c) => c.id)
}

// rows with UUID columns: each one gets <id>__uuidCell = {text, full}, which is what
// the cell paints; the row's original value stays intact (navigation, actions, selection)
export function uuidCellRows(rows, columns) {
  const ids = uuidColumnIds(rows, columns)
  if (!ids.length) return rows
  return rows.map((row) => {
    const out = { ...row }
    for (const id of ids) {
      const value = row[id] == null ? '' : String(row[id])
      out[id + UUID_CELL_SUFFIX] = { text: abbreviateUuid(value), full: value }
    }
    return out
  })
}

export const PRIMARY_CELL_SUFFIX = '__primary'

/** The field the first column of a tree listing paints: its text indented by the row's depth. */
export const TREE_CELL_SUFFIX = '__treeCell'
/** The client-state keys of a tree listing's CLOSED rows. */
const TREE_KEY = 'listing-tree:'
const TREE_LEVEL_PX = 24
const TREE_TOGGLE_PX = 38

function treeCellExtraPx(rows) {
  return TREE_TOGGLE_PX + TREE_LEVEL_PX * rows.reduce((deepest, r) => Math.max(deepest, r._treeDepth || 0), 0)
}

const treeSearchOf = (searchText, filters) => JSON.stringify([searchText || '', filters || {}])
// a listing opens with no search: the first one the user runs is already a new one
let treeSearchShown = treeSearchOf()
/**
 * A new search or filter opens the tree again: a row closed before could hide the match the user is
 * now looking for (the server keeps the branches that lead to one). Paging is not a new search.
 */
export function openTreeRowsOnNewSearch(searchText, filters) {
  const search = treeSearchOf(searchText, filters)
  if (search !== treeSearchShown) clearUiValues(TREE_KEY)
  treeSearchShown = search
}

/**
 * A tree listing's rows (each nesting its next level under `children`) as the FLAT rows a table
 * draws: depth first, each parent before its children — unless it is closed, which hides them —,
 * `_treeDepth` stamped, the first column's text in `<id>__treeCell` and the disclosure precomputed
 * (VB CSP: treeDisclosureOf). A row keeps its `_rowNumber` — the table's key — unless it has none or
 * another row has it already (REST children carry none; a server may number each level from 0): then
 * it is keyed by its path, `<parent>/<i>`. What remembers a closed row is the row's IDENTITY under
 * its parent (identifier column, `id`, else its position), so it survives a refetch and a new page.
 * The `children` themselves are dropped from the flat row: they are rows of their own now.
 */
export function treeRowsOf(rows, columns, keyPrefix = TREE_KEY) {
  const cols = (columns || []).map((c) => (c && c.metadata) || c).filter(Boolean)
  const first = cols[0] && cols[0].id
  const identifier = (cols.find((c) => c.identifier) || {}).id
  const out = []
  const seen = new Set()
  const walk = (items, depth, parentKey, parentIdentity) => (items || []).forEach((row, i) => {
    if (!row || typeof row !== 'object') return
    const { children, ...rest } = row
    let key = rest._rowNumber
    if (key == null || seen.has(String(key))) key = parentKey == null ? '_row:' + i : parentKey + '/' + i
    seen.add(String(key))
    const own = rest[identifier] ?? rest.id ?? i
    const identity = parentIdentity == null ? String(own) : parentIdentity + '/' + own
    const uiKey = keyPrefix + identity
    const hasChildren = Array.isArray(children) && children.length > 0
    const expanded = hasChildren && !uiValueOf(uiKey, false)
    const flat = { ...rest, _rowNumber: key, _treeDepth: depth }
    if (first) {
      const v = rest[first]
      flat[first + TREE_CELL_SUFFIX] = v == null ? '' : typeof v === 'object' ? (v.message || v.label || '') : String(v)
    }
    out.push({ ...flat, __hasChildren: hasChildren, ...treeDisclosureOf({ depth, hasChildren, expanded, uiKey, uiValue: expanded, name: first ? flat[first + TREE_CELL_SUFFIX] : '' }) })
    if (expanded) walk(children, depth + 1, key, identity)
  })
  walk(rows, 0, null, null)
  return out
}

/** Rows the table can key: a row the server sent without its `_rowNumber` (the CollectionDetail
 *  archetype's rows, which travel in the page's data) is keyed by its position. */
export function keyedRows(rows) {
  return (rows || []).map((r, i) => (r && typeof r === 'object' && r._rowNumber == null ? { ...r, _rowNumber: i } : r))
}

/** A route without its leading/trailing slashes, for comparing. */
const bareRoute = (route) => String(route == null ? '' : route).replace(/^\/+|\/+$/g, '')

/**
 * Which row of a listing is the one ON SCREEN (the record its page shows): the CollectionDetail
 * archetype's selected row (state `_selectedId`), or — a listing whose rows open a route
 * (`rowRoute`) — the row whose route is the page's current one (a YAML collection detail: the route
 * IS the selection). null when the listing has no such notion.
 */
export function currentRowTestOf(ctx, crudNode, md) {
  const state = (ctx && ctx.state) || {}
  if (crudNode && crudNode.id === COLLECTION_LISTING_ID && state._selectedId != null && state._selectedId !== '') {
    const selected = String(state._selectedId)
    return (row) => row && row.id != null && String(row.id) === selected
  }
  const route = bareRoute(ctx && ctx.outbound && ctx.outbound.route)
  if (md && md.rowRoute && route) {
    return (row) => {
      const own = rowRouteOf(md.rowRoute, row, { state, data: (ctx && ctx.data) || {} })
      return !!own && bareRoute(own) === route
    }
  }
  return null
}

/** The rows with the current one marked (`__current`): painted selected (aria-selected, tables.mjs). */
export function withCurrentRow(rows, isCurrent) {
  if (!isCurrent) return rows
  return (rows || []).map((r) => (isCurrent(r) ? { ...r, __current: true } : r))
}

/** Whether a row OPENS when clicked (or Enter): not a group node of a tree (`viewable: false`), which
 *  only expands and collapses — the same row contract the server's listing writes. */
export function rowOpens(row) {
  return !!row && row.viewable !== false
}

/** The cell (of the technical ROW_LINES_COLUMN column) that paints each row's extra lines. */
export const ROW_LINES_FIELD = '__rowLines'

export const ROW_LINES_COLUMN = {
  id: ROW_LINES_FIELD,
  field: ROW_LINES_FIELD,
  headerText: '',
  template: 'cellLines',
  sortable: 'disabled',
  className: 'mateu-row-lines-cell',
  headerClassName: 'mateu-row-lines-cell',
  width: '1px',
  minWidth: '1px',
  maxWidth: '1px',
}

/** What separates a column group's label from each of its columns' labels. */
export const COLUMN_GROUP_SEPARATOR = ' · '

/**
 * COLUMN GROUPS (GridGroupColumn: a header spanning several columns). oj-table has no grouped
 * headers — its `columns` are flat — so a group is FLATTENED into its leaf columns and the group's
 * label PREFIXES each of theirs ("Occupancy · Adults"): no column is lost and the grouping still
 * reads. Takes wire nodes (ClientSide with metadata) or bare metadata and returns each leaf column's
 * metadata in wire order. `interp` resolves the ${...} in the group label (the column's own label is
 * resolved by whoever paints the header).
 */
export function leafColumnsOf(columns, interp = (s) => s) {
  const out = []
  const walk = (col, prefix) => {
    const c = col && (col.metadata || col)
    if (!c) return
    if (c.type === 'GridGroupColumn') {
      const label = interp(c.label || '')
      const next = label ? (prefix ? prefix + COLUMN_GROUP_SEPARATOR + label : label) : prefix
      ;(c.columns || []).forEach((k) => walk(k, next))
      ;(col.children || []).forEach((k) => walk(k, next))
      return
    }
    out.push(prefix ? { ...c, label: prefix + COLUMN_GROUP_SEPARATOR + (c.label || c.id || '') } : c)
  }
  ;(columns || []).forEach((col) => walk(col, ''))
  return out
}

/** The (1-based) line of a column: its `line` if > 1; otherwise 1. */
export function lineOfColumn(c) {
  const line = c && typeof c.line === 'number' ? c.line : 0
  return line > 1 ? Math.floor(line) : 1
}

/** Splits the wire columns by line: {first: those of line 1, extra: [[line 2], [line 3]…]}
 *  in wire order (empty lines do not count). Without @Line, extra = [] and nothing changes. */
export function rowLinesSplit(columns) {
  const first = []
  const byLine = new Map()
  for (const col of columns || []) {
    const c = col.metadata || col
    const line = c.type === 'GridGroupColumn' ? 1 : lineOfColumn(c)
    if (line === 1) first.push(col)
    else {
      if (!byLine.has(line)) byLine.set(line, [])
      byLine.get(line).push(col)
    }
  }
  return { first, extra: [...byLine.keys()].sort((a, b) => a - b).map((k) => byLine.get(k)) }
}

/** The text of a value in an extra line (conformance/client/listing-lines.json, the reference is
 *  libs/mateu listingLines.ts lineValueText): a status by its message, money as «amount currency»
 *  (no amount → blank), an option-ish object by its label/text/name, a list joined by ", ",
 *  true/false as ✓/✗. */
export function lineValueText(v) {
  if (v == null) return ''
  if (typeof v === 'object') {
    if (Array.isArray(v)) return v.map(lineValueText).filter(Boolean).join(', ')
    if (v.message !== undefined) return String(v.message == null ? '' : v.message)
    if (v.amount !== undefined) return v.amount === null ? '' : [v.amount, v.currency].filter((x) => x != null).join(' ')
    if (v.label !== undefined) return String(v.label == null ? '' : v.label)
    if (v.text !== undefined) return String(v.text == null ? '' : v.text)
    if (v.name !== undefined) return String(v.name == null ? '' : v.name)
    return ''
  }
  if (typeof v === 'boolean') return v ? '✓' : '✗'
  return String(v)
}

/** The text of a cell on an extra line: the column's label for an enum value (valueLabels), else
 *  lineValueText, trimmed. '' = blank: the pair is not drawn. */
export function lineCellText(c, v) {
  const labels = c && c.valueLabels
  if (labels && v != null && typeof v !== 'object') {
    const label = labels[String(v)]
    if (label != null && String(label).trim() !== '') return String(label)
  }
  return lineValueText(v).trim()
}

/** The tooltip of a pair: «Label: full text» — the value is cut with an ellipsis on screen. */
export const linePairTitle = (pair) => (pair.label ? pair.label + ': ' + pair.text : pair.text)

/**
 * The extra lines of ONE row (conformance/client/listing-lines.json): per line > 1 (ascending) its
 * «Label: value» pairs in wire order, WITHOUT the pairs whose value is blank; a line left with no
 * pair is dropped. `extra` = rowLinesSplit(...).extra. Each pair: {id, key, label, text, title, cls}
 * (cls = a status's badge class).
 */
export function rowLinesOf(row, extra) {
  return (extra || [])
    .map((line) => line.map((col) => col.metadata || col).flatMap((c) => {
      const id = String(c.id == null ? '' : c.id)
      const v = row ? row[id] : undefined
      const text = lineCellText(c, v)
      if (text === '') return []
      const label = String(c.label || c.id || '')
      const cls = (v && typeof v === 'object' && v.badgeClass) || ''
      return [{ id, key: id, label, text, title: linePairTitle({ label, text }), cls, valueCls: 'mateu-row-line-value' + (cls ? ' ' + cls : '') }]
    }))
    .filter((pairs) => pairs.length > 0)
}

/** On each row, <ROW_LINES_FIELD> = {lines: [{key, pairs: [{key, label, text, title, cls, valueCls}]}], count}:
 *  what the cellLines template paints (VB CSP: precomputed). `count` = how many lines the ROW draws
 *  (0 when all its extra pairs are blank) — the CSS reserves that much room under the row and no more. */
export function rowLinesRows(rows, extra) {
  if (!extra || !extra.length) return rows
  return rows.map((row) => {
    const lines = rowLinesOf(row, extra).map((pairs, i) => ({ key: 'l' + (i + 2), pairs }))
    return { ...row, [ROW_LINES_FIELD]: { lines, count: lines.length } }
  })
}

/**
 * The VIEW SWITCHER of a listing that offers the user several layouts (CrudlDto.gridLayouts): the
 * offered choices as oj-buttonset-one options (an icon + the layout's name, its accessible name),
 * the one on (the remembered choice while it is offered, else the wire's default) and the scope the
 * choice is kept under (route + listing id, the web's gridLayoutStore). null without a choice.
 */
export function gridLayoutSwitcherOf(md, listingId, opts = {}) {
  const offered = offeredGridLayouts(md && md.gridLayouts)
  if (!offered.length) return null
  const scope = gridLayoutScope(opts.route != null ? opts.route : listingScope(), listingId)
  const remembered = opts.gridLayout !== undefined ? opts.gridLayout : readGridLayout(scope)
  const value = chosenGridLayout(offered, md.gridLayout, remembered)
  const ICONS = { table: 'oj-ux-ico-table', list: 'oj-ux-ico-list', cards: 'oj-ux-ico-cards', masterDetail: 'oj-ux-ico-detail-view' }
  return {
    scope,
    value,
    defaultLayout: offered.includes(md.gridLayout) ? md.gridLayout : offered[0],
    label: chromeText('gridLayoutSwitcher'),
    options: offered.map((layout) => ({ value: layout, label: chromeText('gridLayout_' + layout), icon: ICONS[layout] })),
  }
}

/**
 * Whether the listing is laid out as a grid of CARDS (`gridLayout = cards`, or the older
 * `listingType` card declaration with gridLayout auto) — the same rule as the web renderer's
 * effectiveGridLayout. Anything else (table, auto, list, masterDetail, tree) keeps the table.
 */
export function isCardLayout(md) {
  if (!md) return false
  const raw = md.gridLayout || 'auto'
  if (raw === 'auto') return md.crudlType === 'card'
  return raw === 'cards'
}

/** How many plain data rows a card shows (the web renderer's cut); status badges and row actions
 *  are never cut — they carry the row's state and its operations. */
export const CARD_DATA_COLUMNS = 6

/**
 * The CARDS of a `gridLayout = cards` listing, one per row, precomputed (VB CSP: the template cannot
 * pick the title column or format a value). Mirrors the web renderer's card: the image (first
 * `image` column), the title (the identifier column, else the first one), the status columns as
 * badges beside the title, the secondary lines (@Line 2+) under it as «Label: value», the other
 * line-1 columns as label/value pairs, and the row actions as buttons. `key` is the row's
 * _rowNumber — what the row click and the selection resolve the row by. `rows` are the
 * statusBadgeRows ones (each status already carries its badge class).
 */
function cardActionsOf(columns, row) {
  const cells = columns.map((c) => ({ c, cell: rowActionsCellOf(row[c.id], row) }))
  return {
    actions: cells.flatMap(({ c, cell }) => cell.actions.filter((a) => a.methodNameInCrud).map((a) => ({ key: c.id + ':' + a.methodNameInCrud, ...a }))),
    menus: cells.filter(({ cell }) => cell.menuItems.length).map(({ c, cell }) => ({ key: c.id, column: c.id, label: cell.moreLabel, items: cell.menuItems })),
  }
}

/**
 * Whether a TABLE listing is drawn as LIST ITEMS on a phone (its cards, app.css .mateu-list-items):
 * there only two or three columns fit, and the pinned row actions covered them. Not a listing that
 * needs its columns: cells edited in place, a tree, headings of groups, totals under the columns, a
 * collection (already a list of items), one so narrow that it fits, or one that asks for the table
 * (gridLayout `table`).
 */
export function listItemsOnPhone(md, { tree, collection, totals } = {}) {
  const cols = (md.columns || []).map((c) => c.metadata || c)
  return !isCardLayout(md) && md.gridLayout !== 'table' && !tree && !collection && !totals && !md.groupBy && cols.length > 2 && !cols.some((c) => c.editable || c.type === 'GridGroupColumn')
}

export function listingCardsOf(rows, columns) {
  const cols = (columns || []).map((col) => col.metadata || col)
  const { first, extra } = rowLinesSplit(cols)
  const isAction = (c) => c.dataType === 'actionGroup' || c.dataType === 'action' || c.dataType === 'menu'
  const firstCols = first.map((col) => col.metadata || col)
  const visible = firstCols.slice(0, CARD_DATA_COLUMNS)
    .concat(firstCols.slice(CARD_DATA_COLUMNS).filter((c) => isAction(c) || c.dataType === 'status'))
  const image = visible.find((c) => c.stereotype === 'image')
  const textual = visible.filter((c) => c !== image && !isAction(c))
  const title = textual.find((c) => c.identifier && c.dataType !== 'status') || textual.find((c) => c.dataType !== 'status')
  const badges = textual.filter((c) => c.dataType === 'status')
  const pairs = textual.filter((c) => c !== title && c.dataType !== 'status')
  const actionCols = visible.filter((c) => c.dataType === 'actionGroup')
  // as in the table: a @Lookup column reads as the row's label, a Bar as its text alternative
  const textOf = (c, row) => {
    if (c.dataType === 'bar') return barCellOf(row[c.id]).label
    const label = c.labelPath ? row[c.labelPath] : null
    return lineValueText(label != null && label !== '' ? label : valueLabelOf(c, row[c.id]))
  }
  return (rows || []).filter((row) => row && !row._group).map((row) => {
    const card = {
      key: row._rowNumber,
      rowId: row.id == null ? '' : String(row.id),
      title: title ? textOf(title, row) : '',
      image: image && row[image.id] ? String(row[image.id]) : '',
      badges: badges.map((c) => {
        // the rows come through statusBadgeRows: a status (object or plain word) carries its badge
        const status = row[c.id]
        return status && typeof status === 'object' ? { key: c.id, text: lineValueText(status), cls: status.badgeClass || STATUS_BADGE.NONE } : null
      }).filter((b) => b && b.text),
      lines: extra.map((line, i) => ({
        key: 'l' + (i + 2),
        pairs: line.map((col) => col.metadata || col).map((c) => ({ key: c.id, label: c.label || c.id, text: textOf(c, row) }))
          .filter((p) => p.text !== ''),
      })).filter((l) => l.pairs.length),
      pairs: pairs.map((c) => ({ key: c.id, label: c.label || c.id, text: textOf(c, row) })),
      // like a table row: one action is a button, more are a ⋮ menu beside the title
      ...cardActionsOf(actionCols, row),
    }
    card.hasImage = !!card.image
    card.hasBadges = card.badges.length > 0
    card.hasActions = card.actions.length > 0
    return card
  })
}

/** The listing selection after a card's checkbox changed: the key added or removed (a «select
 *  all» from the table does not exist in cards, so the selection is always a plain key list). */
/** A listing's cards with their boxes as the selection has them: cards drawn again (more rows of an
 *  infinite listing) keep what is checked. */
export function withCheckedCards(listing, selection) {
  if (!listing || !listing.cards || !listing.cards.length) return listing
  const keys = new Set(((selection && selection.keys) || []).map(String))
  return { ...listing, cards: listing.cards.map((card) => (keys.has(String(card.key)) ? { ...card, checked: ['selected'] } : card)) }
}

export function toggleSelectionKey(selection, key, checked) {
  const keys = (selection && !selection.all && Array.isArray(selection.keys) ? selection.keys : [])
    .filter((k) => String(k) !== String(key))
  return { all: false, keys: checked ? keys.concat([key]) : keys, except: [] }
}

export const CLIP_CELL_SUFFIX = '__clipCell'

/** The cell of a column that declares labels for its values (GridColumn.valueLabels — an enum's:
 *  IN_HOUSE → "In house", what its form options say). The row keeps the RAW value (sorting,
 *  filtering, selection and editing work on it); the cell reads <id>__labelCell. */
export const LABEL_CELL_SUFFIX = '__labelCell'

/** What a cell shows for a raw value: the column's label for it, or the value itself. */
export function valueLabelOf(c, value) {
  if (isFreeMap(value) && !isMoneyColumn(c)) return mapCellText(value)
  // an amount of money reads formatted: "89.50" in the UI's locale, an Amount in its own ("€89.50")
  if (isMoneyColumn(c) && value != null && value !== '') return moneyText(value)
  // a TOTALLED number column (@Aggregate) reads like its total and subtotals (1,122 beside 5,432)
  if (isTotalledNumberColumn(c) && typeof value === 'number') return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)
  // a boolean reads Yes / No, never the raw "true" / "false" (UX review W-R-BOOL: Nielsen #2)
  if (isBoolColumn(c) && typeof value === 'boolean') return chromeText(value ? 'confirmYes' : 'confirmNo')
  // a date / date-time / time column reads in the UI's locale ("5/11/2026"), not as the ISO the row carries
  if (isTemporalColumn(c) && typeof value === 'string') return temporalText(value, c.dataType)
  const labels = c && c.valueLabels
  if (!labels || value == null || typeof value === 'object') return value
  const label = labels[String(value)]
  return label != null ? label : value
}

/** A column of amounts: an Amount (dataType money) or a number declared money (stereotype). */
const isMoneyColumn = (c) => !!c && (c.dataType === 'money' || c.stereotype === 'money')

/** A column of dates, date-times or times (LocalDate / DateOnly / date… on the server). */
const isTemporalColumn = (c) => !!c && (c.dataType === 'date' || c.dataType === 'dateTime' || c.dataType === 'time')

/** Whether a (non-status, non-editable) column reads its values through their labels. */
const isBoolColumn = (c) => !!c && (c.dataType === 'bool' || c.dataType === 'boolean')

/** Numbers and amounts line up at the END (NN/g data tables; Redwood/JET oj-helper-text-align-end). */
export const LISTING_NUMERIC_TYPES = ['integer', 'number', 'double', 'decimal', 'long', 'float', 'money']
export function alignOf(c) {
  if (c && c.align) return c.align === 'end' || c.align === 'right' ? 'end' : c.align === 'center' ? 'center' : null
  return c && LISTING_NUMERIC_TYPES.indexOf(c.dataType) >= 0 ? 'end' : null
}

const isTotalledNumberColumn = (c) => !!c && !!c.aggregate && ['integer', 'number', 'double', 'decimal', 'long', 'float'].indexOf(c.dataType) >= 0

export function labelColumn(c, rows) {
  return !!(c && ((c.valueLabels && Object.keys(c.valueLabels).length) || isBoolColumn(c) || isMoneyColumn(c) || isTemporalColumn(c) || isTotalledNumberColumn(c)
      // a @Lookup column draws the row's label (labelPath), the id stays the value (3.4)
      || !!c.labelPath
      // a column of free-form maps (a row record's Map<String, String>) reads as their entries
      || (Array.isArray(rows) && rows.some((r) => r && isFreeMap(r[c.id]))))) && !c.editable
    && c.dataType !== 'status' && c.dataType !== 'actionGroup' && c.stereotype !== 'primary'
}

/**
 * A free-form map (a row record's Map<String, String> — a web component's attributes) reads as its
 * entries, "value: 4, max: 5", not "[object Object]". A structured value (an option {value, label},
 * a status {type, message}, an amount {currency, value, locale}) is not one. An empty map reads as
 * nothing. PINNED COPY of libs/mateu/.../columnRenderers/mapCellText.ts: keep the rule the same.
 */
const MAP_STRUCTURED_KEYS = new Set(['value', 'label', 'text', 'message', 'name', 'type', 'currency', 'locale'])
export function isFreeMap(v) {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false
  const keys = Object.keys(v)
  return keys.length === 0 || keys.some((k) => !MAP_STRUCTURED_KEYS.has(k))
}
export function mapCellText(v) {
  return Object.entries(v).map(([k, x]) => `${k}: ${x == null ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x)}`).join(', ')
}

/** Each column with labels gets <id>__labelCell = the text the cell paints (VB
 *  CSP: the template cannot look up a map). The row stays intact. */
export function labelCellRows(rows, columns) {
  const cols = (columns || []).map((c) => c.metadata || c).filter((c) => labelColumn(c, rows))
  if (!cols.length) return rows
  return rows.map((row) => {
    const out = { ...row }
    for (const c of cols) {
      const label = c.labelPath ? row[c.labelPath] : null
      const shown = label != null && label !== '' ? label : valueLabelOf(c, row[c.id])
      out[c.id + LABEL_CELL_SUFFIX] = shown == null ? '' : String(shown)
    }
    return out
  })
}

/** The width the wire asks for a column (GridColumn.width / flexGrow), in oj-table's
 *  keys: width (and, if it does not grow — flexGrow "0" —, minWidth = maxWidth = width). Without width, {}. */
export function columnWidthOf(c) {
  const width = c && typeof c.width === 'string' ? c.width.trim() : (c && typeof c.width === 'number' ? c.width + 'px' : '')
  if (!width || width === 'auto') return {}
  return String(c.flexGrow) === '0'
    ? { width, minWidth: width, maxWidth: width }
    : { width, minWidth: width }
}

/**
 * DEFAULT COLUMN SIZING — the rule for a column that declares no width (the same rule the web
 * renderer applies, libs/mateu columnSizing.ts):
 *  - COMPACT columns FIT their content and do not grow: identifiers, numbers, amounts, dates and
 *    times, booleans, statuses, enums (a column with value labels), row actions and buttons;
 *  - TEXT columns (string, primary, anything else) GROW and share what is left, each by its
 *    weight: flexGrow when it declares one, else `weight`, else 1 (`weight: 2` grows twice as much);
 *  - a declared width (+ flexGrow) wins as before (columnWidthOf), and a declared flexGrow without a
 *    width picks the behaviour: "0" fits the content, N grows with weight N.
 * The table then uses oj-table's `layout="fixed"` (tableLayout), which honours the weights, fills
 * the available width and scrolls horizontally when the columns' minimums do not fit.
 * 'fixed' does not measure the cells, so a compact column's width is ESTIMATED from what its header,
 * cells (the page that arrived) and total paint (textWidth.mjs).
 */
const COMPACT_DATA_TYPES = ['integer', 'number', 'double', 'decimal', 'long', 'float', 'money', 'bool', 'boolean',
  'status', 'date', 'time', 'dateTime', 'dateRange', 'range', 'action', 'actionGroup', 'menu']
const COMPACT_STEREOTYPES = ['money', 'button', 'toggle', 'checkbox', 'badge', 'stars', 'color', 'numberRange', 'dateRange']
export function isCompactColumn(c) {
  if (!c) return false
  if (c.identifier) return true
  if (c.dataType && COMPACT_DATA_TYPES.indexOf(c.dataType) >= 0) return true
  if (c.stereotype && COMPACT_STEREOTYPES.indexOf(c.stereotype) >= 0) return true
  return !!(c.valueLabels && Object.keys(c.valueLabels).length)
}

/** The flexGrow a column declares as a number (null when it declares none). */
function declaredFlexGrow(c) {
  if (!c || c.flexGrow == null || c.flexGrow === '') return null
  const n = parseFloat(c.flexGrow)
  return isNaN(n) || n < 0 ? null : n
}


// paddings measured on the Redwood table (list display): header 16 + 8 and a 24px sort icon (app.css; on
// every sortable header: oj-table offers sorting on all but the disabled ones), cell 16 + 16; a
// status badge (13.7px) adds 12 + 12, a small button 12 + 12 and its margin. withSlack covers the
// estimate's error (a few %): too narrow clips, too wide only costs a few px
const HEADER_PAD = 24
const SORT_ICON = 24
const CELL_PAD = 32
const BADGE_PAD = 24
const BUTTON_PAD = 28
const MENU_BUTTON = 38
// the row actions' cell has less padding than a data one (app.css .mateu-actions-cell)
const ACTIONS_PAD = 10
const COMPACT_MIN = 56
const COMPACT_MAX = 400
const WHOLE_MAX = 640
// how wide a text's content may ask to be
const TEXT_MAX = 320
const TEXT_MIN = 88
// a growing column never starts narrower than this (a longer header needs its own width): 120 with the
// page margins pushed the last of nine columns off a 1440px screen with the menu docked
const GROW_MIN = 96
// an in-cell editor needs room for its input
const EDITOR_MIN = 128

/** What a cell paints, as text: a badge's message, a clipped cell's text, a primary cell's title… */
function cellTextOf(v) {
  if (v == null) return ''
  if (typeof v !== 'object') return String(v)
  return String(v.message || v.text || v.title || v.label || v.type || '')
}

/** The estimated width (px) of a column's CONTENT: header, the cells of the page and its total. */
function contentPxOf(c, rows, field, footerText) {
  const actions = c.dataType === 'actionGroup'
  const header = HEADER_PAD + textPx(c.label || (actions ? '' : c.id), 'header') + (actions ? 0 : SORT_ICON)
  let cells = 0
  for (const row of (rows || []).slice(0, 100)) {
    let w
    if (actions) {
      const buttons = (row[c.id] && row[c.id].actions) || []
      // two or more are one ⋮ (rowActionsCellOf)
      if (buttons.length > 1) { cells = Math.max(cells, MENU_BUTTON); continue }
      w = buttons.reduce((sum, a) => sum + textPx(a.label || a.methodNameInCrud, 'button') + BUTTON_PAD, 0)
    } else if (c.dataType === 'status') {
      const text = cellTextOf(row[field])
      w = text ? textPx(text, 'badge') + BADGE_PAD : 0
    } else if (c.stereotype === 'button') {
      w = textPx(c.text || cellTextOf(row[field]), 'button') + BUTTON_PAD
    } else {
      w = textPx(cellTextOf(row[field]), 'cell')
    }
    if (w > cells) cells = w
  }
  const footer = footerText ? textPx(footerText, 'header') : 0
  if (actions) return { header: 0, cells: ACTIONS_PAD + cells }
  return { header, cells: CELL_PAD + Math.max(cells, footer) }
}

/**
 * How a column is sized: { kind, def, px }. kind 'declared' = its own width (columnWidthOf, as
 * before); 'fit' = a compact column at its content width (def.width, px); 'grow' = a text column
 * that grows by its weight from a minimum (def.minWidth + def.weight). `def` are oj-table keys.
 */
export function columnSizingOf(c, rows, field, footerText) {
  const declared = columnWidthOf(c)
  if (declared.width) return { kind: 'declared', def: declared }
  const grow = declaredFlexGrow(c)
  const { header, cells } = contentPxOf(c, rows, field || c.id, footerText)
  if (grow === 0 || (grow == null && isCompactColumn(c))) {
    let px = c.dataType === 'actionGroup' ? Math.ceil(cells) : withSlack(Math.max(header, cells))
    if (c.editable) px = Math.max(px, EDITOR_MIN + CELL_PAD)
    // figures, dates and badges are never cut: half a value reads as another value
    px = Math.min(isWholeColumn(c) ? WHOLE_MAX : COMPACT_MAX, Math.max(c.dataType === 'actionGroup' ? 0 : COMPACT_MIN, px))
    return { kind: 'fit', px, def: { width: px + 'px' } }
  }
  const weight = grow != null ? grow : (typeof c.weight === 'number' && c.weight > 0 ? c.weight : 1)
  // a text column starts from its HEADER, never from its values (the web renderer's rule,
  // libs columnSizing.ts): a long value used to push its minimum to 240px, and nine columns ran off
  // the card — now it is cut with an ellipsis (clipCellRows) and its tooltip has it all
  let min = Math.max(GROW_MIN, withSlack(header))
  if (c.editable) min = Math.max(min, 2 * EDITOR_MIN)
  return { kind: 'grow', px: min, def: { minWidth: min + 'px', weight } }
}

/**
 * The last step, on the columns ACTUALLY painted (after the user's column preferences): the
 * growing columns' weights are normalised (oj-table reads any weight below 1 as 1, so 0.5 vs 1
 * becomes 1 vs 2) and, when NO column grows, the compact ones share the width instead of leaving
 * a gap: each from its content width, in proportion to it. `fitColumns` = id → px of the compact
 * defaults.
 */
export function finishColumnSizing(columns, fitColumns) {
  const fits = fitColumns || {}
  const growing = columns.filter((d) => typeof d.weight === 'number')
  if (!growing.length) {
    const fitted = columns.filter((d) => fits[d.id] != null).map((d) => fits[d.id])
    if (!fitted.length) return columns
    const least = Math.min(...fitted)
    return columns.map((d) => {
      if (fits[d.id] == null) return d
      const { width, ...rest } = d
      return { ...rest, minWidth: fits[d.id] + 'px', weight: Math.round((fits[d.id] / least) * 100) / 100 }
    })
  }
  const least = Math.min(...growing.map((d) => d.weight))
  if (least >= 1 || least <= 0) return columns
  return columns.map((d) => typeof d.weight === 'number' ? { ...d, weight: Math.round((d.weight / least) * 100) / 100 } : d)
}

/** A column whose value makes no sense in part: anything compact but a code (an identifier). */
export function isWholeColumn(c) {
  return !!c && isCompactColumn({ ...c, identifier: false })
}

/**
 * What each column needs, for columnFit.mjs: id → {kind, min, ideal, weight}. 'whole' = its content,
 * always; 'identity' = the column that says which row it is (the identifier, else the primary one,
 * else the first text); 'text' = from its header to its content. null when a declared width is not
 * in px or rem: the table keeps its own sizing.
 */
export function columnFitOf(cols, sizings, rows, fields) {
  const texts = cols.filter((c) => sizings[c.id].kind !== 'declared' && !isWholeColumn(c))
  const identity = texts.find((c) => c.identifier) || texts.find((c) => c.stereotype === 'primary') || texts[0]
  const out = {}
  for (const c of cols) {
    const s = sizings[c.id]
    if (s.kind === 'declared') {
      const m = /^([\d.]+)(px|rem)$/.exec(String(s.def.width))
      if (!m) return null
      const px = Math.round(parseFloat(m[1]) * (m[2] === 'rem' ? 16 : 1))
      out[c.id] = { kind: 'declared', min: px, ideal: px }
      continue
    }
    let min = s.kind === 'fit' ? s.px : parseInt(s.def.minWidth, 10)
    if (isWholeColumn(c) && s.kind === 'fit') { out[c.id] = { kind: 'whole', min, ideal: min }; continue }
    const { header, cells } = contentPxOf(c, rows, fields[c.id] || c.id)
    // a short header's column may be narrower than the first paint's minimum
    if (s.kind === 'grow' && !c.editable) min = Math.max(TEXT_MIN, withSlack(header))
    const ideal = Math.max(min, Math.min(TEXT_MAX, withSlack(cells)))
    out[c.id] = { kind: c === identity ? 'identity' : 'text', min, ideal, weight: s.def.weight || 1 }
  }
  return out
}

/** The columns WITHOUT the default sizing (only the widths they declare), for the tables that do
 *  not bind `tableLayout` — the search picker and the listing in an overlay keep oj-table's own
 *  content-based sizing in their narrower dialogs/drawers. */
export function withoutDefaultSizing(columns, listing) {
  const ids = (listing && listing.defaultSizedColumns) || []
  if (!ids.length) return columns
  return (columns || []).map((d) => {
    if (ids.indexOf(d.id) < 0) return d
    const { width, minWidth, maxWidth, weight, ...rest } = d
    return rest
  })
}

// a TEXT column with a fixed width (flexGrow 0) or with a tooltip: its cell is clipped with an ellipsis
// and the whole text (or that of the tooltipPath field) goes to the title
export function clipColumn(c) {
  return !c.editable && c.dataType !== 'actionGroup' && c.dataType !== 'status' && c.stereotype !== 'primary'
    && (!!c.tooltipPath || (!!columnWidthOf(c).maxWidth))
}

/** Each clippable column gets <id>__clipCell = {text, title, cls}: what the cell paints
 *  (VB CSP: the template cannot read a variable field of the row). The row stays intact. */
export function clipCellRows(rows, columns) {
  const cols = (columns || []).map((c) => c.metadata || c).filter(clipColumn)
  if (!cols.length) return rows
  const text = (v) => (v == null ? '' : (typeof v === 'object' ? (v.message || v.text || v.label || '') : String(v)))
  return rows.map((row) => {
    const out = { ...row }
    for (const c of cols) {
      const shown = text(valueLabelOf(c, row[c.id]))
      // tooltipPath to ANOTHER field (@Tooltip): a detail → the floating window; to itself (a fixed
      // width that clips): the whole text in the usual title
      const tip = c.tooltipPath && c.tooltipPath !== c.id ? text(row[c.tooltipPath]) : ''
      // only the fixed-width column is clipped; with tooltipPath and no width, the text stays whole
      // with @Tooltip(another field) the detail shows in the floating window (hover.mjs), not in the
      // browser's title: several lines and Redwood style; without it, the title shows what is clipped
      out[c.id + CLIP_CELL_SUFFIX] = { text: shown, title: tip ? '' : shown, hover: tip, cls: columnWidthOf(c).maxWidth ? 'mateu-cell-clip' : '' }
    }
    return out
  })
}

/** The cell of each primary column: {title, caption, leading} (empty if none). */
const badgeOf = (row, column) => {
  const badge = statusBadgeRows([row], [column])[0][column.id]
  return badge && typeof badge === 'object' && badge.message ? { message: badge.message, badgeClass: badge.badgeClass } : null
}
export function primaryCellRows(rows, columns) {
  const cols = (columns || []).map((c) => c.metadata || c).filter((c) => c.stereotype === 'primary')
  if (!cols.length) return rows
  const text = (v) => (v == null ? '' : String(v))
  return rows.map((row) => {
    const out = { ...row }
    for (const c of cols) {
      out[c.id + PRIMARY_CELL_SUFFIX] = {
        title: text(valueLabelOf(c, row[c.id])),
        caption: c.captionPath ? text(row[c.captionPath]) : '',
        leading: c.leadingPath ? text(row[c.leadingPath]) : '',
        ...(c.badgeColumn ? { badge: badgeOf(row, c.badgeColumn) } : {}),
      }
    }
    return out
  })
}

// Lifecycle words a REST API commonly answers with, by the badge they read as (the web's
// statusColumnRenderer): upper-cased, separators folded to `_`.
const STATUS_SUCCESS_WORDS = ['AVAILABLE', 'ACTIVE', 'RUNNING', 'SUCCEEDED', 'SUCCESS', 'OK', 'ENABLED',
  'READY', 'HEALTHY', 'COMPLETED', 'DONE', 'ATTACHED', 'UP']
const STATUS_WARNING_WORDS = ['PROVISIONING', 'UPDATING', 'PENDING', 'STARTING', 'STOPPING', 'IN_PROGRESS',
  'TERMINATING', 'DELETING', 'CREATING', 'MOVING', 'WAITING', 'ACCEPTED', 'WARNING', 'DEGRADED', 'RESTORING', 'SCALING']
const STATUS_DANGER_WORDS = ['FAILED', 'TERMINATED', 'ERROR', 'DELETED', 'STOPPED', 'DISABLED', 'UNHEALTHY',
  'DOWN', 'CANCELED', 'CANCELLED', 'REJECTED', 'INACTIVE']

/** A tone name (`success | warning | danger | error | info | neutral`) as a status type. */
export function statusTypeOfTone(tone) {
  switch (String(tone == null ? '' : tone).trim().toLowerCase()) {
    case 'success': return 'SUCCESS'
    case 'warning': return 'WARNING'
    case 'danger': case 'error': return 'DANGER'
    case 'info': return 'INFO'
    case 'neutral': case 'none': return 'NONE'
  }
  return undefined
}

/**
 * The status type of a PLAIN cell value (a REST API answers `"SHIPPED"`, not `{type, message}`):
 * the column's declared tone for the value (GridColumn.tones, from a field type) wins over the
 * lifecycle-word heuristics; anything else is neutral.
 */
export function statusTypeOfValue(value, tones) {
  const message = String(value)
  const declared = tones ? (tones[message] != null ? tones[message] : tones[message.trim().toUpperCase()]) : undefined
  const toned = declared ? statusTypeOfTone(declared) : undefined
  if (toned) return toned
  const word = message.trim().toUpperCase().replace(/[\s-]+/g, '_')
  if (STATUS_SUCCESS_WORDS.indexOf(word) >= 0) return 'SUCCESS'
  if (STATUS_WARNING_WORDS.indexOf(word) >= 0) return 'WARNING'
  if (STATUS_DANGER_WORDS.indexOf(word) >= 0) return 'DANGER'
  return 'NONE'
}

/** A bare CONSTANT with no label, read as words — the server's enum humanizer ("IN_PROGRESS" → "In progress"). */
export function humanizeConstant(raw) {
  if (typeof raw !== 'string' || raw.length < 2 || !/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(raw)) return raw
  const words = raw.toLowerCase().replace(/_/g, ' ').replace(/([a-z])(\d)/g, '$1 $2')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

export function statusBadgeRows(rows, columns) {
  const statusCols = columns
    .map((col) => col.metadata || col)
    .filter((c) => c.dataType === 'status')
  if (!statusCols.length) return rows
  return rows.map((row) => {
    const out = { ...row }
    for (const c of statusCols) {
      const id = c.id
      const value = out[id]
      if (value && typeof value === 'object') {
        out[id] = { ...value, badgeClass: STATUS_BADGE[value.type] || STATUS_BADGE.NONE }
      } else if (value != null && value !== '') {
        // a plain word (a REST row): its badge by the declared tone or the word; `plain` lets
        // selectedRowsOf hand the row back as it arrived
        // the tone by the RAW value, the badge text by the column's label for it (an enum's);
        // `raw` is what selectedRowsOf hands back
        const type = statusTypeOfValue(value, c.tones)
        const shown = valueLabelOf(c, value)
        // no label for it: a bare constant still reads as words (OUT_OF_STOCK → "Out of stock")
        out[id] = { type, message: shown === value && typeof value === 'string' ? humanizeConstant(value) : String(shown), badgeClass: STATUS_BADGE[type] || STATUS_BADGE.NONE, plain: true, raw: value }
      }
    }
    return out
  })
}

/**
 * ALL the filters the listing declares, each one already resolved to the widget it gets.
 *
 * Before, only the option ones came out, and only the first: a listing with a boolean, a
 * lookup, an enum and two dates showed a strip of loose chips with the enum's values
 * —without even saying which field they were— and the other four filters did not exist for the
 * user. In the Vaadin renderer all five come out.
 *
 * The `kind` is PRECOMPUTED here because VB templates run under CSP and cannot
 * evaluate expressions; the resolution order is the same as the shared bar's
 * (range → multi → options → boolean → text), so that the same listing offers the
 * same in both renderers.
 */
export function filtersOf(ctx) {
  const found = []
  const walk = (node) => {
    if (!node || typeof node !== 'object') return
    for (const f of ((node.metadata || {}).filters) || []) {
      // a readOnly filter is the listing's SCOPE (the :id of the master that contains it, the
      // context of a @Subresource): the route sets it, it is not a condition the user removes
      if (f.readOnly) continue
      found.push(filterDescriptorOf(f, ctx && ctx.data))
    }
    ;(node.children || []).forEach(walk)
  }
  walk(ctx && ctx.tree)
  return found
}

export function filterDescriptorOf(f, data) {
  // a @Lookup filter gets its options through its search (search-<field>, bridge.loadLookups):
  // they arrive at data[field] like those of a form field
  const options = optionsOf(f, data).map((o) => ({ value: o.value, label: o.label || o.value }))
  // 'bool' is emitted by the Java server and 'boolean' by .NET
  const isBool = f.dataType === 'bool' || f.dataType === 'boolean'
    || f.stereotype === 'checkbox' || f.stereotype === 'toggle'
  const isNumeric = ['integer', 'decimal', 'number', 'money'].indexOf(f.dataType) >= 0
  let kind
  if (f.stereotype === 'dateRange' || f.stereotype === 'numberRange') kind = 'range'
  else if (f.stereotype === 'multiSelect') kind = 'multi'
  else if (options.length) kind = 'options'
  else if (isBool) kind = 'bool'
  else kind = 'text'
  return {
    fieldId: f.fieldId,
    label: f.label || f.fieldId,
    kind,
    options,
    // the <input> type of the 'range' and 'text' kinds (a date is awful to type as text)
    inputType: f.stereotype === 'dateRange'
      ? (f.dataType === 'dateTime' ? 'datetime-local' : 'date')
      : (f.stereotype === 'numberRange' || isNumeric) ? 'number' : 'text',
    isRange: kind === 'range',
    isMulti: kind === 'multi',
    isOptions: kind === 'options',
    isBool: kind === 'bool',
    isText: kind === 'text',
    fromKey: f.fieldId + '_from',
    toKey: f.fieldId + '_to',
    // FormFieldDto.mainFilter: a QUICK filter, drawn inline above the table (listingControls.mjs)
    mainFilter: f.mainFilter === true,
    foldsToChip: f.foldsToChip === true,
  }
}

/**
 * The filters as CHIPS: one per filter, applied or not.
 *
 * One per FILTER and not one per possible value, which is what was painted before: the eight
 * states of an enum came out as eight loose chips, without saying which field they were, and taking
 * the whole row the other four filters were meant to share. An unapplied chip opens its
 * editor; an applied one shows the value and is removed with the ✕.
 *
 * `keys` are the state keys that must be cleared to remove it — a range takes two, and
 * removing it halfway leaves the listing filtered by something no longer visible.
 */
export function filterChipsOf(filters, values) {
  const v = values || {}
  const chips = (filters || []).map((f) => {
    if (f.isRange) {
      const from = v[f.fromKey]
      const to = v[f.toKey]
      const applied = !isBlank(from) || !isBlank(to)
      const text = !applied ? ''
        : isBlank(from) ? '≤ ' + to
        : isBlank(to) ? '≥ ' + from
        : from + ' → ' + to
      return { fieldId: f.fieldId, label: f.label, text, applied, keys: [f.fromKey, f.toKey] }
    }
    const value = v[f.fieldId]
    const applied = !isBlank(value)
    let text = ''
    if (applied) {
      if (f.isMulti) {
        const selected = Array.isArray(value) ? value : String(value).split(',')
        text = selected.map((s) => labelOfOption(f, s)).join(', ')
      } else if (f.isBool) {
        text = (value === true || value === 'true') ? 'Yes' : 'No'
      } else if (f.isOptions) {
        text = labelOfOption(f, value)
      } else {
        text = String(value)
      }
    }
    return { fieldId: f.fieldId, label: f.label, text, applied, keys: [f.fieldId] }
  })
  // the selection by ids (?ids=…): only when applied — it is not a filter that is offered
  if (!declaresIds(filters) && !isBlank(v[IDS_PARAM])) {
    chips.unshift({ fieldId: IDS_PARAM, label: 'Ids', text: idsChipLabelOf(v[IDS_PARAM]), applied: true, keys: [IDS_PARAM] })
  }
  return chips
}

/**
 * The filters a route's query carries (`integration=MRU01&status=PROPOSED,APPROVED`) →
 * { field: value }. All the parameters, decoded (`+` is a space, as in a
 * form); empty ones do not filter, nor do the page and the sort. A multi-select takes the comma-separated list
 * (multiValuesOf), just as Vaadin writes it in the URL.
 */
/**
 * A requested navigation (route with or without ?query) versus the one on screen. `full` (route +
 * query) is what identifies it — the menu entry's id, the URL —; `filters` are
 * EXACTLY those of its query: none if it has none (going to /reservas from /reservas?vista=… removes the
 * filter). `same` = it is the one already there (the echo of the menu selection writeback): do not reload.
 */
export function navTargetOf(requested, currentFull) {
  const raw = String(requested || '')
  const q = raw.indexOf('?')
  const route = q >= 0 ? raw.slice(0, q) : raw
  const query = q >= 0 ? raw.slice(q + 1) : ''
  const full = query ? route + '?' + query : route
  // nothing loaded yet is no screen, not the home ('/')
  const same = currentFull ? sameScreenRoute(full, currentFull) : full === ''
  return { route, full, filters: queryFiltersOf(query), same }
}

export function queryFiltersOf(query) {
  const out = {}
  const text = String(query || '').replace(/^\?/, '')
  if (!text) return out
  for (const part of text.split('&')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    const decode = (v) => {
      try { return decodeURIComponent(v.replace(/\+/g, ' ')) } catch (e) { return v }
    }
    const key = decode(part.slice(0, eq))
    const value = decode(part.slice(eq + 1))
    if (key && value !== '' && !PAGING_PARAMS[key]) out[key] = value
  }
  return out
}

// the page and the sort also travel in a Vaadin listing's URL, but they are not filters
export const PAGING_PARAMS = { page: true, size: true, sort: true }

// ── Filters by URL: the declared ones, the free text and the selection by ids ─────────────────────
// Any declared filter of a listing is set from the URL with its field name (a range,
// with <field>_from / <field>_to; a multi-select, comma-separated). Plus two that nobody
// declares: the free text (`searchText`, or `q` as an alias when reading) and `ids`, the SELECTION — a
// concrete set of rows by their id (`?ids=4MBZS7,JXD3G6`), which the framework applies on the
// server to any listing. All of them come out as removable chips, and the URL reflects them.

/** The reserved filter of the selection by ids (the server applies it, no listing declares it). */
export const IDS_PARAM = 'ids'

export function idsTextsOf(lang) {
  const l = chromeLanguage(lang)
  return { few: chromeText('idsFew', null, l), many: (n) => chromeText('idsMany', { n }, l) }
}

/** The selection chip's caption: the ids if there are few (≤3), otherwise how many. */
export function idsChipLabelOf(ids, lang) {
  const list = multiValuesOf(ids)
  const texts = idsTextsOf(lang)
  return list.length <= 3 ? texts.few + list.join(', ') : texts.many(list.length)
}

/**
 * A query's filters (queryFiltersOf) split into the free text and the rest: `searchText`
 * (or its alias `q`, if searchText is absent) is what is searched, not a filter — it goes to the keyword chip.
 */
export function splitListingQuery(filters) {
  const values = Object.assign({}, filters || {})
  let searchText = ''
  if (!isBlank(values.searchText)) searchText = String(values.searchText)
  else if (!isBlank(values.q)) searchText = String(values.q)
  delete values.searchText
  delete values.q
  return { searchText, values }
}

/**
 * The query reflecting a listing's applied filters (without '?'): each value with its key, the
 * lists comma-separated (as Vaadin writes them), the free text as `searchText`. Commas
 * are left readable; the rest, encoded.
 */
export function listingQueryOf(values, searchText) {
  const enc = (s) => encodeURIComponent(String(s)).replace(/%2C/gi, ',')
  const parts = []
  const v = values || {}
  for (const key of Object.keys(v)) {
    const value = v[key]
    if (isBlank(value) || PAGING_PARAMS[key]) continue
    parts.push(enc(key) + '=' + enc(Array.isArray(value) ? value.join(',') : value))
  }
  const text = searchText == null ? '' : String(searchText).trim()
  if (text) parts.push('searchText=' + enc(text))
  return parts.join('&')
}

/** The FULL route (with its query) of a listing with those filters: what goes to the URL. With
 *  `paging` ({page, sort}) also the page (if not the first) and the sort, with the contract of
 *  Vaadin and the static bundle: `page=N`, `sort=field:ascending,other:descending` — so coming back from
 *  a record, reloading or sharing the link keeps the page and the sort, not just the filters. */
export function listingUrlOf(route, values, searchText, paging) {
  const bare = String(route || '').split('?')[0]
  const parts = []
  const query = listingQueryOf(values, searchText)
  if (query) parts.push(query)
  const page = paging && Number(paging.page)
  if (page > 0) parts.push('page=' + page)
  const sort = paging && Array.isArray(paging.sort)
    ? paging.sort.filter((x) => x && x.field && x.direction).map((x) => x.field + ':' + x.direction).join(',')
    : ''
  if (sort) parts.push('sort=' + encodeURIComponent(sort).replace(/%2C/gi, ',').replace(/%3A/gi, ':'))
  // the page size only when it differs from the listing's default (listingControls.mjs)
  const size = paging && paging.size ? pageSizeUrlParamOf(paging.size, paging.defaultSize) : null
  if (size) parts.push('size=' + size)
  return parts.length ? bare + '?' + parts.join('&') : bare
}

/** The page and sort a listing's query carries (`page=2&sort=name:descending`) →
 *  { page, sort: [{field, direction}] }; the first page and no sort if absent. A `size` the user
 *  picked (`size=50`) is there as `size` (listingControls.mjs). */
export function listingUrlPagingOf(query) {
  const out = { page: 0, sort: [] }
  for (const part of String(query || '').replace(/^\?/, '').split('&')) {
    const eq = part.indexOf('=')
    if (eq <= 0) continue
    let value = part.slice(eq + 1)
    try { value = decodeURIComponent(value.replace(/\+/g, ' ')) } catch (e) { /* as it came */ }
    const key = part.slice(0, eq)
    if (key === 'page') {
      const n = parseInt(value, 10)
      if (n > 0) out.page = n
    } else if (key === 'size') {
      // the user's pick the link carries (all digits, positive, clamped) — 0 = none
      const size = pageSizeOfUrlValue(value)
      if (size) out.size = size
    } else if (key === 'sort') {
      out.sort = value.split(',').map((x) => {
        const [field, written] = x.split(':')
        // the short spelling a hand-written or shared link uses (`name:asc`) reads like Vaadin's
        const direction = { asc: 'ascending', desc: 'descending' }[String(written).toLowerCase()]
          || String(written).toLowerCase()
        return field && (direction === 'ascending' || direction === 'descending') ? { field, direction } : null
      }).filter(Boolean)
    }
  }
  return out
}

/** A navigation's page, sort and size: the size the URL names becomes the user's pick for the
 *  listing it lands on (none named = the listing's own default again). */
export function navigationPagingOf(query) {
  const paging = listingUrlPagingOf(query)
  pickListingPageSize(paging.size)
  return paging
}

export const declaresIds = (filters) => (filters || []).some((f) => f && f.fieldId === IDS_PARAM)

/** The values of a multi-select, which arrive as a list or as a comma-separated string. */
export function multiValuesOf(value) {
  if (value == null) return []
  if (Array.isArray(value)) return value.map(String)
  const text = String(value).trim()
  return text === '' ? [] : text.split(',').map((s) => s.trim()).filter((s) => s)
}

// ── Filters INSIDE the search header ────────────────────────────────────────────
// The filters travel through the `smartFilters` API of oj-sp-smart-filter-search, not in a row
// of their own below: the component paints its header (title + search box + filters) and, at the bottom, the
// Redwood colour strip. A filter row OUTSIDE the component ended up on the other side of
// the strip, which then looked like a loose illustration in the middle of the page.
//
// The API covers all of Mateu's kinds, each one with the editor the component itself opens
// in its popup (an oj-dynamic-form fed by `filtersMetadata`):
//   - `suggestionFilters`: the UNAPPLIED filters — one chip per declared filter under the
//     search box; the component removes from there those already applied.
//   - `value`: the applied ones — chips INSIDE the search field, with their ✕; the free text
//     travels right there as `keyword` chips.
//   - `filtersMetadata`: an oj-dynamic JsonMetadataProvider, polymorphic by `filter` (the
//     fieldId): the editor of each filter's value.

export const KEYWORD_FILTER = 'keyword'
/**
 * The chip id (`filter`) of a field. A field named like a property Spectra probes in the editors'
 * metadata — `items`: the component asks getMetadata({propertyPath: 'items'}) to choose the edit
 * path — answered that probe, and EVERY filter's popup opened the `items` editor (an Orders listing
 * with an Items column: Status showed a number box, Date an empty popup). Those names get a suffix.
 */
const SMART_FILTER_RESERVED = ['items']
export const smartFilterIdOf = (fieldId) => (SMART_FILTER_RESERVED.includes(fieldId) ? fieldId + '__mateuFilter' : fieldId)
/** A boolean filter's two choices, in the interface's language. */
export const boolChoices = () => [{ value: 'true', label: chromeText('yes') }, { value: 'false', label: chromeText('no') }]

/** The editor of a filter's value, in oj-dynamic's vocabulary (what the popup opens). */
export function smartFilterValueMetadataOf(f) {
  const labelHint = f.label
  if (f.isRange) {
    // gte/lte oj-input-date (string) or oj-input-number (number): with that exact shape the
    // component recognises the range and paints the chip as a formatted "from - to"
    const numeric = f.inputType === 'number'
    const componentType = numeric ? 'oj-input-number'
      : f.inputType === 'datetime-local' ? 'oj-input-date-time' : 'oj-input-date'
    const type = numeric ? 'number' : 'string'
    // a date end writes and reads dates in the UI's locale (oj-dynamic builds the converter from
    // this description: module path + class + options), like every other date field
    const converter = numeric ? undefined : {
      path: 'ojs/ojconverter-datetime',
      name: 'IntlDateTimeConverter',
      options: dateConverterOptions(f.inputType === 'datetime-local' ? 'dateTime' : 'date'),
    }
    const end = (key) => ({ type, componentType, labelHint: chromeText(key), ...(converter ? { converter } : {}) })
    return {
      type: 'object',
      labelHint,
      properties: { gte: end('rangeFrom'), lte: end('rangeTo') },
    }
  }
  const options = (f.options || []).map((o) => ({ value: String(o.value), label: o.label }))
  if (f.isMulti) {
    return { type: 'array', items: { type: 'string' }, componentType: 'oj-checkboxset', labelHint, options }
  }
  if (f.isOptions) return { type: 'string', componentType: 'oj-select-single', labelHint, options }
  if (f.isBool) return { type: 'string', componentType: 'oj-select-single', labelHint, options: boolChoices() }
  if (f.inputType === 'number') return { type: 'number', componentType: 'oj-input-number', labelHint }
  return { type: 'string', componentType: 'oj-input-text', labelHint }
}

/**
 * Raw `filtersMetadata` (oj-dynamic JSON): polymorphic by `filter`, one type per declared
 * filter. The component queries it with getMetadataByDiscriminator('filter', fieldId).
 */
export function smartFiltersMetadataOf(filters) {
  const polymorphicTypes = {}
  for (const f of filters || []) {
    polymorphicTypes[smartFilterIdOf(f.fieldId)] = { type: 'object', properties: { value: smartFilterValueMetadataOf(f) } }
  }
  // the selection-by-ids chip can also open its editor: a text (comma-separated ids)
  if (!declaresIds(filters)) {
    polymorphicTypes[IDS_PARAM] = { type: 'object',
      properties: { value: { type: 'string', componentType: 'oj-input-text', labelHint: 'Ids' } } }
  }
  return {
    type: 'object',
    properties: { filter: { type: 'string' }, label: { type: 'string' } },
    discriminator: 'filter',
    polymorphicTypes,
  }
}

// Option filters carry `filterLabel` (the field name): the component puts the chosen option's
// label in `label` and the chip reads "Vista Llegadas hoy". A text or a range does NOT:
// with filterLabel the component shows the label instead of the typed value.
export const usesFilterLabel = (f) => f.isOptions || f.isMulti || f.isBool

/** The `suggestionFilters` chips: one per declared filter, without a value. */
export function smartFilterSuggestionsOf(filters) {
  return (filters || []).map((f) => {
    const chip = { filter: smartFilterIdOf(f.fieldId), label: f.label }
    if (usesFilterLabel(f)) chip.filterLabel = f.label
    // the popup form takes its fields from the value's keys: without them, a range
    // opens an empty popup
    if (f.isRange) chip.value = { gte: null, lte: null }
    return chip
  })
}

/** The component's `value` (the applied chips) from Mateu's state. */
export function smartFilterValueOf(filters, values, searchText) {
  const v = values || {}
  const out = []
  const text = searchText == null ? '' : String(searchText).trim()
  if (text) out.push({ filter: KEYWORD_FILTER, label: text, value: text })
  // the selection by ids: one more chip, removed like any other (no filterLabel: the caption
  // already says what it is)
  if (!declaresIds(filters) && !isBlank(v[IDS_PARAM])) {
    const ids = multiValuesOf(v[IDS_PARAM])
    if (ids.length) out.push({ filter: IDS_PARAM, label: idsChipLabelOf(ids), value: ids.join(',') })
  }
  for (const f of filters || []) {
    if (f.isRange) {
      const from = v[f.fromKey]
      const to = v[f.toKey]
      if (isBlank(from) && isBlank(to)) continue
      out.push({ filter: smartFilterIdOf(f.fieldId), label: f.label,
        value: { gte: isBlank(from) ? null : from, lte: isBlank(to) ? null : to } })
      continue
    }
    const value = v[f.fieldId]
    if (isBlank(value)) continue
    if (f.isMulti) {
      const selected = multiValuesOf(value)
      if (!selected.length) continue
      out.push({ filter: smartFilterIdOf(f.fieldId), label: labelOfOption(f, selected[0]), filterLabel: f.label, value: selected })
    } else if (f.isBool) {
      const bool = value === true || value === 'true' ? 'true' : 'false'
      out.push({ filter: smartFilterIdOf(f.fieldId), label: bool === 'true' ? 'Yes' : 'No', filterLabel: f.label, value: bool })
    } else if (f.isOptions) {
      out.push({ filter: smartFilterIdOf(f.fieldId), label: labelOfOption(f, value), filterLabel: f.label, value: String(value) })
    } else {
      out.push({ filter: smartFilterIdOf(f.fieldId), label: f.label, value })
    }
  }
  return out
}

/**
 * The reverse: the component's applied chips → the searched text (the keywords, in order) and
 * the filter values that travel in the componentState. A chip just taken from the
 * suggestions has no value yet: it does not filter until one is chosen in its popup.
 */
export function filterStateOfSmartFilters(filters, chips) {
  const byId = {}
  for (const f of filters || []) byId[smartFilterIdOf(f.fieldId)] = f
  const values = {}
  const keywords = []
  for (const chip of chips || []) {
    if (!chip) continue
    if (chip.filter === KEYWORD_FILTER) {
      if (!isBlank(chip.value)) keywords.push(String(chip.value))
      continue
    }
    if (chip.filter === IDS_PARAM && !byId[IDS_PARAM]) {
      const ids = multiValuesOf(chip.value)
      if (ids.length) values[IDS_PARAM] = ids.join(',')
      continue
    }
    const f = byId[chip.filter]
    if (!f) continue
    if (f.isRange) {
      const range = chip.value || {}
      if (!isBlank(range.gte)) values[f.fromKey] = range.gte
      if (!isBlank(range.lte)) values[f.toKey] = range.lte
    } else if (f.isMulti) {
      const selected = multiValuesOf(chip.value)
      if (selected.length) values[f.fieldId] = selected
    } else if (!isBlank(chip.value)) {
      values[f.fieldId] = chip.value
    }
  }
  return { searchText: keywords.join(' '), values }
}

/**
 * The suggestions that apply to a component fetch: out go those of already
 * applied filters (the criterion carries `{op:'$ne', value:{filters}}`) and, if there is text, those that do not
 * contain it. It is the contract of oj-sp's SuggestionFiltersDataProvider, which is REST; here the
 * suggestions are local.
 */
export function suggestionRowsFor(rows, criterion) {
  const parts = !criterion ? [] : criterion.criteria ? criterion.criteria : [criterion]
  let applied = []
  let text = ''
  for (const c of parts) {
    if (c && c.op === '$ne' && c.value && Array.isArray(c.value.filters)) applied = c.value.filters
    if (c && typeof c.text === 'string') text = c.text.trim().toLowerCase()
  }
  const taken = applied.map((a) => a && a.filter)
  return (rows || [])
    .filter((r) => taken.indexOf(r.filter) < 0)
    .filter((r) => !text || String(r.filterLabel || r.label).toLowerCase().indexOf(text) >= 0)
}

/** A DataProvider (the part oj-sp-smart-filters uses) over the local suggestions. */
export function suggestionFiltersProviderOf(rows) {
  const all = rows || []
  const block = (data, params) => ({
    done: true,
    value: { data, metadata: data.map((r) => ({ key: r.filter })), fetchParameters: params },
  })
  return {
    fetchFirst(params) {
      const data = suggestionRowsFor(all, params && params.filterCriterion)
      return { [Symbol.asyncIterator]: () => ({ next: () => Promise.resolve(block(data, params)) }) }
    },
    fetchByKeys(params) {
      const results = new Map()
      for (const key of (params && params.keys) || []) {
        const row = all.filter((r) => r.filter === key)[0]
        if (row) results.set(key, { data: row, metadata: { key } })
      }
      return Promise.resolve({ fetchParameters: params, results })
    },
    containsKeys(params) {
      const results = new Set()
      for (const key of (params && params.keys) || []) {
        if (all.some((r) => r.filter === key)) results.add(key)
      }
      return Promise.resolve({ containsParameters: params, results })
    },
    getCapability() { return null },
    getTotalSize() { return Promise.resolve(all.length) },
    isEmpty() { return all.length ? 'no' : 'yes' },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true },
  }
}

/**
 * The rows of the search box's DROPDOWN (the `suggestions` property of oj-sp-smart-filters, a
 * SmartSuggestionChipsDataProvider): one per declared filter, each with its chip. On entering
 * the field the component opens them in its popup under the box; choosing one applies that filter and, since
 * it is a complex chip, opens its editor (oj-dynamic, filtersMetadata) — the same editor as the chips.
 * `category: 'suggestion'` is the component's box icon (the others are history and text).
 */
export function smartFilterDropdownRowsOf(filters) {
  return smartFilterSuggestionsOf(filters).map((chip) => ({ id: chip.filter, category: 'suggestion', chips: [chip] }))
}

/** The dropdown rows that apply: out go the already applied filters and, if there is text, those that do not contain it. */
export function dropdownRowsFor(rows, criterion) {
  const parts = !criterion ? [] : criterion.criteria ? criterion.criteria : [criterion]
  let applied = []
  let text = ''
  for (const c of parts) {
    if (c && c.op === '$ne' && c.value && Array.isArray(c.value.filters)) applied = c.value.filters
    if (c && typeof c.text === 'string') text = c.text.trim().toLowerCase()
  }
  const taken = applied.map((a) => a && a.filter)
  return (rows || [])
    .filter((r) => taken.indexOf(r.id) < 0)
    .filter((r) => !text || r.chips.some((chip) => String(chip.filterLabel || chip.label).toLowerCase().indexOf(text) >= 0))
}

/** A DataProvider (what the search box's popup uses) over the dropdown's local rows. */
export function suggestionsProviderOf(rows) {
  const all = rows || []
  return {
    // like a JET ArrayDataProvider: one block with the rows (done: false) and then the empty
    // end (done: true). A single block already «done» paints fine on the first fetch, but on
    // refiltering the popup's oj-list-view kept the previous rows with the new data
    fetchFirst(params) {
      const data = dropdownRowsFor(all, params && params.filterCriterion)
      return {
        [Symbol.asyncIterator]: () => {
          let sent = false
          return {
            next: () => {
              const rowsNow = sent ? [] : data
              const done = sent
              sent = true
              return Promise.resolve({ done, value: { data: rowsNow, metadata: rowsNow.map((r) => ({ key: r.id })), fetchParameters: params } })
            },
          }
        },
      }
    },
    fetchByKeys(params) {
      const results = new Map()
      for (const key of (params && params.keys) || []) {
        const row = all.filter((r) => r.id === key)[0]
        if (row) results.set(key, { data: row, metadata: { key } })
      }
      return Promise.resolve({ fetchParameters: params, results })
    },
    containsKeys(params) {
      const results = new Set()
      for (const key of (params && params.keys) || []) {
        if (all.some((r) => r.id === key)) results.add(key)
      }
      return Promise.resolve({ containsParameters: params, results })
    },
    fetchByOffset(params) {
      const data = dropdownRowsFor(all, params && params.filterCriterion)
      const offset = (params && params.offset) || 0
      const size = params && params.size > 0 ? params.size : data.length
      const slice = data.slice(offset, offset + size)
      return Promise.resolve({
        done: offset + size >= data.length,
        fetchParameters: params,
        results: slice.map((r) => ({ data: r, metadata: { key: r.id } })),
      })
    },
    // the filtering is done by the provider itself (text + applied): the component's
    // ListDataProviderView passes it through as is
    getCapability(name) { return name === 'filter' ? { operators: ['$and', '$ne'], textFilter: {} } : null },
    // the total depends on the filter: «unknown» (-1). With that of all the rows, the popup's
    // oj-list-view painted «Business key» six times when typing «busi»
    getTotalSize() { return Promise.resolve(-1) },
    isEmpty() { return all.length ? 'no' : 'yes' },
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() { return true },
  }
}

// oj-dynamic's JsonMetadataProvider: the AMD module sets it (the core does not depend on JET)
export let metadataProviderFactory = null
export function setMetadataProviderFactory(factory) { metadataProviderFactory = factory }

/**
 * The WHOLE `smart-filters` configuration for a listing: the filters dropdown, the
 * applied ones and each filter's editor. Without declared filters, only the text search box.
 *
 * Unapplied filters are offered in the DROPDOWN the search box opens on entering it
 * (`suggestions`), not as a row of buttons under the box (`suggestionFilters`, what there was
 * since 8af850e63): the listing's search box is once again a box with its filters menu.
 */
export async function smartFiltersOf(filters, values, searchText) {
  const config = { askHint: chromeText('search'), value: smartFilterValueOf(filters, values, searchText) }
  const hasIds = !isBlank((values || {})[IDS_PARAM])
  if ((!filters || !filters.length) && !hasIds) return config
  // without declared filters but with selection by ids: the chip needs its metadata, not suggestions
  if (filters && filters.length) {
    config.suggestions = suggestionsProviderOf(smartFilterDropdownRowsOf(filters))
  }
  if (metadataProviderFactory) {
    config.filtersMetadata = await metadataProviderFactory(smartFiltersMetadataOf(filters))
  }
  return config
}

export function labelOfOption(filter, value) {
  const hit = (filter.options || []).filter((o) => String(o.value) === String(value))[0]
  return hit ? hit.label : String(value)
}

export function isBlank(value) {
  if (value == null) return true
  if (Array.isArray(value)) return value.length === 0
  return String(value).trim() === ''
}

// ── cells by value and by rule, span grouping, summary band (back-office wave 1 §2/§3) ─────────
// The rules themselves live in cellRules.mjs (pinned by conformance/client/tone-rules.json and
// group-span.json); here they are laid on the listing's rows, precomputed (VB CSP).

/** The cell a column with icons / tone rules reads: {text, title, cls, hasIcon, iconCls, label}. */
export const TONE_CELL_SUFFIX = '__toneCell'
/** The cell a parent column of a span grouping reads: its painted value, or blank on a group's inner rows. */
export const SPAN_CELL_SUFFIX = '__spanCell'

const hasCellIcons = (c) => !!(c && c.icons && typeof c.icons === 'object' && Object.keys(c.icons).length)
const hasToneRules = (c) => !!(c && Array.isArray(c.toneWhen) && c.toneWhen.length)

/** Whether a column paints its cells through <id>__toneCell / a toned badge (not an editor, a row-action or a primary cell). */
export function toneCellColumn(c) {
  return !!c && (hasCellIcons(c) || hasToneRules(c)) && !c.editable && c.dataType !== 'actionGroup' && c.stereotype !== 'primary'
}

/**
 * Lays the cell rules on the rows: a status column without icons keeps its badge, in the rule's tone
 * when one holds; any other ruled column gets <id>__toneCell — the icon by value (its tone's colour,
 * the label as accessible name and tooltip) or the text it would paint, in the tone's colour (the
 * value stays readable: never colour alone). `raw` = the rows as they arrived, index-aligned.
 */
export function cellRuleRows(rows, raw, columns) {
  const cols = (columns || []).map((col) => col.metadata || col).filter(toneCellColumn)
  if (!cols.length) return rows
  const text = (v) => (v == null ? '' : (typeof v === 'object' ? String(v.message || v.text || v.label || '') : String(v)))
  return rows.map((row, i) => {
    const arrived = (raw && raw[i]) || row
    const out = { ...row }
    for (const c of cols) {
      const tone = cellToneOf(c, arrived)
      const icon = cellIconOf(c, arrived)
      const painted = out[c.id]
      if (c.dataType === 'status' && !hasCellIcons(c)) {
        if (tone && painted && typeof painted === 'object') out[c.id] = { ...painted, badgeClass: STATUS_BADGE[statusTypeOfTone(tone)] || STATUS_BADGE.NONE }
        continue
      }
      const clip = columnWidthOf(c).maxWidth ? ' mateu-cell-clip' : ''
      if (icon) {
        out[c.id + TONE_CELL_SUFFIX] = {
          text: '', title: icon.label, label: icon.label, hasIcon: true, cls: '',
          iconCls: 'mateu-cell-icon ' + (iconClassOf(icon.icon) || '') + (icon.tone ? ' ' + cellIconToneClassOf(icon.tone) : ''),
        }
      } else if (c.dataType === 'status') {
        // a status column that draws icons for SOME values: the others keep their badge
        const badge = painted && typeof painted === 'object' ? painted : null
        out[c.id + TONE_CELL_SUFFIX] = {
          text: badge ? String(badge.message == null ? '' : badge.message) : text(painted), title: '', label: '', hasIcon: false, iconCls: '',
          cls: badge ? (tone ? STATUS_BADGE[statusTypeOfTone(tone)] || STATUS_BADGE.NONE : badge.badgeClass || '') : '',
        }
      } else {
        const shown = text(valueLabelOf(c, arrived[c.id]))
        out[c.id + TONE_CELL_SUFFIX] = { text: shown, title: clip ? shown : '', label: '', hasIcon: false, iconCls: '', cls: (cellToneClassOf(tone) + clip).trim() }
      }
    }
    return out
  })
}

/** Each row's tone (_tone): the first rowToneWhen rule that holds, else @RowStatus; `raw` index-aligned. */
export function ruleToneRows(rows, raw, md) {
  if (!md || (!md.rowStatusField && !(Array.isArray(md.rowToneWhen) && md.rowToneWhen.length))) return rows
  return rows.map((r, i) => {
    const tone = rowToneByRulesOf(md, (raw && raw[i]) || r)
    return tone ? { ...r, _tone: tone } : r
  })
}

/** SPAN GROUPING: <id>__spanCell = the field's painted value on a group's first row, blank on the
 *  others; `_groupStart` marks a group's first row but the page's first (its stronger top rule). */
export function spanCellRows(rows, marks, fields) {
  if (!marks) return rows
  const ids = Object.keys(fields || {})
  return rows.map((row, i) => {
    const m = marks[i] || { start: true, blank: [] }
    const out = { ...row }
    for (const id of ids) out[id + SPAN_CELL_SUFFIX] = m.blank.indexOf(id) >= 0 ? '' : row[fields[id]]
    if (m.start && i > 0) out._groupStart = true
    return out
  })
}

/** The summary band's projection: {summary, hasSummary, summaryTop, summaryBottom, summaryLabel}. */
export function summaryProjectionOf(loaded, md, lang) {
  const band = summaryBandOf(loaded && loaded.summary)
  const bottom = !!md && md.summaryPosition === 'bottom'
  return {
    summary: band || { lines: [] },
    hasSummary: !!band,
    summaryTop: !!band && !bottom,
    summaryBottom: !!band && bottom,
    summaryLabel: chromeText('listingSummary', null, chromeLanguage(lang)),
  }
}
