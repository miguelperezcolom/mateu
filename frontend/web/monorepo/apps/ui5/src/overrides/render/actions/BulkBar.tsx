import { Text } from '@ui5/webcomponents-react'
import { Button } from '@kit'
import { bulkBarShown } from '@rn/core/bulkBar'
import { tx } from '@mr/i18n/texts'
import { ActionBar } from '@mr/views/render/actions/ActionMenus'
import { useAnnouncedCount, type BulkBarProps } from '@mr/views/render/actions/BulkBar'

export { useAnnouncedCount, type BulkBarProps }

/**
 * The bulk bar as Fiori does it: the table's header toolbar that appears with the selection — the
 * count as the toolbar's title, the actions after it and "Clear selection" at the end, in the info
 * tint. A plain toolbar strip, not a `ui5-toolbar`: that one only lays out its own toolbar items and
 * would leave the action tree (menus, "More" overflow) no width to measure.
 */
export function BulkBar({ count, buttons, ctx, scope, onRun, onClear }: BulkBarProps) {
  const text = useAnnouncedCount(count)
  if (!bulkBarShown(count)) return null
  return (
    <div role="toolbar" aria-label={tx('bulkBarName')} className="mateu-bulk-bar mateu-bulk-bar--ui5">
      <Text className="mateu-bulk-bar__count" style={{ fontWeight: 'bold' }}>{text}</Text>
      <div className="mateu-bulk-bar__actions">
        <ActionBar buttons={buttons} ctx={ctx} scope={scope} onRun={onRun} measure="parent" />
      </div>
      <Button variant="invisible" size="small" onClick={onClear}>{tx('clearSelection')}</Button>
    </div>
  )
}
