/**
 * The whole row opens its record, not only the text of its link: a click on any empty part of a row
 * presses that link (`.mateu-cell-link`), so both do exactly the same and a row that does not open
 * has nothing to press. The keyboard and screen readers keep using the link.
 *
 * Not when the click was for something else: a control or the space around it (the selection's
 * checkbox, the row's actions), the end of a text selection, a row being edited, or a menu drawn elsewhere whose click reaches the table through React.
 */
const CONTROLS = 'a, button, input, select, textarea, label, summary, [role=button], [role=menuitem], [role=checkbox], [role=switch], [contenteditable=true]'
const EDITORS = 'select, textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio])'

export function pressRow(e: { target: unknown; currentTarget: unknown; defaultPrevented?: boolean; button?: number }): void {
  const target = e.target as Element
  const table = e.currentTarget as Element
  if (e.defaultPrevented || e.button || !table.contains(target)) return
  if (target.closest(CONTROLS)) return
  const own = target.closest('td, th')?.querySelectorAll(CONTROLS) ?? []
  if ([...own].some((control) => !control.matches('.mateu-cell-link'))) return
  if (String(window.getSelection() ?? '')) return
  // a record of several lines is one block (<tbody class="mateu-record">), any other is its <tr>
  const row = target.closest('.mateu-record') ?? target.closest('tbody tr')
  if (!row || !table.contains(row) || row.querySelector(EDITORS)) return
  row.querySelector<HTMLElement>('.mateu-cell-link')?.click()
}
