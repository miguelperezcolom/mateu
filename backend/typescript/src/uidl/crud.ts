import type { Component } from "./components.js";
// CRUDs and capability listings.
//
//   class ProductsCrud extends Crud(Product) { fetch() {…} get(id) {…} save(p) {…} delete(id) {…} }
//   class Books extends Listing(Book, { searchable: true, filters: BookFilters }) { search(rq) {…} }
//
// A listing grows by DECLARING capabilities, as in the other servers: it is Navigable when it has
// a `view(id)` method, Editable with `edit(id)` + `save(form)`, Creatable with `creationForm()` +
// `create(form)`, Deletable with `deleteAllById(ids)`.
import { classMarker, type Ctor } from "./meta.js";

export interface Sort {
  field: string;
  direction: "ascending" | "descending";
}

export interface Pageable {
  page: number;
  size: number;
  sort: Sort[];
}

/** What a listing's search receives. */
export interface SearchRequest<F = unknown> {
  searchText: string;
  filters: F | null;
  pageable: Pageable;
}

/** A page of rows: `totalElements` set = the rows are already the page (database pushdown). */
/** One value of a summary line: the column label, its value (absent = none) and how to format it. */
export interface SummaryValue {
  label: string;
  value?: number;
  dataType: "money" | "integer" | "number";
  tone?: string;
}

/** One line of a listing's summary band (label absent = a single unlabelled totals line). */
export interface SummaryLine {
  label?: string;
  values: SummaryValue[];
}

/** A listing's always-visible summary band (`@summary`). Since 3.0.23. */
export interface ListingSummaryBand {
  lines: SummaryLine[];
}

/**
 * A bar drawn in a listing cell, on a scale from 0 to `scale`: a block from `start` to
 * `start + length`, in a tone — one row's span on a shared time axis (a trace's waterfall), a share
 * of a total, a progress. A row field typed `Bar` (`@type(Bar)` or a `Bar` initializer) is a `bar`
 * column. `scale` 0 or less = 100; `tone` success | warning | danger | info | neutral (absent = the
 * accent colour); `label` = the text alternative. Java's `io.mateu.uidl.data.Bar`. Experimental.
 */
export class Bar {
  constructor(
    readonly start: number,
    readonly length: number,
    readonly scale: number,
    readonly tone?: string,
    readonly label?: string,
  ) {}

  /** A progress or a share: a block from 0 to `percent`, on a scale of 100. */
  static percent(percent: number): Bar {
    return new Bar(0, percent, 100);
  }
}

export class ListingData<T> {
  constructor(
    readonly rows: T[],
    readonly totalElements?: number,
    readonly pageSize?: number,
    /** The summary band this page carries; none = computed from the rows when the row class
     *  declares `@summary` (3.0.23). */
    readonly summary?: ListingSummaryBand,
  ) {}
}

export type Awaitable<T> = T | Promise<T>;

export interface CrudDisplay {
  create?: "on" | "off" | "disabled";
  delete?: "on" | "off" | "disabled";
  /** In the edit drawer (`@editInDrawer`), a "Save and next" button that saves and moves the drawer on to the next
   *  row of the list. Off by default. */
  saveAndNext?: "on" | "off" | "disabled";
  /** In the drawer, a save that fails shows why in a banner inside it, not only as a toast. On by default. */
  errorBanner?: "on" | "off";
}

const CRUD = Symbol.for("mateu.crud");
const LISTING = Symbol.for("mateu.listing");

export abstract class CrudBase<T> {
  /** The rows of the listing (filtered by `searchText` by default: every word, any field). */
  abstract fetch(searchText: string): Awaitable<T[]>;
  /** The record with that id. */
  abstract get(id: string): Awaitable<T | null | undefined>;
  /** Stores a created or edited record. */
  abstract save(entity: T): Awaitable<void>;
  /** Removes a record. */
  abstract delete(id: string): Awaitable<void>;

  display(): CrudDisplay {
    return {};
  }
  canCreate(): boolean {
    return true;
  }
  /** Offer "Export CSV" in the toolbar: the whole filtered set, as a download. */
  csvExportable(): boolean {
    return false;
  }
  /** Offer "Export Excel"; shown while a ListingExporter for excel exists. */
  excelExportable(): boolean {
    return false;
  }
  /** Offer "Export PDF"; shown while a ListingExporter for pdf exists. */
  pdfExportable(): boolean {
    return false;
  }
  /** Draw the selection actions in a BULK BAR above the rows while some are selected (see
   *  ListingBase.bulkBar). False by default. */
  bulkBar(): boolean {
    return false;
  }
  /** Bring the next page as the user reaches the end of the rows, instead of a pager. False by default. */
  infiniteScrolling(): boolean {
    return false;
  }
  /** The layouts the USER may switch the results between — "table", "list", "cards",
   *  "masterDetail" — the first one being the default; empty (the default) or a single layout =
   *  no view switcher (see ListingBase.gridLayouts). Experimental. */
  gridLayouts(): string[] {
    return [];
  }
  canEdit(): boolean {
    return true;
  }
  canDelete(): boolean {
    return true;
  }
  /**
   * When true the record's page (`/orders/7`) is its EDIT form — Save and Reload in its toolbar,
   * the unsaved-changes guard on, no `/edit` hop. By default `@recordPage({ editInPlace: true })`
   * on the crud. Needs the crud to edit (`canEdit()`). Experimental.
   */
  editInPlace(): boolean {
    return classMarker<{ editInPlace?: boolean }>(this.constructor, "recordPage")?.editInPlace === true;
  }
  /** The label of an edit-in-place record page's Reload (`cancel-edit`). */
  reloadLabel(): string {
    return "Reload";
  }
  /** Width of the create/edit drawer (`@editInDrawer`). */
  editDrawerWidth(): string {
    return "36rem";
  }
  /** The edit drawer's "Save and next" label. */
  saveAndNextLabel(): string {
    return "Save and next";
  }
  /** The id of the row after `id`, for "Save and next"; undefined after the last one. By default `fetch("")`'s order:
   *  override to follow the user's filters and sort, or to page through a large table. */
  async nextIdAfter(id: string): Promise<string | undefined> {
    const ids = (await this.fetch("")).map((row) => this.idOf(row));
    const at = ids.indexOf(id);
    return at < 0 ? undefined : ids[at + 1];
  }
  idOf(entity: T): string | undefined {
    const id = (entity as { id?: unknown } | null)?.id;
    return id === undefined || id === null ? undefined : String(id);
  }
}

/** A full CRUD over `entity` (list / view / edit / new / save / delete). */
export function Crud<T extends object>(entity: Ctor<T>) {
  abstract class C extends CrudBase<T> {
    static readonly entity = entity;
    static readonly mateuPageType: string = "collection";
  }
  Object.defineProperty(C, CRUD, { value: true });
  return C;
}

/**
 * A search-first page over a writable entity crud: a centered hero header over the crud listing,
 * results as cards, starting EMPTY — the user searches (Python's HeroSearch, a Crud). For a
 * read-only page over a declarative listing with its own filters, use {@link HeroSearchListing}.
 */
export function HeroSearch<T extends object>(entity: Ctor<T>) {
  abstract class H extends Crud<T>(entity) {
    static override readonly mateuPageType: string = "landing";
    static readonly heroSearch = true;
    heroTitle(): string | undefined {
      return undefined;
    }
    heroSubtitle(): string | undefined {
      return undefined;
    }
    /** A background image URL, rendered with a dark overlay. */
    heroImage(): string | undefined {
      return undefined;
    }
  }
  return H;
}

export function crudElementType(cls: Function | undefined): Ctor | undefined {
  if (!cls || !(cls.prototype instanceof CrudBase)) return undefined;
  return (cls as unknown as { entity?: Ctor }).entity;
}

export interface ListingOptions<F> {
  /** A free-text search box. */
  searchable?: boolean;
  /** The filters type: its fields become the smart search bar. */
  filters?: Ctor<F>;
  gridLayout?: string;
  /** The layouts the USER may switch the results between (see `ListingBase.gridLayouts`). */
  gridLayouts?: string[];
}

export abstract class ListingBase<T, F = unknown> {
  abstract search(request: SearchRequest<F>): Awaitable<T[] | ListingData<T>>;
  gridLayout(): string {
    return "auto";
  }
  /** The layouts the USER may switch the results between — "table", "list", "cards",
   *  "masterDetail": the renderer draws a compact view switcher in the listing's toolbar, re-draws
   *  the rows already fetched in the chosen layout and remembers the choice per listing. The
   *  default is `gridLayout()` when declared, else the first one listed. Empty (the default), a
   *  single layout or a "tree" listing = no switcher. Experimental. */
  gridLayouts(): string[] {
    return [];
  }
  /** Draw the toolbar actions that need a selection in a BULK BAR shown above the rows while
   *  some are selected ("3 selected · [actions] · Clear selection") instead of in the toolbar.
   *  False by default. */
  bulkBar(): boolean {
    return false;
  }
  /** Bring the next page when the user reaches the end of the rows, instead of a pager: for a list that is read on
   *  and on (a mailbox, a feed). `search` is called page by page either way. False by default. Experimental. */
  infiniteScrolling(): boolean {
    return false;
  }
  /** Whether the listing runs its search as soon as it opens. A search-first listing answers false: it opens empty
   *  and waits for the query. */
  searchesOnOpening(): boolean {
    return true;
  }
  /** Offer "Export CSV" in the toolbar: the whole filtered set, as a download. */
  csvExportable(): boolean {
    return false;
  }
  /** Offer "Export Excel"; shown while a ListingExporter for excel exists. */
  excelExportable(): boolean {
    return false;
  }
  /** Offer "Export PDF"; shown while a ListingExporter for pdf exists. */
  pdfExportable(): boolean {
    return false;
  }
}

/** A listing of `row`s, with the capabilities it declares. */
export function Listing<T extends object, F = unknown>(row: Ctor<T>, options: ListingOptions<F> = {}) {
  abstract class L extends ListingBase<T, F> {
    static readonly row = row;
    static readonly listingOptions = options;
    static readonly mateuPageType: string = "collection";
  }
  Object.defineProperty(L, LISTING, { value: true });
  return L;
}

export function listingTypes(cls: Function | undefined): { row: Ctor; options: ListingOptions<unknown> } | undefined {
  if (!cls || !(cls.prototype instanceof ListingBase)) return undefined;
  const c = cls as unknown as { row: Ctor; listingOptions: ListingOptions<unknown> };
  return { row: c.row, options: c.listingOptions ?? {} };
}

function hasOwnMethod(cls: Function, name: string): boolean {
  for (let p = cls.prototype; p && p !== ListingBase.prototype && p !== Object.prototype; p = Object.getPrototypeOf(p)) {
    if (Object.prototype.hasOwnProperty.call(p, name) && typeof p[name] === "function") return true;
  }
  return false;
}

export function capabilities(cls: Function) {
  return {
    navigable: hasOwnMethod(cls, "view"),
    editable: hasOwnMethod(cls, "edit") && hasOwnMethod(cls, "save"),
    creatable: hasOwnMethod(cls, "creationForm") && hasOwnMethod(cls, "create"),
    deletable: hasOwnMethod(cls, "deleteAllById"),
  };
}

/** A search-first landing page: a centered hero over the listing (results as cards), starting empty. */
export function HeroSearchListing<T extends object, F = unknown>(row: Ctor<T>, options: ListingOptions<F> = {}) {
  abstract class H extends Listing<T, F>(row, { searchable: true, gridLayout: "cards", ...options }) {
    static override readonly mateuPageType: string = "landing";
    static readonly heroSearch = true;
    heroTitle(): string | undefined {
      return undefined;
    }
    heroSubtitle(): string | undefined {
      return undefined;
    }
    heroImage(): string | undefined {
      return undefined;
    }
  }
  return H;
}

/**
 * A smart search page (the Redwood "Smart Search" template): a standalone, search-first page — an
 * optional intro line under the title, the smart search bar (typed filter facets and chips) and the
 * results. Read-only and starts EMPTY (the user searches). Java's SmartSearchPage.
 */
export function SmartSearchPage<T extends object, F = unknown>(row: Ctor<T>, options: ListingOptions<F> = {}) {
  abstract class S extends Listing<T, F>(row, { searchable: true, ...options }) {
    static readonly smartSearch = true;
    /** An intro line under the page title, above the smart search bar. */
    pageSubtitle(): string | undefined {
      return undefined;
    }
    /** What the page shows BEFORE the first search (a dashboard, tips…); replaced by the results. */
    preSearchContent(): Component | undefined {
      return undefined;
    }
  }
  return S;
}

/** A listing that hides some of its `@groupAction` buttons on some groups (Java's `GroupActionVisibility`). */
export interface GroupActionVisibility {
  groupActionVisible(methodName: string, groupValue: string): boolean;
}
