// The CRUD listing's view-model: everything CrudRenderer.tsx decides that is not drawing — reading
// the search response, the paging counters, the sort cycle, which filters count as applied, how
// they are written into the component state, the mobile row shortcut and the column definitions.
// Pure TypeScript, so node's runner tests it; the .tsx keeps only hooks and views.
import { chromeLanguageOf, type ChromeLanguage } from '../core/chromeLanguage.ts';
import { conditionKeysOf, hasConditions, lookupCellValue, type ConditionFilter } from '../shared/mateuLib.ts';
import { cellActionOf, isDisplayColumn, type RowOpen } from '../core/rowOpen.ts';
import { toneOfStatusWord } from '../core/readOnlyDisplay.ts';
import { cellIcon, firstRuleTone, rowTone, type CellIcon, type IconEntry, type ToneRule } from '../core/toneRules.ts';
import { spanRows, type SpanRow } from '../core/groupSpan.ts';

type Dict = Record<string, unknown>;

/** Keeps the LISTING ENVELOPE ({page, aggregates?, groups?} — the value keyed by the crud id in
 *  the search response) so totals/groups survive; falls back to the raw fragment data. */
export function normalizeCrudData(data: unknown): unknown {
  const d = data as Dict | null;
  if (!d || typeof d !== 'object') return data;
  if ('page' in d) return d; // already the envelope
  for (const value of Object.values(d)) {
    if (value && typeof value === 'object' && 'page' in (value as Dict)) return value;
  }
  return data;
}

/** The listing envelope (aggregates/groups source) when the live data carries one. */
export function extractListing<T = Dict>(data: unknown): T {
  const d = data as Dict | null;
  if (d && typeof d === 'object' && 'page' in d) return d as T;
  return {} as T;
}

/**
 * What an empty listing says: the message its search answer carries next to the page (the
 * server's `ListingData.emptyStateMessage`), else the listing's metadata, else the default. Reading
 * the metadata alone, a listing answering "Pick a warehouse on the header" showed "No data".
 */
export function emptyMessageOf(data: unknown, metadata: Dict, fallback = 'No data'): string {
  const d = data as Dict | null;
  const own = d && typeof d === 'object' ? d['emptyStateMessage'] : undefined;
  if (typeof own === 'string' && own.trim()) return own;
  const declared = metadata['emptyStateMessage'];
  if (typeof declared === 'string' && declared.trim()) return declared;
  return fallback;
}

/** A search with no hits, and the way back to the whole listing (the web's chromeTexts, same words). */
const NO_HITS_WORDS: Record<ChromeLanguage, { message: string; clear: string }> = {
  en: { message: 'Nothing matches your search or filters.', clear: 'Clear search and filters' },
  es: { message: 'Nada coincide con la búsqueda o los filtros.', clear: 'Quitar búsqueda y filtros' },
  fr: { message: 'Rien ne correspond à la recherche ou aux filtres.', clear: 'Effacer la recherche et les filtres' },
  de: { message: 'Nichts entspricht der Suche oder den Filtern.', clear: 'Suche und Filter entfernen' },
  pt: { message: 'Nada corresponde à pesquisa ou aos filtros.', clear: 'Limpar pesquisa e filtros' },
  it: { message: 'Niente corrisponde alla ricerca o ai filtri.', clear: 'Rimuovi ricerca e filtri' },
};

/**
 * What an empty listing shows: nothing there at all, or nothing matching what the user asked for —
 * then with the label of the button that clears it. The listing's own message wins in both.
 */
export function emptyStateOf(
  data: unknown, metadata: Dict, filters: readonly ConditionFilter[], state: Dict, locale?: string | null,
): { message: string; clear: string | null } {
  if (!hasConditions(filters, state)) return { message: emptyMessageOf(data, metadata), clear: null };
  const words = NO_HITS_WORDS[chromeLanguageOf(locale)];
  return { message: emptyMessageOf(data, metadata, words.message), clear: words.clear };
}

/** The state without the conditions the user set (the route's scope and everything else stay). */
export function withoutConditions(filters: readonly ConditionFilter[], state: Dict): Dict {
  const conditions = new Set(conditionKeysOf(filters));
  return Object.fromEntries(Object.entries(state).filter(([key]) => !conditions.has(key)));
}

/** The page object (rows + paging counters), whether the data is the envelope or the bare page. */
export function extractPage(data: unknown): Dict | undefined {
  const d = data as Dict | null;
  if (!d || typeof d !== 'object') return undefined;
  if ('page' in d && d['page'] && typeof d['page'] === 'object') return d['page'] as Dict;
  return d;
}

export function extractRows(data: unknown): Dict[] {
  if (!data) return [];
  const d = data as Dict;
  const content = d['content'] ?? data;
  if (Array.isArray(content)) return content as Dict[];
  return [];
}

export interface Paging {
  rows: Dict[];
  totalElements: number;
  pageSize: number;
  pageNumber: number;
  totalPages: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

/** Rows and paging counters of the live listing data; a page without counters is one full page. */
export function pagingOf(liveData: unknown): Paging {
  const page = extractPage(liveData);
  const rows = extractRows(page);
  const totalElements = Number(page?.['totalElements'] ?? rows.length);
  const pageSize = Number(page?.['pageSize'] ?? rows.length) || rows.length;
  const pageNumber = Number(page?.['pageNumber'] ?? 0);
  const totalPages = pageSize > 0 ? Math.ceil(totalElements / pageSize) : 1;
  return {
    rows,
    totalElements,
    pageSize,
    pageNumber,
    totalPages,
    hasPrevious: pageNumber > 0,
    hasNext: (pageNumber + 1) * pageSize < totalElements,
  };
}

export type SortState = { field: string; direction: 'ascending' | 'descending' } | null;

/** A header tap cycles ascending → descending → none; another column starts ascending. */
export function nextSort(current: SortState, field: string): SortState {
  if (current?.field !== field) return { field, direction: 'ascending' };
  return current.direction === 'ascending' ? { field, direction: 'descending' } : null;
}

export function sortMark(current: SortState, field: string): string {
  return current?.field === field ? (current.direction === 'ascending' ? ' ▲' : ' ▼') : '';
}

/** A filter value that means "not filtering": absent, blank, or an empty multi-select. */
export function isBlankFilterValue(v: unknown): boolean {
  return v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
}

export function activeFilterCount(values: Dict): number {
  return Object.values(values).filter((v) => !isBlankFilterValue(v)).length;
}

/** Writes a search into the component state: the text, back to page 0, and every filter — a blank
 *  one is REMOVED rather than sent empty (the server would read "" as a condition). */
export function applySearchToState(state: Dict, searchText: string, filterValues: Dict): void {
  state['searchText'] = searchText;
  state['page'] = 0;
  for (const [k, v] of Object.entries(filterValues)) {
    if (isBlankFilterValue(v)) delete state[k];
    else state[k] = v;
  }
}

/** Selection: a row toggled in or out (by identity), and the select-all toggle. */
export function toggledSelection(selected: Dict[], row: Dict): Dict[] {
  return selected.includes(row) ? selected.filter((r) => r !== row) : [...selected, row];
}

export function allRowsSelected(rows: Dict[], selected: Dict[]): boolean {
  return rows.length > 0 && rows.every((r) => selected.includes(r));
}

const ACTION_COLUMN_TYPES = new Set(['actionGroup', 'menu', 'action']);

/** The ids of the row-action columns (action / actionGroup / menu): their cells are the row's ⋮ menu. */
export function actionColumnIdsOf(columns: { id?: string; metadata?: Dict }[]): string[] {
  return columns
    .map((col) => (col.metadata ?? {}) as Dict)
    .filter((cm) => ACTION_COLUMN_TYPES.has(String(cm['dataType'] ?? '')))
    .map((cm) => String(cm['id'] ?? ''))
    .filter(Boolean);
}

/** The mobile shortcut of a listing that is not navigable: the row's first group action (its
 *  primary — e.g. "Check-in"), as the crud action id; '' when the row has none. */
export function firstRowAction(columns: { metadata?: Dict }[], row: Dict): string {
  for (const col of columns) {
    const cm = (col.metadata ?? {}) as Dict;
    if (ACTION_COLUMN_TYPES.has(String(cm['dataType'] ?? ''))) {
      const cell = row[String(cm['id'] ?? '')] as Dict | undefined;
      const actions = (cell?.['actions'] as Dict[]) ?? [];
      const method = actions[0]?.['methodNameInCrud'];
      if (method) return `action-on-row-${method}`;
    }
  }
  return '';
}

export interface ColDef {
  fieldId: string;
  label: string;
  dataType: string;
  stereotype: string;
  /** The column that names the row (GridColumn.identifier): a card's title. */
  identifier?: boolean;
  aggregate: string;
  sortable: boolean;
  sortingProperty: string;
  tooltipPath: string;
  /** A @Lookup column: the row key with the label to draw ("<field>-label"); the id stays the value. */
  labelPath?: string;
  valueLabels: Record<string, string> | null;
  display: boolean;
  cellAction: string;
  editable: boolean;
  /** A status column's badge tone per raw value (GridColumn.tones): such a cell is a chip. */
  tones?: Record<string, string> | null;
  /** A primary column's picture (GridColumn.leadingPath): the row field holding its url. */
  leadingPath?: string;
  /** A primary column's secondary line (GridColumn.captionPath): the row field to read. */
  captionPath?: string;
  /** @Priority: 1–2 are the columns a compact list item shows. */
  priority?: number;
  /** @Line(n) (GridColumn.line): > 1 = drawn under the row as a «Label: value» pair (core/listingLines). */
  line?: number;
  /** An icon per value (GridColumn.icons): such a cell draws the icon (core/toneRules cellIcon). */
  icons?: Record<string, IconEntry> | null;
  /** Cell tone rules (GridColumn.toneWhen), evaluated over the row (core/toneRules). */
  toneWhen?: ToneRule[] | null;
}

/** A ColDef as the listing-lines module reads it (core/listingLines rowLines' `meta`). */
export const lineColumnOf = (c: Pick<ColDef, 'fieldId' | 'label' | 'valueLabels' | 'line'>) => ({
  id: c.fieldId,
  label: c.label,
  valueLabels: c.valueLabels,
  line: c.line,
});

/**
 * The columns a list item (and a master/detail rail) shows: the compact set — the identifier and
 * the @Priority 1–2 columns, by priority — when the model marks one, else every column (the web's
 * railColumns; a listing with no priorities keeps showing what it always did).
 */
export function listColumns<T extends { identifier?: boolean; priority?: number }>(cols: T[]): T[] {
  const compact = cols
    .filter((c) => c.identifier || (c.priority ?? Number.MAX_SAFE_INTEGER) <= 2)
    .sort((a, b) => (a.identifier === b.identifier ? 0 : a.identifier ? -1 : 1) || (a.priority ?? Number.MAX_SAFE_INTEGER) - (b.priority ?? Number.MAX_SAFE_INTEGER));
  return compact.length > 0 ? compact : cols;
}

/** The columns the listing renders as cells (the row-action columns become the row's menu). */
export function columnDefsOf(
  columns: { id?: string; fieldId?: string; label?: string; metadata?: Dict }[],
  rowOpen: RowOpen | undefined,
): ColDef[] {
  return columns
    .map((col) => {
      const cm = (col.metadata ?? {}) as Dict;
      return {
        fieldId: (cm['id'] as string) ?? col.id ?? col.fieldId ?? '',
        label: (cm['label'] as string) ?? col.label ?? col.id ?? '',
        dataType: (cm['dataType'] as string) ?? '',
        stereotype: (cm['stereotype'] as string) ?? '',
        identifier: cm['identifier'] === true,
        aggregate: (cm['aggregate'] as string) ?? '',
        sortable: cm['sortable'] === true,
        sortingProperty: (cm['sortingProperty'] as string) ?? '',
        // @Tooltip("otherField") / a fixed width: the field the cell shows on hover — on touch,
        // on LONG-PRESS (a short press keeps opening the row).
        tooltipPath: (cm['tooltipPath'] as string) ?? '',
        labelPath: (cm['labelPath'] as string) || undefined,
        // an enum column's labels (IN_HOUSE → "In house"); the row keeps the raw value
        valueLabels: (cm['valueLabels'] as Record<string, string> | null | undefined) ?? null,
        // whole-row press: a display column (own action, link, editor…) keeps its own press
        display: !!rowOpen && isDisplayColumn(cm),
        cellAction: cellActionOf(cm),
        editable: cm['editable'] === true,
        tones: (cm['tones'] as Record<string, string> | null | undefined) ?? null,
        leadingPath: (cm['leadingPath'] as string) || undefined,
        captionPath: (cm['captionPath'] as string) || undefined,
        priority: typeof cm['priority'] === 'number' ? (cm['priority'] as number) : undefined,
        line: typeof cm['line'] === 'number' ? (cm['line'] as number) : undefined,
        icons: (cm['icons'] as Record<string, IconEntry> | null | undefined) ?? null,
        toneWhen: Array.isArray(cm['toneWhen']) ? (cm['toneWhen'] as ToneRule[]) : null,
      };
    })
    .filter((c) => !ACTION_COLUMN_TYPES.has(c.dataType));
}

/**
 * The tone a cell is painted with, when it is a STATUS: the column's `tones` for the raw value
 * (`@Status` mappings, `GridColumn.tones`), or a status object's own `type` (SUCCESS / DANGER …).
 * null = not a status — the cell is plain text.
 */
export function cellTone(value: unknown, col: Pick<ColDef, 'tones' | 'dataType'>): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (col.tones) {
    const tone = col.tones[String(typeof value === 'object' ? ((value as Dict)['value'] ?? (value as Dict)['type'] ?? '') : value)];
    if (tone) return tone;
  }
  if (typeof value === 'object' && typeof (value as Dict)['type'] === 'string' && 'message' in (value as Dict)) {
    return String((value as Dict)['type']).toLowerCase();
  }
  // a plain word (a REST API's "AVAILABLE"): the tone its usual meaning gives it (web toStatus)
  return col.dataType === 'status' ? (typeof value === 'object' ? 'neutral' : toneOfStatusWord(String(value))) : null;
}

/**
 * How a cell is drawn (wave 1 §2, conformance/client/tone-rules.json): its icon by value when the
 * column maps one; a status cell (a value {@link cellTone} reads as a status) as a chip in its tone —
 * the column's `toneWhen` rule winning over the value's own tone; any other cell as text, coloured
 * when a `toneWhen` rule holds (never colour alone: the value stays readable).
 */
export type CellLook =
  | { kind: 'icon'; icon: CellIcon }
  | { kind: 'chip'; tone: string }
  | { kind: 'text'; tone: string | null };

export function cellLook(col: Pick<ColDef, 'fieldId' | 'tones' | 'dataType' | 'icons' | 'toneWhen' | 'valueLabels'>, row: Dict): CellLook {
  const icon = col.icons ? cellIcon({ id: col.fieldId, icons: col.icons, valueLabels: col.valueLabels }, row) : null;
  if (icon) return { kind: 'icon', icon };
  const ruled = col.toneWhen?.length ? firstRuleTone(col.toneWhen, row) : null;
  const status = cellTone(row[col.fieldId], col);
  if (status) return { kind: 'chip', tone: ruled ?? status };
  return { kind: 'text', tone: ruled };
}

/** A row's tone (`Crudl.rowToneWhen`, else `@RowStatus`): the coloured edge + light wash of the row. */
export function rowToneOf(metadata: Dict, row: Dict): string | null {
  const rules = Array.isArray(metadata['rowToneWhen']) ? (metadata['rowToneWhen'] as ToneRule[]) : null;
  const field = typeof metadata['rowStatusField'] === 'string' ? (metadata['rowStatusField'] as string) : null;
  if (!rules?.length && !field) return null;
  return rowTone({ rowToneWhen: rules, rowStatusField: field }, row);
}

/**
 * Parent-span grouping (`groupDisplay: "span"`, core/groupSpan): per row, whether it starts a group
 * and the row as it is DRAWN — the group's columns blanked on the rows that do not start one (the
 * real row keeps its data for press, selection and editing). null = not a span listing.
 */
export function spanDisplayOf(metadata: Dict, rows: Dict[]): { start: boolean; shown: Dict }[] | null {
  if (metadata['groupDisplay'] !== 'span') return null;
  const groupBy = typeof metadata['groupBy'] === 'string' ? (metadata['groupBy'] as string) : '';
  if (!groupBy) return null;
  const declared = Array.isArray(metadata['groupColumns']) ? (metadata['groupColumns'] as unknown[]).map(String) : [];
  const spans: SpanRow[] = spanRows(rows, groupBy, declared.length ? declared : [groupBy]);
  return rows.map((row, i) => {
    const { start, blank } = spans[i]!;
    if (blank.length === 0) return { start, shown: row };
    const shown: Dict = { ...row };
    for (const id of blank) shown[id] = undefined;
    return { start, shown };
  });
}

const isBooleanColumn = (col: Pick<ColDef, 'dataType'>, value: unknown): boolean =>
  typeof value === 'boolean' || col.dataType === 'bool' || col.dataType === 'boolean';

/** One row of the phone LIST layout (Material list item): headline, supporting text, chips. */
const PICTURE_URL = /^(https?:\/\/|data:image\/)/i;

/** The url in a cell, when the value can be drawn as a picture. */
export const pictureUrlOf = (value: unknown): string | undefined =>
  typeof value === 'string' && PICTURE_URL.test(value) ? value : undefined;

/** A column whose cells are pictures (`stereotype: image`): drawn, never printed as a url. */
export const isImageColumn = (col: { stereotype?: string }): boolean => col.stereotype === 'image';

/**
 * What a listing CARD shows, the rule of the web's mateu-table-crud: the first picture column on
 * top, the identifier column (else the first other one) as the title, the rest as label + value.
 */
export function cardLayoutOf<C extends { stereotype?: string; identifier?: boolean }>(cols: C[]): { picture?: C; columns: C[] } {
  const picture = cols.find(isImageColumn);
  const others = cols.filter((c) => !isImageColumn(c));
  const title = others.find((c) => c.identifier) ?? others[0];
  return { picture, columns: title ? [title, ...others.filter((c) => c !== title)] : others };
}

export interface ListRowModel {
  /** The first column: what the row IS. */
  headline: string;
  /** The other plain columns, " · "-joined. */
  supporting: string;
  /** Status columns (tone chips) and TRUE boolean columns (their label, a neutral chip). */
  chips: { label: string; tone: string; icon?: string }[];
  /** The first column's picture (its leadingPath), when it names an http(s) or data:image url. */
  leading?: string;
}

/**
 * A listing row as a list item. A status cell becomes a chip coloured by its tone (it used to be
 * plain text among the others); a boolean column reads as its LABEL when true (a "Certified" chip)
 * and is left out when false — "true"/"false" in a sentence of values told the user nothing. The
 * row keeps every raw value: this is presentation only.
 */
export function listRowModel(
  row: Dict,
  allCols: Pick<ColDef, 'fieldId' | 'label' | 'dataType' | 'stereotype' | 'valueLabels' | 'tones' | 'leadingPath' | 'captionPath' | 'labelPath' | 'icons' | 'toneWhen'>[],
  text: (value: unknown, col: (typeof allCols)[number]) => string,
): ListRowModel {
  // a picture column is the row's leading picture: a url among the values tells nobody anything
  const pictureCol = allCols.find(isImageColumn);
  const cols = allCols.filter((c) => !isImageColumn(c));
  const [first, ...rest] = cols;
  const headline = first ? text(lookupCellValue(row, first, row[first.fieldId]), first) : '';
  const supporting: string[] = [];
  // a primary first column: its caption leads the supporting text, its picture leads the row
  const caption = first?.captionPath ? row[first.captionPath] : undefined;
  if (caption != null && String(caption) !== '') supporting.push(String(caption));
  const leading = pictureUrlOf(first?.leadingPath ? row[first.leadingPath] : undefined) ?? pictureUrlOf(pictureCol ? row[pictureCol.fieldId] : undefined);
  const chips: { label: string; tone: string; icon?: string }[] = [];
  for (const col of rest) {
    const value = row[col.fieldId];
    const look = cellLook(col, row);
    // an icon by value: a chip with the icon and its label; a value a rule tones: a chip too (a
    // sentence of values cannot carry a colour of its own)
    if (look.kind === 'icon') {
      chips.push({ label: look.icon.label, tone: look.icon.tone ?? 'neutral', icon: look.icon.icon });
      continue;
    }
    const tone = look.tone;
    if (tone) {
      const label = text(value, col);
      if (label) chips.push({ label, tone });
    } else if (isBooleanColumn(col, value)) {
      if (value === true || value === 'true') chips.push({ label: col.label || col.fieldId, tone: 'neutral' });
    } else {
      const t = text(lookupCellValue(row, col, value), col);
      if (t) supporting.push(t);
    }
  }
  return leading ? { headline, supporting: supporting.join(' · '), chips, leading } : { headline, supporting: supporting.join(' · '), chips };
}
