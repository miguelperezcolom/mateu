import { bodyRepeatsBar } from '../core/barTitle';
import { uiLocale } from '../core/money';
import { pagingTexts } from '../core/pagingTexts';
import { appendRowsPage } from '../core/infiniteListing';
import { nextRowsPage } from '../shared/mateuLib';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, findNodeHandle, FlatList, Modal, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { collectionKeyOf, pageOfRows, queryAsksMore, rowIdOf, sessionMemory } from '../core/collectionMemory';
import { pageReplayOf } from '../core/collectionPages';
import { Image } from './BackendImage';
import { TouchableOpacity } from '../ui/Touchable';
import { Text, TextInput } from '../ui/Text';
import { buttonActionId, effectiveListingLayout, loadFailureMessage, rowCheckboxLabel } from '../core/uxRules';
import { splitCreateAction } from '../core/phoneLayout';
import { canMove, dropOn, moveToLabel, zoneLabel, type MountedDropZone } from './dragDrop';
import { DraggableRow, useRowDrag } from './RowDrag';
import { useViewController } from './MateuViewHost';
import { SavedView, conditionsOf, layoutOf, layoutValuesOf, reconcileView, staleViewText } from './savedViews';
import { moveColumn, orderColumns } from './columnPrefs';
import { listingScopeOf } from './persistedScopes';
import { GRID_LAYOUT_ICONS, activeGridLayoutOf, gridLayoutChoicesOf, gridLayoutForView, gridLayoutName, gridLayoutOfView, gridLayoutTexts } from './gridLayouts';
import { interpolate, interpolateUrl } from '../core/expressions';
import { fetchExternalJson, getByPath, mapItemsToRows, restSourceCallOf } from '../core/restFetch';
import { useScrollEnd, FIT_CONTENT, useBarTitle, useFitsContent, useInsideVerticalScroll, usePageShowsToolbar } from './ScrollContext';
import { routeQueryOf } from '../core/componentContext';
import { restListingPage } from '../core/restListing';
import { DateField } from './DateField';
import { FormFieldRenderer, GridRowForm } from './FormFieldRenderer';
import { dense, theme, themed } from '../theme';
import { Button as PaperButton, Card, Chip, Dialog, FAB, IconButton, Portal, Searchbar, Text as PaperText, TextInput as PaperTextInput, TouchableRipple } from 'react-native-paper';
import { MateuButton, MIcon, SelectBox, StatusChip } from '../ui/controls';
import { notSyncedOf } from '../offline/offlineTexts';
import {
  AggregatableColumn,
  buildAggregateFooters,
  formatAggregateValue,
  GroupRow,
  groupLabelColumnId,
  groupRowCellText,
  interleaveGroupRows,
  isGroupRow,
  ListingData,
} from '../core/listingGroups';
import { buttonA11y, toggleA11y } from '../a11y/a11y';
import { cellTooltipText } from './hoverDetails';
import { ComponentRenderer } from './ComponentRenderer';
import { showsPreSearch } from './patternGaps';
import { cellText, rowCellText } from './cellText';
import { useButtonPress } from './useButtonPress';
import { ActionToolbar } from './ToolbarButton';
import { RowActionsButton } from './RowActionsButton';
import { actionScopeOf } from '../core/actionMenus';
import { rowOpenLabel, rowOpenOf, rowPressOf, rowRouteFields } from '../core/rowOpen';
import { carriesListingRows, isSelectedRow, ownListingData, rowOpens, treeChildrenOf, withoutChildren } from '../core/datasetTree';
import { openExternal } from './openExternal';
import { extractPage,
  activeFilterCount,
  allRowsSelected,
  applySearchToState,
  columnDefsOf,
  emptyStateOf,
  extractListing,
  withoutConditions,
  firstRowAction as firstRowActionOf,
  actionColumnIdsOf,
  cardLayoutOf,
  isImageColumn,
  lineColumnOf,
  listColumns,
  listRowModel,
  pictureUrlOf,
  nextSort,
  normalizeCrudData,
  pagingOf,
  rowToneOf,
  spanDisplayOf,
  sortMark as sortMarkOf,
  toggledSelection,
  type SortState,
} from './crudListing';
import { flattenColumnGroups } from './columnGroups';
import { asksForBulkBar, splitBulkToolbar } from '../core/bulkBar';
import { BulkBar } from './BulkBar';
import { materialIconOf } from '../ui/wireIcons';
import { CellValue, SummaryBand, groupStartStyle, rowToneStyle } from './ListingCell';
import { summaryAtBottom, summaryLinesOf } from '../core/listingSummary';
import { splitFilters, valuesOf } from '../core/listingControls';
import { isMultiLine, linePairTitle, rowLines, splitLines } from '../core/listingLines';

interface FilterFieldMeta {
  fieldId: string;
  label?: string;
  dataType?: string;
  stereotype?: string;
  options?: { value: string; label: string }[];
}

interface ColumnMeta {
  id?: string;
  fieldId?: string;
  label?: string;
  metadata?: { id?: string; label?: string };
}

interface ButtonDto {
  id?: string;
  actionId?: string;
  label?: string;
  buttonStyle?: string;
  color?: string | null;
  disabled?: boolean;
}

interface Props {
  component: Record<string, unknown>;
  metadata: Record<string, unknown>;
  state: Record<string, unknown>;
  data: unknown;
}

// The selection checkbox (src/ui/controls SelectBox). RN-04: a SIBLING of the row's own touchable —
// an accessible container swallows its children for VoiceOver/TalkBack, so a nested checkbox could
// never be reached — announced as a checkbox with its state and the row it selects.

/** The data a row route reads: the listing's own over the view's (which carries `_routeParams`). */
function rowRouteDataOf(own: unknown, view: unknown): Record<string, unknown> {
  const asDict = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
  return { ...asDict(view), ...asDict(own) };
}

export function CrudRenderer({ component, metadata, state, data }: Props) {
  const fits = useFitsContent();
  const controller = useViewController();
  const nestedInScroll = useInsideVerticalScroll();

  // the shell's bar already names the screen (RN-22): the listing does not say it twice
  const barTitle = useBarTitle();
  const declaredTitle = (metadata['title'] as string) ?? '';
  const title = bodyRepeatsBar(declaredTitle, barTitle) ? '' : declaredTitle;
  const subtitle = (metadata['subtitle'] as string) ?? '';
  const searchable = Boolean(metadata['searchable']);
  // a column group (GridGroupColumn) becomes its columns, headed "Group · Column" (columnGroups.ts)
  const columns = flattenColumnGroups((metadata['columns'] as ColumnMeta[]) ?? []);
  // The listing's create action (`new`) is its screen's primary action: a Material extended FAB
  // ("+ New") instead of one more pill in the action row; the other toolbar buttons stay there.
  // a routed listing's toolbar is shown by its page (the web's rule): not twice
  const pageShowsToolbar = usePageShowsToolbar();
  // a listing that asks for a bulk bar (§4) draws its selection actions there, even when its page
  // shows the rest of its toolbar
  const { toolbar: plainToolbar, bulk: bulkButtons } = splitBulkToolbar(((metadata['toolbar'] as ButtonDto[]) ?? []) as unknown as Record<string, unknown>[], asksForBulkBar(metadata));
  const { create: createButton, rest: toolbar } = splitCreateAction(pageShowsToolbar ? [] : (plainToolbar as unknown as ButtonDto[]));
  // the FAB floats above the pagination bar (measured), the list scrolls clear of it
  const [paginationHeight, setPaginationHeight] = useState(0);
  const fabClearance = createButton ? { paddingBottom: CREATE_FAB_CLEARANCE } : undefined;

  // Bulk row selection (Crud.rowsSelectionEnabled): the selected ROW OBJECTS live in the
  // component state under crud_selected_items so they travel with every dispatched action
  // (the web's mateu-table-crud contract). A new result set clears the selection.
  // @DragRows: rows can be dragged onto a DropZone — a long press lifts a row (or the selection it
  // belongs to); the "Move to…" picker of the zones on screen accepting the type does the same over
  // the selected rows (see dragDrop.ts / RowDrag.tsx), so selection turns on too.
  const dragType = (metadata['dragType'] as string | null | undefined) ?? null;
  const rowsSelectionEnabled = metadata['rowsSelectionEnabled'] === true || !!dragType || bulkButtons.length > 0;
  const [moveOpen, setMoveOpen] = useState(false);
  const [dropZones, setDropZones] = useState<MountedDropZone[]>([]);
  useEffect(() => {
    if (!dragType) return;
    // the registry also speaks during a drag (the zone under the finger): only a changed set of
    // zones re-renders the listing, or every hover would repaint every row under the finger
    const refresh = () => setDropZones((before) => {
      const now = controller.session.dropZones.zonesAccepting(dragType);
      return now.length === before.length && now.every((z, i) => z === before[i]) ? before : now;
    });
    refresh();
    return controller.session.dropZones.subscribe(refresh);
  }, [dragType]);
  const [selectedRows, setSelectedRows] = useState<Record<string, unknown>[]>([]);
  const syncSelection = (next: Record<string, unknown>[]) => {
    setSelectedRows(next);
    controller.currentComponentState['crud_selected_items'] = next;
  };

  // Live listing data: seeded from the initial fragment, refreshed by every data-only
  // fragment (search/pagination responses) through the registered data handler.
  // the listing's own rows in the page's data (`data[<id>]` — a collection-detail page pushes
  // them), else the data as it came; a re-render carrying this listing's rows again brings fresh ones
  const listingId = (component['id'] as string) || 'crud';
  const [liveData, setLiveData] = useState<unknown>(() => ownListingData(data, listingId));
  useEffect(() => {
    if (carriesListingRows(data, listingId)) setLiveData(normalizeCrudData(ownListingData(data, listingId)));
  }, [data, listingId]);
  // CrudlDto.preSearch: shown in place of the results until this listing's FIRST search answers;
  // from then on the results (or the normal empty state) replace it for good.
  const [searched, setSearched] = useState(false);
  const preSearch = (metadata['preSearch'] as unknown[] | null | undefined) ?? null;
  // infiniteScrolling: later pages go under the rows, and what is checked stays
  const infinite = metadata['infiniteScrolling'] === true;
  useEffect(() => {
    const id = (component['id'] as string) || 'crud';
    const onData = (d: unknown) => {
      setSearched(true);
      const next = normalizeCrudData(d);
      setLiveData((previous: unknown) => (infinite ? appendRowsPage(previous, next) : next));
      if (infinite && Number(extractPage(next)?.['pageNumber'] ?? 0) > 0) return;
      // fresh rows: any previous selection points at stale row objects
      setSelectedRows([]);
      controller.currentComponentState['crud_selected_items'] = [];
    };
    controller.registerDataHandler(id, onData);
    controller.registerDataHandler('crud', onData);
  }, [component, controller]);

  // @RestListing: rows fetched CLIENT-SIDE from an arbitrary REST endpoint instead of the server
  // `search` action. Declarative listings get no server OnLoad trigger, so self-fetch on mount (and
  // when the interpolated url changes); free-text search filters the fetched rows in memory.
  const rowsSource = metadata['rowsSource'] as
    | { url?: string; ref?: string; method?: string; headers?: Record<string, string>; body?: string; itemsPath?: string; proxy?: boolean }
    | undefined;
  // Resolve a catalogue `ref` so the url, itemsPath and proxy flag come from the resolved source.
  const rowsResolved = rowsSource ? (controller.session.sources.resolve(rowsSource as Record<string, unknown>) as typeof rowsSource) : undefined;

  // Back finds the listing as it was left (core/collectionMemory): this listing (its screen's route
  // and its id — a phone has no URL) was left by opening a row: its search, filters, sort and page
  // are put back BEFORE the rows are asked for, then (rows in) its scroll and the opened row
  // focused + highlighted — once per return.
  const collectionKey = collectionKeyOf(String(controller.currentRoute ?? ''), listingId);
  const [returning] = useState(() => {
    const r = sessionMemory.takeReturn(collectionKey);
    const q = r?.query;
    if (q && queryAsksMore(q)) {
      const live = controller.currentComponentState;
      if (!rowsSource) controller.seedSearchState();
      applySearchToState(live, String(q['searchText'] ?? ''), (q['filters'] as Record<string, unknown> | undefined) ?? {});
      const sort = q['sort'] as SortState;
      live['sort'] = sort ? [{ ...sort, fieldId: sort.field }] : [];
      live['page'] = Math.max(0, Number(q['page'] ?? 0) || 0);
    }
    return r;
  });
  // a server listing asks its rows again with the restored query (a REST source's first fetch reads it)
  const [returnReady, setReturnReady] = useState(() => !returning || !queryAsksMore(returning.query) || !!rowsSource);
  useEffect(() => {
    if (returnReady) return;
    void controller.runAction('search').finally(() => setReturnReady(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the columns, plus the fields a column reads beside its own (a primary cell's caption and
  // leading picture, a tooltip): not columns, so a row mapped to the columns alone dropped them
  const columnIds = [...new Set([
    ...columns.map((c) => c.metadata?.id ?? c.id ?? c.fieldId),
    ...columns.flatMap((c) => ['captionPath', 'leadingPath', 'tooltipPath', 'labelPath'].map((k) => (c.metadata as Record<string, unknown> | undefined)?.[k])),
    // …and the fields the rowRoute needs (its record id): also what a bulk action on the selected
    // rows reads (`${state.id}` per row)
    ...rowRouteFields(metadata['rowRoute']),
  ].filter((f): f is string => typeof f === 'string' && !!f))];
  // the pager numbers its pages with the size the listing was served at: every request names it, the
  // first too (written later, the url would change and ask a second time)
  if (metadata['rowsSource'] && controller.session.sources.serverTotalPath(metadata['rowsSource'] as Record<string, unknown>) && Number(metadata['pageSize'] ?? 0) > 0) {
    controller.currentComponentState['size'] ??= Number(metadata['pageSize']);
  }
  const restState = () => ({ ...state, ...controller.currentComponentState });
  const restResolve = (t: unknown): string => interpolate(String(t ?? ''), { state: restState(), appState: controller.session.appState });
  const rowsUrl = rowsResolved ? restResolve(rowsResolved.url) : '';
  const [restRows, setRestRows] = useState<Record<string, unknown>[]>([]);
  // A source declaring a `totalPath` pages on the SERVER: each page, search, filter or sort is one
  // request (the url's `${state.page}`, `${state.size}`…) and the rows are what it answers. Any other
  // is fetched WHOLE (and so is one answered from its SAMPLE, which cannot honour `${state.page}`):
  // search, filters, sort and page apply in memory over the component state — the two paths of the
  // web's mateu-table-crud.
  const restPageSize = Number(metadata['pageSize'] ?? 0) || 0;
  const restTotalPath = rowsSource ? controller.session.sources.serverTotalPath(rowsSource as Record<string, unknown>) : undefined;
  const [restRequest, setRestRequest] = useState(0);
  // the rows could not be fetched: saying "No data" would be saying something false
  const [restError, setRestError] = useState<string | null>(null);
  // a page on its way: a second tap on Next would skip one
  const [restLoading, setRestLoading] = useState(false);
  // what asks the source again (server-paged) or re-slices what is here (fetched whole)
  const refreshRest = () => (restTotalPath ? setRestRequest((n) => n + 1) : showRestPage(restRows));
  const showRestPage = (rows: Record<string, unknown>[]) => {
    const next = {
      page: restListingPage(rows, {
        columnIds,
        filters: (metadata['filters'] as FilterFieldMeta[]) ?? [],
        state: controller.currentComponentState,
        pageSize: restPageSize,
      }),
    };
    setLiveData((previous: unknown) => (infinite ? appendRowsPage(previous, next) : next));
  };
  useEffect(() => {
    if (!rowsSource || !rowsResolved) return;
    let cancelled = false;
    setRestError(null);
    setRestLoading(true);
    // Proxy mode: route through the Mateu server via __restfetch__ (no CORS, secrets server-side);
    // direct fetch otherwise. Both resolve to the same JSON → mapItemsToRows.
    // A sampled source (sample mode) is never proxied: fetchExternalJson answers it from the sample.
    const jsonPromise = controller.session.sources.viaProxy(rowsSource as Record<string, unknown>)
      ? controller.fetchViaProxy('rows', String(component['id'] ?? 'crud'), {}, restSourceCallOf(rowsSource as Record<string, unknown>, restState(), true, controller.session.sources))
      : fetchExternalJson(rowsSource, restResolve, (t) => interpolateUrl(String(t ?? ''), { state: restState(), appState: controller.session.appState }), controller.session.sources, restState());
    jsonPromise
      .then((json) => {
        if (cancelled) return;
        const sources = controller.session.sources;
        const rows = mapItemsToRows(json, rowsResolved.itemsPath, columnIds, (id) => sources.pathOfField(rowsSource as Record<string, unknown>, id)) as Record<string, unknown>[];
        setRestLoading(false);
        setRestRows(rows);
        setSearched(true);
        // new rows: a selection made on the page before must not be what a bulk action deletes
        const appends = infinite && Number(controller.currentComponentState['page'] ?? 0) > 0;
        if (!appends && selectedRows.length > 0) syncSelection([]);
        if (restTotalPath) {
          const total = Number(getByPath(json, restTotalPath));
          const next = { page: {
            content: rows,
            totalElements: Number.isFinite(total) ? total : rows.length,
            pageSize: restPageSize || rows.length || 1,
            pageNumber: Number(controller.currentComponentState['page'] ?? 0) || 0,
          } };
          setLiveData((previous: unknown) => (infinite ? appendRowsPage(previous, next) : next));
        } else {
          showRestPage(rows);
        }
      })
      .catch((e) => {
        console.warn('mateu: external rows fetch failed', e);
        if (!cancelled) {
          setRestLoading(false);
          setRestError(e instanceof Error ? e.message : String(e));
        }
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsUrl, restRequest]);

  const listing = extractListing<ListingData>(liveData);
  const { rows: rawRows, totalElements, pageSize, pageNumber, totalPages, hasPrevious, hasNext } = pagingOf(liveData);

  // where the rows scroll (the list's own offset; a listing inside the page's scroll keeps none)
  const listRef = useRef<{ scrollToOffset?: (p: { offset: number; animated: boolean }) => void; scrollTo?: (p: { y: number; animated: boolean }) => void } | null>(null);
  const scrollY = useRef(0);
  const onListScroll = (e: { nativeEvent: { contentOffset: { y: number } } }) => { scrollY.current = e.nativeEvent.contentOffset.y; };
  // the row a return focuses and highlights (until the rows change by the user's hand)
  const [returnedId, setReturnedId] = useState<string | null>(null);
  const returnedRef = useRef<unknown>(null);
  const pendingReturn = useRef(returning);
  useEffect(() => {
    const r = pendingReturn.current;
    if (!r || !returnReady || rawRows.length === 0) return;
    pendingReturn.current = null;
    const opened = rawRows.some((row) => rowIdOf(row as Record<string, unknown>) === r.openedId) ? r.openedId : null;
    setReturnedId(opened);
    const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f: () => void) => setTimeout(f, 0);
    frame(() => {
      if (!nestedInScroll && r.offset > 0) {
        const list = listRef.current;
        if (list?.scrollToOffset) list.scrollToOffset({ offset: r.offset, animated: false });
        else list?.scrollTo?.({ y: r.offset, animated: false });
      }
      // the screen reader lands on the row the user came back from (once it is laid out)
      setTimeout(() => {
        try {
          const node = returnedRef.current ? findNodeHandle(returnedRef.current as never) : null;
          if (node) AccessibilityInfo.setAccessibilityFocus(node);
        } catch { /* no focus to move: the highlight still shows it */ }
      }, 300);
    });
  }, [rawRows, returnReady]); // eslint-disable-line react-hooks/exhaustive-deps
  const isReturnedRow = (row: Record<string, unknown>) => !!returnedId && rowIdOf(row) === returnedId;
  const returnedRowRef = (row: Record<string, unknown>) => (isReturnedRow(row) ? { ref: returnedRef as never } : {});

  const isSelected = (row: Record<string, unknown>) => selectedRows.includes(row);
  const toggleRow = (row: Record<string, unknown>) => syncSelection(toggledSelection(selectedRows, row));
  const allSelected = allRowsSelected(rawRows, selectedRows);
  const toggleAll = () => syncSelection(allSelected ? [] : [...rawRows]);

  const [searchText, setSearchText] = useState(() => String(returning?.query?.['searchText'] ?? ''));
  const filters = (metadata['filters'] as FilterFieldMeta[]) ?? [];
  // a filter the route names (a menu entry for one view of the listing, a shared link) starts set
  const [filterValues, setFilterValues] = useState<Record<string, unknown>>(() => {
    const kept = returning?.query?.['filters'] as Record<string, unknown> | undefined;
    if (kept && queryAsksMore(returning?.query)) return kept;
    const query = routeQueryOf(controller.currentRoute);
    return Object.fromEntries(filters.filter((f) => f.fieldId && query[f.fieldId] !== undefined).map((f) => [f.fieldId!, query[f.fieldId!]]));
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  // quick filters (mainFilter): inline above the rows with their own Search; the panel and its count
  // hold the rest (conformance/client/listing-controls.json)
  const { inline: quickFilters, panel: panelFilters } = splitFilters(filters as unknown as Record<string, unknown>[]) as unknown as { inline: FilterFieldMeta[]; panel: FilterFieldMeta[] };
  const activeFilters = activeFilterCount(valuesOf(panelFilters as never, filterValues));

  const doSearch = (values?: Record<string, unknown>, searchTextOverride?: string) => {
    const effectiveSearchText = searchTextOverride ?? searchText;
    setReturnedId(null);
    // @RestListing: search/filter the client-fetched rows in memory — no server round-trip.
    if (!rowsSource) controller.seedSearchState();
    applySearchToState(controller.currentComponentState, effectiveSearchText, values ?? filterValues);
    if (rowsSource) {
      // a new search starts from the first page; what was on page 3 is not what was asked for
      controller.currentComponentState['page'] = 0;
      refreshRest();
      return;
    }
    void controller.runAction('search');
  };

  const clearFilters = () => {
    for (const k of Object.keys(filterValues)) delete controller.currentComponentState[k];
    setFilterValues({});
    doSearch({});
  };

  // "Clear search and filters", offered where a search has no hits
  const clearConditions = () => {
    const state = controller.currentComponentState;
    const kept = withoutConditions(filters, state);
    for (const k of Object.keys(state)) if (!(k in kept)) delete state[k];
    setSearchText('');
    setFilterValues({});
    doSearch({}, '');
  };
  const emptyState = emptyStateOf(liveData, metadata, filters, controller.currentComponentState, uiLocale());

  // Pagination is a SEARCH with the new page in the component state (the same idiom the web
  // renderer and toggleSort use) — there is no nextPage/prevPage server action.
  const changePage = (delta: number) => {
    setReturnedId(null);
    if (!rowsSource) controller.seedSearchState();
    const current = Number(controller.currentComponentState['page'] ?? 0);
    controller.currentComponentState['page'] = Math.max(0, current + delta);
    if (rowsSource) return refreshRest();
    void controller.runAction('search');
  };

  // infiniteScrolling: reaching the end of the rows asks for the next page, once
  const nextPage = nextRowsPage({ infiniteScrolling: infinite, pageNumber, loaded: rawRows.length, totalElements });
  const askedPage = React.useRef<number | null>(null);
  const moreRows = React.useRef(() => {});
  moreRows.current = () => {
    if (nextPage === null || askedPage.current === nextPage) return;
    askedPage.current = nextPage;
    changePage(nextPage - Number(controller.currentComponentState['page'] ?? 0));
  };
  // a new first page (a search, a sort, a filter): its next page may be asked again
  useEffect(() => { if (pageNumber === 0) askedPage.current = null; }, [liveData]);
  const scrollEnd = useScrollEnd();
  useEffect(() => (infinite ? scrollEnd?.subscribe(() => moreRows.current()) : undefined), [infinite, scrollEnd]);
  const endReached = infinite && !nestedInScroll ? { onEndReached: () => moreRows.current(), onEndReachedThreshold: 0.5 } : {};

  // Sorting: header tap cycles ascending → descending → none; state shape is
  // sort=[{field, direction:'ascending'|'descending'}] (Pageable.sort on the wire).
  const [sortState, setSortState] = useState<SortState>(() => (returning?.query?.['sort'] as SortState) ?? null);
  const toggleSort = (field: string) => {
    const next = nextSort(sortState, field);
    setReturnedId(null);
    setSortState(next);
    if (!rowsSource) controller.seedSearchState();
    // `fieldId` too: what a source's url template reads (`${state.sort?.[0]?.fieldId}`)
    controller.currentComponentState['sort'] = next ? [{ ...next, fieldId: next.field }] : [];
    controller.currentComponentState['page'] = 0;
    if (rowsSource) return refreshRest();
    void controller.runAction('search');
  };
  const sortMark = (field: string) => sortMarkOf(sortState, field);

  // Inline editing (@InlineEditing): rows with editable columns get a pencil opening a row form;
  // saving dispatches the crud's update-row with the edited row (the web's cell-commit contract).
  const editableCols = columns.filter((c) => (c.metadata as Record<string, unknown> | undefined)?.['editable'] === true);
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const saveEditedRow = async (row: Record<string, unknown>) => {
    setEditingRow(null);
    await controller.runAction('update-row', { _editedRow: { ...editingRow, ...row } });
    doSearch();
  };

  // Row press (decision U1, see core/rowOpen): a NAVIGABLE row (rowRoute, or a `view` column)
  // opens its record wherever it is pressed — by route, or by the `view` action whose state-only
  // _route response drives the detail navigation (a pushed screen via the detail opener). The
  // cells with a press of their own (display columns, editors) are their own touchables. A
  // listing that is not navigable keeps the mobile shortcut: the row's first group action (its
  // primary — e.g. "Check-in").
  const rowOpen = rowOpenOf(metadata['rowRoute'], columns.map((c) => (c.metadata ?? {}) as Record<string, unknown>));
  const firstRowAction = (row: Record<string, unknown>): string => firstRowActionOf(columns, row);
  // the row-action columns: each row's ⋮ (a sheet of its ColumnActions)
  const actionColumnIds = actionColumnIdsOf(columns);
  // the row on screen that is the selected one: the page's `_selectedId` (a collection-detail
  // page), else — rows opened by rowRoute — the row whose route is the one on screen
  const isSelectedListRow = (row: Record<string, unknown>) => isSelectedRow(row, {
    selectedId: state['_selectedId'] ?? controller.currentComponentState['_selectedId'],
    open: rowOpen,
    scope: { state, data: rowRouteDataOf(data, controller.rendered?.data) },
    currentRoute: String(controller.currentRoute ?? ''),
  });
  // a group node (`viewable: false`) only unfolds: it never opens
  const opensListRow = (row: Record<string, unknown>) => (rowOpen ? rowOpens(rowOpen, row) : true);
  // A toolbar button carrying a `route` (a RouteLink actionable — a YAML "New character") NAVIGATES
  // (useButtonPress, like a form's buttons): its actionId is only the label's echo, which no server
  // claims — and a static UI has no server at all
  const buttonPress = useButtonPress();
  const pressButton = (btn: ButtonDto) =>
    buttonPress(btn as Record<string, unknown>, { state }, () => void controller.runAction(buttonActionId(btn)), btn.label ?? '').onPress();
  // A row is opened: the listing remembers where it was, the row, its page of rows (ids, routes,
  // labels) and how to ask for another page — Back restores it, the record gets prev / next
  // (core/collectionMemory, core/collectionPages).
  const rememberOpening = (row: Record<string, unknown>) => {
    const scope = { state, data: rowRouteDataOf(data, controller.rendered?.data) };
    const current = String(controller.currentRoute ?? '');
    const routing = rowOpen?.kind === 'route' ? { template: rowOpen.template, scope, current } : null;
    const labelField = colDefs.find((c) => c.identifier)?.fieldId ?? null;
    const live = controller.currentComponentState;
    sessionMemory.opened(collectionKey, {
      page: pageOfRows(rawRows as Record<string, unknown>[], {
        page: pageNumber,
        size: Number(live['size'] ?? 0) || pageSize,
        total: totalElements,
        routeOf: routing ? (r) => {
          const p = rowPressOf(rowOpen, r, scope, current);
          return p?.kind === 'route' ? '/' + p.route.replace(/^\/+/, '') : null;
        } : null,
        labelField,
      }),
      offset: nestedInScroll ? 0 : scrollY.current,
      openedId: rowIdOf(row),
      query: { searchText, filters: filterValues, sort: sortState, page: pageNumber },
      replay: pageReplayOf({
        listingId,
        rowsSource: rowsSource as Record<string, unknown> | undefined,
        viaProxy: rowsSource ? controller.session.sources.viaProxy(rowsSource as Record<string, unknown>) : false,
        totalPath: restTotalPath ?? null,
        pageSize: restPageSize,
        restState: restState(),
        columnIds,
        filters: filters as unknown as Record<string, unknown>[],
        search: controller.requestShapeOf('search'),
        restfetch: controller.requestShapeOf('__restfetch__'),
      }),
      routing,
      labelField,
    });
    setReturnedId(null);
  };
  const handleRowPress = (row: Record<string, unknown>) => {
    if (rowOpen) {
      // `./x` resolves under the route on screen; the template reads the listing's scopes too
      const press = rowPressOf(rowOpen, row, { state, data: rowRouteDataOf(data, controller.rendered?.data) }, controller.currentRoute);
      if (press && press.kind !== 'url') rememberOpening(row);
      if (press?.kind === 'url') {
        openExternal(press.url); // refuses anything but http(s)/mailto/tel
      } else if (press?.kind === 'route') {
        // no label: a route is no title (the screen shows its own)
        controller.session.openView({ label: '', route: press.route, consumedRoute: '', serverSideType: '' });
      } else if (press) {
        // a tree node's view carries the row, not its subtree (the server reads its id)
        void controller.runAction(press.actionId, withoutChildren(press.parameters));
      }
      return;
    }
    const fallback = firstRowAction(row);
    if (fallback) void controller.runAction(fallback, { _clickedRow: row });
  };
  // A display cell's own press: an editor cell edits the row, a cell with its own action runs it
  // (with the row, like the web's button column); anything else is inert — never the row's open.
  const cellPress = (col: { editable?: boolean; cellAction?: string }, row: Record<string, unknown>) =>
    col.editable ? () => setEditingRow(row)
      : col.cellAction ? () => void controller.runAction(col.cellAction!, { ...row })
        : undefined;
  // the row's accessible name says what it opens; its display cells are offered as custom actions
  // too (the row merges its children into one element, so a screen reader reaches them that way)
  const rowA11y = (row: Record<string, unknown>) => {
    if (!rowOpen) return buttonA11y();
    const cellActions = colDefs.filter((c) => c.display && cellPress(c, row));
    return {
      ...buttonA11y({ label: [rowOpenLabel(rowCellText(row, colDefs[0])), notSyncedOf(row, uiLocale()),
        ...extraLinesOf(row).flat().map(linePairTitle)].filter(Boolean).join(', ') }),
      ...(cellActions.length ? {
        accessibilityActions: [{ name: 'activate' }, ...cellActions.map((c) => ({ name: c.fieldId, label: c.label }))],
        onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => {
          const name = e.nativeEvent.actionName;
          if (name === 'activate') return handleRowPress(row);
          const col = cellActions.find((c) => c.fieldId === name);
          if (col) cellPress(col, row)?.();
        },
      } : {}),
    };
  };
  // What an agent reading / operating the screen gets of this listing (core/agentScreen.ts): the
  // page it shows, and its search box, filters, pager and rows — the same functions a touch runs.
  // The driver calls the LATEST closures (a ref refreshed every render).
  const agentDriver = React.useRef({ searchText, setSearchText, setFilterValues, doSearch, changePage, handleRowPress, rowOpen });
  agentDriver.current = { searchText, setSearchText, setFilterValues, doSearch, changePage, handleRowPress, rowOpen };
  useEffect(() => {
    const id = (component['id'] as string) || 'crud';
    controller.noteListing(id, liveData, {
      searchText: () => agentDriver.current.searchText,
      setSearchText: (text) => agentDriver.current.setSearchText(text),
      setFilter: (fieldId, value) => agentDriver.current.setFilterValues((v) => ({ ...v, [fieldId]: value })),
      search: () => agentDriver.current.doSearch(),
      changePage: (delta) => agentDriver.current.changePage(delta),
      openRow: (row) => {
        if (!agentDriver.current.rowOpen) return false;
        agentDriver.current.handleRowPress(row);
        return true;
      },
    });
  }, [component, controller, liveData]);

  /** A cell of a row: a display cell gets its own touchable (or swallows the press when it has
   *  nothing to do), so pressing it never reaches the row's open. */
  const renderDisplayCell = (
    col: { fieldId: string; label: string; editable?: boolean; cellAction?: string },
    row: Record<string, unknown>,
    style: unknown,
    content: React.ReactNode,
  ) => {
    const press = cellPress(col, row);
    return press ? (
      <TouchableOpacity {...buttonA11y({ label: col.editable ? `Edit ${col.label}` : col.label || undefined })}
        key={col.fieldId} style={style as never} onPress={press}>
        {content}
      </TouchableOpacity>
    ) : (
      <View key={col.fieldId} style={style as never} onStartShouldSetResponder={() => true}>{content}</View>
    );
  };

  // RN-14: an undeclared (`auto`) listing is a list on a phone — a sideways-scrolling table cuts
  // the columns at the screen edge. A declared layout is always honoured.
  const { width: windowWidth } = useWindowDimensions();
  // gridLayouts: the result views the user may switch between (the ones this renderer draws; fewer
  // than two: no switcher) — the remembered choice per route + listing, else the wire's default.
  // Switching re-draws the rows already here: no request.
  const layoutChoices = gridLayoutChoicesOf(metadata);
  const layoutScope = listingScopeOf(controller.currentRoute, listingId);
  const gridLayoutStore = controller.session.gridLayouts;
  const [rememberedLayout, setRememberedLayout] = useState<string | undefined>(() => gridLayoutStore.get(layoutScope));
  // what an earlier run stored lands after the first paint: take it up when it does
  useEffect(() => gridLayoutStore.subscribe(() => setRememberedLayout(gridLayoutStore.get(layoutScope))), [gridLayoutStore, layoutScope]);
  const chosenLayout = layoutChoices.offered.length ? activeGridLayoutOf(layoutChoices, rememberedLayout) : (metadata['gridLayout'] as string | undefined);
  const chooseLayout = (layout: string) => {
    if (!layoutChoices.offered.includes(layout)) return;
    gridLayoutStore.set(layoutScope, layout, layoutChoices.wireDefault);
    setRememberedLayout(layout);
  };
  const gridLayout = effectiveListingLayout(chosenLayout, windowWidth);
  // masterDetail on a phone: a list whose pressed row shows its detail under it
  const masterDetail = gridLayout === 'masterDetail';
  const [detailRow, setDetailRow] = useState<Record<string, unknown> | null>(null);

  const allColDefs = columnDefsOf(columns, rowOpen);


  // Per-user column personalization (show/hide + order) — kept per UI, route and listing, and
  // persisted on the device (see columnPrefs). The first column (identity / row-open) is protected:
  // never hideable and never moved. `colDefs` is what the table actually renders.
  const columnScope = listingScopeOf(controller.currentRoute, String((metadata['id'] as string) ?? (metadata['title'] as string) ?? ''));
  const columnPrefs = controller.session.columnPrefs;
  const protectedColId = allColDefs[0]?.fieldId;
  const [hiddenCols, setHiddenCols] = useState<string[]>(() => columnPrefs.get(columnScope));
  const [columnOrder, setColumnOrder] = useState<string[]>(() => columnPrefs.order(columnScope));
  // what an earlier run stored lands after the first paint: take it up when it does
  useEffect(() => columnPrefs.subscribe(() => {
    setHiddenCols(columnPrefs.get(columnScope));
    setColumnOrder(columnPrefs.order(columnScope));
  }), [columnPrefs, columnScope]);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const toggleColumn = (id: string) => {
    const next = hiddenCols.includes(id) ? hiddenCols.filter((x) => x !== id) : [...hiddenCols, id];
    setHiddenCols(next);
    columnPrefs.set(columnScope, next);
  };
  const orderedColDefs = orderColumns(allColDefs, columnOrder);
  const shiftColumn = (id: string, delta: -1 | 1) => {
    const next = moveColumn(orderedColDefs.map((c) => c.fieldId), id, delta);
    setColumnOrder(next.slice(1));
    columnPrefs.setOrder(columnScope, next.slice(1));
  };
  const colDefs = orderedColDefs.filter((c) => !hiddenCols.includes(c.fieldId));
  // @Line: line-1 columns are the row's own cells; the others are drawn UNDER the row, inside the
  // same pressable block, as muted «Label: value» pairs (core/listingLines, corpus listing-lines.json)
  const multiLine = isMultiLine(colDefs);
  const mainCols = multiLine ? splitLines(colDefs).first : colDefs;
  const extraLinesOf = (row: Record<string, unknown>) => (multiLine ? rowLines(colDefs, row, lineColumnOf) : []);
  const renderExtraLines = (row: Record<string, unknown>, style?: object | object[]) => {
    const lines = extraLinesOf(row);
    if (lines.length === 0) return null;
    return (
      <View style={[styles.extraLines, style]}>
        {lines.map((line, li) => (
          <View key={li} style={styles.extraLine}>
            {line.map((pair) => (
              <Text key={pair.id} style={styles.extraPair} numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={linePairTitle(pair)}>
                <Text style={styles.extraLabel}>{`${pair.label}: `}</Text>
                {pair.text}
              </Text>
            ))}
          </View>
        ))}
      </View>
    );
  };
  const cardLayout = cardLayoutOf(mainCols);

  // Saved views: named snapshots of {searchText + filters}; one may be the default (auto-applied once).
  const [viewsOpen, setViewsOpen] = useState(false);
  const [viewsVersion, setViewsVersion] = useState(0);
  const [newViewName, setNewViewName] = useState('');
  useEffect(() => controller.session.savedViews.subscribe(() => setViewsVersion((v) => v + 1)), [controller.session.savedViews]);
  void viewsVersion; // re-reading the (external) store depends on this bumping
  const savedViews = controller.session.savedViews.list(columnScope);
  const applyView = (view: SavedView, quiet = false) => {
    // a filter renamed or removed since the view was saved: dropped, and the user is told
    const known = ['searchText', ...filters.flatMap((f) => (f.stereotype === 'dateRange' || f.stereotype === 'numberRange' ? [`${f.fieldId}_from`, `${f.fieldId}_to`] : [f.fieldId]))];
    const { values: reconciled, dropped } = reconcileView(view, known, allColDefs.map((c) => c.fieldId));
    if (dropped.length && !quiet) controller.session.notify(null, staleViewText(uiLocale(), view.name, dropped), 'warning');
    // the view's layout replaces the current one: sort, page size, columns (none = the default)
    const layout = layoutOf(reconciled);
    if (!rowsSource) controller.seedSearchState();
    const sorted = layout.sort?.[0];
    setSortState(sorted ? { field: sorted.fieldId, direction: sorted.direction } as SortState : null);
    controller.currentComponentState['sort'] = (layout.sort ?? []).map((x) => ({ field: x.fieldId, direction: x.direction, fieldId: x.fieldId }));
    const size = layout.pageSize ?? Number(metadata['pageSize']);
    if (size > 0) controller.currentComponentState['size'] = size;
    controller.currentComponentState['page'] = 0;
    setHiddenCols(layout.hiddenColumns ?? []);
    columnPrefs.set(columnScope, layout.hiddenColumns ?? []);
    setColumnOrder(layout.columnOrder ?? []);
    columnPrefs.setOrder(columnScope, layout.columnOrder ?? []);
    // and the result view, when this listing offers it (none = the default; one not offered is dropped)
    const viewLayout = gridLayoutOfView(layoutChoices, layout.gridLayout);
    if (viewLayout) chooseLayout(viewLayout);
    const { searchText: st, ...fv } = conditionsOf(reconciled);
    const stStr = st != null ? String(st) : '';
    setSearchText(stStr);
    setFilterValues(fv);
    doSearch(fv, stStr);
    setViewsOpen(false);
  };
  const saveCurrentView = () => {
    const values: Record<string, unknown> = { ...filterValues };
    if (searchText.trim()) values.searchText = searchText.trim();
    // and the layout: sort, columns (order + hidden), page size, result view
    Object.assign(values, layoutValuesOf({
      sort: sortState ? [{ fieldId: sortState.field, direction: sortState.direction }] : [],
      columnOrder, hiddenColumns: hiddenCols,
      pageSize: Number(controller.currentComponentState['size']) || undefined,
      gridLayout: chosenLayout ? gridLayoutForView(layoutChoices, chosenLayout) : undefined,
    }, Number(metadata['pageSize']) || undefined, layoutChoices.wireDefault));
    controller.session.savedViews.save(columnScope, { name: newViewName, values });
    setNewViewName('');
    setViewsVersion((v) => v + 1);
  };
  const [renamingView, setRenamingView] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const renameSavedView = (name: string) => { controller.session.savedViews.rename(columnScope, name, renameText); setRenamingView(null); setViewsVersion((v) => v + 1); };
  const removeView = (name: string) => { controller.session.savedViews.delete(columnScope, name); setViewsVersion((v) => v + 1); };
  const toggleDefaultView = (name: string) => { controller.session.savedViews.setDefault(columnScope, name); setViewsVersion((v) => v + 1); };
  // Auto-apply the default view once, when the screen still has no active conditions.
  const defaultAppliedRef = React.useRef(false);
  const filterValuesRef = React.useRef(filterValues);
  filterValuesRef.current = filterValues;
  const searchTextRef = React.useRef(searchText);
  searchTextRef.current = searchText;
  useEffect(() => {
    if (defaultAppliedRef.current) return;
    defaultAppliedRef.current = true;
    // the stored views may still be loading on a cold start: apply the default once they are in
    // (kept on the server: once this listing's views arrived)
    void controller.session.savedViews.whenLoaded(columnScope).then(() => {
      const dv = controller.session.savedViews.defaultView(columnScope);
      if (dv && Object.keys(filterValuesRef.current).length === 0 && !searchTextRef.current) applyView(dv, true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Listing totals + groups (Crud.groupBy / GridColumn.aggregate): rows arrive group-sorted,
  // a group header row is interleaved wherever the groupBy value changes, and a totals footer
  // is pinned at the bottom when there is anything to total (see core/listingGroups.ts).
  const groupBy = (metadata['groupBy'] as string) ?? '';
  const asAggregatable = (c: (typeof colDefs)[number]): AggregatableColumn => ({
    id: c.fieldId,
    dataType: c.dataType,
    stereotype: c.stereotype,
    aggregate: c.aggregate || undefined,
  });
  // the table draws its line-1 columns only (mainCols): the heading goes in the first of those
  const labelColumnId = groupLabelColumnId(groupBy, mainCols.map((c) => c.fieldId));
  const groupColumnLabel = colDefs.find((c) => c.fieldId === groupBy)?.label;
  // groupDisplay "span" (core/groupSpan): no heading rows — the group's columns are blank on the
  // rows that do not start a group (drawn from `shownOf`; the row itself keeps its data)
  const span = spanDisplayOf(metadata, rawRows);
  const spanInfo = new Map<unknown, { start: boolean; shown: Record<string, unknown> }>();
  span?.forEach((s, i) => spanInfo.set(rawRows[i], s));
  const shownOf = (row: Record<string, unknown>): Record<string, unknown> => spanInfo.get(row)?.shown ?? row;
  const startsGroup = (row: Record<string, unknown>): boolean => !!spanInfo.get(row)?.start && rawRows[0] !== row;
  const displayRows = span ? rawRows : interleaveGroupRows(rawRows, groupBy, listing.groups);
  // a row's tone (rowToneWhen, else @RowStatus): the coloured edge + light wash
  const rowLook = (row: Record<string, unknown>) => [rowToneStyle(rowToneOf(metadata, row)), startsGroup(row) && groupStartStyle()];
  // the summary band (§3): part of the search answer, so it follows the filters
  const summaryLines = summaryLinesOf(liveData);
  const summaryBottom = summaryAtBottom(metadata);
  const footers = buildAggregateFooters(colDefs.map(asAggregatable), listing, groupBy);
  /** One-line group band for the cards/list layouts: "value (count) · Col: aggregate · …". */
  const groupBandText = (g: GroupRow): string => {
    const parts = [`${g.__mateuGroup.value} (${g.__mateuGroup.count})`];
    for (const c of colDefs) {
      if (c.aggregate && g.__mateuGroup.aggregates?.[c.fieldId] != null) {
        parts.push(`${c.label}: ${formatAggregateValue(g.__mateuGroup.aggregates[c.fieldId], asAggregatable(c))}`);
      }
    }
    return parts.join(' · ');
  };
  /** Totals band for the cards/list layouts, from the same footer texts as the table. */
  const totalsBandText = footers
    ? colDefs
        .filter((c) => footers[c.fieldId] !== undefined)
        .map((c, i) => (i === 0 && !c.aggregate ? footers[c.fieldId] : `${c.label}: ${footers[c.fieldId]}`))
        .join(' · ')
    : '';

  const showMove = canMove(dragType, selectedRows.length) && dropZones.length > 0;
  const moveTo = (zone: MountedDropZone) => {
    setMoveOpen(false);
    if (dragType && dropOn(zone, dragType, selectedRows)) syncSelection([]);
  };
  const rowDrag = useRowDrag({
    dragType: dropZones.length > 0 ? dragType : null,
    registry: controller.session.dropZones,
    selectedRows,
    titleOf: (row) => rowCellText(row, colDefs[0]),
    onDropped: (rows) => { if (rows === selectedRows) syncSelection([]); },
    onStillPress: (rows) => { syncSelection(rows); setMoveOpen(true); },
  });

  // The title, the toolbar and the search scroll away with the rows on a list or cards, so the
  // phone's screen goes to the rows (Material's scrolling content), instead of leaving them half of it.
  // Where the listing's rows do not scroll by themselves (a table, an embedded listing) they stay put.
  const headerInList = !nestedInScroll && rawRows.length > 0 && (gridLayout === 'cards' || gridLayout === 'list' || masterDetail) && !showsPreSearch(preSearch, searched);
  const listHeader = (
    <>
      {(!!title || !!subtitle || toolbar.length > 0 || showMove) && (
        <View style={styles.header}>
          {!!title && <PaperText variant="headlineSmall" style={styles.title} accessibilityRole="header">{title}</PaperText>}
          {!!subtitle && <PaperText variant="bodyMedium" style={styles.subtitle}>{subtitle}</PaperText>}
          {(toolbar.length > 0 || showMove) && (
            <View style={styles.toolbar}>
              {showMove && (
                <MateuButton label={moveToLabel(selectedRows.length)} icon="folder-move-outline" onPress={() => setMoveOpen(true)} />
              )}
              {/* RN-01: the wire carries the action in `actionId`. A destructive action (color
                  "error", e.g. Delete) is painted as such. Groups open as sheets, a bulk action is
                  enabled by THIS listing's selection, what does not fit goes into "More". */}
              {toolbar.length > 0 && (
                <ActionToolbar
                  style={styles.toolbarButtons}
                  buttons={toolbar as unknown as Record<string, unknown>[]}
                  ctx={{ state, data, appState: controller.session.appState }}
                  scope={actionScopeOf({ state, data, appState: controller.session.appState }, listingId, selectedRows)}
                  runAction={(id, parameters) => void controller.runAction(id, parameters)}
                />
              )}
            </View>
          )}
        </View>
      )}

      {bulkButtons.length > 0 && (
        <BulkBar
          count={selectedRows.length}
          buttons={bulkButtons}
          ctx={{ state, data, appState: controller.session.appState }}
          scope={actionScopeOf({ state, data, appState: controller.session.appState }, listingId, selectedRows)}
          runAction={(id, parameters) => void controller.runAction(id, parameters)}
          onClear={() => syncSelection([])}
        />
      )}

      {!searchable && (allColDefs.length > 1 || filters.length > 0) && (
        <View style={styles.columnsBar}>
          {/* Filterable without Searchable: no search bar to hang the Filters toggle on, so it sits
              here — the filters (ranges, multi-selects) used to be unreachable */}
          {panelFilters.length > 0 && (
            <PaperButton
              mode={filtersOpen || activeFilters > 0 ? 'contained-tonal' : 'text'}
              compact
              icon="filter-variant"
              accessibilityLabel={`Filters${activeFilters > 0 ? ` (${activeFilters} active)` : ''}`}
              accessibilityState={{ expanded: filtersOpen }}
              onPress={() => setFiltersOpen(!filtersOpen)}
            >
              {`Filters${activeFilters > 0 ? ` (${activeFilters})` : ''}`}
            </PaperButton>
          )}
          {filters.length > 0 && (
            <PaperButton mode="text" compact icon="star-outline" accessibilityLabel="Saved views" onPress={() => setViewsOpen(true)}>
              {`Views${savedViews.length ? ` (${savedViews.length})` : ''}`}
            </PaperButton>
          )}
          {allColDefs.length > 1 && (
            <PaperButton mode="text" compact icon="view-column-outline" accessibilityLabel="Choose columns" onPress={() => setColumnsOpen(true)}>
              {`Columns${hiddenCols.length ? ` (${colDefs.length}/${allColDefs.length})` : ''}`}
            </PaperButton>
          )}
        </View>
      )}

      {searchable && (
        <View style={styles.searchBar}>
          {/* the Material search bar: the magnifier (or the keyboard's Search key) runs the search */}
          <Searchbar
            style={styles.searchInput}
            inputStyle={styles.searchInputText}
            value={searchText}
            onChangeText={setSearchText}
            // RN-06: a placeholder is not a name — VoiceOver/TalkBack announced a bare "text field".
            accessibilityLabel={declaredTitle ? `Search ${declaredTitle}` : 'Search'}
            accessibilityRole="search"
            placeholder="Search"
            onSubmitEditing={() => doSearch()}
            onIconPress={() => doSearch()}
            searchAccessibilityLabel="Search"
            returnKeyType="search"
            onClearIconPress={() => doSearch(undefined, '')}
          />
          {panelFilters.length > 0 && (
            <View>
              <IconButton
                icon="filter-variant"
                mode={filtersOpen || activeFilters > 0 ? 'contained-tonal' : undefined}
                accessibilityLabel={`Filters${activeFilters > 0 ? ` (${activeFilters} active)` : ''}`}
                accessibilityState={{ expanded: filtersOpen }}
                onPress={() => setFiltersOpen(!filtersOpen)}
              />
              {activeFilters > 0 && <PaperText style={styles.filterCount} importantForAccessibility="no">{activeFilters}</PaperText>}
            </View>
          )}
          {/* saved views and the column chooser sit beside the search bar as icon buttons */}
          {filters.length > 0 && (
            <IconButton icon={savedViews.length ? 'star' : 'star-outline'} accessibilityLabel={`Saved views${savedViews.length ? ` (${savedViews.length})` : ''}`} onPress={() => setViewsOpen(true)} style={styles.searchIcon} />
          )}
          {allColDefs.length > 1 && (
            <IconButton icon="view-column-outline" accessibilityLabel={`Choose columns${hiddenCols.length ? ` (${colDefs.length} of ${allColDefs.length} shown)` : ''}`} onPress={() => setColumnsOpen(true)} style={styles.searchIcon} />
          )}
        </View>
      )}

      {layoutChoices.offered.length > 1 && (
        <GridLayoutSwitcher offered={layoutChoices.offered} active={chosenLayout ?? layoutChoices.wireDefault} onChoose={chooseLayout} />
      )}

      {quickFilters.length > 0 && (
        <QuickFilters
          filters={quickFilters}
          values={filterValues}
          onChange={setFilterValues}
          onSearch={() => doSearch()}
        />
      )}

      {filtersOpen && panelFilters.length > 0 && (
        <FilterPanel
          filters={panelFilters}
          values={filterValues}
          onChange={setFilterValues}
          onApply={() => { setFiltersOpen(false); doSearch(); }}
          onClear={() => { setFiltersOpen(false); clearFilters(); }}
        />
      )}

      {!summaryBottom && <SummaryBand lines={summaryLines} />}
    </>
  );

  return (
    <View style={[styles.root, fits && FIT_CONTENT]}>
      {!headerInList && listHeader}
      {rowDrag.overlay}

      {showsPreSearch(preSearch, searched) ? (
        <View style={styles.preSearch}>
          {(preSearch ?? []).map((c, i) => (
            <ComponentRenderer key={i} component={c} state={state} />
          ))}
        </View>
      ) : restError ? (
        <View style={styles.emptyState} accessibilityRole="alert">
          <IconButton icon="cloud-off-outline" size={36} iconColor={theme.faint} disabled importantForAccessibility="no" />
          <PaperText variant="titleMedium" style={styles.emptyStateText}>{loadFailureMessage(restError).title}</PaperText>
          <PaperText variant="bodyMedium" style={styles.emptyStateText}>{loadFailureMessage(restError).detail}</PaperText>
          <MateuButton label="Try again" icon="refresh" onPress={() => setRestRequest((n) => n + 1)} />
        </View>
      ) : rawRows.length === 0 ? (
        <View style={styles.emptyState}>
          <IconButton icon="tray-remove" size={36} iconColor={theme.faint} disabled importantForAccessibility="no" />
          <PaperText variant="bodyLarge" style={styles.emptyStateText}>{emptyState.message}</PaperText>
          {!!emptyState.clear && <MateuButton label={emptyState.clear} icon="filter-off-outline" onPress={clearConditions} style={styles.emptyStateAction} />}
        </View>
      ) : gridLayout === 'cards' ? (
        // Cards: one card per row — the mobile-first layout
        <>
          <FlatList
                ref={listRef as never}
                onScroll={onListScroll}
                scrollEventThrottle={64}
                scrollEnabled={!nestedInScroll}
                {...endReached}
                ListHeaderComponent={headerInList ? listHeader : undefined}
                keyboardShouldPersistTaps="handled"
            data={displayRows}
            keyExtractor={(_, i) => String(i)}
            contentContainerStyle={fabClearance}
            renderItem={({ item }) =>
              isGroupRow(item) ? (
                <View style={styles.groupBand}>
                  <Text style={styles.groupBandText}>{groupBandText(item)}</Text>
                </View>
              ) : (
                <DraggableRow row={item} drag={rowDrag}>
                <View style={styles.cardWrap}>
                <Card mode="outlined" style={[styles.cardRow, rowLook(item), isReturnedRow(item) && styles.rowSelected]}>
                <TouchableRipple {...rowA11y(item)} {...returnedRowRef(item)} borderless style={styles.cardRipple} onPress={() => handleRowPress(item)}>
                <View>
                  {(() => {
                    const picture = cardLayout.picture ? pictureUrlOf(item[cardLayout.picture.fieldId]) : undefined;
                    return picture ? <Image source={{ uri: picture }} style={styles.cardPicture} accessibilityIgnoresInvertColors importantForAccessibility="no" accessibilityElementsHidden /> : null;
                  })()}
                  <View style={styles.cardBody}>
                  {cardLayout.columns.map((col, i) => {
                    const tip = cellTooltipText(item, col.tooltipPath);
                    const lineStyle = [styles.cardLine, rowsSelectionEnabled && i === 0 && styles.cardLineSelectable];
                    const content = (
                      <>
                        {i > 0 && <Text style={styles.cardLabel}>{col.label}</Text>}
                        {i > 0 ? (
                          <CellValue col={col} row={shownOf(item)} textStyle={styles.cardValue} />
                        ) : (
                          <Text style={styles.cardPrimary} numberOfLines={2}>
                            {rowCellText(shownOf(item), col)}
                          </Text>
                        )}
                      </>
                    );
                    if (col.display) return renderDisplayCell(col, item, lineStyle, content);
                    return tip ? (
                      <TouchableOpacity
                        {...buttonA11y({ hint: 'Long-press for details' })}
                        key={col.fieldId}
                        style={lineStyle}
                        onPress={() => handleRowPress(item)}
                        onLongPress={() => Alert.alert(col.label, tip)}
                      >
                        {content}
                      </TouchableOpacity>
                    ) : (
                      <View key={col.fieldId} style={lineStyle}>{content}</View>
                    );
                  })}
                  {renderExtraLines(item, styles.extraLinesCard)}
                  </View>
                </View>
                </TouchableRipple>
                </Card>
                {/* Siblings of the card's touchable (not children): each is reachable on its own. */}
                {rowsSelectionEnabled && (
                  <SelectBox
                    checked={isSelected(item)}
                    label={rowCheckboxLabel(item[colDefs[0]?.fieldId ?? ''])}
                    onToggle={() => toggleRow(item)}
                    style={styles.checkboxCard}
                  />
                )}
                {editableCols.length > 0 && (
                  <IconButton icon="pencil-outline" accessibilityLabel="Edit row" style={styles.editPencilCard} onPress={() => setEditingRow(item)} />
                )}
                <RowActionsButton row={item} actionColumnIds={actionColumnIds} state={state} style={[styles.rowMenuCard, editableCols.length > 0 && styles.rowMenuCardShifted]} />
                </View>
                </DraggableRow>
              )
            }
          />
          {!!footers && (
            <View style={styles.totalsBand}>
              <Text style={styles.totalsBandText}>{totalsBandText}</Text>
            </View>
          )}
        </>
      ) : gridLayout === 'list' || masterDetail ? (
        // List: compact single-line rows (first column primary, the rest secondary)
        <>
          <FlatList
                ref={listRef as never}
                onScroll={onListScroll}
                scrollEventThrottle={64}
                scrollEnabled={!nestedInScroll}
                {...endReached}
                ListHeaderComponent={headerInList ? listHeader : undefined}
                keyboardShouldPersistTaps="handled"
            data={displayRows}
            keyExtractor={(_, i) => String(i)}
            contentContainerStyle={fabClearance}
            renderItem={({ item }) =>
              isGroupRow(item) ? (
                <View style={styles.groupBand}>
                  <Text style={styles.groupBandText}>{groupBandText(item)}</Text>
                </View>
              ) : (
                <>
                <DraggableRow row={item} drag={rowDrag}>
                <View style={[styles.listRowWrap, rowLook(item)]}>
                  {rowsSelectionEnabled && (
                    <SelectBox
                      checked={isSelected(item)}
                      label={rowCheckboxLabel(item[colDefs[0]?.fieldId ?? ''])}
                      onToggle={() => toggleRow(item)}
                      style={styles.checkboxList}
                    />
                  )}
                  {(() => {
                    // a Material list item: headline, supporting text, and the statuses as chips
                    const model = listRowModel(shownOf(item), listColumns(mainCols), (v, c) => cellText(v, c.valueLabels, c));
                    return (
                      <TouchableRipple {...rowA11y(item)} {...returnedRowRef(item)} style={[styles.listRow, rowsSelectionEnabled && styles.listRowSelectable, (isSelectedListRow(item) || isReturnedRow(item)) && styles.rowSelected]} disabled={!masterDetail && !opensListRow(item)} onPress={() => (masterDetail ? setDetailRow(detailRow === item ? null : item) : handleRowPress(item))} {...(masterDetail ? { accessibilityState: { expanded: detailRow === item } } : isSelectedListRow(item) ? { accessibilityState: { selected: true } } : {})}>
                        <View style={styles.listRowInner}>
                          {!!model.leading && (
                            <Image source={{ uri: model.leading }} style={styles.listLeading} accessibilityIgnoresInvertColors importantForAccessibility="no" accessibilityElementsHidden />
                          )}
                          <View style={styles.listRowText}>
                            <PaperText variant="titleMedium" style={styles.listHeadline} numberOfLines={1}>{model.headline}</PaperText>
                            {!!model.supporting && (
                              <PaperText variant="bodyMedium" style={styles.listSecondary} numberOfLines={2}>{model.supporting}</PaperText>
                            )}
                            {renderExtraLines(item)}
                            {!!notSyncedOf(item, uiLocale()) && <StatusChip label={notSyncedOf(item, uiLocale())!} tone="warning" />}
                            {model.chips.length > 0 && (
                              <View style={styles.listChips}>
                                {model.chips.map((c, ci) => <StatusChip key={ci} label={c.label} tone={c.tone} iconLeft={c.icon ? materialIconOf(c.icon) : undefined} />)}
                              </View>
                            )}
                          </View>
                          {/* a decoration, not a control: an IconButton here was a (disabled) button INSIDE the row's
                              button — a nested control on the web build (rn-a11y-probe, 2026-11-08) */}
                          {!!rowOpen && (
                            <View style={styles.listChevron} aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                              <MIcon name="chevron-right" size={20} color={theme.faint} />
                            </View>
                          )}
                        </View>
                      </TouchableRipple>
                    );
                  })()}
                  {/* @InlineEditing: the list layout's way into the row editor (it had none) */}
                  {editableCols.length > 0 && (
                    <IconButton icon="pencil-outline" accessibilityLabel="Edit row" style={styles.editPencilList} onPress={() => setEditingRow(item)} />
                  )}
                  <RowActionsButton row={item} actionColumnIds={actionColumnIds} state={state} style={styles.rowMenuList} />
                </View>
                </DraggableRow>
                {/* masterDetail on a phone: the pressed row's detail opens under it (the pane beside
                    the list on the web) — every column, label over value */}
                {masterDetail && detailRow === item && (
                  <View style={styles.mdDetail} accessibilityLiveRegion="polite">
                    {colDefs.map((c) => (
                      <View key={c.fieldId} style={styles.mdDetailRow}>
                        <Text style={styles.cardLabel}>{c.label}</Text>
                        <Text style={styles.cardValue}>{rowCellText(item, c) || '—'}</Text>
                      </View>
                    ))}
                    {!!rowOpen && <MateuButton label="Open" icon="open-in-new" onPress={() => handleRowPress(item)} style={styles.mdOpen} />}
                  </View>
                )}
                </>
              )
            }
          />
          {!!footers && (
            <View style={styles.totalsBand}>
              <Text style={styles.totalsBandText}>{totalsBandText}</Text>
            </View>
          )}
        </>
      ) : gridLayout === 'tree' ? (
        // Tree: hierarchical rows carrying a self-referential `children` list
        <ScrollView ref={listRef as never} onScroll={onListScroll} scrollEventThrottle={64} scrollEnabled={!nestedInScroll}>
          <TreeRows rows={rawRows} colDefs={colDefs} depth={0} rowLook={(r) => rowToneStyle(rowToneOf(metadata, r))} onPress={handleRowPress} opens={(r) => !!rowOpen && opensListRow(r)} selected={(r) => isSelectedListRow(r) || isReturnedRow(r)}
            expandAll={String(state['searchText'] ?? '').trim() !== ''} />
        </ScrollView>
      ) : (
        <ScrollView horizontal>
          <View>
            {/* Table header — tapping a sortable column cycles the sort */}
            <View style={styles.tableHeader}>
              {rowsSelectionEnabled && (
                <SelectBox checked={allSelected} label="Select all rows" onToggle={toggleAll} style={styles.checkboxCell} />
              )}
              {mainCols.map((col) => (
                <TouchableOpacity
                  {...buttonA11y({ disabled: !col.sortable, hint: col.sortable ? 'Sorts by this column' : undefined })}
                  key={col.fieldId}
                  style={styles.headerCell}
                  disabled={!col.sortable}
                  onPress={() => toggleSort(col.sortingProperty || col.fieldId)}
                >
                  <Text style={styles.headerText}>
                    {col.label}
                    {sortMark(col.sortingProperty || col.fieldId)}
                  </Text>
                </TouchableOpacity>
              ))}
              {editableCols.length > 0 && <View style={styles.editHeaderCell} />}
            </View>

            {/* Rows: tapping one opens its detail (link action / primary row action).
                Group header rows (groupBy) are presentation-only — no press, no selection. */}
            <FlatList
                ref={listRef as never}
                onScroll={onListScroll}
                scrollEventThrottle={64}
                scrollEnabled={!nestedInScroll}
                {...endReached}
              data={displayRows}
              keyExtractor={(_, i) => String(i)}
              contentContainerStyle={fabClearance}
              renderItem={({ item }) =>
                isGroupRow(item) ? (
                  <View style={[styles.tableRow, styles.groupTableRow]}>
                    {rowsSelectionEnabled && <View style={styles.checkboxCell} />}
                    {mainCols.map((col) => (
                      <View key={col.fieldId} style={styles.cell}>
                        <Text style={styles.groupCellText} numberOfLines={1}>
                          {groupRowCellText(item, asAggregatable(col), labelColumnId, groupColumnLabel)}
                        </Text>
                      </View>
                    ))}
                    {editableCols.length > 0 && <View style={styles.editHeaderCell} />}
                  </View>
                ) : (
                  <DraggableRow row={item} drag={rowDrag}>
                  <View style={[styles.tableRow, rowLook(item), isReturnedRow(item) && styles.rowSelected]}>
                    {rowsSelectionEnabled && (
                      <SelectBox
                        checked={isSelected(item)}
                        label={rowCheckboxLabel(item[colDefs[0]?.fieldId ?? ''])}
                        onToggle={() => toggleRow(item)}
                        style={styles.checkboxCell}
                      />
                    )}
                    <TouchableOpacity {...rowA11y(item)} {...returnedRowRef(item)} style={styles.tableRowBlock} onPress={() => handleRowPress(item)}>
                    <View style={styles.tableRowCells}>
                    {mainCols.map((col, colIndex) => {
                      const tip = cellTooltipText(item, col.tooltipPath);
                      const shown = shownOf(item);
                      const tablePicture = isImageColumn(col) ? pictureUrlOf(shown[col.fieldId]) : undefined;
                      const content = isImageColumn(col)
                        ? (tablePicture ? <Image source={{ uri: tablePicture }} style={styles.listLeading} accessibilityIgnoresInvertColors importantForAccessibility="no" accessibilityElementsHidden /> : null)
                        : <CellValue col={col} row={shown} textStyle={styles.cellText} />;
                      // a record changed on this device and not yet accepted by the server (src/offline)
                      const notSynced = colIndex === 0 ? notSyncedOf(item, uiLocale()) : null;
                      const marked = notSynced ? <View>{content}<StatusChip label={notSynced} tone="warning" /></View> : content;
                      if (col.display) return renderDisplayCell(col, item, styles.cell, marked);
                      return tip ? (
                        <TouchableOpacity
                          {...buttonA11y({ hint: 'Long-press for details' })}
                          key={col.fieldId}
                          style={styles.cell}
                          onPress={() => handleRowPress(item)}
                          onLongPress={() => Alert.alert(col.label, tip)}
                        >
                          {content}
                        </TouchableOpacity>
                      ) : (
                        <View key={col.fieldId} style={styles.cell}>{marked}</View>
                      );
                    })}
                    </View>
                    {/* as wide as the row's cells (fixed CELL_WIDTH each), never wider: a long value is cut, not the row widened */}
                    {renderExtraLines(item, [styles.extraLinesTable, { width: mainCols.length * CELL_WIDTH }])}
                    </TouchableOpacity>
                    {editableCols.length > 0 && (
                      <IconButton icon="pencil-outline" accessibilityLabel="Edit row" style={styles.editPencilCell} onPress={() => setEditingRow(item)} />
                    )}
                    <RowActionsButton row={item} actionColumnIds={actionColumnIds} state={state} style={styles.rowMenuCell} />
                  </View>
                  </DraggableRow>
                )
              }
            />

            {/* Totals footer: whole-filtered-set aggregates, pinned under the rows. */}
            {!!footers && (
              <View style={[styles.tableRow, styles.totalsTableRow]}>
                {rowsSelectionEnabled && <View style={styles.checkboxCell} />}
                {mainCols.map((col) => (
                  <View key={col.fieldId} style={styles.cell}>
                    <Text style={styles.totalsCellText} numberOfLines={1}>{footers[col.fieldId] ?? ''}</Text>
                  </View>
                ))}
                {editableCols.length > 0 && <View style={styles.editHeaderCell} />}
              </View>
            )}
          </View>
        </ScrollView>
      )}

      {summaryBottom && rawRows.length > 0 && <SummaryBand lines={summaryLines} bottom />}

      {editingRow && (
        <GridRowForm
          columns={editableCols.map((c) => {
            const cm = (c.metadata ?? {}) as Record<string, unknown>;
            return {
              id: String(cm['id'] ?? ''),
              label: (cm['label'] as string) ?? '',
              dataType: (cm['dataType'] as string) ?? '',
              editorType: cm['editorType'] as string | null,
              editorOptions: cm['editorOptions'] as { value: string; label: string }[] | null,
            };
          })}
          row={editingRow}
          isNew={false}
          onSave={(row) => void saveEditedRow(row)}
          onDelete={() => setEditingRow(null)}
          onCancel={() => setEditingRow(null)}
        />
      )}

      {nextPage !== null && rawRows.length > 0 && <MateuButton label={pagingTexts(uiLocale()).more} onPress={() => { askedPage.current = null; moreRows.current(); }} />}
      {!infinite && totalElements > pageSize && pageSize > 0 && (
        <View style={styles.paginationBar} onLayout={(e) => setPaginationHeight(e.nativeEvent.layout.height)}>
          <IconButton icon="chevron-left" mode="outlined" accessibilityLabel={pagingTexts(uiLocale()).previous} disabled={!hasPrevious || restLoading} onPress={() => hasPrevious && changePage(-1)} />
          <PaperText variant="bodyMedium" style={styles.paginationInfo}>
            {pagingTexts(uiLocale()).caption(pageNumber + 1, totalPages, totalElements)}
          </PaperText>
          <IconButton icon="chevron-right" mode="outlined" accessibilityLabel={pagingTexts(uiLocale()).next} disabled={!hasNext || restLoading} onPress={() => hasNext && changePage(1)} />
        </View>
      )}

      {createButton && (
        <FAB
          icon="plus"
          label={createButton.label || 'New'}
          accessibilityLabel={createButton.label || 'New'}
          disabled={!!createButton.disabled}
          style={[styles.createFab, { bottom: (totalElements > pageSize && pageSize > 0 ? paginationHeight : 0) + 16 }]}
          onPress={() => pressButton(createButton)}
        />
      )}

      {/* Saved views: apply / save / default / delete named snapshots of the search conditions. */}
      <Portal>
      <Dialog visible={viewsOpen} onDismiss={() => setViewsOpen(false)} style={styles.dialog}>
        <Dialog.Title>Saved views</Dialog.Title>
          <Dialog.Content>
            {savedViews.length === 0 && <Text style={styles.columnsLabelDim}>No saved views yet.</Text>}
            {savedViews.map((v) => (
              <View key={v.name} style={styles.columnsRow}>
                {renamingView === v.name ? (
                  <PaperTextInput mode="outlined" dense autoFocus style={styles.viewNameInput} label={`Rename “${v.name}”`}
                    value={renameText} onChangeText={setRenameText} onSubmitEditing={() => renameSavedView(v.name)} onBlur={() => setRenamingView(null)} />
                ) : (
                  <TouchableOpacity {...buttonA11y({ label: `Apply ${v.name}` })} style={styles.viewApply} onPress={() => applyView(v)}>
                    <Text style={styles.columnsLabel}>{v.name}</Text>
                  </TouchableOpacity>
                )}
                <IconButton icon="pencil-outline" accessibilityLabel={`Rename ${v.name}`} onPress={() => { setRenamingView(v.name); setRenameText(v.name); }} />
                <IconButton icon={v.isDefault ? 'star' : 'star-outline'} accessibilityLabel="Default" accessibilityState={{ selected: !!v.isDefault }} onPress={() => toggleDefaultView(v.name)} />
                <IconButton icon="delete-outline" accessibilityLabel="Delete" onPress={() => removeView(v.name)} />
              </View>
            ))}
            <View style={styles.viewSaveRow}>
              <PaperTextInput
                mode="outlined"
                dense
                style={styles.viewNameInput}
                label="Save current as…"
                value={newViewName}
                onChangeText={setNewViewName}
              />
              <MateuButton label="Save" buttonStyle="primary" accessibilityLabel="Save view" disabled={!newViewName.trim()} onPress={saveCurrentView} />
            </View>
          </Dialog.Content>
      </Dialog>
      </Portal>

      {/* "Move to…": dragging the selected rows onto a DropZone without dragging (a screen reader's way). */}
      <Portal>
      <Dialog visible={moveOpen} onDismiss={() => setMoveOpen(false)} style={styles.dialog}>
        <Dialog.Title>{moveToLabel(selectedRows.length)}</Dialog.Title>
          <Dialog.Content>
            {dropZones.length === 0 && <Text style={styles.columnsLabelDim}>No destinations on this screen.</Text>}
            {dropZones.map((zone) => (
              <TouchableOpacity {...buttonA11y({ label: zoneLabel(zone.meta) })}
                key={zone.key} style={styles.columnsRow} onPress={() => moveTo(zone)}>
                <View>
                  <Text style={styles.columnsLabel}>{zoneLabel(zone.meta)}</Text>
                  {!!zone.meta.title && !!zone.meta.subtitle && (
                    <Text style={styles.columnsLabelDim}>{zone.meta.subtitle}</Text>
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </Dialog.Content>
      </Dialog>
      </Portal>

      {/* Column chooser: show/hide and reorder columns (persisted per UI; the identity column stays first). */}
      <Portal>
      <Dialog visible={columnsOpen} onDismiss={() => setColumnsOpen(false)} style={styles.dialog}>
        <Dialog.Title>Columns</Dialog.Title>
          <Dialog.Content>
            {orderedColDefs.map((c, i) => {
              const isProtected = c.fieldId === protectedColId;
              const visible = !hiddenCols.includes(c.fieldId);
              return (
                <View key={c.fieldId} style={styles.columnsRow}>
                  <SelectBox checked={visible} label={c.label} disabled={isProtected} onToggle={() => toggleColumn(c.fieldId)} />
                  <Text style={[styles.columnsLabel, styles.columnsLabelFlex, isProtected && styles.columnsLabelDim]}>
                    {c.label}{isProtected ? ' (required)' : ''}
                  </Text>
                  {!isProtected && (
                    <>
                      <IconButton icon="arrow-up" size={20} disabled={i <= 1} accessibilityLabel={`Move ${c.label} up`} onPress={() => shiftColumn(c.fieldId, -1)} style={styles.columnsMove} />
                      <IconButton icon="arrow-down" size={20} disabled={i >= orderedColDefs.length - 1} accessibilityLabel={`Move ${c.label} down`} onPress={() => shiftColumn(c.fieldId, 1)} style={styles.columnsMove} />
                    </>
                  )}
                </View>
              );
            })}
          </Dialog.Content>
          <Dialog.Actions>
            <PaperButton onPress={() => setColumnsOpen(false)}>Done</PaperButton>
          </Dialog.Actions>
      </Dialog>
      </Portal>
    </View>
  );
}

/** Hierarchical rows (GridLayout.tree): indentation + expand carets; the caret is its own tap
 *  target so selectable group rows can still expand (same rule as the tree select). */
function TreeRows({ rows, colDefs, depth, onPress, expandAll, opens, selected, rowLook }: {
  rows: Record<string, unknown>[];
  colDefs: { fieldId: string; label: string; valueLabels?: Record<string, string> | null; line?: number }[];
  /** A node's tone (rowToneWhen / @RowStatus): its coloured edge + wash. */
  rowLook?: (row: Record<string, unknown>) => unknown;
  depth: number;
  onPress: (row: Record<string, unknown>) => void;
  /** While searching: what is left is the way to a match, so it shows open. */
  expandAll?: boolean;
  /** Whether the row has somewhere to go when pressed (a rowRoute, a view action — never a group
   *  node, `viewable: false`, which only unfolds). */
  opens: (row: Record<string, unknown>) => boolean;
  /** The row on screen that is the selected one (a collection-detail page's). */
  selected?: (row: Record<string, unknown>) => boolean;
}) {
  // a group holding the selected row starts open (the selection is never hidden)
  const holdsSelected = (row: Record<string, unknown>): boolean => treeChildrenOf(row).some((c) => !!selected?.(c) || holdsSelected(c));
  // a lone root (the Sun, one company) says nothing closed: it opens by itself
  const [openRows, setOpenRows] = useState<number[]>(() => rows.map((r, i) => ((depth === 0 && rows.length === 1) || holdsSelected(r) ? i : -1)).filter((i) => i >= 0));
  return (
    <View accessibilityRole={depth === 0 ? 'list' : undefined}>
      {rows.map((row, i) => {
        const children = treeChildrenOf(row);
        const open = !!expandAll || openRows.includes(i);
        // @Line: the node's line-1 columns are its name and supporting text; the other lines are
        // drawn under them as «Label: value» pairs, as the table and list layouts do
        const lineOne = splitLines(colDefs).first;
        const name = rowCellText(row, lineOne[0]);
        const supporting = lineOne.slice(1).map((c) => rowCellText(row, c)).filter(Boolean).join(' · ');
        const lines = isMultiLine(colDefs) ? rowLines(colDefs, row, lineColumnOf as never) : [];
        const toggle = () => setOpenRows(openRows.includes(i) ? openRows.filter((n) => n !== i) : [...openRows, i]);
        const isSelected = !!selected?.(row);
        const canOpen = opens(row);
        return (
          <View key={i}>
            <View style={[styles.treeRow, { paddingLeft: 4 + depth * 20 }, rowLook?.(row) as never, isSelected && styles.rowSelected]}>
              {children.length > 0 ? (
                <IconButton icon={open ? 'chevron-down' : 'chevron-right'} size={22} style={styles.treeCaret} onPress={toggle}
                  accessibilityLabel={`${open ? 'Collapse' : 'Expand'} ${name}`} accessibilityState={{ expanded: open }} />
              ) : (
                <View style={styles.treeCaret} />
              )}
              <TouchableRipple {...buttonA11y({ label: name })}
                accessibilityState={{ selected: isSelected, ...(children.length > 0 && !canOpen ? { expanded: open } : {}) }}
                style={styles.treeLabel} onPress={() => (canOpen ? onPress(row) : children.length > 0 ? toggle() : undefined)}>
                <View>
                  <PaperText variant="titleMedium" style={[styles.listHeadline, isSelected && styles.rowSelectedText]} numberOfLines={1}>{name}</PaperText>
                  {!!supporting && <PaperText variant="bodyMedium" style={styles.listSecondary} numberOfLines={1}>{supporting}</PaperText>}
                  {lines.length > 0 && (
                    <View style={styles.extraLines}>
                      {lines.map((line, li) => (
                        <View key={li} style={styles.extraLine}>
                          {line.map((pair) => (
                            <Text key={pair.id} style={styles.extraPair} numberOfLines={1} ellipsizeMode="tail" accessibilityLabel={linePairTitle(pair)}>
                              <Text style={styles.extraLabel}>{`${pair.label}: `}</Text>
                              {pair.text}
                            </Text>
                          ))}
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </TouchableRipple>
            </View>
            {open && children.length > 0 && (
              <TreeRows rows={children} colDefs={colDefs} depth={depth + 1} onPress={onPress} expandAll={expandAll} opens={opens} selected={selected} rowLook={rowLook} />
            )}
          </View>
        );
      })}
    </View>
  );
}

/** Filter widgets under the search bar. Range stereotypes (dateRange/numberRange) write the
 *  crud's `<field>_from`/`<field>_to` state keys; multiSelect writes a value list; everything
 *  else reuses the standard form field widgets against the local filter-values map. */
function FilterPanel({ filters, values, onChange, onApply, onClear }: {
  filters: FilterFieldMeta[];
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  onApply: () => void;
  onClear: () => void;
}) {
  return (
    <View style={styles.filterPanel}>
      <FilterFields filters={filters} values={values} onChange={onChange} />
      <View style={styles.filterButtons}>
        <MateuButton label="Clear filters" buttonStyle="tertiary" onPress={onClear} />
        <MateuButton label="Apply" buttonStyle="primary" onPress={onApply} />
      </View>
    </View>
  );
}

/** The quick filters (`@MainFilter`): inline fields above the rows, stacked on a phone, and one
 *  Search button — never in the panel, never a chip; a range is its two inputs. */
function QuickFilters({ filters, values, onChange, onSearch }: {
  filters: FilterFieldMeta[];
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  onSearch: () => void;
}) {
  return (
    <View style={styles.quickFilters}>
      <FilterFields filters={filters} values={values} onChange={onChange} onSubmit={onSearch} />
      <View style={styles.filterButtons}>
        <MateuButton label={pagingTexts(uiLocale()).search} buttonStyle="primary" onPress={onSearch} />
      </View>
    </View>
  );
}

/** One widget per filter, writing the crud's state keys into the local filter-values map. */
function FilterFields({ filters, values, onChange, onSubmit }: {
  filters: FilterFieldMeta[];
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  /** The keyboard's Search key in a text input (the quick filters search on it). */
  onSubmit?: () => void;
}) {
  const set = (key: string, value: unknown) => onChange({ ...values, [key]: value });

  return (
    <>
      {filters.map((f) => {
        const stereotype = f.stereotype ?? '';
        if (stereotype === 'dateRange' || stereotype === 'numberRange') {
          const isDate = stereotype === 'dateRange';
          return (
            <View key={f.fieldId} style={styles.filterItem}>
              <Text style={styles.filterLabel}>{f.label || f.fieldId}</Text>
              <View style={styles.filterRangeRow}>
                {isDate ? (
                  <>
                    <View style={styles.filterRangeInput}>
                      <DateField
                        value={String(values[`${f.fieldId}_from`] ?? '')}
                        editable
                        placeholder="From"
                        onChange={(v) => set(`${f.fieldId}_from`, v)}
                      />
                    </View>
                    <View style={styles.filterRangeInput}>
                      <DateField
                        value={String(values[`${f.fieldId}_to`] ?? '')}
                        editable
                        placeholder="To"
                        onChange={(v) => set(`${f.fieldId}_to`, v)}
                      />
                    </View>
                  </>
                ) : (
                  <>
                    <TextInput
                      style={[styles.searchInput, styles.filterRangeInput]}
                      value={String(values[`${f.fieldId}_from`] ?? '')}
                      onChangeText={(v) => set(`${f.fieldId}_from`, v)}
                      placeholder="From"
                      keyboardType="decimal-pad"
                      autoCapitalize="none"
                      onSubmitEditing={onSubmit}
                    />
                    <TextInput
                      style={[styles.searchInput, styles.filterRangeInput]}
                      value={String(values[`${f.fieldId}_to`] ?? '')}
                      onChangeText={(v) => set(`${f.fieldId}_to`, v)}
                      placeholder="To"
                      keyboardType="decimal-pad"
                      autoCapitalize="none"
                      onSubmitEditing={onSubmit}
                    />
                  </>
                )}
              </View>
            </View>
          );
        }
        if (stereotype === 'multiSelect') {
          const selected = Array.isArray(values[f.fieldId]) ? (values[f.fieldId] as string[]) : [];
          return (
            <View key={f.fieldId} style={styles.filterItem}>
              <Text style={styles.filterLabel}>{f.label || f.fieldId}</Text>
              <View style={styles.filterChips}>
                {(f.options ?? []).map((opt) => {
                  const on = selected.includes(opt.value);
                  return (
                    <Chip
                      key={opt.value}
                      mode="outlined"
                      selected={on}
                      showSelectedOverlay
                      accessibilityLabel={opt.label}
                      accessibilityState={{ selected: on }}
                      onPress={() =>
                        set(f.fieldId, on ? selected.filter((v) => v !== opt.value) : [...selected, opt.value])
                      }
                    >
                      {opt.label}
                    </Chip>
                  );
                })}
              </View>
            </View>
          );
        }
        return (
          <FormFieldRenderer
            key={f.fieldId}
            metadata={f as never}
            state={values}
            onStateChange={set}
          />
        );
      })}
    </>
  );
}

const CELL_WIDTH = 140;
/** room under the last row so it scrolls clear of the create FAB (56 + its 16 margin + 16) */
const CREATE_FAB_CLEARANCE = 88;

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.surface },
  createFab: { position: 'absolute', right: 16, zIndex: 10 },
  header: { paddingHorizontal: 16, paddingTop: dense(20), paddingBottom: dense(8) },
  title: { color: theme.ink, fontWeight: '600' },
  subtitle: { color: theme.muted, marginTop: 4 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 14, gap: 8 },
  toolbarButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, flexGrow: 1, flexShrink: 1 },
  searchBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16, paddingRight: 8, paddingTop: 8, paddingBottom: 12, gap: 0 },
  searchIcon: { marginHorizontal: 0 },
  searchInput: { flex: 1, backgroundColor: theme.scheme === 'dark' ? '#2A2C31' : '#E9EBF0', borderRadius: theme.radiusPill, elevation: 0, minHeight: 48 },
  searchInputText: { fontSize: 16, minHeight: 0 },
  filterCount: { position: 'absolute', top: 4, right: 2, minWidth: 16, height: 16, borderRadius: 8, overflow: 'hidden', backgroundColor: theme.primary, color: theme.onPrimary, fontSize: 11, fontWeight: '700', textAlign: 'center', lineHeight: 16 },
  dialog: { backgroundColor: theme.surface, borderRadius: theme.radiusLg },
  tableHeader: { flexDirection: 'row', backgroundColor: theme.background, borderBottomWidth: 1, borderBottomColor: theme.border },
  headerCell: { width: CELL_WIDTH, padding: dense(10) },
  columnsBar: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 8 },
  layoutBar: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 8 },
  layoutToggle: { margin: 0 },
  columnsBtn: { paddingHorizontal: 10, paddingVertical: 4, minHeight: 36, justifyContent: 'center' },
  columnsBtnText: { color: theme.info, fontSize: 14, fontWeight: '600' },
  columnsBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)', justifyContent: 'center', padding: 24 },
  columnsSheet: { backgroundColor: theme.white, borderRadius: theme.radiusSm, padding: 16, maxHeight: '80%' },
  columnsTitle: { fontSize: 16, fontWeight: '600', color: theme.ink, marginBottom: 8 },
  columnsRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 10 },
  columnsCheck: { fontSize: 16, color: theme.ink },
  columnsLabel: { fontSize: 14, color: theme.ink },
  columnsLabelFlex: { flex: 1 },
  columnsMove: { margin: 0 },
  columnsLabelDim: { color: theme.faint, fontSize: 14, paddingVertical: 6 },
  viewApply: { flex: 1 },
  viewSaveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  viewNameInput: { flex: 1, backgroundColor: theme.surface },
  headerText: { fontWeight: '600', fontSize: 14, color: theme.ink },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.divider },
  tableRowCells: { flexDirection: 'row' },
  // @Line: a row's cells and its extra lines are ONE block (the divider is the row's own border)
  tableRowBlock: { flexDirection: 'column' },
  extraLines: { gap: 2, marginTop: 2 },
  extraLinesTable: { paddingHorizontal: 10, paddingBottom: 8, marginTop: -4 },
  extraLinesCard: { paddingHorizontal: 12, paddingTop: 2 },
  extraLine: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16 },
  extraPair: { fontSize: 12, color: theme.muted, maxWidth: '100%', flexShrink: 1 },
  extraLabel: { fontSize: 12, color: theme.faint },
  cardWrap: {},
  btnDestructive: { borderColor: theme.danger, backgroundColor: theme.white },
  btnDestructiveText: { color: theme.danger, fontWeight: '600' },
  cell: { width: CELL_WIDTH, padding: dense(10), justifyContent: 'center' },
  cellText: { fontSize: 14, color: theme.ink },
  actionCell: { width: 80 },
  paginationBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.divider, backgroundColor: theme.surface, gap: 8 },
  paginationInfo: { flex: 1, textAlign: 'center', color: theme.muted },
  btnPrimary: { backgroundColor: theme.primary, paddingHorizontal: 16, paddingVertical: 8, minHeight: theme.minTouch, justifyContent: 'center', borderRadius: theme.radiusSm },
  btnPrimaryText: { color: theme.onFill, fontWeight: '600', fontSize: 14 },
  btnDefault: { backgroundColor: theme.background, paddingHorizontal: 16, paddingVertical: 8, minHeight: theme.minTouch, justifyContent: 'center', borderRadius: theme.radiusSm, borderWidth: 1, borderColor: theme.border },
  btnDefaultText: { color: theme.ink, fontSize: 14 },
  btnDisabled: { opacity: 0.4 },
  filterPanel: { marginHorizontal: 16, marginBottom: 12, padding: 16, borderRadius: theme.radiusMd, backgroundColor: theme.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.border },
  filterItem: { marginBottom: 12 },
  quickFilters: { marginHorizontal: 16, marginBottom: 12 },
  filterLabel: { fontSize: 12, color: theme.muted, marginBottom: 4, fontWeight: '500' },
  filterRangeRow: { flexDirection: 'row', gap: 8 },
  filterRangeInput: { flex: 1 },
  filterChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: theme.border, backgroundColor: theme.white },
  filterChipOn: { backgroundColor: theme.primary, borderColor: theme.primary },
  filterChipOnText: { color: theme.onFill, fontSize: 14 },
  filterButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 4 },
  emptyState: { alignItems: 'center', padding: 40 },
  preSearch: { padding: 12, gap: 12 },
  emptyStateIcon: { fontSize: 32, marginBottom: 8 },
  emptyStateAction: { marginTop: 12 },
  emptyStateText: { fontSize: 14, color: theme.faint },
  cardRow: { marginHorizontal: 16, marginTop: dense(10), borderRadius: theme.radiusMd, backgroundColor: theme.surface, borderColor: theme.border },
  cardRipple: { borderRadius: theme.radiusMd, overflow: 'hidden' },
  cardBody: { padding: dense(16) },
  cardPicture: { width: '100%', aspectRatio: 16 / 9, backgroundColor: theme.divider },
  cardLine: { flexDirection: 'row', alignItems: 'baseline', gap: 6, marginTop: 2 },
  cardLabel: { fontSize: 11, color: theme.faint, minWidth: 90 },
  cardPrimary: { fontSize: 16, fontWeight: '600', color: theme.ink },
  cardValue: { fontSize: 14, color: theme.ink, flex: 1 },
  // Material's three-line list item: 88dp (8 + headline 24 + supporting 20 + 6 + chip 22 + 8)
  listRow: { flex: 1, paddingLeft: 16, paddingRight: 4, paddingVertical: dense(8), minHeight: dense(72), justifyContent: 'center' },
  listRowSelectable: { paddingLeft: 4 },
  listRowInner: { flexDirection: 'row', alignItems: 'center' },
  listLeading: { width: 40, height: 40, borderRadius: 20, marginRight: 16, backgroundColor: theme.divider },
  listRowText: { flex: 1, minWidth: 0 },
  listHeadline: { color: theme.ink },
  listSecondary: { color: theme.muted },
  listChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  listChevron: { marginHorizontal: 8, justifyContent: 'center' },
  // the selected row (a collection-detail page's): tinted with the accent, like a selected list item
  rowSelected: { backgroundColor: theme.primaryContainer },
  rowSelectedText: { color: theme.onPrimaryContainer },
  treeRow: { flexDirection: 'row', alignItems: 'center', minHeight: dense(56), borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  treeCaret: { width: 40, height: 40, margin: 0, alignItems: 'center', justifyContent: 'center' },
  treeLabel: { flex: 1, minHeight: dense(56), justifyContent: 'center', paddingRight: 16 },
  editHeaderCell: { width: 44 },
  editPencilCell: { width: 44, alignItems: 'center', justifyContent: 'center' },
  editPencilCard: { position: 'absolute', top: 14, right: 22, zIndex: 2, margin: 0 },
  rowMenuCard: { position: 'absolute', top: 14, right: 22, zIndex: 2 },
  rowMenuCardShifted: { right: 66 },
  rowMenuList: { alignSelf: 'center' },
  rowMenuCell: { width: 48, alignItems: 'center', justifyContent: 'center' },
  editPencilList: { alignSelf: 'center', margin: 0 },
  mdDetail: { paddingHorizontal: 16, paddingVertical: 12, gap: 8, backgroundColor: theme.background, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  mdDetailRow: { gap: 2 },
  mdOpen: { alignSelf: 'flex-start', marginTop: 4 },
  editPencilText: { fontSize: 16, color: theme.primary },
  // bulk row selection
  checkboxCell: { width: 40, alignItems: 'center', justifyContent: 'center' },
  checkboxCard: { position: 'absolute', top: 18, left: 20, zIndex: 2 },
  checkboxList: { paddingLeft: 8, justifyContent: 'center' },
  checkboxText: { fontSize: 16, color: theme.primary },
  cardLineSelectable: { paddingLeft: 40 },
  listRowWrap: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.divider },
  // groups + totals
  groupTableRow: { backgroundColor: theme.infoBg },
  groupCellText: { fontSize: 14, fontWeight: '700', color: theme.ink },
  totalsTableRow: { backgroundColor: theme.background, borderTopWidth: 1, borderTopColor: theme.border },
  totalsCellText: { fontSize: 14, fontWeight: '700', color: theme.ink },
  groupBand: { backgroundColor: theme.infoBg, paddingHorizontal: 12, paddingVertical: 8, marginTop: 8 },
  groupBandText: { fontSize: 14, fontWeight: '700', color: theme.ink },
  totalsBand: { backgroundColor: theme.background, borderTopWidth: 1, borderTopColor: theme.border, paddingHorizontal: 12, paddingVertical: 8 },
  totalsBandText: { fontSize: 14, fontWeight: '700', color: theme.ink },
}));

/**
 * "View as" (gridLayouts): a compact segmented toggle — a named group of icon toggle buttons, each
 * with its layout's name (its accessible name) and its pressed state (accessibilityState.checked).
 */
function GridLayoutSwitcher({ offered, active, onChoose }: { offered: string[]; active: string; onChoose: (layout: string) => void }) {
  const locale = uiLocale();
  return (
    <View style={styles.layoutBar} role="group" accessibilityLabel={gridLayoutTexts(locale).viewAs}>
      {offered.map((layout) => {
        const pressed = layout === active;
        return (
          <IconButton
            key={layout}
            icon={GRID_LAYOUT_ICONS[layout] ?? 'table'}
            size={20}
            mode={pressed ? 'contained-tonal' : undefined}
            selected={pressed}
            accessibilityLabel={gridLayoutName(layout, locale)}
            {...toggleA11y(pressed)}
            style={styles.layoutToggle}
            onPress={() => { if (!pressed) onChoose(layout); }}
          />
        );
      })}
    </View>
  );
}
