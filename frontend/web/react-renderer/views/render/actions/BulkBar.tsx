import { useEffect, useRef } from 'react'
import { Button, Text } from '@kit'
import { announceLive } from '@rn/a11y/a11y'
import { bulkBarShown } from '@rn/core/bulkBar'
import type { ActionScope } from '@rn/core/actionMenus'
import { tx } from '@mr/i18n/texts'
import { ActionBar, type RunNode } from './ActionMenus'
import './bulkBar.css'

type Dict = Record<string, unknown>
type Ctx = { state?: unknown; data?: unknown; appState?: unknown; appData?: unknown }

/** What every bulk bar draws (a grid field's, a listing's) — a design system overrides this module. */
export interface BulkBarProps {
  /** how many rows are selected: the bar is drawn only when > 0 */
  count: number
  /** the actions (wire Buttons: menus, enabledWhen against THIS selection, confirm, overflow) */
  buttons: Dict[]
  ctx: Ctx
  /** the scope whose `selection` is the bar's rows */
  scope: ActionScope
  onRun: RunNode
  /** empties the selection (and so hides the bar) */
  onClear: () => void
}

/** The count is announced when it changes (the bar's own text is not a live region: it mounts with it). */
export function useAnnouncedCount(count: number): string {
  const text = tx('selectedCount', { count })
  const last = useRef(0)
  useEffect(() => {
    if (count > 0 && count !== last.current) announceLive(text, false)
    last.current = count
  }, [count, text])
  return text
}

/**
 * The bulk bar (design/backoffice-components.md §4), Primer's "selection bar": a tinted strip just
 * above the rows, shown only while rows are selected — "{n} selected", the actions on them, "Clear
 * selection". A toolbar named "Actions on the selected rows"; a disabled action keeps its reason.
 */
export function BulkBar({ count, buttons, ctx, scope, onRun, onClear }: BulkBarProps) {
  const text = useAnnouncedCount(count)
  if (!bulkBarShown(count)) return null
  return (
    <div role="toolbar" aria-label={tx('bulkBarName')} className="mateu-bulk-bar">
      <Text weight="semibold" className="mateu-bulk-bar__count">{text}</Text>
      <div className="mateu-bulk-bar__actions">
        <ActionBar buttons={buttons} ctx={ctx} scope={scope} onRun={onRun} measure="parent" />
      </div>
      <Button variant="invisible" size="small" onClick={onClear}>{tx('clearSelection')}</Button>
    </div>
  )
}
