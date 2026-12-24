type Row = Record<string, unknown>

/** What a row is ticked by: its `_rowNumber` as text. The rows a form arrived with are numbered 0, 1, 2…,
 *  the ones added since carry a text of their own (a uuid, `new-…`): as numbers, all of those were one. */
export const tickOf = (row: Row): string => String(row['_rowNumber'])

/** The ticked rows, in the list's order: what remove and move act on. */
export const tickedRows = (rows: Row[], ticked: ReadonlySet<string>): Row[] => rows.filter((row) => ticked.has(tickOf(row)))

/** The ticks once a row's box changes. */
export function withTick(ticked: ReadonlySet<string>, row: Row, on: boolean): Set<string> {
  const next = new Set(ticked)
  if (on) next.add(tickOf(row)); else next.delete(tickOf(row))
  return next
}
