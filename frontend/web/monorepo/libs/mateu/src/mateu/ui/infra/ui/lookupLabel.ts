/**
 * A @Lookup listing column holds the id and DRAWS its label: the row carries it under the column's
 * `labelPath` ("teamId-label"), filled by the server from the field's LookupLabelSupplier. The id
 * stays the row's value (selection, actions, editing); with no label for a row, the id is drawn.
 * Platform-neutral (React Native imports it as it is).
 */
export const lookupCellValue = (
    row: Record<string, unknown> | null | undefined,
    column: { labelPath?: string | null } | null | undefined,
    value: unknown,
): unknown => {
    const path = column?.labelPath
    if (!path || !row) return value
    const label = row[path]
    return label === null || label === undefined || label === '' ? value : label
}
