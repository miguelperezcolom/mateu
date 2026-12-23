/**
 * A listing's rows as a drag source (@DragRows): the WHOLE row, whatever the design system draws it
 * with (a <tr>, a record's <tbody>, a ui5-table-row, a card), as on the web grid. The naming cell
 * marks its row (RowDragMark in cells.tsx) and the row element is made draggable from there: no table
 * of any kit lets a view set attributes on its rows.
 *
 * What a draggable element breaks is selecting text with the mouse, so a press that means "text" does
 * not drag: inside a text field, or a double / triple click (hold and move to extend it). Links and
 * buttons in the row keep their click; dragging from one drags the row.
 *
 * Plain TypeScript with only the element members it uses: tested without a DOM.
 */
export interface PressTarget { tagName: string; type?: string; isContentEditable?: boolean }

// controls whose text or value the pointer works on (a checkbox or a button is a click)
const TEXT_CONTROL = /^(textarea|select|ui5-(input|textarea|combobox|multi-combobox|multi-input|date-picker|datetime-picker|time-picker|step-input|select|slider|range-slider|search))$/i
const CLICKED_INPUT = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'image'])

/** Whether a press starts a drag: `path` from what was pressed up to the row, `clicks` in a row there. */
export function pressDrags(path: PressTarget[], clicks: number): boolean {
  if (clicks > 1) return false
  return !path.some((el) => el.isContentEditable || TEXT_CONTROL.test(el.tagName) || (/^input$/i.test(el.tagName) && !CLICKED_INPUT.has(el.type ?? 'text')))
}

/** What a row is, nearest last: a record of several lines is its <tbody>, not its first <tr>. */
const ROWS = ['.mateu-record', 'tr, ui5-table-row, [role="row"], .mateu-listing-card, [role="listitem"]']

interface RowSource { closest: (selector: string) => unknown }
export const rowElementOf = <E>(mark: RowSource): E | null =>
  (ROWS.map((selector) => mark.closest(selector)).find(Boolean) as E | undefined) ?? null

/** The ids a drag carries: the whole selection when the row is part of it, else the row. */
export const carriedIds = (rowId: string, selectedIds: string[]): string[] => (selectedIds.includes(rowId) ? selectedIds : [rowId])

/** Makes `row` a drag source; answers how to undo it. */
export function makeRowDraggable(row: HTMLElement, mime: string, ids: () => string[]): () => void {
  const pressed = (e: MouseEvent) => {
    const path = e.composedPath()
    row.draggable = pressDrags(path.slice(0, path.indexOf(row)).filter((n): n is HTMLElement => n instanceof HTMLElement), e.detail)
  }
  const started = (e: DragEvent) => {
    if (!e.dataTransfer) return
    // a link keeps what the browser gives it (its url), so it can still be dropped on the tab bar
    e.dataTransfer.effectAllowed = e.dataTransfer.types.length ? 'all' : 'move'
    e.dataTransfer.setData(mime, JSON.stringify(ids()))
  }
  row.draggable = true
  row.dataset.mateuDragRow = ''
  row.addEventListener('mousedown', pressed, true)
  row.addEventListener('dragstart', started)
  return () => {
    row.removeAttribute('draggable')
    delete row.dataset.mateuDragRow
    row.removeEventListener('mousedown', pressed, true)
    row.removeEventListener('dragstart', started)
  }
}
