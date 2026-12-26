import { ToggleButton } from '@ui5/webcomponents-react'
import { AppsIcon, ColumnsIcon, ListUnorderedIcon, TableIcon, iconName } from '@kit/icons'
import { tx, type TextKey } from '@mr/i18n/texts'

const ICONS: Record<string, unknown> = { table: TableIcon, list: ListUnorderedIcon, cards: AppsIcon, masterDetail: ColumnsIcon }

/** A layout's name ("Table", "List", "Cards", "Master / detail"), in the page's language. */
export const gridLayoutLabel = (layout: string): string => tx(`gridLayout_${layout}` as TextKey)

/**
 * "View as" (gridLayouts) in Fiori: a named group of icon-only ui5-toggle-buttons (each pressed state
 * is the button's aria-pressed; its name is its accessible name and its tooltip). Picking one re-draws
 * the rows already on screen.
 */
export function GridLayoutSwitcher({ offered, active, onChoose }: { offered: string[]; active: string; onChoose: (layout: string) => void }) {
  if (offered.length < 2) return null
  return (
    <div role="group" aria-label={tx('gridLayoutSwitcher')} className="mateu-grid-layout-switcher" style={{ display: 'inline-flex', gap: '0.125rem', alignItems: 'center' }}>
      {offered.map((layout) => {
        const name = gridLayoutLabel(layout)
        const pressed = layout === active
        return (
          <ToggleButton key={layout} icon={iconName(ICONS[layout] ?? TableIcon)} accessibleName={name} tooltip={name} pressed={pressed}
            design="Transparent" data-grid-layout={layout}
            // a pressed toggle stays pressed (the group always shows the layout on screen): the web
            // component flips itself on click, so it is put back
            onClick={(e: { currentTarget: unknown }) => {
              if (!pressed) return onChoose(layout)
              const el = e.currentTarget as { pressed?: boolean } | null
              requestAnimationFrame(() => { if (el) el.pressed = true })
            }} />
        )
      })}
    </div>
  )
}
