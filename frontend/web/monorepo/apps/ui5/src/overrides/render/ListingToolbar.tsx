import { useState } from 'react'
import { Title, Toolbar, ToolbarSpacer } from '@ui5/webcomponents-react'
import { actionScopeOf } from '@rn/core/actionMenus'
import { withSelectionGate } from '@infra/ui/selectionGate.ts'
import { useController } from '@mr/render/ViewHost'
import { ActionBar, useActionRunner } from '@mr/views/render/actions/ActionMenus'
import { type Dict, type Row } from '@mr/listing/rows'
import { ColumnChooser, useColumnPrefs } from '@mr/views/render/listing/ColumnChooser'
import { ImportDialog } from '@mr/views/render/listing/ImportDialog'
import { t } from '@app/i18n/t'
import { Model, Listing } from '@mr/views/render/CrudRenderer'
import { ListingLayoutSwitcher, ListingSearch } from '@mr/views/render/ListingToolbar'
/** Above the rows: the search box, Filter, saved views, View as, Columns and the listing's toolbar. */
export { ListingLayoutSwitcher, ListingSearch }

export function ListingActions({ m, listing, scope, columnPrefs, state, selected, titleId, total, part }: {
  m: Model; listing: Listing; scope: string; columnPrefs: ReturnType<typeof useColumnPrefs>; state: Dict; selected: Row[]; titleId: string; total: number
  /** A list report draws the two halves apart: the filter bar in the page's header, the table toolbar over the rows. */
  part?: 'filters' | 'table'
}) {
  const controller = useController()
  const [importing, setImporting] = useState(false)
  const ctx = { state }
  const onRun = useActionRunner(ctx, (actionId, parameters) => {
    // Import (UploadEnabled): the file first, then `process-import` with its id
    if (actionId === 'import') return setImporting(true)
    void controller.runAction(actionId, { ...(parameters ?? {}), crud_selected_items: selected })
  })
  const offersViews = (m.searchable || m.filters.length > 0) && !controller.windowless
  const tableLike = m.layout !== 'tree' && !m.navigation && m.defs.length > 1
  const hasFilterArea = m.searchable || m.filters.length > 0 || offersViews
  const switches = listing.gridLayout.offered.length > 1
  if (!m.toolbar.length && !hasFilterArea && !tableLike && !switches && !m.title) return null
  return (
    <>
      {hasFilterArea && part !== 'table' && (
      <div className="mateu-listing-filterbar">
        <ListingSearch m={m} listing={listing} scope={scope} offersViews={offersViews} columnPrefs={columnPrefs} />
      </div>
      )}
      {/* a list report's page title names the listing: its table only counts (Fiori's "Items (3)") */}
      {part === 'table' && m.title && <span id={titleId} className="sr-only">{m.title}</span>}
      {part !== 'filters' && <Toolbar className="mateu-listing-toolbar" design="Transparent" accessibleNameRef={m.title ? titleId : undefined}>
        {part === 'table'
          ? m.title && total > 0 && <Title level="H3" size="H5">{t('itemsCount', { n: total })}</Title>
          : m.title && <Title level="H2" size="H5" id={titleId}>{m.title}{total > 0 ? ` (${total})` : ''}</Title>}
        <ToolbarSpacer />
        <div className="mateu-listing-actions">
        {m.toolbar.length > 0 && (
          // enabledWhen / visibleWhen see THIS listing's selection (hierarchical actions); a bulk
          // action is disabled while no row is selected (the server's gate stays the backstop)
          <ActionBar buttons={m.toolbar.map((raw) => withSelectionGate(raw as never, selected) as Dict)} ctx={ctx}
            scope={actionScopeOf(ctx, m.id, selected)} onRun={onRun} share={0.6} />
        )}
        <ListingLayoutSwitcher listing={listing} />
        {tableLike && <ColumnChooser defs={m.defs} prefs={columnPrefs.prefs} onChange={columnPrefs.update} />}
        </div>
      </Toolbar>}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onUploaded={(fileId) => { setImporting(false); void controller.runAction('process-import', { fileId }) }}
        />
      )}
    </>
  )
}
