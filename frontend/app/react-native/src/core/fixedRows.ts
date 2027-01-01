/** What an editable list offers to do with its rows (`@NotCreatable` / `@NotDeletable` on the list). */
export function rowChangesOf(field: Record<string, unknown>): { add: boolean; delete: boolean } {
  return { add: field['rowsNotCreatable'] !== true, delete: field['rowsNotDeletable'] !== true };
}
