/**
 * Moving sideways from a record (core/sideways.ts): a step to a row's route is a navigation; a step
 * to the ADJACENT page runs the collection's own search for that page — the same request the
 * listing makes (its REST source with `page`, or the server `search` of the listing with the page in
 * its search state) — then lands on its first (next) or last (previous) row, and that page is
 * remembered too. Used by the phone and the React web renderers.
 *
 * The I/O is handed in (`PageFetchDeps`), so the decision stays testable without a server.
 */
import { landingOf, type FetchedPage, type SidewaysStep } from './sideways.ts';
import { fetchedOf, type CollectionMemory, type PageReplay, type RecordSideways } from './collectionMemory.ts';
import { fetchExternalJson, getByPath, mapItemsToRows, type RestSourceCatalogue } from './restFetch.ts';
import { interpolate, interpolateUrl } from './expressions.ts';
import type { MateuSession } from './MateuSession.ts';
import type { RunActionParams } from '../api/MateuApiClient.ts';
import { restListingPage } from './restListing.ts';
import { siblingsOf, type SwitcherOption } from './levelSwitcher.ts';
import { rowRouteOf } from './rowOpen.ts';

type Dict = Record<string, unknown>;

export interface PageFetchDeps {
  /** A Mateu sync call (the listing's `search`, a proxied source's `__restfetch__`): the increment. */
  runAction(request: Dict): Promise<unknown>;
  /** A REST source fetched in the browser / on the device, its url interpolated over `state` and `route`. */
  fetchJson(source: Dict, state: Dict, route: Dict | undefined): Promise<unknown>;
  sources: Pick<RestSourceCatalogue, 'resolve' | 'pathOfField'>;
  appState?: Dict;
}

/** The listing page an increment carries (a search answer's data fragment). */
export function listingPageOfIncrement(increment: unknown, listingId: string): { rows: Dict[]; total: number | null } | null {
  const fragments = ((increment as Dict | null)?.['fragments'] as Dict[] | undefined) ?? [];
  for (const f of fragments) {
    const data = f?.['data'] as Dict | undefined;
    if (!data || typeof data !== 'object') continue;
    const own = (data[listingId] ?? data['crud'] ?? data) as Dict;
    const envelope = (own && typeof own === 'object' && 'page' in own ? own['page'] : null) as Dict | null;
    if (!envelope || typeof envelope !== 'object') continue;
    const rows = (envelope['content'] as Dict[] | undefined) ?? [];
    const total = Number(envelope['totalElements']);
    return { rows: Array.isArray(rows) ? rows : [], total: Number.isFinite(total) ? total : null };
  }
  return null;
}

/**
 * The rows of `page` of the collection, as its own search answers them (null: it could not be asked).
 * With `searchText` (the level switcher's box): the same search with that text instead of the one the
 * listing had — the server `search` gets it in its component state and `_searchState`, a REST source
 * in the state its url (and a page cut here) reads.
 */
export async function fetchPageRows(replay: PageReplay, page: number, deps: PageFetchDeps, searchText?: string | null): Promise<{ rows: Dict[]; total: number | null } | null> {
  const text = searchText === undefined || searchText === null ? null : String(searchText);
  if (replay.kind === 'server') {
    const searchState = text === null ? { ...replay.componentState, page } : { ...replay.componentState, page, searchText: text };
    const increment = await deps.runAction({
      route: replay.route,
      consumedRoute: replay.consumedRoute,
      actionId: 'search',
      serverSideType: replay.serverSideType || null,
      initiatorComponentId: replay.initiatorComponentId,
      componentState: { ...searchState, crud_selected_items: [] },
      appState: deps.appState ?? {},
      parameters: { _searchState: searchState },
      background: true,
    });
    return listingPageOfIncrement(increment, replay.listingId);
  }
  const serverPaged = !!replay.totalPath;
  const searched = text === null ? replay.state : { ...replay.state, searchText: text };
  const state = { ...searched, page: serverPaged ? page : 0 };
  let json: unknown;
  if (replay.proxy) {
    const increment = (await deps.runAction({
      route: replay.proxy.route,
      consumedRoute: replay.proxy.consumedRoute,
      actionId: '__restfetch__',
      serverSideType: replay.proxy.serverSideType || null,
      initiatorComponentId: replay.proxy.initiatorComponentId,
      componentState: { ...replay.proxy.componentState, ...state },
      appState: deps.appState ?? {},
      parameters: { _sourceKind: 'rows', _sourceId: replay.proxy.listingId },
      background: true,
    })) as Dict | null;
    json = ((increment?.['appData'] as Dict | undefined) ?? {})['_restfetch'];
  } else {
    json = await deps.fetchJson(replay.source, state, replay.route);
  }
  const resolved = deps.sources.resolve(replay.source) as Dict;
  const rows = mapItemsToRows(json, resolved?.['itemsPath'] as string | undefined, replay.columnIds,
    (f) => deps.sources.pathOfField(replay.source, f)) as Dict[];
  if (serverPaged) {
    const total = Number(getByPath(json, replay.totalPath!));
    return { rows, total: Number.isFinite(total) ? total : null };
  }
  // fetched whole: the page is cut here, with the listing's search, filters and sort (its state)
  const cut = restListingPage(rows, { columnIds: replay.columnIds, filters: (replay.filters ?? []) as never, state: { ...searched, page }, pageSize: replay.pageSize });
  // asked for a page beyond the last: none (restListingPage would answer the last one again)
  if (cut.pageNumber !== page) return { rows: [], total: cut.totalElements };
  return { rows: cut.content, total: cut.totalElements };
}

/**
 * Where a sideways step goes: a route at once, or — a page step — the collection asked for that
 * page, the record landed on, and the page remembered. Null: nowhere (an empty page, a failure).
 */
export async function routeOfStep(
  memory: CollectionMemory, at: RecordSideways, step: SidewaysStep, current: string, deps: PageFetchDeps,
): Promise<string | null> {
  if ('route' in step) return step.route;
  if (!at.replay) return null;
  let answer: { rows: Dict[]; total: number | null } | null;
  try {
    answer = await fetchPageRows(at.replay, step.page, deps);
  } catch {
    return null;
  }
  if (!answer) return null;
  const routing = at.routing;
  const fetched: FetchedPage = fetchedOf(answer.rows, { total: answer.total, routing, labelField: at.labelField }, (row) => {
    if (!routing) return null;
    const r = rowRouteOf(routing.template, row, routing.scope, routing.current);
    return r ? '/' + r.replace(/^\/+/, '') : null;
  });
  const landing = landingOf(at.page, current, step, fetched);
  if (!landing) return null;
  memory.landed(at.key, landing.page);
  return landing.route;
}

/**
 * The level switcher's search (navigation in depth §7): page 0 of the collection a trail level's
 * record was reached from, asked WITH the text typed, as records of that level
 * (levelSwitcher.siblingsOf). Null: the collection cannot be asked (no replay) or the answer was none.
 */
export async function searchLevelSiblings(
  at: Pick<RecordSideways, 'replay' | 'routing' | 'labelField'>, levelRoute: string, searchText: string, deps: PageFetchDeps,
): Promise<SwitcherOption[] | null> {
  if (!at.replay) return null;
  const answer = await fetchPageRows(at.replay, 0, deps, searchText);
  if (!answer) return null;
  const routing = at.routing;
  const fetched = fetchedOf(answer.rows, { total: answer.total, routing, labelField: at.labelField }, (row) => {
    if (!routing) return null;
    const r = rowRouteOf(routing.template, row, routing.scope, routing.current);
    return r ? '/' + r.replace(/^\/+/, '') : null;
  });
  return siblingsOf(fetched, levelRoute);
}

/** One side of the automatic peer navigation: its row's label ('' when none) and its step (null: disabled). */
export interface AutoPeer { label: string; step: SidewaysStep | null }

/**
 * The automatic previous / next a record page draws with its peer-nav header: null when the record
 * was not reached from a collection, or has nothing on either side (a single row). A missing side is
 * drawn disabled, like a declared peerNav's.
 */
export function autoPeersOf(at: RecordSideways | null | undefined): { prev: AutoPeer; next: AutoPeer } | null {
  if (!at || (!at.sideways.prev && !at.sideways.next)) return null;
  const side = (step: SidewaysStep | null): AutoPeer => ({ label: step && 'route' in step ? step.label ?? '' : '', step });
  return { prev: side(at.sideways.prev), next: side(at.sideways.next) };
}


/** A request shape as the view controller gives it (`requestShapeOf`). */
export interface RequestShape { route: string; consumedRoute: string; serverSideType: string; initiatorComponentId: string; componentState: Dict }

const jsonCopy = (v: Dict): Dict => {
  try {
    return JSON.parse(JSON.stringify(v ?? {})) as Dict;
  } catch {
    return {};
  }
};

/** The listing's state without what is no search (a selection travels with no page). */
const searchStateOf = (state: Dict): Dict => {
  const { crud_selected_items: _s, ...rest } = jsonCopy(state);
  return rest;
};

/**
 * How the listing asks for another page, as it would ask now: its REST source (with the state its
 * url reads, the route scope, the columns; proxied through its view's `__restfetch__` when the
 * source says so) or its view's server `search`.
 */
export function pageReplayOf(p: {
  listingId: string;
  rowsSource?: Dict | null;
  viaProxy?: boolean;
  totalPath?: string | null;
  pageSize: number;
  restState: Dict;
  route?: Dict;
  columnIds: string[];
  filters?: Dict[] | null;
  search: RequestShape;
  restfetch?: RequestShape | null;
}): PageReplay {
  if (!p.rowsSource) {
    return { kind: 'server', ...p.search, componentState: searchStateOf(p.search.componentState), listingId: p.listingId };
  }
  return {
    kind: 'rest',
    source: jsonCopy(p.rowsSource),
    state: searchStateOf(p.restState),
    route: p.route ? jsonCopy(p.route) : undefined,
    columnIds: [...p.columnIds],
    totalPath: p.totalPath ?? null,
    pageSize: p.pageSize,
    filters: p.filters ? (jsonCopy({ f: p.filters })['f'] as Dict[]) : null,
    proxy: p.viaProxy && p.restfetch
      ? { ...p.restfetch, componentState: searchStateOf(p.restfetch.componentState), listingId: p.listingId }
      : null,
  };
}

/** The I/O of a page step over a session: its Mateu client, its REST source catalogue. */
export function pageFetchDepsOf(session: MateuSession): PageFetchDeps {
  return {
    runAction: (request) => session.api.runAction(request as unknown as RunActionParams),
    fetchJson: (source, state, route) => {
      const ctx = { state, route: route ?? {}, appState: session.appState };
      return fetchExternalJson(source, (t) => interpolate(String(t ?? ''), ctx), (t) => interpolateUrl(String(t ?? ''), ctx), session.sources, state);
    },
    sources: session.sources,
    appState: session.appState,
  };
}
