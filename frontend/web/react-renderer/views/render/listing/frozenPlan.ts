import type { Dict } from '@mr/listing/rows'

/**
 * Frozen columns (`@Frozen`, 3.4) on a native-`<table>` listing (Primer's DataTable, the SLDS kit's):
 * the wire's `frozen` / `frozenToEnd` become `position: sticky` cells, so the customer of an order
 * stays in view while the rest of a wide row scrolls sideways under it.
 *
 * Only what is AT an edge can stay there: the leading run of `frozen` columns and the trailing run
 * of `frozenToEnd` ones (the server moves them to their edge; a column the user moved away with the
 * column chooser just scrolls). The row-actions column, always the last one here, is pinned with
 * the end run — or alone, when the wire froze the row's action columns to the end.
 */
export type FrozenSpec = { start: number; end: number }

export function frozenSpecOf(fieldIds: string[], metaOf: (fieldId: string) => Dict, actionColumns: Dict[] = []): FrozenSpec {
  let start = 0
  while (start < fieldIds.length && metaOf(fieldIds[start])['frozen'] === true) start++
  let end = 0
  while (end < fieldIds.length - start && metaOf(fieldIds[fieldIds.length - 1 - end])['frozenToEnd'] === true) end++
  // the row-actions column (one column for all the row's action columns) follows the end run
  const pinActions = actionColumns.length > 0 && (end > 0 || actionColumns.some((a) => a['frozenToEnd'] === true))
  return { start, end: end + (pinActions ? 1 : 0) }
}

export type StickyCell = { side: 'start' | 'end'; offset: number; edge: boolean }

/**
 * Where each column of a table sticks: the first `start` columns at the start edge (each after the
 * widths of the ones before it), the last `end` at the end edge; `edge` marks the column next to
 * what scrolls (it draws the separating rule). Undefined for a column that scrolls.
 */
export function stickyPlan(widths: number[], start: number, end: number): (StickyCell | undefined)[] {
  const plan: (StickyCell | undefined)[] = widths.map(() => undefined)
  const n = widths.length
  const s = Math.min(start, n)
  const e = Math.min(end, n - s)
  let offset = 0
  for (let i = 0; i < s; i++) { plan[i] = { side: 'start', offset, edge: i === s - 1 }; offset += widths[i] }
  offset = 0
  for (let i = n - 1; i >= n - e; i--) { plan[i] = { side: 'end', offset, edge: i === n - e }; offset += widths[i] }
  return plan
}

const FROZEN_CLASS = 'mateu-frozen-cell'

function unstick(cell: HTMLElement) {
  cell.classList.remove(FROZEN_CLASS, 'mateu-frozen-start-edge', 'mateu-frozen-end-edge')
  cell.style.removeProperty('position')
  cell.style.removeProperty('inset-inline-start')
  cell.style.removeProperty('inset-inline-end')
}

/**
 * Applies the plan to a rendered table. `columns` is how many columns the view drew (data columns
 * + the actions column): cells the kit adds BEFORE them (the selection checkbox) stick with the start
 * run, so they never scroll under it.
 */
export function applyFrozen(table: HTMLTableElement, spec: FrozenSpec, columns: number) {
  const rows = Array.from(table.rows)
  const header = table.tHead?.rows[0] ?? rows[0]
  if (!header) return
  const headerCells = Array.from(header.cells) as HTMLElement[]
  const lead = Math.max(0, headerCells.length - columns)
  const plan = stickyPlan(headerCells.map((c) => c.getBoundingClientRect().width), spec.start > 0 ? lead + spec.start : 0, spec.end)
  for (const row of rows) {
    const cells = Array.from(row.cells) as HTMLElement[]
    // a row of another shape (a full-width message, a detail row) has no columns to freeze
    const aligned = cells.length === headerCells.length
    cells.forEach((cell, i) => {
      const p = aligned ? plan[i] : undefined
      if (!p) { if (cell.classList.contains(FROZEN_CLASS)) unstick(cell); return }
      cell.classList.add(FROZEN_CLASS)
      cell.classList.toggle('mateu-frozen-start-edge', p.side === 'start' && p.edge)
      cell.classList.toggle('mateu-frozen-end-edge', p.side === 'end' && p.edge)
      cell.style.position = 'sticky'
      cell.style.setProperty(p.side === 'start' ? 'inset-inline-start' : 'inset-inline-end', p.offset + 'px')
      cell.style.removeProperty(p.side === 'start' ? 'inset-inline-end' : 'inset-inline-start')
    })
  }
}
