import { IconButton } from '@kit'
import { AppsIcon, ColumnsIcon, ListUnorderedIcon, TableIcon } from '@kit/icons'
import { tx, type TextKey } from '@mr/i18n/texts'
// Its own file: a design system whose icon buttons cannot be toggle buttons overrides only this one.

// the name is the native tooltip (`title`): a kit that draws its own tooltip for an icon button
// (Primer) is asked not to, so it is not shown twice
const NO_KIT_TOOLTIP = { unsafeDisableTooltip: true } as Record<string, unknown>

const ICONS: Record<string, typeof TableIcon> = { table: TableIcon, list: ListUnorderedIcon, cards: AppsIcon, masterDetail: ColumnsIcon }

/** A layout's name ("Table", "List", "Cards", "Master / detail"), in the page's language. */
export const gridLayoutLabel = (layout: string): string => tx(`gridLayout_${layout}` as TextKey)

/**
 * "View as": the result views a listing offers (gridLayouts), as a compact segmented toggle in its
 * toolbar — a named group of toggle buttons (aria-pressed), each with its icon and its name (its
 * accessible name and its tooltip). Picking one re-draws the rows already on screen.
 */
export function GridLayoutSwitcher({ offered, active, onChoose }: { offered: string[]; active: string; onChoose: (layout: string) => void }) {
  if (offered.length < 2) return null
  return (
    <div role="group" aria-label={tx('gridLayoutSwitcher')} className="mateu-grid-layout-switcher">
      {offered.map((layout) => {
        const name = gridLayoutLabel(layout)
        const pressed = layout === active
        return (
          <IconButton key={layout} icon={ICONS[layout] ?? TableIcon} aria-label={name} title={name} aria-pressed={pressed}
            variant={pressed ? 'default' : 'invisible'} size="small" {...NO_KIT_TOOLTIP}
            data-grid-layout={layout}
            onClick={() => { if (!pressed) onChoose(layout) }} />
        )
      })}
    </div>
  )
}
