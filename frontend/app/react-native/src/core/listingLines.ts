/**
 * Multi-line listing rows (`@Line` on a row field → `GridColumn.line` on the wire) — the phone's
 * port of libs/mateu `infra/ui/listingLines.ts`, held to the same corpus
 * (conformance/client/listing-lines.json).
 *
 * Line 1 is the ordinary columns; the columns of every other line are drawn under each row as
 * secondary «Label: value» pairs. How they are drawn is the same everywhere: the lines of ONE row
 * are one block (no rule between them, the boundary is between rows, a press tints the whole
 * block); lines 2+ are muted and smaller, starting under the first data column; a pair with a blank
 * value is not drawn and a line with no pair left is not drawn; a long value is cut with an
 * ellipsis and the pair's whole text ({@link linePairTitle}) is its accessibility label.
 */

/** The bit of a column this module reads. */
export interface LineLike {
  line?: number | null;
}

/** The 1-based line a column is drawn on: its `line` when > 1, else 1. */
export const lineOf = (column: LineLike | undefined | null): number => {
  const line = column?.line;
  return typeof line === 'number' && line > 1 ? Math.floor(line) : 1;
};

/** True when at least one column is on a line other than the first. */
export const isMultiLine = (columns: (LineLike | undefined | null)[] | undefined | null): boolean =>
  !!columns?.some((c) => lineOf(c) > 1);

export interface SplitLines<T> {
  /** the columns of line 1, in wire order */
  first: T[];
  /** the columns of each further line, lines ascending (empty lines skipped), each in wire order */
  extra: T[][];
}

/** Splits the columns (in wire order) by line; `meta` reads the column metadata off a wrapper. */
export function splitLines<T>(
  columns: T[] | undefined | null,
  meta: (c: T) => LineLike | undefined | null = (c) => c as unknown as LineLike,
): SplitLines<T> {
  const first: T[] = [];
  const byLine = new Map<number, T[]>();
  for (const c of columns ?? []) {
    const line = lineOf(meta(c));
    if (line === 1) first.push(c);
    else {
      if (!byLine.has(line)) byLine.set(line, []);
      byLine.get(line)!.push(c);
    }
  }
  const extra = [...byLine.keys()].sort((a, b) => a - b).map((line) => byLine.get(line)!);
  return { first, extra };
}

/** The bit of a column the pairs read: its id (the row field), label and enum value labels. */
export interface LineColumn extends LineLike {
  id?: string | null;
  label?: string | null;
  valueLabels?: Record<string, string> | null;
}

/** One «Label: value» pair of an extra line. */
export interface LinePair<T> {
  column: T;
  id: string;
  label: string;
  /** the value as plain text — never blank */
  text: string;
}

/** A value an extra line does not show (0 and false ARE values). */
export function isBlankLineValue(value: unknown): boolean {
  return lineValueText(value).trim() === '';
}

/** The text of a cell value on an extra line: the column's label for an enum value, else {@link lineValueText}. */
export function lineCellText(column: LineColumn | undefined | null, value: unknown): string {
  const labels = column?.valueLabels;
  if (labels && value !== null && value !== undefined && typeof value !== 'object') {
    const label = labels[String(value)];
    if (label !== undefined && label !== null && String(label).trim() !== '') return String(label);
  }
  return lineValueText(value).trim();
}

/**
 * The extra lines of ONE row, ready to draw: for each line > 1 (ascending), its pairs in wire order
 * without the blank ones; a line with no pair left is dropped.
 */
export function rowLines<T>(
  columns: T[] | undefined | null,
  row: Record<string, unknown> | null | undefined,
  meta: (c: T) => LineColumn | undefined | null = (c) => c as unknown as LineColumn,
  labelOf: (c: LineColumn) => string = (c) => String(c.label ?? c.id ?? ''),
): LinePair<T>[][] {
  const { extra } = splitLines(columns, meta);
  return extra
    .map((line) =>
      line.flatMap((c) => {
        const m = meta(c) ?? {};
        const id = String(m.id ?? '');
        const text = lineCellText(m, row?.[id]);
        return text === '' ? [] : [{ column: c, id, label: labelOf(m), text }];
      }),
    )
    .filter((line) => line.length > 0);
}

/** The whole text of a pair («Label: value»): its accessibility label, so a cut value can be read. */
export const linePairTitle = (pair: { label: string; text: string }): string =>
  pair.label ? `${pair.label}: ${pair.text}` : pair.text;

/** The plain text of a cell value for a secondary line (status → message, money → "amount currency"…). */
export function lineValueText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    if (Array.isArray(value)) return value.map(lineValueText).filter(Boolean).join(', ');
    const v = value as Record<string, unknown>;
    if (v['message'] !== undefined) return String(v['message'] ?? '');
    if (v['amount'] !== undefined) {
      return v['amount'] === null ? '' : [v['amount'], v['currency']].filter((x) => x !== undefined && x !== null).join(' ');
    }
    if (v['label'] !== undefined) return String(v['label'] ?? '');
    if (v['text'] !== undefined) return String(v['text'] ?? '');
    if (v['name'] !== undefined) return String(v['name'] ?? '');
    return '';
  }
  if (typeof value === 'boolean') return value ? '✓' : '✗';
  return String(value);
}
