/**
 * What a collection remembers when one of its rows is opened (design/navigation-in-depth.md §5–6):
 * where the list was (its scroll offset) and which row was opened — so coming BACK finds the list
 * as the user left it, the opened row focused and highlighted — and the page of rows that was on
 * screen (ids, routes, labels, page, size, total) with what asks the collection for another page,
 * so the record it opened gets an automatic previous / next (core/sideways.ts) that crosses page
 * boundaries.
 *
 * Pure: the storage is handed in — in memory for the phone (per session: the module's
 * `sessionMemory`, one per JS context), `sessionStorage` for the React web renderers (per tab).
 *
 * A collection is keyed by its SCREEN's identity and its listing id: on the web its URL with its own
 * query (search, filters, page, sort — another query is another collection), on the phone (no URL)
 * the route, and its query state travels in the entry and is applied again on return.
 *
 * "Reached from the collection": an entry opened from is ACTIVE until the collection is shown again
 * (a return consumes it). A record page looks for itself among the active entries' remembered pages
 * (the latest opened first) — found = it gets the automatic prev / next; a cold deep link finds
 * nothing (decision 4).
 */
import { normalizeRoute, sidewaysOf, type FetchedPage, type RememberedPage, type Sideways } from './sideways.ts';

type Dict = Record<string, unknown>;

/** The part of Web Storage this needs (sessionStorage fits it; so does a Map). */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** A store in memory. */
export function memoryStore(): KeyValueStore {
  const m = new Map<string, string>();
  return {
    getItem: (k) => (m.has(k) ? m.get(k)! : null),
    setItem: (k, v) => { m.set(k, v); },
    removeItem: (k) => { m.delete(k); },
  };
}

/** How to ask the collection for another page: the server's `search` of the listing, or its REST source. */
export type PageReplay =
  | {
    kind: 'server';
    /** The request the listing's search makes (componentState = the listing's search state). */
    route: string; consumedRoute: string; serverSideType: string; initiatorComponentId: string;
    componentState: Dict; listingId: string;
  }
  | {
    kind: 'rest';
    /** The listing's `rowsSource` as declared (resolved again when fetched). */
    source: Dict;
    /** The state its url is interpolated over (the listing's own search keys included). */
    state: Dict;
    /** The `route` scope (the view data's `_routeParams`). */
    route?: Dict;
    columnIds: string[];
    /** A server-paged source (`totalPath`): a page is one request; else fetched whole, paged here. */
    totalPath?: string | null;
    pageSize: number;
    /** A source fetched whole: the listing's filters, to cut the page here as the listing does. */
    filters?: Dict[] | null;
    /** A proxied source: the `__restfetch__` request of the listing's view. */
    proxy?: { route: string; consumedRoute: string; serverSideType: string; initiatorComponentId: string; componentState: Dict; listingId: string } | null;
  };

/** What computes a fetched row's route: the listing's rowRoute against its scopes and screen. */
export interface RowRouting {
  template: string;
  scope: { state?: Dict; data?: Dict };
  current: string;
}

export interface RememberedCollection {
  key: string;
  /** The pages remembered, the latest first (a page step adds one; a record looks in each). */
  pages: RememberedPage[];
  /** The list's scroll offset (px / dp) when the row was opened. */
  offset: number;
  /** The page number the row was opened from: without a query to put back (the web keys by URL), a
   *  return shows that page, so only a record of that page can be the one focused. */
  openedPage?: number;
  /** The id of the row last opened (or reached sideways) — the one focused on return. */
  openedId: string;
  /** Whether the next showing of the collection is a return (restore once). */
  returnPending: boolean;
  /** Whether records reached from it get the automatic prev / next (until the collection is shown again). */
  active: boolean;
  /** The order entries were opened in (the latest wins when two hold the record on screen). */
  openedAt: number;
  /** The listing's search state (search text, filters, sort, page) — the phone puts it back on return. */
  query?: Dict | null;
  replay?: PageReplay | null;
  routing?: RowRouting | null;
  /** The row field whose value labels a row (the identifier column). */
  labelField?: string | null;
}

const PREFIX = 'mateu-collection:';
const INDEX = 'mateu-collections';
/** Bounds: entries kept, and pages per entry. */
const MAX_ENTRIES = 20;
const MAX_PAGES = 5;

/** A collection's key: its screen (URL incl. its query on the web, route on the phone) and listing. */
export function collectionKeyOf(screen: string, listingId: string): string {
  return `${screen}#${listingId || 'crud'}`;
}

/** A row's id, as the collection and the records name it. */
export function rowIdOf(row: Dict | null | undefined): string {
  const id = row?.['id'] ?? row?.['_id'] ?? row?.['key'];
  if (id === undefined || id === null || id === '') return '';
  return typeof id === 'object' && 'value' in (id as Dict) ? String((id as Dict)['value']) : String(id);
}

const labelOf = (row: Dict, field: string | null | undefined): string | null => {
  if (!field) return null;
  const v = row[field];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'object') return 'value' in (v as Dict) ? String((v as Dict)['value']) : null;
  return String(v);
};

/**
 * A page of rows as it is remembered: their ids (rows without one are skipped — they cannot be
 * named), each row's route (`routeOf`: the rowRoute resolved; none when rows open by action) and
 * label (`labelField`: the identifier column).
 */
export function pageOfRows(rows: Dict[], p: {
  page: number; size: number; total?: number | null;
  routeOf?: ((row: Dict) => string | null | undefined) | null;
  labelField?: string | null;
}): RememberedPage {
  const kept = rows.filter((r) => r && typeof r === 'object' && !r['__mateuGroup'] && rowIdOf(r) !== '');
  const routes = p.routeOf ? kept.map((r) => p.routeOf!(r) || null) : null;
  const labels = p.labelField ? kept.map((r) => labelOf(r, p.labelField)) : null;
  return {
    ids: kept.map(rowIdOf),
    routes: routes && routes.some(Boolean) ? routes : null,
    labels: labels && labels.some((l) => l !== null) ? labels : null,
    page: Math.max(0, Number(p.page) || 0),
    size: Math.max(0, Number(p.size) || 0),
    total: p.total === undefined || p.total === null || !Number.isFinite(Number(p.total)) ? null : Number(p.total),
  };
}

/** Whether the route on screen is among the page's rows (by route, else by its id segment). */
export function pageHolds(page: RememberedPage, current: string): string | null {
  const here = normalizeRoute(current);
  const routes = page.routes ?? [];
  for (let i = 0; i < page.ids.length; i++) {
    const r = routes[i];
    if (r && normalizeRoute(r) === here) return page.ids[i];
  }
  const segments = current.split(/[?#]/)[0].split('/').filter((s) => s !== '');
  for (let s = segments.length - 1; s >= 0; s--) {
    let seg = segments[s];
    try { seg = decodeURIComponent(seg); } catch { /* kept as it is */ }
    if (page.ids.includes(seg)) return seg;
  }
  return null;
}

/** The return a collection restores, once. */
export interface CollectionReturn { offset: number; openedId: string; query: Dict | null }

/** The automatic sideways of the record on screen, and where it was found. */
export interface RecordSideways {
  key: string;
  page: RememberedPage;
  sideways: Sideways;
  replay: PageReplay | null;
  routing: RowRouting | null;
  labelField: string | null;
}

let clock = 0;
const nextTick = () => Math.max(Date.now(), ++clock);

/**
 * The memory over a store. Every call reads and writes through the store, so two hosts on one store
 * (the list screen and the record screen) see the same thing.
 */
export class CollectionMemory {
  private readonly store: KeyValueStore;

  constructor(store: KeyValueStore) {
    this.store = store;
  }

  private read(key: string): RememberedCollection | null {
    try {
      const raw = this.store.getItem(PREFIX + key);
      const e = raw ? (JSON.parse(raw) as RememberedCollection) : null;
      return e && Array.isArray(e.pages) ? e : null;
    } catch {
      return null;
    }
  }

  private keys(): string[] {
    try {
      const raw = this.store.getItem(INDEX);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.map(String) : [];
    } catch {
      return [];
    }
  }

  private write(entry: RememberedCollection): void {
    try {
      const keys = [entry.key, ...this.keys().filter((k) => k !== entry.key)];
      for (const old of keys.slice(MAX_ENTRIES)) this.store.removeItem(PREFIX + old);
      this.store.setItem(INDEX, JSON.stringify(keys.slice(0, MAX_ENTRIES)));
      this.store.setItem(PREFIX + entry.key, JSON.stringify(entry));
    } catch {
      /* a full or refused store: nothing is remembered, nothing breaks */
    }
  }

  /** The entry of a collection, as remembered. */
  get(key: string): RememberedCollection | null {
    return this.read(key);
  }

  /** A row of the collection is opened: remember where the list was, the row, its page and how to ask for another. */
  opened(key: string, p: {
    page: RememberedPage; offset: number; openedId: string; query?: Dict | null;
    replay?: PageReplay | null; routing?: RowRouting | null; labelField?: string | null;
  }): void {
    this.write({
      key,
      pages: [p.page],
      offset: Math.max(0, Number(p.offset) || 0),
      openedId: p.openedId,
      openedPage: p.page.page,
      returnPending: true,
      active: true,
      openedAt: nextTick(),
      query: p.query ?? null,
      replay: p.replay ?? null,
      routing: p.routing ?? null,
      labelField: p.labelField ?? null,
    });
  }

  /** Whether the collection's next showing is a return — without consuming it (a host that renders twice). */
  peekReturn(key: string): CollectionReturn | null {
    const e = this.read(key);
    return e && e.returnPending ? { offset: e.offset, openedId: e.openedId, query: e.query ?? null } : null;
  }

  /**
   * The collection is shown: when it is a return, what to restore (once) — and records reached
   * from it no longer get its prev / next (the user is back at the collection).
   */
  takeReturn(key: string): CollectionReturn | null {
    const e = this.read(key);
    if (!e || !e.returnPending) return null;
    this.write({ ...e, returnPending: false, active: false });
    return { offset: e.offset, openedId: e.openedId, query: e.query ?? null };
  }

  /**
   * The record on screen (its route, mount-relative): the automatic prev / next from the latest
   * active collection holding it, or null (not reached from a collection). Showing it also makes it
   * the row a return focuses, and its page the one a return shows.
   */
  atRecord(current: string): RecordSideways | null {
    const entries = this.keys().map((k) => this.read(k)).filter((e): e is RememberedCollection => !!e && e.active)
      .sort((a, b) => b.openedAt - a.openedAt);
    for (const e of entries) {
      for (const page of e.pages) {
        const id = pageHolds(page, current);
        if (id === null) continue;
        const sideways = sidewaysOf(page, current);
        // the phone puts the query back (page included); the web returns to the URL's page
        const returnShowsIt = !!e.query || e.openedPage === undefined || e.openedPage === page.page;
        if (returnShowsIt && (id !== e.openedId || (e.query && Number(e.query['page'] ?? 0) !== page.page))) {
          this.write({ ...e, openedId: id, query: e.query ? { ...e.query, page: page.page } : e.query });
        }
        return { key: e.key, page, sideways, replay: e.replay ?? null, routing: e.routing ?? null, labelField: e.labelField ?? null };
      }
    }
    return null;
  }

  /**
   * The collection a record at `route` (a trail level's, mount-relative) was reached from — the
   * latest active one holding it, with its page and how to ask it for more — WITHOUT touching the
   * memory (atRecord moves the row a return focuses; an ancestor level of the trail must not).
   * Null: not reached from a collection (a cold deep link).
   */
  recordIn(route: string): Omit<RecordSideways, 'sideways'> | null {
    const entries = this.keys().map((k) => this.read(k)).filter((e): e is RememberedCollection => !!e && e.active)
      .sort((a, b) => b.openedAt - a.openedAt);
    for (const e of entries) {
      for (const page of e.pages) {
        if (pageHolds(page, route) === null) continue;
        return { key: e.key, page, replay: e.replay ?? null, routing: e.routing ?? null, labelField: e.labelField ?? null };
      }
    }
    return null;
  }

  /**
   * The browser's Forward shows again the record a return left: its collection restores on the next
   * Back as it did on the first, and gives prev / next again. Only the record last opened from it —
   * the host calls this for a history move, never for a link.
   */
  revisited(current: string): void {
    const again = this.keys().map((k) => this.read(k)).filter((e): e is RememberedCollection => !!e && !e.active)
      .sort((a, b) => b.openedAt - a.openedAt)
      .find((e) => e.pages.some((page) => pageHolds(page, current) === e.openedId));
    if (again) this.write({ ...again, returnPending: true, active: true });
  }

  /** A page step answered: that page is remembered too (the latest first). */
  landed(key: string, page: RememberedPage): void {
    const e = this.read(key);
    if (!e) return;
    const pages = [page, ...e.pages.filter((p) => p.page !== page.page)].slice(0, MAX_PAGES);
    this.write({ ...e, pages });
  }
}

/** One memory per JS context: the phone's session (a process), never persisted. */
export const sessionMemory = new CollectionMemory(memoryStore());

/** The browser tab's `sessionStorage` (the React web renderers), else memory (no storage, or refused). */
export function sessionStorageOrMemory(): KeyValueStore {
  try {
    const s = (globalThis as { sessionStorage?: KeyValueStore }).sessionStorage;
    if (s) {
      const probe = '__mateu_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    }
  } catch {
    /* storage refused (privacy mode): memory */
  }
  return memoryStore();
}

/** The rows of a fetched page as the sideways rule takes them. */
export function fetchedOf(rows: Dict[], p: { total?: number | null; routing?: RowRouting | null; labelField?: string | null },
  routeOf: (row: Dict) => string | null | undefined): FetchedPage {
  const page = pageOfRows(rows, { page: 0, size: rows.length, total: p.total, routeOf: p.routing ? routeOf : null, labelField: p.labelField });
  return { ids: page.ids, routes: page.routes, labels: page.labels, total: page.total };
}

/**
 * Whether a remembered listing query (`{searchText, filters, sort, page}` — the phone's, which has no
 * URL to keep it) asks for something other than the listing's opening rows.
 */
export function queryAsksMore(q: Dict | null | undefined): boolean {
  if (!q) return false;
  const filters = (q['filters'] as Dict | undefined) ?? {};
  const set = Object.values(filters).some((v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0));
  return !!String(q['searchText'] ?? '').trim() || set || !!q['sort'] || Number(q['page'] ?? 0) > 0;
}
