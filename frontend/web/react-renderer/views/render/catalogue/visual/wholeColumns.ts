/* What fits of a matrix wider than its place (matrixColumns.ts). */

/** The width of a column so that whole ones fill `room`; undefined when none fits. */
export const wholeColumnWidth = (room: number, natural: number): number | undefined => {
  const n = Math.floor(room / natural)
  return natural > 0 && n >= 1 ? Math.floor(room / n) : undefined
}

/** What an edge may take of a column without reaching its figures: less than a cell's padding. */
const CLEAR = 4

/** The columns an edge of the visible band goes through. */
export const cutColumns = (columns: { left: number; right: number }[], from: number, to: number): number[] =>
  columns.flatMap(({ left, right }, i) => ((left < from - CLEAR && right > from + CLEAR) || (left < to - CLEAR && right > to + CLEAR) ? [i] : []))
