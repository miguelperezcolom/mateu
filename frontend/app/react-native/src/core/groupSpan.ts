/**
 * Parent-span grouping (`@GroupBy(display = SPAN, columns = {…})` → `Crudl.groupDisplay: "span"`,
 * `Crudl.groupColumns`) — the phone's (and the React renderers') port of libs/mateu's groupSpan,
 * held to conformance/client/group-span.json. Rows arrive flat, sorted by the group column; a row
 * STARTS a group when it is the first of the page or its key differs from the previous row's; on a
 * row that does not start one every `groupColumns` cell is drawn blank. KEY = the `groupBy` value as
 * text (null/missing = ""), compared exactly. No heading rows; a group's first row carries a stronger
 * top rule (never above the page's first row). Blank cells keep the row's data, press and selection.
 */

export interface SpanRow {
  /** whether this row starts a group */
  start: boolean;
  /** the columns drawn blank on this row (in `groupColumns` order) */
  blank: string[];
}

const keyOf = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

/** For each row: whether it starts a group and which of the group's columns are blank. */
export function spanRows(
  rows: (Record<string, unknown> | null | undefined)[] | null | undefined,
  groupBy: string | null | undefined,
  groupColumns: string[] | null | undefined,
): SpanRow[] {
  const columns = groupColumns ?? [];
  let previous: string | undefined;
  return (rows ?? []).map((row, i) => {
    const key = keyOf(groupBy ? row?.[groupBy] : undefined);
    const start = i === 0 || key !== previous;
    previous = key;
    return { start, blank: start ? [] : [...columns] };
  });
}

/** The span model of a listing's metadata: on only with `groupDisplay: "span"` and a group column. */
export function spanGroupingOf(metadata: Record<string, unknown> | null | undefined): { groupBy: string; groupColumns: string[] } | null {
  if (metadata?.['groupDisplay'] !== 'span') return null;
  const groupBy = typeof metadata['groupBy'] === 'string' ? (metadata['groupBy'] as string) : '';
  if (!groupBy) return null;
  const cols = Array.isArray(metadata['groupColumns']) ? (metadata['groupColumns'] as unknown[]).map(String) : [];
  return { groupBy, groupColumns: cols.length > 0 ? cols : [groupBy] };
}
