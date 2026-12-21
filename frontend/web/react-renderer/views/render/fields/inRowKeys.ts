import { isBlankRow } from '../../../../../app/react-native/src/core/gridRows.ts'

type Dict = Record<string, unknown>

/**
 * Enter in a cell of a grid edited in its rows: the same column of the next row; after the last row,
 * a new one — unless the last row is one just added and still empty.
 */
export const enterFrom = (rows: Dict[], index: number): { focus: number } | { add: true } | null => {
  if (index < rows.length - 1) return { focus: index + 1 }
  if (index === rows.length - 1 && !isBlankRow(rows[index])) return { add: true }
  return null
}

/** `rows` without row `index`: the rows the server numbered (0, 1, 2…) renumbered, client ids kept. */
export const withoutRow = (rows: Dict[], index: number): Dict[] =>
  rows.filter((_, j) => j !== index)
    .map((r, j) => (typeof r['_rowNumber'] === 'number' ? { ...r, _rowNumber: j } : r))
