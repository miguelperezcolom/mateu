type Row = Record<string, unknown>;

/**
 * The rows of a grid with a row form once `row` is accepted: laid over the one at `index`, or after the last one.
 * What is added says that it is new: with the number of a row that was taken out, the server would take it for that one.
 */
export const withRow = (rows: Row[], index: number, row: Row): Row[] =>
  index >= rows.length
    ? [...rows, { ...row, _rowNumber: `new-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` }]
    : rows.map((r, i) => (i === index ? { ...r, ...row } : r));

/** `rows` without the one at `index`. The others keep their numbers: those are how the server knows them. */
export const withoutRow = (rows: Row[], index: number): Row[] => rows.filter((_, i) => i !== index);
