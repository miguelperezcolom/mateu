import { useEffect, useState } from 'react'
import { actionScopeOf } from '@rn/core/actionMenus'
import { bulkActionsOf, keptSelection, selectionKeyOf } from '@rn/core/bulkBar'
import { useController } from '@mr/render/ViewHost'
import { useActionRunner } from '../actions/ActionMenus'
import { BulkBar } from '../actions/BulkBar'
import { GridField, gridColumnsOf } from './grid'
import { rowChangesOf } from '@rn/core/fixedRows'

type Dict = Record<string, unknown>

/**
 * A grid field with bulk actions (`FormFieldDto.bulkActions`, design/backoffice-components.md §4):
 * a checkbox column (with select-all) selects rows — read-only grids too —, the selection is written
 * to `<fieldId>_selected_items` (where the server reads it), and the bulk bar just above the grid
 * shows while rows are selected and runs its actions on them.
 */
export function GridWithBulkBar({ fieldId, label, meta, rows, state, editable, onChange, onRowSelected, onCellAction }: {
  fieldId: string; label: string; meta: Dict; rows: Dict[]; state: Dict; editable: boolean
  onChange: (rows: Dict[]) => void; onRowSelected?: (row: Dict) => void; onCellAction?: (actionId: string, row: Dict) => void
}) {
  const controller = useController()
  const key = selectionKeyOf(fieldId)
  const [selected, setSelected] = useState<Dict[]>([])
  const select = (next: Dict[]) => {
    controller.currentComponentState[key] = next
    setSelected(next)
  }
  // new rows (an action re-rendered the page): the same rows stay selected, the rest drop out
  useEffect(() => {
    setSelected((s) => {
      const kept = keptSelection(s, rows)
      if (kept.length === s.length && kept.every((r, i) => r === s[i])) return s
      controller.currentComponentState[key] = kept
      return kept
    })
  }, [rows]) // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = { state, appState: controller.session.appState }
  const onRun = useActionRunner(ctx, (actionId, parameters) => {
    // the selection travels in the state; a bulk action asks no validation of the form
    controller.currentComponentState[key] = selected
    void controller.runAction(actionId, parameters)
  })
  return (
    <div className="mateu-grid-with-bulk-bar">
      <BulkBar count={selected.length} buttons={bulkActionsOf(meta)} ctx={ctx}
        scope={actionScopeOf(ctx, fieldId, selected)} onRun={onRun} onClear={() => select([])} />
      <GridField label={label} columns={gridColumnsOf(meta['columns'], rows)} rows={rows} editable={editable} inlineEditing={meta['inlineEditing'] === true}
        changes={rowChangesOf(meta)} onChange={onChange} onRowSelected={onRowSelected} onCellAction={onCellAction} selection={selected} onSelectionChange={select} />
    </div>
  )
}
