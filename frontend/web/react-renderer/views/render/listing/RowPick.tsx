import React from 'react'
import { Checkbox, VisuallyHidden } from '@kit'
import { isPicked } from '@mr/listing/picks'
import type { Row } from '@mr/listing/rows'
import { tx } from '@mr/i18n/texts'

export interface Pick { picked: Row[]; toggle: (row: Row) => void }

/** A row's box (rowsSelectionEnabled) in the layouts drawn without a table: cards, list. */
export function RowPick({ pick, row, name }: { pick: Pick; row: Row; name: string }) {
  const label = tx('selectNamed', { name })
  return (
    <label style={{ display: 'inline-flex', flexShrink: 0 }}>
      <VisuallyHidden>{label}</VisuallyHidden>
      <Checkbox aria-label={label} checked={isPicked(pick.picked, row)} onChange={() => pick.toggle(row)} />
    </label>
  )
}
