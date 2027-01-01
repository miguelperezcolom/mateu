/**
 * The floor of a read-only grid column (the "record page spacing" report, 2026-12): never narrower
 * than its header's longest word — a header breaks between words, never inside one ("Descrip / tion")
 * — nor than its longest value up to 24 characters, so a date or a short code is not split at its
 * hyphen. Wider than the grid, the grid scrolls sideways instead of crushing its columns. The same rule
 * as libs/mateu's `readOnlyColumnWidth` (the Vaadin renderers).
 */
export const READ_ONLY_CELL_MAX_CH = 24

/** Characters of a text, the wide ones (capitals, m, w, @) counted a quarter wider. */
const widthCh = (text: string): number => {
  let w = 0
  for (const ch of text) w += /[A-Z@mw]/.test(ch) ? 1.25 : 1
  return w
}

export function readOnlyColumnMinWidth(label: string | null | undefined, values: unknown[]): string {
  const header = Math.max(0, ...String(label ?? '').split(/\s+/).map((word) => widthCh(word) * 1.08))
  const longest = Math.max(0, ...values
    .filter((v) => typeof v === 'string' || typeof v === 'number')
    .map((v) => Math.min(READ_ONLY_CELL_MAX_CH, widthCh(String(v)))))
  const ch = Math.max(3, Math.ceil(Math.max(header, longest)))
  return `calc(${ch}ch + 1rem)`
}

/**
 * A read-only list's column that says its width (`flexGrow` 0) keeps it while another column of the
 * list can take what is left; where every column is fixed they share the width as before.
 */
export function fixedColumnWidth(column: { width?: string; flexGrow?: string }, columns: readonly { width?: string }[]): string | undefined {
  return column.width && column.flexGrow === '0' && columns.some((c) => !c.width) ? column.width : undefined
}
