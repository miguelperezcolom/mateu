/**
 * Two listing controls every Mateu renderer draws the same way, pinned by
 * conformance/client/listing-controls.json (libs/mateu listingControls.ts is the reference):
 *
 *  - the PAGE SIZE a search asks for: the user's pick (state `size`: the size picker, a saved view)
 *    > the URL's `size` > the listing's declared default (CrudlDto.pageSize) > the size the last
 *    answer was served at > 10, clamped to the server's maximum;
 *  - the QUICK FILTERS (FormFieldDto.mainFilter): inline fields above the rows with a Search button,
 *    kept out of the filter panel and the applied-filter chips.
 *
 * Pure (no React, no React Native): the RN listing and the React web renderers (Primer, UI5, SLDS —
 * react-renderer) both use it.
 */
type Dict = Record<string, unknown>;

export const PAGE_SIZE_FALLBACK = 10;
export const PAGE_SIZE_MAX = 500;
export const STANDARD_PAGE_SIZES: readonly number[] = [10, 20, 50, 100];

const positiveInt = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 ? n : null;
};
const clamp = (n: number) => Math.min(n, PAGE_SIZE_MAX);

/** A URL value counts only when it is all digits (and positive). */
export function pageSizeFromUrl(value: unknown): number | null {
  return typeof value === 'string' && /^\d+$/.test(value) ? positiveInt(Number(value)) : null;
}

/** The listing's declared default page size (CrudlDto.pageSize), or null. */
export function declaredPageSize(value: unknown): number | null {
  return positiveInt(value);
}

export interface PageSizeInput {
  /** The user's pick: the listing's state `size`. */
  asked?: unknown;
  /** The URL's `size` param of this listing (raw text). */
  url?: unknown;
  /** CrudlDto.pageSize. */
  declared?: unknown;
  /** The size the last answer was served at (page.pageSize). */
  served?: unknown;
}

/** The size a search asks for. */
export function effectivePageSize({ asked, url, declared, served }: PageSizeInput): number {
  const size = positiveInt(asked) ?? pageSizeFromUrl(url) ?? positiveInt(declared) ?? positiveInt(served) ?? PAGE_SIZE_FALLBACK;
  return clamp(size);
}

/** The listing's default size: the declared one, else 10. */
export function defaultPageSize(declared: unknown): number {
  return clamp(positiveInt(declared) ?? PAGE_SIZE_FALLBACK);
}

/** The URL carries `size` only when it differs from the listing's default (null = leave it out). */
export function pageSizeUrlParam(size: unknown, declared?: unknown): string | null {
  const n = positiveInt(size);
  if (n === null || n === defaultPageSize(declared)) return null;
  return String(n);
}

/** What the size picker offers: the standard sizes + the declared default + the current size, ascending, none above the maximum. */
export function pageSizeOptions(declared?: unknown, current?: unknown): number[] {
  const all = new Set<number>(STANDARD_PAGE_SIZES);
  for (const v of [positiveInt(declared), positiveInt(current)]) if (v !== null) all.add(v);
  return [...all].filter((n) => n <= PAGE_SIZE_MAX).sort((a, b) => a - b);
}

// ---- quick filters ----

export const isQuickFilter = (filter: Dict): boolean => filter['mainFilter'] === true;

export const isRangeFilter = (filter: Dict): boolean =>
  filter['stereotype'] === 'dateRange' || filter['stereotype'] === 'numberRange';

/** The state keys one filter owns: a range its two bounds, any other its id. */
export function filterKeys(filter: Dict): string[] {
  const id = String(filter['fieldId'] ?? '');
  if (!id) return [];
  return isRangeFilter(filter) ? [`${id}_from`, `${id}_to`] : [id];
}

const isBlank = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);

/** The filter holds a value in the state (a range: either bound). */
export function filterIsSet(filter: Dict, state: Dict): boolean {
  return filterKeys(filter).some((k) => !isBlank(state[k]));
}

export interface FilterSplit<F extends Dict = Dict> {
  /** The quick filters: inline above the rows, in declaration order. */
  inline: F[];
  /** The state keys the inline fields edit (a range as `<id>_from` / `<id>_to`). */
  inlineKeys: string[];
  /** The rest: offered in the filter panel. */
  panel: F[];
  /** The panel filters holding a value: drawn as chips. */
  chips: F[];
}

export function splitFilters<F extends Dict>(filters: readonly F[], state: Dict = {}): FilterSplit<F> {
  const inline = filters.filter(isQuickFilter);
  const panel = filters.filter((f) => !isQuickFilter(f));
  return {
    inline,
    inlineKeys: inline.flatMap(filterKeys),
    panel,
    chips: panel.filter((f) => filterIsSet(f, state)),
  };
}

/** Only the values of the given filters' keys (what a panel / chip count reads). */
export function valuesOf(filters: readonly Dict[], values: Dict): Dict {
  const keys = new Set(filters.flatMap(filterKeys));
  return Object.fromEntries(Object.entries(values).filter(([k]) => keys.has(k)));
}

/** The first answer carries no pageSize to infer from: the declared page size of a listing in a tree, or null. */
export function declaredPageSizeIn(node: unknown, depth = 0): number | null {
  if (!node || typeof node !== 'object' || depth > 40) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const found = declaredPageSizeIn(n, depth + 1);
      if (found !== null) return found;
    }
    return null;
  }
  const o = node as Dict;
  const meta = o['metadata'] as Dict | undefined;
  if (meta && (meta['type'] === 'Crud' || meta['type'] === 'Crudl')) {
    const size = positiveInt(meta['pageSize']);
    if (size !== null) return size;
  }
  for (const k of ['children', 'content', 'component', 'components', 'metadata']) {
    const found = declaredPageSizeIn(o[k], depth + 1);
    if (found !== null) return found;
  }
  return null;
}
