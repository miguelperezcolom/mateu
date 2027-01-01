/** The rows ticked in a listing drawn without a table (cards, list): the selection keeps copies of the
 *  rows as the server sent them, so a row is found in it by its id, else by what it says. */
import { withoutRowKey, type Row } from './rows.ts'

const identity = (row: Row): string => {
  const id = row['id'] ?? row['_id'] ?? row['key']
  return id !== undefined && id !== null && id !== '' ? `#${String(id)}` : JSON.stringify(withoutRowKey(row))
}

export function isPicked(picked: readonly Row[], row: Row): boolean {
  const wanted = identity(row)
  return picked.some((p) => identity(p) === wanted)
}

/** The picked rows once `row`'s box is pressed, in the listing's order. */
export function togglePick(picked: readonly Row[], rows: readonly Row[], row: Row): Row[] {
  const wanted = identity(row)
  const on = !isPicked(picked, row)
  return rows.filter((r) => (identity(r) === wanted ? on : isPicked(picked, r)))
}
