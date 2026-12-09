import { bulkBarShown } from '@rn/core/bulkBar'
import { tx } from '@mr/i18n/texts'
import { ActionBar } from '@mr/views/render/actions/ActionMenus'
import { useAnnouncedCount, type BulkBarProps } from '@mr/views/render/actions/BulkBar'

export { useAnnouncedCount, type BulkBarProps }

/**
 * The bulk bar as a Lightning LIST VIEW header does it once rows are selected: a shaded strip with
 * the count where the list's record count sits ("2 selected"), the bulk actions as a button row and
 * "Clear selection" as a link-style (bare) button at its end.
 */
export function BulkBar({ count, buttons, ctx, scope, onRun, onClear }: BulkBarProps) {
  const text = useAnnouncedCount(count)
  if (!bulkBarShown(count)) return null
  return (
    <div role="toolbar" aria-label={tx('bulkBarName')}
      className="mateu-bulk-bar mateu-bulk-bar--slds slds-grid slds-grid_vertical-align-center slds-wrap slds-theme_shade slds-p-horizontal_small slds-p-vertical_x-small">
      <p className="slds-text-title_bold slds-m-right_medium mateu-bulk-bar__count">{text}</p>
      <div className="mateu-bulk-bar__actions slds-col">
        <ActionBar buttons={buttons} ctx={ctx} scope={scope} onRun={onRun} measure="parent" />
      </div>
      <button type="button" className="slds-button slds-m-left_small" onClick={onClear}>{tx('clearSelection')}</button>
    </div>
  )
}
