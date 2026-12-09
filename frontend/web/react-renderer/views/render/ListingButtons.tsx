import { useState } from 'react'
import { Stack } from '@kit'
import { actionScopeOf } from '@rn/core/actionMenus'
import { withSelectionGate } from '@infra/ui/selectionGate.ts'
import { useController } from '@mr/render/ViewHost'
import { ActionBar, useActionRunner } from './actions/ActionMenus'
import { BulkBar } from './actions/BulkBar'
import { type Dict, type Row } from '@mr/listing/rows'
import { ImportDialog } from './listing/ImportDialog'
import type { Model } from './CrudRenderer'

/**
 * The listing's own actions (New, Delete selected, Import…): beside its title — in the page header
 * when the listing IS the page —, not mixed into the search row. Their own module, so a design
 * system that overrides the toolbar (ListingToolbar) keeps drawing them where it puts them.
 */
export function ListingButtons({ m, state, selected }: { m: Model; state: Dict; selected: Row[] }) {
  const controller = useController()
  const [importing, setImporting] = useState(false)
  const ctx = { state }
  const onRun = useActionRunner(ctx, (actionId, parameters) => {
    // Import (UploadEnabled): the file first, then `process-import` with its id
    if (actionId === 'import') return setImporting(true)
    void controller.runAction(actionId, { ...(parameters ?? {}), crud_selected_items: selected })
  })
  if (!m.toolbar.length) return null
  // enabledWhen / visibleWhen see THIS listing's selection; a bulk action is disabled while no row
  // is selected (the server's gate stays the backstop)
  const scope = actionScopeOf(ctx, m.id, selected)
  const buttons = m.toolbar.map((raw) => withSelectionGate(raw as never, selected) as Dict)
  return (
    <Stack direction="horizontal" gap="condensed" wrap="wrap" align="center" className="mateu-listing-buttons">
      <ActionBar buttons={buttons} ctx={ctx} scope={scope} onRun={onRun} share={0.6} />
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onUploaded={(fileId) => { setImporting(false); void controller.runAction('process-import', { fileId }) }}
        />
      )}
    </Stack>
  )
}

/**
 * A listing's bulk bar (`CrudlDto.bulkBar`, §4): its toolbar actions that need a selection, drawn
 * above the rows while rows are selected, with the count and Clear selection.
 */
export function ListingBulkBar({ m, state, selected, onClear }: { m: Model; state: Dict; selected: Row[]; onClear: () => void }) {
  const controller = useController()
  const ctx = { state }
  const onRun = useActionRunner(ctx, (actionId, parameters) => {
    void controller.runAction(actionId, { ...(parameters ?? {}), crud_selected_items: selected })
  })
  return <BulkBar count={selected.length} buttons={m.bulk} ctx={ctx} scope={actionScopeOf(ctx, m.id, selected)} onRun={onRun} onClear={onClear} />
}
