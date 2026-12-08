// relative imports: node's test runner reads this file too
import { lineOf, linePairTitle, rowLines, type LineColumn, type LinePair } from '../../../../monorepo/libs/mateu/src/mateu/ui/infra/ui/listingLines.ts'

/**
 * Multi-line listing rows (`@Line(n)` → `GridColumn.line`) for the React renderers: which of the
 * listing's columns (after the column chooser) are line 1 — the table's own columns — and what each
 * row shows on its further lines. The decision is libs/mateu's (`listingLines`, pinned by
 * conformance/client/listing-lines.json); this only reads a column's line off the ColDef or, when
 * the ColDef does not carry it, off the column's wire metadata.
 */

/** The bit of a column definition this module reads (a ColDef). */
export interface LineDef {
  fieldId: string
  label: string
  valueLabels?: Record<string, string> | null
}
type Meta = Record<string, unknown>

/** The 1-based line of a column: the ColDef's `line`, else its wire metadata's. */
export function lineOfDef(def: LineDef, metaOf: (fieldId: string) => Meta | undefined): number {
  const own = (def as { line?: unknown }).line
  const line = typeof own === 'number' ? own : metaOf(def.fieldId)?.['line']
  return lineOf({ line: typeof line === 'number' ? line : undefined })
}

/** The column as listingLines reads it. */
const lineColumn = (metaOf: (fieldId: string) => Meta | undefined) => (def: LineDef): LineColumn => ({
  id: def.fieldId,
  label: def.label,
  line: lineOfDef(def, metaOf),
  valueLabels: def.valueLabels ?? (metaOf(def.fieldId)?.['valueLabels'] as Record<string, string> | undefined) ?? null,
})

export interface DefLines<T> {
  /** the columns of line 1 (the table's columns), in order */
  first: T[]
  /** the columns of lines 2+ (in order; the lines are told apart by {@link linesOfRow}) */
  extra: T[]
  /** whether any column is on a line > 1 */
  multiLine: boolean
}

/** Splits the column definitions into line 1 and the rest. */
export function splitDefs<T extends LineDef>(defs: T[], metaOf: (fieldId: string) => Meta | undefined): DefLines<T> {
  const first = defs.filter((d) => lineOfDef(d, metaOf) === 1)
  const extra = defs.filter((d) => lineOfDef(d, metaOf) > 1)
  return { first, extra, multiLine: extra.length > 0 }
}

/** The columns ordered line by line (stable within a line) — for the layouts that are not a table. */
export function defsByLine<T extends LineDef>(defs: T[], metaOf: (fieldId: string) => Meta | undefined): T[] {
  const withLine = defs.map((d, i) => ({ d, i, line: lineOfDef(d, metaOf) }))
  return withLine.sort((a, b) => a.line - b.line || a.i - b.i).map((x) => x.d)
}

/** The extra lines of one row: per line > 1, its non-blank «Label: value» pairs (empty lines dropped). */
export function linesOfRow<T extends LineDef>(extra: T[], row: unknown, metaOf: (fieldId: string) => Meta | undefined): LinePair<T>[][] {
  return rowLines(extra, row, lineColumn(metaOf))
}

export { linePairTitle }
export type { LinePair }
